import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { sim } from '../sim.js'
import { useStore } from '../store.js'
import { hitInfo } from '../lib/surface.js'
import { STRAND_COLORS } from '../lib/blemishTypes.js'

// ---------------------------------------------------------------------------------------------
// Peel strip (pore strip).
//   none      nothing on the face
//   applied   conformed to the skin, press-and-hold makes it stick
//   peeling   one edge is lifted and curls over; pores under the front pop out one by one
//   carry     the strip hangs from the fingers facing the camera, golden filaments on its underside
//   fall      let go: it drops and fades
// All geometry is rebuilt each frame on the CPU (33 x 11 vertices), so it always sits on the real skin.
// ---------------------------------------------------------------------------------------------

export const STRIP_W = 0.17
export const STRIP_H = 0.085
const NX = 40, NY = 12
const MAXS = 340
const STRIP_TYPES = new Set(['blackhead', 'filament', 'bigpore'])

const _p = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3()
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3()
const _T = new THREE.Vector3(), _hp = new THREE.Vector3(), _hn = new THREE.Vector3()
const _q = new THREE.Quaternion(), _qm = new THREE.Matrix4()
const Z = new THREE.Vector3(0, 0, 1)
const _up = new THREE.Vector3(0, 1, 0)
const _plane = new THREE.Plane()
const dummy = new THREE.Object3D()
const colr = new THREE.Color()
const caster = new THREE.Raycaster()
caster.firstHitOnly = true
const tmpHit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), uv: new THREE.Vector2(), face: 0, distance: 0 }
const clamp = THREE.MathUtils.clamp
const ease = (x) => x * x * (3 - 2 * x)

const makeStrip = () => ({
  phase: 'none',
  center: new THREE.Vector3(), normal: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0),
  rest: new Float32Array((NX + 1) * (NY + 1) * 3), restN: new Float32Array((NX + 1) * (NY + 1) * 3),
  items: [], strands: [],
  press: 0, peel: 0, p0: 0, dir: 1, dirLocked: false, gx: 0, gy: 0, gdown: false,
  carryT: 0, fallT: 0, born: 0,
  cpos: new THREE.Vector3(), cright: new THREE.Vector3(1, 0, 0), cup: new THREE.Vector3(0, 1, 0), cn: new THREE.Vector3(0, 0, -1),
  fall: new THREE.Vector3(), fallVel: new THREE.Vector3(),
  peelPrev: 0, peelVel: 0, hintAt: 0,
})

if (!sim.strip) sim.strip = makeStrip()

export function resetStrip() {
  const keep = sim.strip
  const fresh = makeStrip()
  // keep the same object identity so every module holding it stays valid
  for (const k of Object.keys(fresh)) keep[k] = fresh[k]
}

// Strip-local coordinates (-0.5..0.5 on each axis) of a world point.
export function stripLocal(point, out = _a) {
  const S = sim.strip
  out.copy(point).sub(S.center)
  return out.set(out.dot(S.right) / STRIP_W, out.dot(S.up) / STRIP_H, out.dot(S.normal))
}

// Lay the strip on the skin under the cursor and find the pores it will grip.
export function placeStrip(hit, camera) {
  const S = sim.strip
  const fresh = makeStrip()
  Object.assign(S, fresh)
  camera.updateMatrixWorld()
  S.normal.copy(hit.normal)
  _c.setFromMatrixColumn(camera.matrixWorld, 0)
  S.right.copy(_c).addScaledVector(S.normal, -_c.dot(S.normal)).normalize()
  S.up.crossVectors(S.normal, S.right).normalize()
  S.center.copy(hit.point)

  // conform every grid vertex to the real head surface
  for (let j = 0; j <= NY; j++) {
    for (let i = 0; i <= NX; i++) {
      const k = (j * (NX + 1) + i) * 3
      const lx = (i / NX - 0.5) * STRIP_W, ly = (j / NY - 0.5) * STRIP_H
      _p.copy(S.center).addScaledVector(S.right, lx).addScaledVector(S.up, ly)
      _o.copy(_p).addScaledVector(S.normal, 0.06)
      caster.set(_o, _d.copy(S.normal).negate())
      caster.far = 0.14
      const h = caster.intersectObject(sim.head, false)[0]
      if (h) {
        hitInfo(sim.head, h, tmpHit)
        S.rest[k] = tmpHit.point.x + tmpHit.normal.x * 0.0014
        S.rest[k + 1] = tmpHit.point.y + tmpHit.normal.y * 0.0014
        S.rest[k + 2] = tmpHit.point.z + tmpHit.normal.z * 0.0014
        S.restN[k] = tmpHit.normal.x; S.restN[k + 1] = tmpHit.normal.y; S.restN[k + 2] = tmpHit.normal.z
      } else {
        S.rest[k] = _p.x; S.rest[k + 1] = _p.y; S.rest[k + 2] = _p.z
        S.restN[k] = S.normal.x; S.restN[k + 1] = S.normal.y; S.restN[k + 2] = S.normal.z
      }
    }
  }

  // pores under the strip
  for (const b of sim.blemishes) {
    if (b.removed || !STRIP_TYPES.has(b.type)) continue
    _a.copy(b.pos).sub(S.center)
    const lx = _a.dot(S.right) / STRIP_W, ly = _a.dot(S.up) / STRIP_H
    if (Math.abs(lx) < 0.5 - 0.015 && Math.abs(ly) < 0.5 - 0.03 && Math.abs(_a.dot(S.normal)) < 0.05) {
      S.items.push({ b, u: lx + 0.5, v: ly + 0.5, rank: Math.random(), popped: false })
    }
  }
  S.phase = 'applied'
  return S
}

// Golden filaments that stay stuck to the strip's underside after a pore pops.
export function addStrands(it, size = 1) {
  const S = sim.strip
  const n = 4 + Math.floor(Math.random() * 4)
  for (let k = 0; k < n; k++) {
    if (S.strands.length >= MAXS) S.strands.shift()
    S.strands.push({
      u: it.u + (Math.random() - 0.5) * 0.012, v: it.v + (Math.random() - 0.5) * 0.03,
      jx: (Math.random() - 0.5) * 1.2, jy: (Math.random() - 0.5) * 1.2,
      len: (0.026 + Math.random() * 0.05) * size, ph: Math.random() * 6.28,
      th: 0.0011 + Math.random() * 0.0011, c: Math.floor(Math.random() * STRAND_COLORS.length),
      born: performance.now() / 1000,
    })
  }
}

export function beginCarry() {
  const S = sim.strip
  S.phase = 'carry'; S.carryT = 0; S.peel = 1
}
export function beginFall() {
  const S = sim.strip
  S.phase = 'fall'; S.fallT = 0; S.fall.set(0, 0, 0); S.fallVel.set((Math.random() - 0.5) * 0.03, 0.02, 0)
}

// ------------------------------------------------------------ surface evaluation

function sampleRest(u, v, P, N) {
  const S = sim.strip
  const fi = clamp(u, 0, 1) * NX, fj = clamp(v, 0, 1) * NY
  const i0 = Math.min(NX - 1, Math.floor(fi)), j0 = Math.min(NY - 1, Math.floor(fj))
  const ti = fi - i0, tj = fj - j0
  const idx = (j, i) => (j * (NX + 1) + i) * 3
  const k00 = idx(j0, i0), k10 = idx(j0, i0 + 1), k01 = idx(j0 + 1, i0), k11 = idx(j0 + 1, i0 + 1)
  for (let c = 0; c < 3; c++) {
    const a = S.rest[k00 + c] * (1 - ti) + S.rest[k10 + c] * ti
    const b = S.rest[k01 + c] * (1 - ti) + S.rest[k11 + c] * ti
    P.setComponent(c, a * (1 - tj) + b * tj)
    const na = S.restN[k00 + c] * (1 - ti) + S.restN[k10 + c] * ti
    const nb = S.restN[k01 + c] * (1 - ti) + S.restN[k11 + c] * ti
    N.setComponent(c, na * (1 - tj) + nb * tj)
  }
  N.normalize()
}

const out = { P: new THREE.Vector3(), down: new THREE.Vector3(), x: new THREE.Vector3(), a: 0, T: new THREE.Vector3() }
const _P0 = new THREE.Vector3(), _N0 = new THREE.Vector3(), _carryP = new THREE.Vector3(), _carryD = new THREE.Vector3(), _carryX = new THREE.Vector3()

// Position, underside direction and "peel angle" of the strip at (u, v) in 0..1.
export function surf(u, v, time) {
  const S = sim.strip
  const s = S.dir
  const us = s > 0 ? u : 1 - u
  const f = S.peel * 1.06
  sampleRest(u, v, _P0, _N0)
  out.P.copy(_P0)
  out.down.copy(_N0).negate()
  out.T.copy(S.right).multiplyScalar(s)
  out.x.copy(out.T)
  out.a = 0

  if (us < f) {
    const dx = (us - f) * STRIP_W
    const hu = s > 0 ? clamp(f, 0, 1) : 1 - clamp(f, 0, 1)
    sampleRest(hu, v, _hp, _hn)
    _T.copy(S.right).multiplyScalar(s).addScaledVector(_hn, -S.right.dot(_hn) * s).normalize()
    const a0 = 0.22 + S.peel * 1.1
    const a = Math.min(2.5, a0 * (1 + (f - us) * 0.95))
    const ca = Math.cos(a), sa = Math.sin(a)
    out.P.copy(_hp).addScaledVector(_T, dx * ca).addScaledVector(_hn, -dx * sa)
    // gentle flutter so the lifted part feels light
    out.P.addScaledVector(_hn, Math.sin(time * 5 + u * 9) * 0.0012 * Math.min(1, S.peel * 4))
    out.down.copy(_hn).multiplyScalar(ca).addScaledVector(_T, sa).negate()
    out.x.copy(_T).multiplyScalar(ca).addScaledVector(_hn, -sa)
    out.T.copy(_T)
    out.a = a
  } else {
    const k = Math.max(0, 1 - (us - f) / 0.07)
    if (S.peel > 0.002) out.P.addScaledVector(_N0, 0.004 * k * k)
  }

  const cm = S.phase === 'carry' ? ease(clamp(S.carryT, 0, 1)) : S.phase === 'fall' ? 1 : 0
  if (cm > 0) {
    const sway = Math.sin(time * 2.1) * 0.012 * (S.phase === 'carry' ? 1 : 0.4)
    const bend = Math.cos((u - 0.5) * Math.PI) * 0.007
    _carryP.copy(S.cpos)
      .addScaledVector(S.cright, (u - 0.5) * STRIP_W * s * 1.0)
      .addScaledVector(S.cup, (v - 0.5) * STRIP_H + (0.5 - u) * s * 0.004)
      .addScaledVector(S.cn, bend + sway * (1 - Math.abs(u - 0.5)))
    if (S.phase === 'fall') _carryP.add(S.fall)
    _carryD.copy(S.cn).negate().addScaledVector(S.cup, -0.22 * (0.5 + (1 - v)))
    _carryX.copy(S.cright).multiplyScalar(s)
    out.P.lerp(_carryP, cm)
    out.down.lerp(_carryD, cm).normalize()
    out.x.lerp(_carryX, cm).normalize()
    out.a = out.a * (1 - cm) + 1.0 * cm
  }
  return out
}

function roundedRectAlpha() {
  if (typeof document === 'undefined') return null // server / test environments
  const c = document.createElement('canvas')
  c.width = 256; c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 128)
  g.fillStyle = '#fff'
  const r = 30
  g.beginPath()
  g.moveTo(r, 4); g.lineTo(256 - r, 4); g.quadraticCurveTo(252, 4, 252, r)
  g.lineTo(252, 128 - r); g.quadraticCurveTo(252, 124, 256 - r, 124)
  g.lineTo(r, 124); g.quadraticCurveTo(4, 124, 4, 128 - r)
  g.lineTo(4, r); g.quadraticCurveTo(4, 4, r, 4)
  g.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  return t
}

export function useStripMaterial() {
  return useMemo(() => {
    const alpha = roundedRectAlpha()
    const m = new THREE.MeshPhysicalMaterial({
      color: '#fbfaf6', transparent: true, opacity: 0.9, roughness: 0.55, metalness: 0,
      clearcoat: 0.25, clearcoatRoughness: 0.5, side: THREE.DoubleSide, depthWrite: false, alphaMap: alpha,
    })
    return m
  }, [])
}

export default function PeelStrip() {
  const meshRef = useRef(), strandRef = useRef(), fingerA = useRef(), fingerB = useRef()
  const { camera, raycaster } = useThree()
  const mat = useStripMaterial()

  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1, NX, NY)
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NX + 1) * (NY + 1) * 3), 3))
    return g
  }, [])
  const strandGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.5, 1, 1, 5, 1)
    g.rotateX(Math.PI / 2)
    g.translate(0, 0, 0.5)
    return g
  }, [])
  const skinMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d8a38a', roughness: 0.6 }), [])
  const strandMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: '#ffffff', roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3, emissive: '#3b2a0a', emissiveIntensity: 0.35,
  }), [])
  const colored = useRef(false)

  useFrame((state, delta) => {
    const S = sim.strip
    const M = meshRef.current, SM = strandRef.current
    if (!M || !SM) return
    const dt = Math.min(delta, sim.maxDt)
    const time = state.clock.elapsedTime
    if (!colored.current) {
      for (let i = 0; i < MAXS; i++) SM.setColorAt(i, colr.set('#e6c46c'))
      colored.current = true
    }

    if (S.phase === 'none') {
      M.visible = false
      SM.count = 0
      fingerA.current.visible = fingerB.current.visible = false
      return
    }
    M.visible = true

    // ---- phase timers / cursor following
    const s = S.dir
    if (S.phase === 'applied') {
      // let go before the end: the strip settles back down
      S.peel += (0 - S.peel) * Math.min(1, dt * 7)
      if (S.peel < 0.004) S.peel = 0
    }
    if (S.phase === 'carry' || S.phase === 'fall') {
      camera.updateMatrixWorld()
      if (S.phase === 'carry') {
        S.carryT = Math.min(1, S.carryT + dt / 0.6)
        // the strip hangs from the cursor, underside toward the camera
        _a.set(0, 0.12, 0.5)
        _b.copy(camera.position).sub(_a)
        const dist = _b.length()
        _b.normalize()
        raycaster.setFromCamera(sim.input.ndc, camera)
        _plane.setFromNormalAndCoplanarPoint(_b, _o.copy(_a).addScaledVector(_b, 0.12 * dist / 3))
        const tgt = raycaster.ray.intersectPlane(_plane, _c)
        if (tgt && sim.input.inside) {
          if (S.carryT <= dt / 0.6 + 1e-6) S.cpos.copy(_c)
          else S.cpos.lerp(_c, 1 - Math.exp(-dt * 9))
        }
        S.cright.setFromMatrixColumn(camera.matrixWorld, 0)
        S.cup.setFromMatrixColumn(camera.matrixWorld, 1)
        S.cn.copy(_b).negate() // "top" faces away from the camera, so the underside (and its filaments) face us
      } else {
        S.fallT += dt
        S.fallVel.y -= 1.5 * dt
        S.fall.addScaledVector(S.fallVel, dt)
        if (S.fallT > 1.15) { resetStripKeepStats(); return }
      }
    }

    // ---- mesh
    const pos = geo.attributes.position
    for (let iy = 0; iy <= NY; iy++) {
      for (let ix = 0; ix <= NX; ix++) {
        const o = surf(ix / NX, 1 - iy / NY, time)
        pos.setXYZ(iy * (NX + 1) + ix, o.P.x, o.P.y, o.P.z)
      }
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    mat.opacity = S.phase === 'fall' ? 0.9 * Math.max(0, 1 - S.fallT / 1.1) : 0.9

    // ---- filaments on the underside
    const n = S.strands.length
    const now = performance.now() / 1000
    SM.count = n
    for (let i = 0; i < n; i++) {
      const st = S.strands[i]
      const o = surf(st.u, st.v, time)
      const age = Math.min(1, (now - st.born) / 0.5)
      const grow = age < 1 ? 1 - Math.pow(1 - age, 3) * Math.cos(age * 7) : 1 // springy overshoot
      const det = clamp(o.a / 0.4, 0, 1)
      const fade = S.phase === 'fall' ? Math.max(0, 1 - S.fallT / 1.1) : 1
      const L = st.len * grow * det * fade
      _d.copy(o.down)
        .addScaledVector(o.T, st.jx * 0.34).addScaledVector(S.up, st.jy * 0.34)
      _d.y -= 0.28 * Math.min(1, st.len / 0.05)
      _d.x += Math.sin(time * 2.4 + st.ph) * 0.07
      _d.z += Math.cos(time * 2.0 + st.ph) * 0.07
      _d.normalize()
      dummy.position.copy(o.P).addScaledVector(o.down, 0.0008)
      _q.setFromUnitVectors(Z, _d)
      dummy.quaternion.copy(_q)
      const th = st.th * (0.6 + 0.4 * det) * fade
      dummy.scale.set(th, th, Math.max(1e-5, L))
      dummy.updateMatrix()
      SM.setMatrixAt(i, dummy.matrix)
      if (st.cDirty !== false) { SM.setColorAt(i, colr.set(STRAND_COLORS[st.c])); st.cDirty = false }
    }
    SM.instanceMatrix.needsUpdate = true
    if (SM.instanceColor) SM.instanceColor.needsUpdate = true

    // ---- fingers pinching the lifted edge
    const fa = fingerA.current, fb = fingerB.current
    const showFingers = S.phase === 'peeling' || S.phase === 'carry' || (S.phase === 'applied' && S.peel > 0.01)
    fa.visible = fb.visible = showFingers && S.phase !== 'fall'
    if (showFingers) {
      const eu = s > 0 ? 0.0 : 1.0
      const o = surf(eu, 0.5, time)
      _a.copy(o.x).negate() // outward, away from the strip
      _a.addScaledVector(o.down, -0.45).normalize()
      for (const [f, side] of [[fa, 1], [fb, -1]]) {
        f.position.copy(o.P).addScaledVector(o.down, -side * 0.0065).addScaledVector(_a, 0.028)
        f.quaternion.setFromUnitVectors(_up, _a)
      }
    }
  }, 0)

  // after a strip has been used, clear it but keep nothing else alive
  function resetStripKeepStats() {
    useStore.getState().recordStrip()
    resetStrip()
  }

  return (
    <group userData={{ hideInShot: true }}>
      <mesh ref={meshRef} geometry={geo} material={mat} frustumCulled={false} renderOrder={3} raycast={() => null} />
      <instancedMesh ref={strandRef} args={[strandGeo, strandMat, MAXS]} frustumCulled={false} raycast={() => null} castShadow />
      <mesh ref={fingerA} material={skinMat} raycast={() => null} visible={false} castShadow>
        <capsuleGeometry args={[0.0085, 0.05, 6, 12]} />
      </mesh>
      <mesh ref={fingerB} material={skinMat} raycast={() => null} visible={false} castShadow>
        <capsuleGeometry args={[0.0085, 0.05, 6, 12]} />
      </mesh>
    </group>
  )
}

