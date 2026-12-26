import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { sim } from '../sim.js'
import { useStore } from '../store.js'
import { hitInfo } from '../lib/surface.js'
import { makeCollider } from '../lib/strands.js'
import { makeTerryNormal } from '../lib/fabric.js'

// ---------------------------------------------------------------------------------------------
// Warm damp facial towel (preparation stage).
//   covering  the towel lies over forehead, nose, cheeks and chin, steam rising; press and drag to lift it
//   peeling   it comes away from one edge, curling up as the hinge moves across the face
//   carry     it hangs from the fingers facing the camera
//   fall      let go: it drops and fades; the face is revealed and the session begins
// The cloth is a (u = angle around the face) x (v = height) grid. Every vertex is found by firing a ray at the real head
// from a cylinder around it, then the grid is smoothed so the cloth bridges the eye sockets, nostrils and chin like
// real fabric, and finally pushed out of the skin. It is rebuilt only when something moves.
// ---------------------------------------------------------------------------------------------

export const NXT = 40, NYT = 56
const PHI = 1.2 // half-angle the towel wraps around the face (ears stay free)
const Y0 = -0.5, Y1 = 0.6 // chin / neck … up under the head wrap
const LIFT = 0.025 // cloth sits this far off the skin
const clamp = THREE.MathUtils.clamp
const ease = (x) => x * x * (3 - 2 * x)
const _p = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3()
const _hp = new THREE.Vector3(), _hn = new THREE.Vector3(), _T = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _tn = new THREE.Vector3()
const _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3(), _plane = new THREE.Plane()
const caster = new THREE.Raycaster(); caster.firstHitOnly = true
const hitTmp = { point: new THREE.Vector3(), normal: new THREE.Vector3(), uv: new THREE.Vector2(), face: 0, distance: 0 }
const out = { P: new THREE.Vector3(), down: new THREE.Vector3(), x: new THREE.Vector3(), a: 0 }

const makeTowel = () => ({
  phase: 'none', sessionKey: null, done: false, auto: false,
  rest: new Float32Array((NXT + 1) * (NYT + 1) * 3), restN: new Float32Array((NXT + 1) * (NYT + 1) * 3), len: 1.1,
  peel: 0, p0: 0, dir: 1, dirLocked: false, gx: 0, gy: 0, gdown: false, peelVel: 0,
  carryT: 0, fallT: 0, steamT: 0, warm: 0, dirty: true,
  cpos: new THREE.Vector3(), cright: new THREE.Vector3(1, 0, 0), cup: new THREE.Vector3(0, 1, 0), cn: new THREE.Vector3(0, 0, -1),
  fall: new THREE.Vector3(), fallVel: new THREE.Vector3(),
})
if (!sim.towel) sim.towel = makeTowel()

export function resetTowel() {
  const S = sim.towel, f = makeTowel()
  for (const k of Object.keys(f)) S[k] = f[k]
  useStore.setState({ towelOn: false })
}

// ------------------------------------------------------------------ placement
export function placeTowel() {
  const S = sim.towel, head = sim.head
  if (!head) return false
  const collider = makeCollider(head)
  const R = 1.2, zc = -0.03
  const idx = (j, i) => (j * (NXT + 1) + i) * 3
  const rawP = new Float32Array(S.rest.length), rawN = new Float32Array(S.rest.length)
  const q = new THREE.Vector3(), nO = new THREE.Vector3(), sf = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0 }
  for (let j = 0; j <= NYT; j++) {
    const y = Y0 + (j / NYT) * (Y1 - Y0)
    for (let i = 0; i <= NXT; i++) {
      const phi = (i / NXT * 2 - 1) * PHI
      _o.set(R * Math.sin(phi), y, zc + R * Math.cos(phi))
      _d.set(-Math.sin(phi), 0, -Math.cos(phi))
      caster.set(_o, _d); caster.far = R * 1.1
      const h = caster.intersectObject(head, false)[0]
      const k = idx(j, i)
      if (h) {
        hitInfo(head, h, hitTmp)
        rawP[k] = hitTmp.point.x; rawP[k + 1] = hitTmp.point.y; rawP[k + 2] = hitTmp.point.z
        rawN[k] = hitTmp.normal.x; rawN[k + 1] = hitTmp.normal.y; rawN[k + 2] = hitTmp.normal.z
      } else { // should not happen; fall back to the nearest skin point
        q.set(R * 0.4 * Math.sin(phi), y, zc + R * 0.4 * Math.cos(phi))
        collider.query(q, sf)
        rawP[k] = sf.point.x; rawP[k + 1] = sf.point.y; rawP[k + 2] = sf.point.z
        rawN[k] = sf.normal.x; rawN[k + 1] = sf.normal.y; rawN[k + 2] = sf.normal.z
      }
    }
  }
  // cloth positions = skin + lift, then smoothed so it bridges concave details instead of following every dip
  let cur = new Float32Array(rawP.length), nxt = new Float32Array(rawP.length)
  for (let k = 0; k < cur.length; k += 3) {
    cur[k] = rawP[k] + rawN[k] * LIFT; cur[k + 1] = rawP[k + 1] + rawN[k + 1] * LIFT; cur[k + 2] = rawP[k + 2] + rawN[k + 2] * LIFT
  }
  for (let it = 0; it < 7; it++) {
    for (let j = 0; j <= NYT; j++) for (let i = 0; i <= NXT; i++) {
      const k = idx(j, i)
      let sx = 0, sy = 0, sz = 0, c = 0
      for (const [dj, di] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const jj = j + dj, ii = i + di
        if (jj < 0 || jj > NYT || ii < 0 || ii > NXT) continue
        const kk = idx(jj, ii); sx += cur[kk]; sy += cur[kk + 1]; sz += cur[kk + 2]; c++
      }
      const w = 0.5
      nxt[k] = cur[k] * (1 - w) + (sx / c) * w; nxt[k + 1] = cur[k + 1] * (1 - w) + (sy / c) * w; nxt[k + 2] = cur[k + 2] * (1 - w) + (sz / c) * w
    }
    ;[cur, nxt] = [nxt, cur]
  }
  // soft wrinkles + guarantee the cloth is outside the skin
  for (let j = 0; j <= NYT; j++) for (let i = 0; i <= NXT; i++) {
    const k = idx(j, i)
    const u = i / NXT, v = j / NYT
    const wr = 0.004 * Math.sin(u * 23 + v * 9) * Math.sin(v * 31 - u * 5) + 0.0012 * Math.sin(u * 47 + v * 41)
    q.set(cur[k] + rawN[k] * wr, cur[k + 1] + rawN[k + 1] * wr, cur[k + 2] + rawN[k + 2] * wr)
    collider.push(q, LIFT * 0.7, nO)
    // Bridge the nose ridge and lashes where smoothing can cut across the surface.
    q.z = Math.max(q.z, rawP[k + 2] + 0.025 + wr
      + 0.03 * Math.exp(-((rawP[k + 1] - 0.18) ** 2) / 0.004) * Math.min(1, Math.abs(rawP[k]) * 9))
    S.rest[k] = q.x; S.rest[k + 1] = q.y; S.rest[k + 2] = q.z
    S.restN[k] = rawN[k]; S.restN[k + 1] = rawN[k + 1]; S.restN[k + 2] = rawN[k + 2]
  }
  // along-the-surface length (chin → top) for the peel hinge
  let len = 0
  for (let j = 0; j < NYT; j++) { const a = idx(j, NXT / 2), b = idx(j + 1, NXT / 2); len += Math.hypot(S.rest[b] - S.rest[a], S.rest[b + 1] - S.rest[a + 1], S.rest[b + 2] - S.rest[a + 2]) }
  S.len = len
  S.phase = 'covering'; S.peel = 0; S.dir = 1; S.dirLocked = false; S.carryT = 0; S.fallT = 0; S.dirty = true
  return true
}

export function beginTowelCarry() { const S = sim.towel; S.phase = 'carry'; S.carryT = 0; S.peel = 1 }
export function beginTowelFall() {
  const S = sim.towel
  S.phase = 'fall'; S.fallT = 0; S.fall.set(0, 0, 0); S.fallVel.set((Math.random() - 0.5) * 0.04, 0.03, 0)
  // the face is revealed: the session starts now, skin is warm and slightly moist
  S.done = true; S.warm = 1
  useStore.setState((s) => ({ towelOn: false, towelDone: true, hint: { text: 'Choose a region to zoom in', tone: 'info', id: s.hint.id + 1 }, run: { ...s.run, startedAt: performance.now() } }))
  sim.audio?.stripLift?.()
}

// ------------------------------------------------------------------ surface evaluation
function sampleRest(u, v, P, N) {
  const S = sim.towel
  const fi = clamp(u, 0, 1) * NXT, fj = clamp(v, 0, 1) * NYT
  const i0 = Math.min(NXT - 1, Math.floor(fi)), j0 = Math.min(NYT - 1, Math.floor(fj))
  const ti = fi - i0, tj = fj - j0
  const ix = (j, i) => (j * (NXT + 1) + i) * 3
  const k00 = ix(j0, i0), k10 = ix(j0, i0 + 1), k01 = ix(j0 + 1, i0), k11 = ix(j0 + 1, i0 + 1)
  for (let c = 0; c < 3; c++) {
    P.setComponent(c, (S.rest[k00 + c] * (1 - ti) + S.rest[k10 + c] * ti) * (1 - tj) + (S.rest[k01 + c] * (1 - ti) + S.rest[k11 + c] * ti) * tj)
    N.setComponent(c, (S.restN[k00 + c] * (1 - ti) + S.restN[k10 + c] * ti) * (1 - tj) + (S.restN[k01 + c] * (1 - ti) + S.restN[k11 + c] * ti) * tj)
  }
  N.normalize()
}

export function surf(u, v, time) {
  const S = sim.towel, s = S.dir
  const us = s > 0 ? v : 1 - v
  const f = S.peel * 1.06
  sampleRest(u, v, out.P, _tn)
  out.down.copy(_tn).negate(); out.a = 0
  out.x.set(0, s, 0)
  if (us < f) {
    const dx = (us - f) * S.len
    const hv = s > 0 ? clamp(f, 0, 1) : 1 - clamp(f, 0, 1)
    sampleRest(u, hv, _hp, _hn)
    sampleRest(u, clamp(hv + 0.02, 0, 1), _t1, _a); sampleRest(u, clamp(hv - 0.02, 0, 1), _t2, _a)
    _T.subVectors(_t1, _t2).multiplyScalar(s).normalize()
    _T.addScaledVector(_hn, -_T.dot(_hn)).normalize()
    const a0 = 0.18 + S.peel * 1.15
    const a = Math.min(1.95, a0 * (1 + (f - us) * 0.7))
    const ca = Math.cos(a), sa = Math.sin(a)
    out.P.copy(_hp).addScaledVector(_T, dx * ca).addScaledVector(_hn, -dx * sa)
    out.P.addScaledVector(_hn, Math.sin(time * 4 + u * 9 + v * 6) * 0.003 * Math.min(1, S.peel * 4)) // the wet cloth sways a little
    out.down.copy(_hn).multiplyScalar(ca).addScaledVector(_T, sa).negate()
    out.x.copy(_T).multiplyScalar(ca).addScaledVector(_hn, -sa)
    out.a = a
  } else {
    const k = Math.max(0, 1 - (us - f) / 0.08)
    if (S.peel > 0.002) out.P.addScaledVector(_tn, 0.006 * k * k)
  }
  const cm = S.phase === 'carry' ? ease(clamp(S.carryT, 0, 1)) : S.phase === 'fall' ? 1 : 0
  if (cm > 0) {
    const sway = Math.sin(time * 1.8 + u * 3) * 0.02 * (S.phase === 'carry' ? 1 : 0.4)
    _c1.copy(S.cpos)
      .addScaledVector(S.cright, (u - 0.5) * 0.62)
      .addScaledVector(S.cup, (0.5 - (s > 0 ? v : 1 - v)) * 0.55 - Math.pow(Math.abs(u - 0.5) * 2, 2) * 0.03)
      .addScaledVector(S.cn, Math.cos((u - 0.5) * Math.PI) * 0.03 + sway * (0.4 + (s > 0 ? 1 - v : v)))
    if (S.phase === 'fall') _c1.add(S.fall)
    _c2.copy(S.cn).negate().addScaledVector(S.cup, -0.35)
    out.P.lerp(_c1, cm)
    out.down.lerp(_c2, cm).normalize()
    out.a = out.a * (1 - cm) + 1.0 * cm
  }
  return out
}

// ------------------------------------------------------------------ component
function radialTexture() {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}
const STEAM = 56

export default function Towel() {
  const meshRef = useRef(), steamRef = useRef(), finger = useRef()
  const { camera, raycaster } = useThree()
  const sessionKey = useStore((s) => s.sessionKey)
  const started = useStore((s) => s.started)
  const towelPrep = useStore((s) => s.towelPrep)

  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1, NXT, NYT)
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NXT + 1) * (NYT + 1) * 3), 3))
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 5)
    return g
  }, [])
  const mat = useMemo(() => {
    const n = makeTerryNormal(256, 1)
    return new THREE.MeshPhysicalMaterial({
      color: '#eadfd4', roughness: 0.58, metalness: 0, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color('#fff1e6'),
      clearcoat: 0.22, clearcoatRoughness: 0.55, // damp: a faint wet sheen
      normalMap: n || null, normalScale: new THREE.Vector2(0.75, 0.75), side: THREE.DoubleSide,
    })
  }, [])
  const steamGeo = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STEAM * 3), 3)); return g }, [])
  const steamMat = useMemo(() => new THREE.PointsMaterial({ size: 0.16, map: radialTexture(), transparent: true, opacity: 0.2, depthWrite: false, color: '#fff6ee', sizeAttenuation: true }), [])
  const seeds = useMemo(() => Array.from({ length: STEAM }, () => ({ a: Math.random(), b: Math.random(), t: Math.random() * 3, sp: 0.04 + Math.random() * 0.05, sw: Math.random() * 6 })), [])
  const skinTone = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d8a38a', roughness: 0.6 }), [])
  useEffect(() => () => { geo.dispose(); mat.normalMap?.dispose(); mat.dispose(); steamGeo.dispose(); steamMat.map?.dispose(); steamMat.dispose(); skinTone.dispose() }, [geo, mat, steamGeo, steamMat, skinTone])

  // a new session (or the first Begin) starts with the towel on, unless the player switched the preparation off
  useEffect(() => {
    const S = sim.towel
    if (!sessionKey || !started) return
    if (S.sessionKey === sessionKey) return
    resetTowel()
    S.sessionKey = sessionKey
    if (towelPrep && sim.head && placeTowel()) { useStore.setState({ towelOn: true, towelDone: false }); S.warm = 0 }
    else useStore.setState({ towelOn: false, towelDone: true })
  }, [sessionKey, started, towelPrep])
  // leaving to the menu or changing the face drops the towel (it is put on again for the next session)
  useEffect(() => { if (!started && sim.towel.phase !== 'none') { const k = sim.towel.sessionKey; resetTowel(); sim.towel.sessionKey = null; void k } }, [started])

  useFrame((state, delta) => {
    const S = sim.towel, M = meshRef.current, Pt = steamRef.current, F = finger.current
    if (!M) return
    const dt = Math.min(delta, sim.maxDt)
    const time = state.clock.elapsedTime
    const active = S.phase !== 'none'
    M.visible = active

    // warmth / moisture of the skin
    const U = sim.skinMaterial?.userData?.uniforms
    if (U) {
      if (S.phase === 'covering' || S.phase === 'peeling') S.warm = Math.min(0.6, S.warm + dt * 0.12)
      else if (S.done) S.warm = Math.max(0, S.warm - dt / 45)
      U.uWarmth.value = S.warm
    }

    // keyboard / button fallback: lift the towel automatically
    if (S.auto && (S.phase === 'covering' || S.phase === 'peeling')) {
      S.phase = 'peeling'; if (!S.dirLocked) { S.dir = 1; S.dirLocked = true }
      S.peel = Math.min(1, S.peel + dt / 1.7)
      S.dirty = true
      if (S.peel >= 0.995) { beginTowelCarry(); S.cpos.set(0, 0.1, 0.9); S.autoDrop = 1.0 }
    }

    if (S.phase === 'applied') S.phase = 'covering'
    if (S.phase === 'covering') {
      const before = S.peel
      S.peel += (0 - S.peel) * Math.min(1, dt * 7)
      if (S.peel < 0.004) S.peel = 0
      if (before !== S.peel) S.dirty = true
    }
    if (S.phase === 'carry' || S.phase === 'fall') {
      camera.updateMatrixWorld()
      if (S.phase === 'carry') {
        S.carryT = Math.min(1, S.carryT + dt / 0.6)
        _a.set(0, 0.1, 0.5); _b.copy(camera.position).sub(_a); const dist = _b.length(); _b.normalize()
        raycaster.setFromCamera(sim.input.ndc, camera)
        _plane.setFromNormalAndCoplanarPoint(_b, _o.copy(_a).addScaledVector(_b, 0.16 * dist / 3))
        const tgt = raycaster.ray.intersectPlane(_plane, _c1)
        if (tgt && sim.input.inside && !S.auto) { if (S.carryT <= dt / 0.6 + 1e-6) S.cpos.copy(tgt); else S.cpos.lerp(tgt, 1 - Math.exp(-dt * 8)) }
        else if (S.auto) S.cpos.lerp(_o.copy(_a).addScaledVector(_b, 0.5 * dist / 3).add(_p.set(0.3, 0.1, 0)), 1 - Math.exp(-dt * 3))
        S.cright.setFromMatrixColumn(camera.matrixWorld, 0); S.cup.setFromMatrixColumn(camera.matrixWorld, 1); S.cn.copy(_b).negate()
        if (S.autoDrop) { S.autoDrop -= dt; if (S.autoDrop <= 0) { S.autoDrop = 0; S.auto = false; beginTowelFall() } }
      } else {
        S.fallT += dt; S.fallVel.y -= 1.6 * dt; S.fall.addScaledVector(S.fallVel, dt)
        if (S.fallT > 1.3) { const done = S.done, key = S.sessionKey; resetTowel(); S.done = done; S.sessionKey = key; S.warm = 1; S.steamT = 3.5 }
      }
      S.dirty = true
    }
    if (S.phase === 'peeling') S.dirty = true

    // mesh (rebuilt only when something moved)
    if (active && S.dirty) {
      const pos = geo.attributes.position
      for (let j = 0; j <= NYT; j++) for (let i = 0; i <= NXT; i++) {
        const o = surf(i / NXT, j / NYT, time)
        pos.setXYZ(j * (NXT + 1) + i, o.P.x, o.P.y, o.P.z)
      }
      pos.needsUpdate = true
      geo.computeVertexNormals(); geo.computeBoundingSphere()
      S.dirty = S.phase === 'peeling' || S.phase === 'carry' || S.phase === 'fall'
    }
    mat.opacity = 1
    mat.transparent = S.phase === 'fall'
    if (S.phase === 'fall') mat.opacity = Math.max(0, 1 - S.fallT / 1.2)

    // steam: gentle wisps off the damp cloth, a few more while it is lifted, then fading out over the face
    const steamOn = S.phase === 'covering' || S.phase === 'peeling' || S.phase === 'carry' || S.steamT > 0
    if (S.steamT > 0 && S.phase === 'none') S.steamT -= dt
    Pt.visible = steamOn
    if (steamOn) {
      const pa = steamGeo.attributes.position
      const strength = S.phase === 'none' ? clamp(S.steamT / 3.5, 0, 1) : 1
      for (let k = 0; k < STEAM; k++) {
        const sd = seeds[k]
        sd.t += dt * sd.sp * 3.2
        if (sd.t > 1) { sd.t = 0; sd.a = Math.random(); sd.b = Math.random() }
        const u = 0.1 + sd.a * 0.8, v = 0.12 + sd.b * 0.75
        sampleRest(u, v, _p, _tn)
        const rise = sd.t * 0.38
        pa.setXYZ(k, _p.x + Math.sin(sd.sw + sd.t * 5) * 0.03 * sd.t, _p.y + rise * 0.45, _p.z + 0.04 + rise)
      }
      pa.needsUpdate = true
      steamMat.opacity = 0.2 * strength
    }

    // fingertip on the cloth so the player sees where they are pressing
    F.visible = (S.phase === 'covering') && sim.input.inside && !!sim.hit
    if (F.visible) {
      F.position.copy(sim.hit.point).addScaledVector(sim.hit.normal, 0.04)
      F.quaternion.setFromUnitVectors(_d.set(0, 1, 0), sim.hit.normal)
    }
  }, 0)

  return (
    <group name="towel" userData={{ hideInShot: true }}>
      <mesh ref={meshRef} geometry={geo} material={mat} visible={false} castShadow receiveShadow raycast={() => null} frustumCulled={false} renderOrder={2} />
      <points ref={steamRef} geometry={steamGeo} material={steamMat} visible={false} frustumCulled={false} renderOrder={5} raycast={() => null} />
      <mesh ref={finger} material={skinTone} visible={false} castShadow raycast={() => null}>
        <capsuleGeometry args={[0.011, 0.07, 6, 12]} />
      </mesh>
    </group>
  )
}
