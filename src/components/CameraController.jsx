import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { useStore } from '../store.js'
import { sim } from '../sim.js'
import { focusFor } from '../data/regions.js'
import { surfaceAt } from '../lib/surface.js'

const LIMITS = { minDist: 0.5, maxDist: 4.2, az: 0.95, polarMin: 1.2, polarMax: 1.95 }
const _off = new THREE.Vector3()
const _sph = new THREE.Spherical()

// Orbit limited to a believable arc around the face (right-drag), wheel zoom, damped moves to facial regions.
export default function CameraController() {
  const controls = useRef()
  const goal = useRef({ active: false, target: new THREE.Vector3(), dist: 3, az: 0, polar: 1.57 })
  const { camera } = useThree()
  const viewNonce = useStore((s) => s.viewNonce)
  const nudge = useStore((s) => s.nudge)
  const zoomCmd = useStore((s) => s.zoomCmd)

  const current = () => {
    const c = controls.current
    _off.copy(camera.position).sub(c.target)
    _sph.setFromVector3(_off)
    return { target: c.target.clone(), dist: _sph.radius, az: _sph.theta, polar: _sph.phi }
  }

  // region / reset view
  useEffect(() => {
    const c = controls.current
    if (!c) return
    const region = useStore.getState().region
    const f = focusFor(region)
    let target
    if (region === 'full') target = new THREE.Vector3(0, 0.17, 0.3)
    else {
      const s = sim.head ? surfaceAt(sim.head, f.xy[0], f.xy[1]) : null
      target = s ? s.point.clone() : new THREE.Vector3(f.xy[0], f.xy[1], 0.5)
    }
    Object.assign(goal.current, { active: true, target, dist: f.dist, az: f.az, polar: f.polar })
  }, [viewNonce])

  useEffect(() => {
    if (!nudge || !controls.current) return
    const cur = current()
    Object.assign(goal.current, {
      active: true, target: cur.target, dist: cur.dist,
      az: THREE.MathUtils.clamp(cur.az + nudge.dx, -LIMITS.az, LIMITS.az),
      polar: THREE.MathUtils.clamp(cur.polar + nudge.dy, LIMITS.polarMin, LIMITS.polarMax),
    })
  }, [nudge])

  useEffect(() => {
    if (!zoomCmd || !controls.current) return
    const cur = current()
    Object.assign(goal.current, {
      active: true, target: cur.target, az: cur.az, polar: cur.polar,
      dist: THREE.MathUtils.clamp(cur.dist * (zoomCmd.dir > 0 ? 0.78 : 1.28), LIMITS.minDist, LIMITS.maxDist),
    })
  }, [zoomCmd])

  // keyboard: arrow keys orbit within the limits, +/- zoom
  useEffect(() => {
    const onKey = (e) => {
      if (useStore.getState().results || useStore.getState().paused || sim.devChatOpen || sim.menuOpen || (e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) return
      const st = useStore.getState()
      if (e.key === 'ArrowLeft') st.nudgeView(-0.12, 0)
      else if (e.key === 'ArrowRight') st.nudgeView(0.12, 0)
      else if (e.key === 'ArrowUp') st.nudgeView(0, -0.08)
      else if (e.key === 'ArrowDown') st.nudgeView(0, 0.08)
      else if (e.key === '+' || e.key === '=') st.zoomView(1)
      else if (e.key === '-') st.zoomView(-1)
      else if (e.key === '0') st.resetView()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const c = controls.current
    if (!c) return
    const stop = () => { goal.current.active = false }
    c.addEventListener('start', stop)
    return () => c.removeEventListener('start', stop)
  }, [])

  useFrame((_, delta) => {
    const g = goal.current
    const c = controls.current
    if (!g.active || !c) return
    const dt = Math.min(delta, 0.05)
    const k = 1 - Math.exp(-dt * 5.5)
    c.target.lerp(g.target, k)
    _off.copy(camera.position).sub(c.target)
    _sph.setFromVector3(_off)
    _sph.radius += (g.dist - _sph.radius) * k
    _sph.theta += (g.az - _sph.theta) * k
    _sph.phi += (g.polar - _sph.phi) * k
    camera.position.copy(c.target).add(_off.setFromSpherical(_sph))
    if (
      Math.abs(g.dist - _sph.radius) < 0.003 && Math.abs(g.az - _sph.theta) < 0.002 &&
      Math.abs(g.polar - _sph.phi) < 0.002 && c.target.distanceTo(g.target) < 0.002
    ) g.active = false
  }, -2)

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.12}
      rotateSpeed={0.55}
      zoomSpeed={0.7}
      minDistance={LIMITS.minDist}
      maxDistance={LIMITS.maxDist}
      minAzimuthAngle={-LIMITS.az}
      maxAzimuthAngle={LIMITS.az}
      minPolarAngle={LIMITS.polarMin}
      maxPolarAngle={LIMITS.polarMax}
      // left button is reserved for the tools; right-drag orbits, wheel zooms
      mouseButtons={{ LEFT: -1, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }}
      touches={{ ONE: -1, TWO: THREE.TOUCH.DOLLY_ROTATE }}
    />
  )
}
