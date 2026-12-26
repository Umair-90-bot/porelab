import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { useStore } from '../store.js'
import { sim } from '../sim.js'
import { createMicroNormal } from '../lib/microNormal.js'
import { SkinState } from '../lib/skinState.js'
import { createSkinMaterial, applyComplexion } from '../lib/skinMaterial.js'
import { generateBlemishes, paintInherent } from '../lib/generateBlemishes.js'
import { surfaceAt } from '../lib/surface.js'
import { mulberry32 } from '../lib/rng.js'
import { REGION_LIST } from '../data/regions.js'
import { BLEMISH_TYPES } from '../lib/blemishTypes.js'
import HeadWrap from './HeadWrap.jsx'
import { reshapeHead } from '../lib/faceShape.js'
import Eyelids from './Eyelids.jsx'
import { resetStrip } from './PeelStrip.jsx'


const Y = new THREE.Vector3(0, 1, 0)

export default function Character() {
  const character = useStore((s) => s.character)
  const complexion = useStore((s) => s.complexion)
  const sessionNonce = useStore((s) => s.sessionNonce)
  const density = useStore((s) => s.density)
  const gltf = useGLTF(`./models/${character}.glb`)
  const headRef = useRef()
  const [headReady, setHeadReady] = useState(null)

  const source = useMemo(() => {
    let m = null
    gltf.scene.traverse((o) => { if (!m && o.isMesh) m = o })
    return m
  }, [gltf])

  const microNormal = useMemo(() => createMicroNormal(512), [])
  const skin = useMemo(() => new SkinState(globalThis.matchMedia?.('(pointer: coarse)').matches ? 768 : 1024), [])

  // a private, reshaped copy of the model (shorter forehead, soft lips and cheeks, cavity shading) with its own BVH
  const geometry = useMemo(() => {
    const g = reshapeHead(source.geometry, character)
    g.computeBoundsTree()
    return g
  }, [source, character])
  useEffect(() => () => { geometry.disposeBoundsTree?.(); geometry.dispose() }, [geometry])

  const material = useMemo(() => {
    const src = source.material
    return createSkinMaterial({ map: src.map, orm: src.metalnessMap || src.roughnessMap, skinTex: skin.tex, microNormal })
  }, [source, skin, microNormal])

  useLayoutEffect(() => { applyComplexion(material, character, complexion) }, [material, character, complexion])

  // (Re)start a treatment session: new blemishes, clean skin state, fresh stats.
  useEffect(() => {
    const head = headRef.current
    if (!head) return
    head.updateMatrixWorld(true)
    sim.head = head
    sim.skin = skin
    sim.skinMaterial = material
    sim.character = character
    skin.bindGeometry(geometry)
    skin.clear()
    sim.effects?.clear()
    resetStrip()
    sim.audio.silenceLoops()
    const list = generateBlemishes(head, character, density)
    paintInherent(skin, list)
    sim.blemishes = list
    sim.target = null
    sim.tool.grab = null
    const total = {}, remaining = {}
    for (const b of list) {
      if (BLEMISH_TYPES[b.type].decor) continue // moles are not part of the score
      total[b.type] = (total[b.type] || 0) + 1
      remaining[b.region] = (remaining[b.region] || 0) + 1
    }
    const key = `${character}-${sessionNonce}`
    const state = useStore.getState()
    const active = state.active
    if (active?.character === character && active?.density === density) {
      const ids = new Set(active.removedIds)
      for (const b of list) if (ids.has(b.id)) b.removed = true
      state.initStats(key, active.stats?.total || total, active.stats?.remainingByRegion || remaining)
      useStore.setState({ active: null, stats: active.stats || state.stats, run: active.run || state.run, elapsed: active.elapsed || 0, chamber: active.chamber || state.chamber, towelDone: true, towelOn: false })
    } else state.initStats(key, total, remaining)
    setHeadReady({ mesh: head, geometry })
  }, [source, material, geometry, skin, character, sessionNonce, density])

  useEffect(() => () => { sim.head = null }, [])

  return (
    <group>
      <mesh visible={headReady?.geometry === geometry} ref={headRef} geometry={geometry} material={material} receiveShadow name="head" />
      {headReady?.geometry === geometry && <Brows key={character} head={headReady.mesh} character={character} />}
      {headReady?.geometry === geometry && <HeadWrap key={`wrap-${character}`} head={headReady.mesh} character={character} />}
      {headReady?.geometry === geometry && <Eyelids key={`eyes-${character}`} head={headReady.mesh} character={character} />}
    </group>
  )
}

// Eyebrows as instanced hair strokes, projected onto the actual face surface.
function Brows({ head, character }) {
  const ref = useRef()
  const browColor = useMemo(() => new THREE.Color(character === 'male' ? '#39261d' : '#493025'), [character])
  const perSide = 460
  const geo = useMemo(() => {
    const g = new THREE.ConeGeometry(1, 1, 5, 1)
    g.translate(0, 0.5, 0)
    return g
  }, [])

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const rng = mulberry32(character === 'male' ? 5 : 6)
    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    const thick = character === 'male' ? 0.013 : 0.0095
    let i = 0
    for (const side of [-1, 1]) {
      for (let k = 0; k < perSide; k++) {
        const t = Math.pow(rng(), 1.15) // denser toward the inner end, thinning out toward the tail
        const x = side * (0.085 + t * 0.27)
        const yc = 0.292 + 0.076 * t * (1 - t) + 0.012 * t
        const w = thick * (1 - 0.6 * Math.pow(t, 1.4))
        const y = yc + (rng() - 0.5) * 2 * w
        const s = surfaceAt(head, x, y)
        if (!s) continue
        // real brow growth: inner hairs point up and outwards, middle ones outwards, tail hairs outwards and down
        const ang = (0.95 - 1.45 * t) + (rng() - 0.5) * 0.28
        const tan = new THREE.Vector3(side * Math.cos(ang), Math.sin(ang), 0).normalize()
        tan.addScaledVector(s.normal, -tan.dot(s.normal)).normalize()
        const dir = tan.addScaledVector(s.normal, 0.16 + rng() * 0.1).normalize()
        const len = (0.011 + 0.011 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.9) + rng() * 0.006) * (0.9 + 0.1 * (1 - t))
        dummy.position.copy(s.point).addScaledVector(s.normal, -0.0012)
        dummy.quaternion.setFromUnitVectors(Y, dir)
        dummy.scale.set(0.00075 + rng() * 0.00055, len, 0.00075 + rng() * 0.00035)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        const sh = 0.75 + rng() * 0.5
        mesh.setColorAt(i, col.setRGB(sh, sh * 0.97, sh * 0.94))
        i++
      }
    }
    mesh.count = i
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [head, character])

  return (
    <instancedMesh ref={ref} args={[geo, undefined, perSide * 2]} frustumCulled={false} raycast={() => null}>
      <meshStandardMaterial color={browColor} roughness={0.5} />
    </instancedMesh>
  )
}
