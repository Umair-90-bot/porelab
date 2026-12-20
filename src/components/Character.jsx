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
import { resetStrip } from './PeelStrip.jsx'

useGLTF.preload('/models/male.glb')
useGLTF.preload('/models/female.glb')

const Y = new THREE.Vector3(0, 1, 0)

export default function Character() {
  const character = useStore((s) => s.character)
  const complexion = useStore((s) => s.complexion)
  const sessionNonce = useStore((s) => s.sessionNonce)
  const gltf = useGLTF(`/models/${character}.glb`)
  const headRef = useRef()
  const [headReady, setHeadReady] = useState(null)

  const source = useMemo(() => {
    let m = null
    gltf.scene.traverse((o) => { if (!m && o.isMesh) m = o })
    return m
  }, [gltf])

  const microNormal = useMemo(() => createMicroNormal(512), [])
  const skin = useMemo(() => new SkinState(1024), [])

  const geometry = useMemo(() => {
    const g = source.geometry
    if (!g.boundsTree) g.computeBoundsTree()
    return g
  }, [source])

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
    const list = generateBlemishes(head, character)
    paintInherent(skin, list)
    sim.blemishes = list
    sim.target = null
    sim.tool.grab = null
    const total = {}, remaining = {}
    for (const b of list) {
      total[b.type] = (total[b.type] || 0) + 1
      remaining[b.region] = (remaining[b.region] || 0) + 1
    }
    useStore.getState().initStats(`${character}-${sessionNonce}`, total, remaining)
    setHeadReady(head)
  }, [source, material, geometry, skin, character, sessionNonce])

  useEffect(() => () => { sim.head = null }, [])

  return (
    <group>
      <mesh ref={headRef} geometry={geometry} material={material} receiveShadow name="head" />
      {headReady && <Brows key={character} head={headReady} character={character} />}
    </group>
  )
}

// Eyebrows as instanced hair strokes, projected onto the actual face surface.
function Brows({ head, character }) {
  const ref = useRef()
  const perSide = 150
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
    const thick = character === 'male' ? 0.0105 : 0.0075
    let i = 0
    for (const side of [-1, 1]) {
      for (let k = 0; k < perSide; k++) {
        const t = Math.pow(rng(), 0.9)
        const x = side * (0.085 + t * 0.27)
        const yc = 0.292 + 0.09 * t * (1 - t)
        const w = thick * (1 - 0.55 * t)
        const y = yc + (rng() - 0.5) * 2 * w
        const s = surfaceAt(head, x, y)
        if (!s) continue
        // hair direction: inner -> outer along the brow, slightly lifted
        const tan = new THREE.Vector3(side * 0.27, 0.09 * (1 - 2 * t), 0).normalize()
        tan.addScaledVector(s.normal, -tan.dot(s.normal)).normalize()
        const dir = tan.addScaledVector(s.normal, 0.18).normalize()
        const len = 0.014 + rng() * 0.01
        dummy.position.copy(s.point).addScaledVector(s.normal, -0.001)
        dummy.quaternion.setFromUnitVectors(Y, dir)
        dummy.scale.set(0.0011 + rng() * 0.0005, len, 0.0011)
        dummy.updateMatrix()
        mesh.setMatrixAt(i++, dummy.matrix)
      }
    }
    mesh.count = i
    mesh.instanceMatrix.needsUpdate = true
  }, [head, character])

  return (
    <instancedMesh ref={ref} args={[geo, undefined, perSide * 2]} frustumCulled={false} raycast={() => null}>
      <meshStandardMaterial color={character === 'male' ? '#2a1c15' : '#33241b'} roughness={0.55} />
    </instancedMesh>
  )
}

export { REGION_LIST }
