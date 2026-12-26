import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { sim } from '../sim.js'
import { useStore } from '../store.js'

// One pointer drives the tools: left mouse button, one finger, or a pen.
// Right-drag (mouse) or two fingers orbit/zoom the camera (see CameraController).
// On touch the working point sits a little above the fingertip so the finger never hides what you are doing.
export default function InputController() {
  const { gl } = useThree()
  useEffect(() => bindInput(gl.domElement), [gl])
  return null
}

export function bindInput(el) {
  const inp = sim.input
  const touches = new Set()
  let multi = false
  let activeId = null

  const lift = (r) => Math.max(38, Math.min(78, Math.min(r.width, r.height) * 0.09))
  const upd = (e) => {
    const r = el.getBoundingClientRect()
    const dy = e.pointerType === 'touch' ? lift(r) : 0
    inp.pointerType = e.pointerType
    inp.x = e.clientX
    inp.y = e.clientY - dy
    inp.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - dy - r.top) / r.height) * 2 + 1)
  }
  const drop = () => { inp.origin = null; inp.cancelled = true; inp.pressed = false; inp.down = false; inp.inside = false }
  const unlock = () => { if (!useStore.getState().paused) sim.audio.init() }

  const move = (e) => {
    if (multi || sim.devChatOpen || sim.menuOpen) return
    if (e.pointerType === 'touch' && activeId !== null && e.pointerId !== activeId) return
    upd(e); inp.inside = true
  }
  const down = (e) => {
    if (sim.devChatOpen || sim.menuOpen || useStore.getState().paused) return // the developer chat (dev builds) and the start menu own the input while open
    unlock()
    if (e.pointerType === 'touch') {
      touches.add(e.pointerId)
      if (touches.size > 1) { multi = true; if (inp.down) inp.released = true; drop(); return }
      activeId = e.pointerId
    } else if (e.button !== 0) return
    upd(e)
    inp.inside = true
    inp.cancelled = false
    inp.released = false
    inp.origin = { x: inp.x, y: inp.y, ndc: inp.ndc.clone() }
    inp.down = true
    inp.pressed = true
  }
  const up = (e) => {
    if (inp.down && (e.pointerType === 'touch' ? e.pointerId === activeId : e.button === 0)) upd(e)
    if (e.pointerType === 'touch') {
      touches.delete(e.pointerId)
      if (touches.size === 0) { multi = false; activeId = null }
      if (e.pointerId !== activeId && activeId !== null) return
      if (inp.down) { inp.down = false; inp.released = true }
      if (!multi) inp.inside = false // finger lifted: the tool leaves the face
      unlock()
      return
    }
    if (e.button === 0 && inp.down) { inp.down = false; inp.released = true }
  }
  const cancel = (e) => {
    if (e.pointerType === 'touch') { touches.delete(e.pointerId); if (!touches.size) { multi = false; activeId = null } }
    if (inp.down) inp.released = true
    drop()
  }
  const leave = (e) => { if (e.pointerType !== 'touch') inp.inside = false }
  const enter = (e) => { if (e.pointerType !== 'touch') { upd(e); inp.inside = true } }
  const blur = () => { if (inp.down) inp.released = true; drop() }
  const noMenu = (e) => e.preventDefault()

  el.addEventListener('pointermove', move)
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointerenter', enter)
  el.addEventListener('pointerleave', leave)
  el.addEventListener('pointercancel', cancel)
  el.addEventListener('contextmenu', noMenu)
  window.addEventListener('pointerup', up)
  window.addEventListener('blur', blur)
  // iOS only starts audio from a click / touchend, so unlock on those too
  window.addEventListener('touchend', unlock, { passive: true })
  window.addEventListener('click', unlock)
  const unsub = useStore.subscribe((s, prev) => {
    if (s.paused && !prev.paused) { touches.clear(); multi = false; activeId = null; drop() }
    if (s.volume !== prev.volume) sim.audio.setVolume(s.volume)
    if (s.muted !== prev.muted) sim.audio.setMuted(s.muted)
    if (s.ambient !== prev.ambient) sim.audio.setAmbient(s.ambient)
  })
  sim.audio.volume = useStore.getState().volume
  sim.audio.muted = useStore.getState().muted
  sim.audio.ambientOn = useStore.getState().ambient
  return () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointerenter', enter)
    el.removeEventListener('pointerleave', leave)
    el.removeEventListener('pointercancel', cancel)
    el.removeEventListener('contextmenu', noMenu)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('blur', blur)
    window.removeEventListener('touchend', unlock)
    window.removeEventListener('click', unlock)
    unsub()
  }
}
