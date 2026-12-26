import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sim } from '../sim.js'
import { useStore } from '../store.js'
import { BLEMISH_TYPES } from '../lib/blemishTypes.js'
import { COMPLEXIONS } from '../data/regions.js'

const dummy = new THREE.Object3D()
const colA = new THREE.Color()
const noHit = () => null
const Z = new THREE.Vector3(0, 0, 1)
const _q = new THREE.Quaternion()

const OPEN_DOME = new THREE.Color('#8a2e2a')
const SKIN = new THREE.Color()

// Every blemish is one instance in a shared layer. Each frame the instance matrices are rebuilt from the
// per-blemish state (open / extracting / removed), so no blemish ever affects another.
export default function SkinImperfections() {
  const sessionKey = useStore((s) => s.sessionKey)
  if (!sessionKey) return null
  return <Layers key={sessionKey} />
}

const hd0 = (T, b) => (T.head ? (b.opened ? T.head.openColor : T.head.color) : T.color)

function Layers() {
  const list = sim.blemishes
  const n = list.length
  const dome = useRef(), head = useRef(), plug = useRef(), ring = useRef()
  const complexion = useStore((s) => s.complexion)
  // skin-coloured whiteheads follow the chosen skin tone
  useMemo(() => { for (const b of list) b.colorDirty = true }, [complexion, list])

  const geos = useMemo(() => {
    const d = new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)
    d.rotateX(Math.PI / 2) // apex along +Z (the surface normal after the quaternion is applied)
    return { dome: d, ball: new THREE.SphereGeometry(1, 10, 7), ring: new THREE.TorusGeometry(1, 0.07, 6, 40) }
  }, [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, sim.maxDt)
    const t = state.clock.elapsedTime
    const D = dome.current, H = head.current, P = plug.current
    if (!D) return
    // Head slots are stable. Draw only live plugs, packed at the front.
    let heads = 0, plugs = 0
    let any = false, colorsChanged = false
    for (let i = 0; i < n; i++) {
      const b = list[i]
      const T = BLEMISH_TYPES[b.type]
      const slot = T.head?.scale ? heads++ : -1
      if (b.removed) b.removeT += dt
      // Only rebuild an instance when something about it changed (most of the ~330 blemishes sit still).
      const sig = b.swell + b.flatten * 3 + b.plugLen * 7 + (b.opened ? 0.5 : 0) + (b.removed ? 1 + Math.min(b.removeT, 0.3) * 11 : 0) + b.progress * 0.37
      const moved = b._sig !== sig
      if (moved || b.colorDirty) {
        b._sig = sig
        any = true
        const fade = b.removed ? Math.max(0, 1 - b.removeT / 0.28) : 1

        // dome (the lesion body); ax / ay make every one a slightly different oval
        const width = b.type === 'blackhead' || b.type === 'filament' ? 0.76
          : b.type === 'bigpore' || T.cream || T.decor ? 0.78 : 1
        const rr = width * b.r * (1 + b.swell * 0.14)
        const h = T.domeH * b.r * (1 + b.swell * 0.35) * (1 - b.flatten * 0.75)
        const sink = 0.22 * b.r
        dummy.position.copy(b.pos).addScaledVector(b.normal, -sink)
        dummy.quaternion.copy(b.quat)
        dummy.scale.set(rr * (b.ax || 1) * fade, rr * (b.ay || 1) * fade, (h + sink) * fade + 1e-6)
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
        if (slot >= 0) H.setMatrixAt(slot, dummy.matrix)

      }
      // plug being drawn out of the pore
      if (b.plugLen > 0.0004 && !b.removed) {
        const m = T.material
        const th = m.thick * (1.0 - 0.18 * Math.min(1, b.plugLen / m.len))
        dummy.position.copy(b.pos).addScaledVector(b.plugDir, b.plugLen * 0.5 - 0.1 * b.r)
        _q.setFromUnitVectors(Z, b.plugDir)
        dummy.quaternion.copy(_q)
        dummy.scale.set(th, th, b.plugLen * 0.5)
        dummy.updateMatrix()
        P.setMatrixAt(plugs, dummy.matrix)
        P.setColorAt(plugs++, colA.set(m.color))
      }

      if (b.colorDirty) {
        colA.set(T.color)
        if (b.type === 'blackhead') colA.lerp(SKIN.set(COMPLEXIONS[complexion].color), 0.035 + 0.09 * Math.abs(Math.sin(b.pos.y * 430)))
        if (T.cream && b.skinMix) { SKIN.set(COMPLEXIONS[useStore.getState().complexion].color); colA.lerp(SKIN, b.skinMix * 0.8) } // some whiteheads are barely paler than the skin
        if (b.opened) colA.lerp(OPEN_DOME, 0.35)
        colA.multiplyScalar(b.shade || 1)
        D.setColorAt(i, colA)
        colA.set(hd0(T, b))
        if (slot >= 0) H.setColorAt(slot, colA)

        b.colorDirty = false
        colorsChanged = true
      }
    }
    H.count = heads
    P.count = plugs
    if (plugs) {
      P.instanceMatrix.needsUpdate = true
      P.instanceColor.needsUpdate = true
    }
    if (colorsChanged) {
      if (D.instanceColor) D.instanceColor.needsUpdate = true
      if (H.instanceColor) H.instanceColor.needsUpdate = true

    }
    if (any) {
      D.instanceMatrix.needsUpdate = true
      H.instanceMatrix.needsUpdate = true
    }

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
