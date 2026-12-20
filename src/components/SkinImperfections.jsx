import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sim } from '../sim.js'
import { useStore } from '../store.js'
import { BLEMISH_TYPES } from '../lib/blemishTypes.js'

const dummy = new THREE.Object3D()
const colA = new THREE.Color()
const noHit = () => null
const Z = new THREE.Vector3(0, 0, 1)
const _q = new THREE.Quaternion()

const OPEN_DOME = new THREE.Color('#8a2e2a')

// Every blemish is one instance in a shared layer. Each frame the instance matrices are rebuilt from the
// per-blemish state (open / extracting / removed), so no blemish ever affects another.
export default function SkinImperfections() {
  const sessionKey = useStore((s) => s.sessionKey)
  if (!sessionKey) return null
  return <Layers key={sessionKey} />
}

function Layers() {
  const list = sim.blemishes
  const n = list.length
  const dome = useRef(), head = useRef(), plug = useRef(), ring = useRef()

  const geos = useMemo(() => {
    const d = new THREE.SphereGeometry(1, 22, 11, 0, Math.PI * 2, 0, Math.PI / 2)
    d.rotateX(Math.PI / 2) // apex along +Z (the surface normal after the quaternion is applied)
    return { dome: d, ball: new THREE.SphereGeometry(1, 14, 10), ring: new THREE.TorusGeometry(1, 0.07, 6, 40) }
  }, [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, sim.maxDt)
    const t = state.clock.elapsedTime
    const D = dome.current, H = head.current, P = plug.current
    if (!D) return
    for (let i = 0; i < n; i++) {
      const b = list[i]
      const T = BLEMISH_TYPES[b.type]
      if (b.removed) b.removeT += dt
      const fade = b.removed ? Math.max(0, 1 - b.removeT / 0.28) : 1

      // dome (the lesion body)
      const rr = b.r * (1 + b.swell * 0.14)
      const h = T.domeH * b.r * (1 + b.swell * 0.35) * (1 - b.flatten * 0.75)
      const sink = 0.22 * b.r
      dummy.position.copy(b.pos).addScaledVector(b.normal, -sink)
      dummy.quaternion.copy(b.quat)
      dummy.scale.set(rr * fade, rr * fade, (h + sink) * fade + 1e-6)
      dummy.updateMatrix()
      D.setMatrixAt(i, dummy.matrix)

      // head layer: pus head / puncture
      const hd = T.head
      const hs = hd ? (b.opened ? hd.openScale : hd.scale) : 0
      if (hs > 0 && fade > 0) {
        const hh = h * 0.88
        dummy.position.copy(b.pos).addScaledVector(b.normal, hh)
        dummy.quaternion.copy(b.quat)
        dummy.scale.set(b.r * hs * fade, b.r * hs * fade, b.r * hs * 0.55 * fade)
      } else dummy.scale.setScalar(0)
      dummy.updateMatrix()
      H.setMatrixAt(i, dummy.matrix)

      // plug being drawn out of the pore
      if (b.plugLen > 0.0004 && !b.removed) {
        const m = T.material
        const th = m.thick * (1.0 - 0.18 * Math.min(1, b.plugLen / m.len))
        dummy.position.copy(b.pos).addScaledVector(b.plugDir, b.plugLen * 0.5 - 0.1 * b.r)
        _q.setFromUnitVectors(Z, b.plugDir)
        dummy.quaternion.copy(_q)
        dummy.scale.set(th, th, b.plugLen * 0.5)
      } else dummy.scale.setScalar(0)
      dummy.updateMatrix()
      P.setMatrixAt(i, dummy.matrix)

      if (b.colorDirty) {
        colA.set(T.color)
        if (b.opened) colA.lerp(OPEN_DOME, 0.35)
        D.setColorAt(i, colA)
        colA.set(hd ? (b.opened ? hd.openColor : hd.color) : T.color)
        H.setColorAt(i, colA)
        colA.set(T.material.color)
        P.setColorAt(i, colA)
        b.colorDirty = false
        if (D.instanceColor) D.instanceColor.needsUpdate = true
        if (H.instanceColor) H.instanceColor.needsUpdate = true
        if (P.instanceColor) P.instanceColor.needsUpdate = true
      }
    }
    D.instanceMatrix.needsUpdate = true
    H.instanceMatrix.needsUpdate = true
    P.instanceMatrix.needsUpdate = true

    // target reticle
    const R = ring.current
    const tg = sim.target
    if (R) {
      if (tg && !tg.removed && sim.input.inside && sim.reticle) {
        R.visible = true
        R.position.copy(tg.pos).addScaledVector(tg.normal, 0.004)
        R.quaternion.copy(tg.quat)
        const s = (tg.r * 1.55 + 0.007) * (1 + 0.05 * Math.sin(t * 7))
        R.scale.set(s, s, s)
        R.material.color.set(sim.reticle === 'ok' ? '#7cf0c8' : sim.reticle === 'closed' ? '#ffc266' : '#ff7a7a')
      } else R.visible = false
    }
  }, -1)

  return (
    <group>
      <instancedMesh ref={dome} args={[geos.dome, undefined, n]} frustumCulled={false} raycast={noHit} castShadow>
        <meshPhysicalMaterial roughness={0.55} clearcoat={0.25} clearcoatRoughness={0.4} />
      </instancedMesh>
      <instancedMesh ref={head} args={[geos.ball, undefined, n]} frustumCulled={false} raycast={noHit}>
        <meshPhysicalMaterial roughness={0.4} clearcoat={0.5} clearcoatRoughness={0.25} />
      </instancedMesh>
      <instancedMesh ref={plug} args={[geos.ball, undefined, n]} frustumCulled={false} raycast={noHit} castShadow>
        <meshPhysicalMaterial roughness={0.35} clearcoat={0.6} clearcoatRoughness={0.3} />
      </instancedMesh>
      <mesh ref={ring} geometry={geos.ring} visible={false} raycast={noHit} userData={{ hideInShot: true }}>
        <meshBasicMaterial color="#7cf0c8" transparent opacity={0.85} depthWrite={false} />
      </mesh>
    </group>
  )
}
