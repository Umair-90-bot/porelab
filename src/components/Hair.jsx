import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useStore } from '../store.js'
import { buildHair, HAIR_COLORS, defaultHairStyle } from '../lib/hair.js'

const noHit = () => null
// phones / tablets draw fewer strands; the scalp "cap" underneath keeps the coverage
const QUALITY = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 0.55 : 1

export function hairColorOf(key) { return (HAIR_COLORS[key] || HAIR_COLORS.brown).color }

// Hair for the current face: a thin scalp shell + thousands of tapered strands that were simulated
// against the real head mesh (they drape over the ears and shoulders and never enter the skin).
export default function Hair({ head, character }) {
  const styleChoice = useStore((s) => s.hairStyle)
  const colorKey = useStore((s) => s.hairColor)
  const style = styleChoice === 'auto' ? defaultHairStyle(character) : styleChoice

  const built = useMemo(() => (style === 'none' ? null : buildHair(head, character, style, QUALITY)), [head, character, style])
  useEffect(() => () => { if (built) { built.cap.dispose(); built.strands.dispose() } }, [built])

  const mats = useMemo(() => {
    const base = new THREE.Color(hairColorOf(colorKey))
    const sheen = base.clone().lerp(new THREE.Color('#ffffff'), 0.55)
    return {
      cap: new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(0.8), roughness: 0.7 }),
      strands: new THREE.MeshPhysicalMaterial({ color: base, vertexColors: true, roughness: 0.4, sheen: 0.8, sheenRoughness: 0.45, sheenColor: sheen }),
    }
  }, [colorKey])
  useEffect(() => () => { mats.cap.dispose(); mats.strands.dispose() }, [mats])

  if (!built) return null
  return (
    <group name="hair">
      <mesh geometry={built.cap} material={mats.cap} raycast={noHit} castShadow receiveShadow />
      <mesh geometry={built.strands} material={mats.strands} raycast={noHit} frustumCulled={false} />
    </group>
  )
}
