import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sim } from '../sim.js'
import { useStore } from '../store.js'
import { BLEMISH_TYPES, STRAND_COLORS } from '../lib/blemishTypes.js'
import { makeCollider } from '../lib/strands.js'

const MAX_EJ = 160 // pieces stay on the skin until wiped, so there is room for a lot of them
const NS = 5 // filament strands drawn around each stringy piece of extracted material
const MAX_P = 420
const Z = new THREE.Vector3(0, 0, 1)
const dummy = new THREE.Object3D()
const _c = new THREE.Color()
const _v = new THREE.Vector3()
const _w = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _d = new THREE.Vector3()
const noHit = () => null
const ease = (x) => 1 - (1 - x) * (1 - x)

// Visible extracted material ("ejecta") and small particles. Each piece is independent and tied to one extraction.
export default function Effects() {
  const ejMesh = useRef(), pMesh = useRef(), stMesh = useRef()
  const ball = useMemo(() => new THREE.SphereGeometry(1, 14, 10), [])
  const small = useMemo(() => new THREE.SphereGeometry(1, 6, 5), [])
  const strand = useMemo(() => { const g = new THREE.CylinderGeometry(0.55, 1, 1, 5, 1); g.rotateX(Math.PI / 2); return g }, [])

  const S = useMemo(() => {
    const ej = Array.from({ length: MAX_EJ }, () => ({
      active: false, kind: '', t: 0, dur: 1,
      pos: new THREE.Vector3(), start: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), end: new THREE.Vector3(),
      side: new THREE.Vector3(), vel: new THREE.Vector3(), from: new THREE.Vector3(), landPoint: new THREE.Vector3(),
      len: 0.02, thick: 0.005, color: '#fff', volume: 0, colorDirty: true, age: 0, type: '',
      stringy: false,
      sp: Array.from({ length: NS }, () => ({ a: 0, a2: 0, r: 1, l: 1, ph: 0, t: 1, c: '#e6c46c' })),
    }))
    const p = {
      active: new Uint8Array(MAX_P), life: new Float32Array(MAX_P), max: new Float32Array(MAX_P),
      pos: new Float32Array(MAX_P * 3), vel: new Float32Array(MAX_P * 3), size: new Float32Array(MAX_P),
      grav: new Float32Array(MAX_P), color: new Array(MAX_P).fill('#fff'), dirty: new Uint8Array(MAX_P), head: 0,
    }
    return { ej, p }
  }, [])

  useLayoutEffect(() => {
    for (let i = 0; i < MAX_EJ; i++) ejMesh.current.setColorAt(i, _c.set('#ffffff'))
    for (let i = 0; i < MAX_P; i++) pMesh.current.setColorAt(i, _c.set('#ffffff'))
    for (let i = 0; i < MAX_EJ * NS; i++) stMesh.current.setColorAt(i, _c.set('#e6c46c'))
  }, [])

  // Dropped / timed-out material lands on the nearest skin and STAYS there (like squeezed-out material) until a cloth wipes it away.
  const surf = useMemo(() => ({ point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0 }), [])
  const colliderRef = useRef({ head: null, c: null })
  const startLanding = (e) => {
    const head = sim.head
    if (head && colliderRef.current.head !== head) colliderRef.current = { head, c: makeCollider(head) }
    const col = colliderRef.current.c
    if (col) {
      col.query(e.pos, surf)
      if (surf.dist < 0.12) {
        e.kind = 'land'; e.t = 0; e.dur = 0.24
        e.from.copy(e.pos); e.start.copy(surf.point); e.dir.copy(surf.normal)
        // lie along the skin, in a random direction
        e.side.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        e.side.addScaledVector(surf.normal, -e.side.dot(surf.normal)).normalize()
        return
      }
    }
    e.kind = 'fall'; e.t = 0; e.dur = 0.8; e.vel.set(0, 0, 0) // nothing to land on: falls away
  }

  const freeEj = () => S.ej.find((e) => !e.active) || S.ej.filter((e) => e.kind === 'rest').sort((a, b) => b.age - a.age)[0] || S.ej[0]

  useEffect(() => {
    const api = {
      clear() {
        S.ej.forEach((e) => { e.active = false })
        S.p.active.fill(0)
      },

      // Material leaving a pore. `tool` decides what happens to it.
      spawnEjecta(b, tool) {
        const T = BLEMISH_TYPES[b.type]
        const m = T.material
        if (tool === 'strip') { // the strip carries it away; only a few droplets
          api.burst(b.pos, b.normal, m.color, 3, 0.03, 0.002, 0.6)
          return
        }
        const e = freeEj()
        e.active = true; e.age = 0; e.t = 0; e.type = b.type
        e.len = Math.max(b.plugLen, m.len * 0.9) * (T.stringy && tool === 'tweezers' ? 1.5 : 1); e.thick = m.thick
        e.stringy = !!T.stringy
        for (const q of e.sp) {
          q.a = Math.random() * Math.PI * 2; q.a2 = Math.random() * Math.PI * 2
          q.r = 0.4 + Math.random() * 0.9; q.l = 0.7 + Math.random() * 0.65; q.ph = Math.random() * 6.28; q.t = 0.7 + Math.random() * 0.7
          q.c = STRAND_COLORS[Math.floor(Math.random() * STRAND_COLORS.length)]
        }
        e.color = m.color; e.colorDirty = true; e.volume = T.volume
        e.start.copy(b.pos); e.pos.copy(b.pos); e.dir.copy(b.normal); e.end.copy(b.normal)
        // random lateral direction along the surface for "squeezed out" pieces
        e.side.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        e.side.addScaledVector(b.normal, -e.side.dot(b.normal)).normalize()
        if (tool === 'vacuum') { e.kind = 'suck'; e.dur = 0.72 }
        else if (tool === 'tweezers') { e.kind = 'carry'; e.dur = 4 }
        else { e.kind = 'rest'; e.dur = 0.4 }
        // a few droplets so it reads as a wet extraction
        const n = b.type === 'inflamed' ? 14 : b.type === 'pustule' || b.type === 'pimple' ? 9 : 5
        api.burst(b.pos, b.normal, m.color, n, 0.05, 0.0028, tool === 'vacuum' ? -0.2 : 1.2)
      },

      dropCarried() {
        for (const e of S.ej) if (e.active && e.kind === 'carry') startLanding(e)
      },

      // wipe "rest" blobs lying within radius of a point; returns number removed
      // read-only: where pieces of material currently lie on the skin (used by tests and the dev tools)
      restPieces() { return S.ej.filter((e) => e.active && e.kind === 'rest').map((e) => e.pos.clone()) },
      wipeAt(point, radius) {
        let c = 0
        for (const e of S.ej) {
          if (e.active && e.kind === 'rest' && e.t >= e.dur && e.pos.distanceTo(point) < radius) {
            e.kind = 'wiped'; e.t = 0; e.dur = 0.22; e.start.copy(e.pos); c++
          }
        }
        return c
      },

      burst(pos, normal, color, count, speed, size, gravity = 1) {
        const p = S.p
        for (let k = 0; k < count; k++) {
          const i = p.head; p.head = (p.head + 1) % MAX_P
          p.active[i] = 1
          p.max[i] = p.life[i] = 0.5 + Math.random() * 0.5
          p.pos[i * 3] = pos.x; p.pos[i * 3 + 1] = pos.y; p.pos[i * 3 + 2] = pos.z
          _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.8).addScaledVector(normal, 0.9).normalize()
          const sp = speed * (0.5 + Math.random())
          p.vel[i * 3] = _v.x * sp; p.vel[i * 3 + 1] = _v.y * sp; p.vel[i * 3 + 2] = _v.z * sp
          p.size[i] = size * (0.6 + Math.random() * 0.9)
          p.grav[i] = gravity
          p.color[i] = color; p.dirty[i] = 1
        }
      },

      // dust/air streaks pulled toward the nozzle
      suctionStream(point) {
        const p = S.p
        const tip = sim.tool.tip, ax = sim.tool.axis
        for (let k = 0; k < 2; k++) {
          const i = p.head; p.head = (p.head + 1) % MAX_P
          p.active[i] = 1
          p.max[i] = p.life[i] = 0.22
          _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.09).add(point)
          p.pos[i * 3] = _v.x; p.pos[i * 3 + 1] = _v.y; p.pos[i * 3 + 2] = _v.z
          _w.copy(tip).addScaledVector(ax, 0.025).sub(_v).multiplyScalar(4.2)
          p.vel[i * 3] = _w.x; p.vel[i * 3 + 1] = _w.y; p.vel[i * 3 + 2] = _w.z
          p.size[i] = 0.0016; p.grav[i] = 0; p.color[i] = '#cfeff2'; p.dirty[i] = 1
        }
      },

      foam(point, normal) {
        const p = S.p
        for (let k = 0; k < 2; k++) {
          const i = p.head; p.head = (p.head + 1) % MAX_P
          p.active[i] = 1
          p.max[i] = p.life[i] = 0.5 + Math.random() * 0.5
          _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.07).add(point).addScaledVector(normal, 0.006)
          p.pos[i * 3] = _v.x; p.pos[i * 3 + 1] = _v.y; p.pos[i * 3 + 2] = _v.z
          p.vel[i * 3] = (Math.random() - 0.5) * 0.02 + normal.x * 0.02
          p.vel[i * 3 + 1] = (Math.random() - 0.5) * 0.02 + normal.y * 0.02 + 0.01
          p.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.02 + normal.z * 0.02
          p.size[i] = 0.003 + Math.random() * 0.004; p.grav[i] = -0.02; p.color[i] = '#ffffff'; p.dirty[i] = 1
        }
      },
    }
    sim.effects = api
    return () => { if (sim.effects === api) sim.effects = null }
  }, [S])

  useFrame((state, delta) => {
    const dt = Math.min(delta, sim.maxDt)
    const E = ejMesh.current, P = pMesh.current, St = stMesh.current
    if (!E || !St) return
    const tip = sim.tool.tip, ax = sim.tool.axis

    // Avoid submitting the entire pool when only a few pieces are on the face.
    let count = MAX_EJ
    while (count && !S.ej[count - 1].active) count--
    E.count = count
    St.count = count * NS
    for (let i = 0; i < count; i++) {
      const e = S.ej[i]
      if (!e.active) {
        dummy.scale.setScalar(0); dummy.updateMatrix(); E.setMatrixAt(i, dummy.matrix)
        for (let s = 0; s < NS; s++) St.setMatrixAt(i * NS + s, dummy.matrix)
        continue
      }
      e.t += dt; e.age += dt
      let len = e.len, th = e.thick
      let alpha = 1

      if (e.kind === 'suck') {
        const u = Math.min(1, e.t / e.dur)
        e.end.copy(tip).addScaledVector(ax, 0.02)
        const k = ease(u * u)
        e.pos.copy(e.start).lerp(e.end, k)
        e.pos.addScaledVector(e.dir, Math.sin(u * Math.PI) * 0.025)
        _v.copy(e.end).sub(e.start).addScaledVector(e.dir, 0.2).normalize()
        e.dir.lerp(_v, 0.3).normalize()
        const sh = 1 - 0.7 * u * u
        len *= sh; th *= 0.8 + 0.2 * sh
        if (u >= 1) {
          e.active = false
          useStore.getState().addToChamber(e.volume, e.color)
          sim.audio.plink()
        }
      } else if (e.kind === 'carry') {
        // held at the tweezers' tips, hanging slightly downward
        _v.copy(e.dir).multiplyScalar(0.6).add(_w.set(0, -0.4, 0)).normalize()
        e.pos.copy(tip).addScaledVector(_v, len * 0.45)
        e.end.copy(_v)
        if (e.t > e.dur) startLanding(e)
      } else if (e.kind === 'land') {
        // drop onto the skin, then settle into the same lying-down pose as squeezed-out material
        const u = ease(Math.min(1, e.t / e.dur))
        const lenRest = len * 0.75
        _w.copy(e.start).addScaledVector(e.side, lenRest * 0.45).addScaledVector(e.dir, 0.0015).addScaledVector(e.side, lenRest * 0.5) // final centre
        e.pos.lerpVectors(e.from, _w, u)
        _v.copy(e.end).lerp(e.side, u).normalize()
        e.end.copy(_v)
        len = len * (1 - 0.25 * u); th = e.thick * (1 + 0.5 * u)
        if (e.t >= e.dur) { e.kind = 'rest'; e.dur = 0.4; e.t = 0.4; e.end.copy(e.side) }
      } else if (e.kind === 'fall') {
        e.vel.y -= 1.6 * dt
        e.pos.addScaledVector(e.vel, dt)
        alpha = Math.max(0, 1 - e.t / e.dur)
        if (e.t >= e.dur) e.active = false
      } else if (e.kind === 'rest') {
        // squeezed out: rises along the normal, then folds over and lies on the skin next to the pore
        const u = Math.min(1, e.t / e.dur)
        _v.copy(e.dir).multiplyScalar(1 - u).addScaledVector(e.side, u).normalize()
        const lenNow = len * (0.5 + 0.5 * Math.min(1, u * 2.2)) * (1 - 0.25 * u)
        len = lenNow; th = e.thick * (1 + 0.5 * u)
        const base = _w.copy(e.start).addScaledVector(e.side, u * lenNow * 0.45).addScaledVector(e.dir, (1 - u) * 0.0 + 0.0015)
        e.pos.copy(base).addScaledVector(_v, lenNow * 0.5)
        e.end.copy(_v)
      } else if (e.kind === 'wiped') {
        const u = Math.min(1, e.t / e.dur)
        e.pos.lerpVectors(e.start, tip, ease(u))
        alpha = 1 - u
        if (u >= 1) e.active = false
      }

      _v.copy(e.kind === 'suck' ? e.dir : e.end)
      if (e.kind === 'fall' || e.kind === 'wiped') _v.set(0.3, 1, 0.2).normalize()
      _q.setFromUnitVectors(Z, _v)
      if (e.stringy) {
        // golden sebum threads: stretch while being pulled, wiggle while carried, curl when squeezed out
        _p1.set(0, 1, 0); if (Math.abs(_v.y) > 0.9) _p1.set(1, 0, 0)
        _p1.crossVectors(_v, _p1).normalize(); _p2.crossVectors(_v, _p1)
        const sway = e.kind === 'carry' ? 0.55 : e.kind === 'suck' ? 0.85 : 0.2
        const stretch = e.kind === 'suck' ? 1 + 0.6 * Math.sin(Math.min(1, e.t / e.dur) * Math.PI) : 1
        for (let k = 0; k < NS; k++) {
          const q = e.sp[k], j = i * NS + k
          const wob = Math.sin(e.age * (4 + q.ph) + q.ph * 5) * sway
          dummy.position.copy(e.pos)
            .addScaledVector(_p1, Math.cos(q.a) * th * 2.2 * q.r).addScaledVector(_p2, Math.sin(q.a) * th * 2.2 * q.r)
          _d.copy(_v).addScaledVector(_p1, Math.cos(q.a2) * 0.22 + wob * 0.35).addScaledVector(_p2, Math.sin(q.a2) * 0.22 + wob * 0.25)
          if (e.kind === 'carry' || e.kind === 'fall') _d.y -= 0.35 * (1 - Math.min(1, e.t * 0.8))
          _d.normalize()
          _q2.setFromUnitVectors(Z, _d)
          dummy.quaternion.copy(_q2)
          const L = len * q.l * stretch
          const w = th * 0.36 * q.t * alpha
          dummy.scale.set(w, w, Math.max(1e-5, L * alpha))
          dummy.updateMatrix()
          St.setMatrixAt(j, dummy.matrix)
          if (e.colorDirty) St.setColorAt(j, _c.set(q.c))
        }
        th *= 0.55
      } else for (let k = 0; k < NS; k++) { dummy.scale.setScalar(0); dummy.updateMatrix(); St.setMatrixAt(i * NS + k, dummy.matrix) }
      dummy.position.copy(e.pos)
      dummy.quaternion.copy(_q)
      dummy.scale.set(th * alpha, th * alpha, Math.max(1e-5, len * 0.5 * alpha))
      dummy.updateMatrix()
      E.setMatrixAt(i, dummy.matrix)
      if (e.colorDirty) { E.setColorAt(i, _c.set(e.color)); e.colorDirty = false; if (E.instanceColor) E.instanceColor.needsUpdate = true }
    }
    if (count) E.instanceMatrix.needsUpdate = true
    if (count) St.instanceMatrix.needsUpdate = true
    if (count && St.instanceColor) St.instanceColor.needsUpdate = true

    // particles
    const p = S.p
    P.count = p.active.lastIndexOf(1) + 1
    for (let i = 0; i < P.count; i++) {
      if (!p.active[i]) { dummy.scale.setScalar(0); dummy.updateMatrix(); P.setMatrixAt(i, dummy.matrix); continue }
      p.life[i] -= dt
      if (p.life[i] <= 0) { p.active[i] = 0; dummy.scale.setScalar(0); dummy.updateMatrix(); P.setMatrixAt(i, dummy.matrix); continue }
      p.vel[i * 3 + 1] -= 1.0 * p.grav[i] * dt
      p.pos[i * 3] += p.vel[i * 3] * dt; p.pos[i * 3 + 1] += p.vel[i * 3 + 1] * dt; p.pos[i * 3 + 2] += p.vel[i * 3 + 2] * dt
      const k = p.life[i] / p.max[i]
      dummy.position.set(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2])
      dummy.quaternion.identity()
      dummy.scale.setScalar(p.size[i] * Math.min(1, k * 3))
      dummy.updateMatrix()
      P.setMatrixAt(i, dummy.matrix)
      if (p.dirty[i]) { P.setColorAt(i, _c.set(p.color[i])); p.dirty[i] = 0; if (P.instanceColor) P.instanceColor.needsUpdate = true }
    }
    if (P.count) P.instanceMatrix.needsUpdate = true
  }, -1)

  return (
    <group>
      <instancedMesh ref={ejMesh} args={[ball, undefined, MAX_EJ]} frustumCulled={false} raycast={noHit} castShadow>
        <meshPhysicalMaterial roughness={0.28} clearcoat={0.8} clearcoatRoughness={0.2} />
      </instancedMesh>
      <instancedMesh ref={stMesh} args={[strand, undefined, MAX_EJ * NS]} frustumCulled={false} raycast={noHit} castShadow>
        <meshPhysicalMaterial roughness={0.32} clearcoat={0.7} clearcoatRoughness={0.25} emissive="#3b2a0a" emissiveIntensity={0.3} />
      </instancedMesh>
      <instancedMesh ref={pMesh} args={[small, undefined, MAX_P]} frustumCulled={false} raycast={noHit}>
        <meshStandardMaterial roughness={0.25} />
      </instancedMesh>
    </group>
  )
}
