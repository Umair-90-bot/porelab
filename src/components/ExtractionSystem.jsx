import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { sim } from '../sim.js'
import { useStore, TOOLS } from '../store.js'
import { BLEMISH_TYPES } from '../lib/blemishTypes.js'
import { hitInfo } from '../lib/surface.js'
import { beginTowelCarry, beginTowelFall } from './Towel.jsx'
import { placeStrip, addStrands, beginCarry, beginFall, stripLocal, STRIP_W, STRIP_H } from './PeelStrip.jsx'

const clamp = THREE.MathUtils.clamp
const hitStore = { point: new THREE.Vector3(), normal: new THREE.Vector3(), uv: new THREE.Vector2(), face: 0, distance: 0 }
const prev = { point: new THREE.Vector3(), uv: new THREE.Vector2(), face: -1, has: false }
const _v = new THREE.Vector3()

const REACH = { vacuum: 0.012, tweezers: 0.007, loop: 0.014, lancet: 0.006 }
const _sa = new THREE.Vector3(), _sb = new THREE.Vector3()
const VERB = { vacuum: 'hold to extract', tweezers: 'press, then drag away to pull', loop: 'hold to press and squeeze' }
const IDLE = {
  vacuum: 'Vacuum — press and hold over a single blemish',
  tweezers: 'Tweezers — click a blackhead or filament, then drag away to pull it out',
  loop: 'Loop — hold over a blemish to press and squeeze it out',
  lancet: 'Lancet — tap a closed pimple or pustule to open it',
  strip: 'Peel strip — tap to lay it on the skin, hold to press it on, then drag to peel',
  pad: 'Cotton cloth — press and drag to wipe softly',
  brush: 'Cleansing brush — press and scrub to clean the skin',
}
const toolName = (id) => TOOLS.find((t) => t.id === id).name.toLowerCase()

function eligible(b, tool) {
  const T = BLEMISH_TYPES[b.type]
  if (!T.tools.includes(tool)) return 'wrong'
  if (T.needsOpen && !b.opened) return 'closed'
  return 'ok'
}

function pickTarget(hit, reach, keep) {
  if (!hit) return null
  if (keep && !keep.removed && keep.pos.distanceTo(hit.point) < (keep.r + reach) * 1.7) return keep
  let best = null, bs = 1
  for (const b of sim.blemishes) {
    if (b.removed) continue
    const lim = b.r + reach
    const d = b.pos.distanceTo(hit.point)
    if (d < lim && d / lim < bs) { bs = d / lim; best = b }
  }
  return best
}

// plug / pore visuals driven by progress 0..1
function showPlug(b, p, tool) {
  const m = BLEMISH_TYPES[b.type].material
  const e = 1 - (1 - p) * (1 - p)
  b.plugLen = p <= 0 ? 0 : (tool === 'tweezers' || tool === 'strip') ? m.len * (0.25 + 1.0 * p) : m.len * e * (tool === 'loop' ? 0.85 : 1.0)
  b.flatten = p * 0.75
  b.swell = p < 1 ? Math.sin(p * Math.PI) * 0.7 : 0
  b.lastTool = tool
}

function extract(b, tool) {
  const T = BLEMISH_TYPES[b.type]
  const sk = sim.skin
  b.removed = true
  b.removeT = 0
  b.progress = 1
  // aftermath on the skin — local to this pore only
  const red = Math.min(1, T.redness * (tool === 'tweezers' ? 1.15 : tool === 'loop' ? 1.0 : 0.85))
  sk.mark(b.face, b.uv, Math.max(0.018, b.r * 2.8), 0, red, 75, 0.18)
  sk.mark(b.face, b.uv, Math.max(0.006, b.r * 1.15), 2, 0.95, 60, 0.0) // open pore, closes over ~1 min
  sk.paint(b.face, b.uv, b.r * (tool === 'vacuum' ? 1.2 : 1.9), 1, T.residue * (tool === 'vacuum' ? 0.25 : 0.8))
  sim.effects?.spawnEjecta(b, tool)
  const mm = T.material.len * 1700 * (tool === 'tweezers' || tool === 'strip' ? 1.25 : 1) * (0.85 + Math.random() * 0.35)
  useStore.getState().recordExtraction(b.type, b.region, tool, mm)
  const size = clamp(b.r / 0.014, 0.6, 1.6)
  if (T.cream) sim.audio.pop(size) // whitehead: soft creamy pop
  else if (tool === 'vacuum') sim.audio.slurp(size)
  else if (tool === 'tweezers') sim.audio.pluck(size)
  else if (tool === 'strip') { /* the strip pop sound is played by the peel logic */ }
  else sim.audio.squelch(size)
}

// unit vector (client px, y down) of a world direction at the strip centre
function screenDir(camera, size, dirVec) {
  _sa.copy(sim.strip.center).project(camera)
  _sb.copy(sim.strip.center).addScaledVector(dirVec, 0.05).project(camera)
  const x = (_sb.x - _sa.x) * 0.5 * size.width
  const y = -(_sb.y - _sa.y) * 0.5 * size.height
  const l = Math.hypot(x, y)
  return l < 1e-4 ? { x: 1, y: 0 } : { x: x / l, y: y / l }
}

function openBlemish(b) {
  const T = BLEMISH_TYPES[b.type]
  b.opened = true
  b.colorDirty = true
  b.swell = 0.6
  sim.skin.mark(b.face, b.uv, Math.max(0.014, b.r * 2.0), 0, 0.28, 60, 0.3)
  const pus = b.type === 'inflamed' || b.type === 'pustule' || b.type === 'pimple'
  sim.effects?.burst(b.pos, b.normal, pus ? T.material.color : '#f3e9d6', pus ? 7 : 4, 0.05, 0.0026, 1.0)
  if (b.type === 'inflamed') sim.effects?.burst(b.pos, b.normal, '#a32320', 3, 0.03, 0.0019, 1.0)
  sim.audio.prick()
  useStore.getState().recordOpened()
}

function stroke(hit, radius, ch, amount, mode) {
  const sk = sim.skin
  if (prev.has && prev.face >= 0 && prev.uv.distanceTo(hit.uv) < 0.03) {
    const dist = prev.point.distanceTo(hit.point)
    const steps = clamp(Math.ceil(dist / (radius * 0.5)), 1, 8)
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      sk.stamp(
        prev.uv.x + (hit.uv.x - prev.uv.x) * t, prev.uv.y + (hit.uv.y - prev.uv.y) * t,
        radius * sk.scaleAt(hit.face), ch, amount / steps, mode,
      )
    }
  } else sk.paint(hit.face, hit.uv, radius, ch, amount, mode)
}

export default function ExtractionSystem() {
  const { camera, raycaster, size } = useThree()
  const last = useRef({ tool: null, rustle: 0, crinkle: 0 })

  useFrame((state, delta) => {
    const dt = Math.min(delta, sim.maxDt)
    const inp = sim.input, T = sim.tool
    const st = useStore.getState()
    const tool = st.tool
    sim.camera = camera
    if (!sim.head || !sim.skin) return
    if (!st.started || st.finishing || st.results || st.panel) {
      inp.down = inp.inside = inp.pressed = false
      sim.target = sim.hit = null
      prev.has = false
      return
    }

    // ---------------- tool switch: drop anything in progress
    if (last.current.tool !== tool) {
      if (T.grab) { T.grab.progress = 0 }
      T.grab = null; T.pull = 0; T.success = false; T.pressure = 0; T.suction = 0; T.closed = 0
      T.pending = null
      const SS = sim.strip
      if (SS) {
        if (SS.phase === 'peeling') SS.phase = 'applied'
        else if (SS.phase === 'carry') beginFall()
      }
      sim.effects?.dropCarried()
      sim.audio.silenceLoops()
      sim.target = null
      T.snap = true
      last.current.tool = tool
    }

    // ---------------- cursor ray -> exact surface point
    sim.hit = null
    // A whole tap or short drag can arrive between two animation frames.
    const origin = inp.pressed && inp.origin
    if (inp.inside || origin) {
      raycaster.setFromCamera(origin ? origin.ndc : inp.ndc, camera)
      raycaster.firstHitOnly = true
      const h = raycaster.intersectObject(sim.head, false)[0]
      if (h) sim.hit = hitInfo(sim.head, h, hitStore)
    }
    const hit = sim.hit
    const holding = inp.down && !!hit
    sim.reticle = null

    let active = null // blemish being worked on this frame (its progress is kept, others relax)
    if (tool !== 'strip') sim.stripTouch = null

    // ---------------- tool logic
    // ---------------- warm towel stage: while the towel is on, the pointer only handles the towel
    const TW = sim.towel
    const towelActive = !!TW && (TW.phase === 'covering' || TW.phase === 'peeling' || TW.phase === 'carry')
    if (towelActive) {
      sim.target = null
      const pullPx = clamp(Math.min(size.width, size.height) * 0.5, 170, 380)
      if (TW.phase === 'carry') {
        if (inp.released && !TW.auto) { beginTowelFall(); sim.audio.drop() }
        if (!inp.released) st.say(TW.auto ? 'Lifting the towel' : 'Let go to put the towel aside', 'info', 600)
      } else {
        if (!TW.auto) {
          if (inp.pressed && hit) { TW.gdown = true; TW.gx = origin ? origin.x : inp.x; TW.gy = origin ? origin.y : inp.y; TW.p0 = TW.peel; if (TW.peel > 0.01) TW.dirLocked = true; sim.audio.clothPat() }
          if ((inp.down || (inp.released && !inp.cancelled)) && TW.gdown) {
            const dx = inp.x - TW.gx, dy = inp.y - TW.gy
            if (TW.phase === 'covering' && Math.hypot(dx, dy) >= 16) {
              TW.phase = 'peeling'
              if (!TW.dirLocked) { TW.dir = dy <= 0 ? 1 : -1; TW.dirLocked = true } // drag up: lift from the chin; drag down: from the forehead
            }
            if (TW.phase === 'peeling') {
              const np = clamp(TW.p0 + (-dy * TW.dir) / pullPx, 0, 1)
              TW.peelVel = (np - TW.peel) / Math.max(dt, 1e-3)
              TW.peel = np; TW.dirty = true
              if (TW.peel >= 0.995) { beginTowelCarry(); st.say('Face uncovered — let go to put the towel aside', 'ok', 3000) }
            }
          }
          if (inp.released) { if (TW.phase === 'carry') beginTowelFall(); TW.gdown = false; if (TW.phase === 'peeling' && TW.peel < 0.995) TW.phase = 'covering' }
        }
        if (!inp.released && !TW.auto) st.say(TW.phase === 'peeling' ? `Lifting the towel… ${Math.round(TW.peel * 100)}%` : 'Warm damp towel on — press and drag it off the face (or press Enter)', 'info', 600)
      }
      // soft cloth sound while it moves
      const lvl = TW.phase === 'peeling' && inp.down ? clamp(Math.abs(TW.peelVel) * 0.7, 0, 0.6) : 0
      sim.audio.setLoop('wipe', lvl, 0)
    } else if (tool === 'vacuum') {
      const full = st.chamber.fill >= 1
      sim.target = hit ? pickTarget(hit, REACH.vacuum, sim.target && sim.target.progress > 0 ? sim.target : null) : null
      const t = sim.target
      if (inp.pressed || !inp.down) T.spent = false
      const on = inp.down && inp.inside && !full && !T.spent
      if (T.spent) st.say('Release to aim at the next pore', 'ok')
      T.suction += ((on ? 1 : 0) - T.suction) * Math.min(1, dt * 9)
      if (t) {
        const el = eligible(t, 'vacuum')
        sim.reticle = el
        if (on && el === 'ok') {
          active = t
          t.progress += dt / BLEMISH_TYPES[t.type].dur.vacuum
          showPlug(t, Math.min(1, t.progress), 'vacuum')
          t.plugDir.copy(t.normal).addScaledVector(_v.set(Math.sin(state.clock.elapsedTime * 34), Math.cos(state.clock.elapsedTime * 29), 0), 0.05 * t.progress).normalize()
          if (t.progress >= 1) { extract(t, 'vacuum'); T.spent = true }
        }
      }
      if (full && inp.down) st.say('Collection chamber is full — empty it in the side panel', 'warn', 2500)
      if (on && hit) {
        sim.effects?.suctionStream(hit.point)
        // lingering suction slowly flushes the skin (use the cotton pad to soothe it)
        sim.skin.paint(hit.face, hit.uv, 0.032, 0, 0.1 * dt, 1)
      }
      sim.audio.setLoop('vacuum', T.suction * (hit ? 1 : 0.55), active ? active.progress : 0)
    }

    else if (tool === 'tweezers') {
      sim.target = T.grab || (hit ? pickTarget(hit, REACH.tweezers, null) : null)
      const t = sim.target
      if (t && !T.grab) sim.reticle = eligible(t, 'tweezers')
      if (inp.pressed && !T.grab && t && hit) {
        const el = eligible(t, 'tweezers')
        if (el === 'ok') {
          T.grab = t; T.pull = 0; T.success = false; T.grabX = origin ? origin.x : inp.x; T.grabY = origin ? origin.y : inp.y
          sim.audio.click()
        } else sim.audio.tick()
      }
      if (T.grab) {
        const b = T.grab
        if (inp.down || (inp.released && !inp.cancelled)) {
          if (!T.success) {
            active = b
            T.pull = clamp(Math.hypot(inp.x - T.grabX, inp.y - T.grabY) / (BLEMISH_TYPES[b.type].pullPx * (inp.pointerType === "touch" ? 0.8 : 1)), 0, 1)
            b.progress = T.pull
            showPlug(b, T.pull, 'tweezers')
            if (T.pull >= 1) { T.success = true; extract(b, 'tweezers') }
          }
        }
        if (!inp.down) {
          if (T.success) { sim.effects?.dropCarried(); sim.audio.drop() }
          else { sim.audio.release(); st.say('Pull further away from the skin to get it out', 'warn', 2200) }
          T.grab = null; T.pull = 0; T.success = false
        }
      }
      T.closed = inp.down && inp.inside ? 1 : 0
    }

    else if (tool === 'loop') {
      sim.target = hit ? pickTarget(hit, REACH.loop, sim.target && sim.target.progress > 0 ? sim.target : null) : null
      const t = sim.target
      T.pressure += ((holding ? 1 : 0) - T.pressure) * Math.min(1, dt * 8)
      const cooling = T.cool > 0
      if (cooling) T.cool -= dt
      if (t) {
        const el = eligible(t, 'loop')
        sim.reticle = el
        if (holding && el === 'ok' && !cooling) {
          active = t
          t.progress += dt / BLEMISH_TYPES[t.type].dur.loop
          showPlug(t, Math.min(1, t.progress), 'loop')
          if (t.progress >= 1) { extract(t, 'loop'); T.cool = 0.45 }
        }
      }
      if (holding) sim.skin.paint(hit.face, hit.uv, 0.02, 0, 0.05 * dt, 1)
      sim.audio.setLoop('press', T.pressure * (t && eligible(t, 'loop') === 'ok' ? 1 : 0.35), active ? active.progress : 0)
    }

    else if (tool === 'strip') {
      const S = sim.strip
      sim.target = null
      const pullPx = clamp(Math.min(size.width, size.height) * 0.3, 110, 240)
      const onStrip = !!hit && S.phase !== 'none' && (() => {
        const l = stripLocal(hit.point)
        return Math.abs(l.x) < 0.65 && Math.abs(l.y) < 0.8
      })()
      const touching = new Set()

      if (S.phase === 'none') {
        if (inp.pressed && hit) {
          placeStrip(hit, camera)
          // A single continuous press can place, bond and peel.
          S.gdown = true
          S.gx = inp.x; S.gy = inp.y; S.p0 = 0; S.began = false
          sim.audio.stripPat()
          const n = S.items.length
          st.say(n ? `Strip on — ${n} pore${n === 1 ? '' : 's'} underneath. Hold to press it on` : 'Strip on — no pores under it here, peel it off and try another spot', n ? 'ok' : 'warn', 2600)
        }
      } else if (S.phase === 'applied' || S.phase === 'peeling') {
        if (inp.pressed) {
          S.gdown = onStrip || S.peel > 0.01
          S.gx = inp.x; S.gy = inp.y; S.p0 = S.peel; S.began = false
          if (S.peel > 0.01) S.dirLocked = true
        }
        if (inp.down && S.gdown) {
          const dx = inp.x - S.gx, dy = inp.y - S.gy
          const dist = Math.hypot(dx, dy)
          if (S.phase === 'applied') {
            if (dist < 14 && S.peel < 0.01) {
              // pressing it on: it dries and grips
              S.press = Math.min(1, S.press + dt / 1.25)
              if (hit) sim.skin.paint(hit.face, hit.uv, 0.03, 0, 0.12 * dt, 1)
              last.current.crinkle += dt
              if (last.current.crinkle > 0.16) { last.current.crinkle = 0; sim.audio.crinkle(0.6 + S.press * 0.6) }
              st.say(S.press < 1 ? `Pressing on… ${Math.round(S.press * 100)}%` : 'Stuck on tight — now drag to peel it off', S.press < 1 ? 'info' : 'ok', 600)
            } else if (dist >= 14) {
              if (S.press >= 0.3 || S.peel > 0.01) {
                const rs = screenDir(camera, size, S.right)
                if (!S.dirLocked) { S.dir = dx * rs.x + dy * rs.y >= 0 ? 1 : -1; S.dirLocked = true }
                S.phase = 'peeling'
                sim.audio.stripLift()
              } else st.say('Hold still for a moment first, so the strip grips the pores', 'warn', 1600)
            }
          }
          if (S.phase === 'peeling') {
            const rs = screenDir(camera, size, S.right)
            const proj = ((inp.x - S.gx) * rs.x + (inp.y - S.gy) * rs.y) * S.dir / pullPx
            S.peelVel = (clamp(S.p0 + proj, 0, 1) - S.peel) / Math.max(dt, 1e-3)
            S.peel = clamp(S.p0 + proj, 0, 1)
            const f = S.peel * 1.06
            for (const it of S.items) {
              if (it.popped) continue
              const us = S.dir > 0 ? it.u : 1 - it.u
              const p = clamp((f - (us - 0.09)) / 0.09, 0, 1)
              if (p <= 0) continue
              const b = it.b
              if (b.removed) { it.popped = true; continue }
              touching.add(b)
              if (f < us) {
                const bonded = it.rank < 0.12 + 0.88 * S.press
                if (bonded) {
                  showPlug(b, p * 0.92, 'strip')
                  b.plugDir.copy(b.normal).addScaledVector(S.right, S.dir * 0.35 * p).normalize()
                  b.strip = true
                } else {
                  b.swell = Math.max(b.swell, 0.9 * Math.sin(p * Math.PI))
                }
              } else {
                it.popped = true
                const bonded = it.rank < 0.12 + 0.88 * S.press
                if (bonded) {
                  const sz = clamp(b.r / 0.009, 0.7, 1.5)
                  it.extracted = true
                  extract(b, 'strip')
                  addStrands(it, sz)
                  sim.audio.stripPop(sz)
                } else {
                  b.progress = 0; b.plugLen = 0; b.flatten = 0
                  sim.audio.stripTug()
                  st.say('Some pores slipped — press the strip on for longer next time', 'warn', 2200)
                }
              }
            }
            const taken = S.items.reduce((sum, x) => sum + Number(!!x.extracted), 0)
            if (S.peel < 1) st.say(`Peeling… ${taken}/${S.items.length} pores out`, 'info', 500)
          }
        }
        if (inp.released) {
          S.gdown = false
          if (S.phase === 'peeling') {
            if (S.peel >= 0.995) {
              beginCarry()
              sim.audio.stripLift()
              const got = S.items.filter((x) => x.popped && x.b.removed).length
              st.say(got ? `${got} pore${got === 1 ? '' : 's'} came off with the strip — release to drop it` : 'Nothing came off — try pressing it on for longer', got ? 'ok' : 'warn', 3500)
            } else S.phase = 'applied'
          }
        }
        // the peel finishing while the button is still down
        if (S.phase === 'peeling' && S.peel >= 0.995 && inp.down) {
          beginCarry()
          sim.audio.stripLift()
          const got = S.items.filter((x) => x.popped && x.b.removed).length
          st.say(got ? `${got} pore${got === 1 ? '' : 's'} came off with the strip — release to drop it` : 'Nothing came off — try pressing it on for longer', got ? 'ok' : 'warn', 3500)
        }
      } else if (S.phase === 'carry') {
        if (inp.released) { beginFall(); sim.audio.drop() }
      }
      // pores that are not being pulled right now relax back (see the relax loop below)
      sim.stripTouch = touching
      const peelLevel = S.phase === 'peeling' && inp.down ? clamp(Math.abs(S.peelVel) * 1.4, 0, 1) : 0
      sim.audio.setLoop('peel', peelLevel, clamp(S.peel, 0, 1))
    }

    else if (tool === 'lancet') {
      sim.target = hit ? pickTarget(hit, REACH.lancet, null) : null
      const t = sim.target
      if (t) {
        const el = eligible(t, 'lancet')
        const T0 = BLEMISH_TYPES[t.type]
        sim.reticle = T0.needsOpen && !t.opened ? 'ok' : 'wrong'
      }
      if (T.actT < 1) T.actT = Math.min(1, T.actT + dt / 0.3)
      if (T.pending) {
        T.pending.t -= dt
        if (T.pending.t <= 0) { if (!T.pending.b.removed) { openBlemish(T.pending.b); st.say('Opened - switch to the loop or vacuum', 'ok', 1800) }; T.pending = null }
      }
      if (inp.pressed && hit && T.actT >= 0.6) {
        T.actT = 0
        if (t && BLEMISH_TYPES[t.type].needsOpen && !t.opened) T.pending = { b: t, t: 0.11 }
        else sim.audio.tick()
      }
    }

    else if (tool === 'pad' || tool === 'brush') {
      sim.target = null
      const brush = tool === 'brush'
      const rad = brush ? 0.055 : 0.05
      const speed = hit && prev.has ? prev.point.distanceTo(hit.point) / Math.max(dt, 0.001) : 0
      if (inp.pressed && hit && !brush) sim.audio.clothPat()
      T.spin += ((brush ? (holding ? 1 : 0.18) : 0) - T.spin) * Math.min(1, dt * 6)
      if (holding) {
        // residue is removed under the pad; redness is soothed a little (pad only). Blemishes are never touched.
        const before = sim.skin.sample(hit.uv.x, hit.uv.y, 1)
        const force = Math.min(1, dt * 60) * (brush ? T.spin : Math.min(1, speed * 8))
        stroke(hit, rad, 1, force * (brush ? 0.55 : 0.45), -1)
        if (!brush) stroke(hit, rad, 0, 0.12 * force, -1)
        const wiped = sim.effects?.wipeAt(hit.point, rad * 1.1) || 0
        if (!brush) T.dirt = Math.min(1, T.dirt + wiped * 0.07 + before * 0.4 * dt * Math.min(1, speed * 4))
        if (brush) { sim.effects?.foam(hit.point, hit.normal) }
        const lvl = clamp(speed * (brush ? 2.2 : 3.2), 0, 1)
        if (brush) sim.audio.setLoop('brush', Math.max(0.35, lvl), lvl)
        else {
          // soft cotton: breathing hush follows stroke speed, tiny fabric grains follow stroke length, panned with the cursor
          sim.audio.setLoop('wipe', lvl * 0.7, 0)
          sim.audio.setPan('wipe', inp.ndc.x)
          const moved = hit && prev.has ? prev.point.distanceTo(hit.point) : 0
          last.current.rustle += moved
          if (last.current.rustle > 0.016) {
            last.current.rustle = 0
            sim.audio.rustle(0.4 + lvl * 0.6, inp.ndc.x)
          }
        }
        if (brush && wiped) T.dirt = 0
      } else {
        sim.audio.setLoop('wipe', 0)
        sim.audio.setLoop('brush', brush ? 0.12 * T.spin : 0, 0)
      }
    }

    // ---------------- blemishes that are no longer being worked on relax back
    for (const b of sim.blemishes) {
      if (b.removed) continue
      if (b !== active && b.progress > 0 && !(sim.stripTouch && sim.stripTouch.has(b))) {
        b.progress = Math.max(0, b.progress - dt * 1.6)
        showPlug(b, b.progress, b.lastTool || 'vacuum')
        if (b.progress === 0) { b.plugLen = 0; b.flatten = 0; b.swell = 0; b.plugDir.copy(b.normal) }
      } else if (b.progress === 0 && b.swell > 0 && b !== active && !(sim.stripTouch && sim.stripTouch.has(b))) {
        b.swell = Math.max(0, b.swell - dt * 3) // settle after opening
      }
    }

    // ---------------- status line
    const tg = sim.target
    if (inp.inside && !inp.down) {
      if (towelActive) { /* the towel stage writes its own hint */ } else if (tool === 'strip') {
        const S = sim.strip
        if (S.phase === 'none') st.say(IDLE.strip, 'info')
        else if (S.phase === 'applied' && S.press >= 1) st.say('Stuck on tight — press and drag away to peel', 'ok')
        else if (S.phase === 'applied') st.say('Press and hold on the strip to make it grip', 'info')
        else if (S.phase === 'carry') st.say('Release to drop the strip', 'info')
      } else if (tg && !tg.removed && tool !== 'pad' && tool !== 'brush') {
        const Tt = BLEMISH_TYPES[tg.type]
        if (Tt.decor) st.say(`${Tt.label} — harmless, nothing to remove here`, 'info')
        else if (tool === 'lancet') {
          if (Tt.needsOpen && !tg.opened) st.say(`${Tt.label} — click to open it`, 'ok')
          else if (Tt.needsOpen) st.say(`${Tt.label} is already open — extract it`, 'info')
          else st.say(`${Tt.label} — no need to lance this one`, 'warn')
        } else {
          const el = eligible(tg, tool)
          if (el === 'ok') st.say(`${Tt.label}${tg.opened ? ' (open)' : ''} — ${VERB[tool]}`, 'ok')
          else if (el === 'closed') st.say(`${Tt.label} is closed — open it with the lancet first`, 'warn')
          else st.say(`${Tt.label}: use the ${Tt.tools.map(toolName).join(' or ')} for this`, 'warn')
        }
      } else st.say(IDLE[tool], 'info')
    }
    if (inp.inside && inp.down && tg && !tg.removed && !active && !T.grab && tool !== 'lancet' && tool !== 'pad' && tool !== 'brush' && tool !== 'strip') {
      const el = eligible(tg, tool)
      if (el === 'closed') st.say(`${BLEMISH_TYPES[tg.type].label} is closed — open it with the lancet first`, 'warn', 1800)
      else if (BLEMISH_TYPES[tg.type].decor) st.say('Mole - leave this spot alone', 'info')
      else if (el === 'wrong') st.say(`${BLEMISH_TYPES[tg.type].label}: use the ${BLEMISH_TYPES[tg.type].tools.map(toolName).join(' or ')} for this`, 'warn', 1800)
    }

    // ---------------- bookkeeping
    if (hit) { prev.point.copy(hit.point); prev.uv.copy(hit.uv); prev.face = hit.face; prev.has = true }
    else prev.has = false
    inp.pressed = false
    inp.origin = null
    inp.released = false
    sim.skin.update(dt)
    if (!inp.inside || !inp.down) { /* keep audio loops honest when the cursor leaves */ }
    if (!inp.inside) sim.audio.silenceLoops()
  }, -3)

  return null
}
