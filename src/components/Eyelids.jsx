import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { buildLidMargin, buildLashes, buildLidTint, buildCreaseShade, buildLipTint, buildBrowShade } from '../lib/eyelids.js'

const noHit = () => null

// Eyelashes along the lid margin + a soft rose shade over each upper eyelid, so the closed eyes read as real eyelids.
export default function Eyelids({ head, character }) {
  const geo = useMemo(() => ({
    margin: buildLidMargin(head, character), lashes: buildLashes(head, character), tint: buildLidTint(head, character), crease: buildCreaseShade(head, character),
    lips: buildLipTint(head, character), brow: buildBrowShade(head, character),
  }), [head, character])
  useEffect(() => () => { for (const g of Object.values(geo)) g.dispose() }, [geo])
  const lashColor = useMemo(() => new THREE.Color(character === 'male' ? '#1a1310' : '#15100e'), [character])
  return (
    <group name="eyelids">
      <mesh geometry={geo.tint} raycast={noHit} renderOrder={1}>
        <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={0.75} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      <mesh geometry={geo.crease} raycast={noHit} renderOrder={1}>
        <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={0.9} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      <mesh geometry={geo.brow} raycast={noHit} renderOrder={1}>
        <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={0.9} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      <mesh geometry={geo.lips} raycast={noHit} renderOrder={1}>
        <meshPhysicalMaterial vertexColors transparent depthWrite={false} roughness={0.35} clearcoat={0.7} clearcoatRoughness={0.25} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      <mesh geometry={geo.margin} raycast={noHit} renderOrder={2}>
        <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={0.8} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      <mesh geometry={geo.lashes} raycast={noHit} frustumCulled={false}>
        <meshStandardMaterial color={lashColor} vertexColors roughness={0.5} />
      </mesh>
    </group>
  )
}
