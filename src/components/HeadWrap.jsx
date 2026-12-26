import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { buildHeadWrap } from '../lib/headWrap.js'
import { makeWeaveNormal } from '../lib/fabric.js'

const noHit = () => null

// The clean white spa head wrap: stays on for the whole session (during the warm-towel stage and while playing).
// The cloth is trimmed exactly at its lower edge in the shader (aD = height above the edge), so the edge line is smooth
// instead of following the mesh triangles.
export default function HeadWrap({ head, character }) {
  const geo = useMemo(() => buildHeadWrap(head), [head, character])
  const mat = useMemo(() => {
    const normalMap = makeWeaveNormal(256, 9)
    const m = new THREE.MeshPhysicalMaterial({
      color: '#f7f5f1', roughness: 0.86, metalness: 0,
      sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffffff'),
      normalMap: normalMap || null, normalScale: new THREE.Vector2(0.78, 0.78),
      side: THREE.DoubleSide,
    })
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aD;\nvarying float vD;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = aD;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vD;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vD < 0.0) discard;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.16 * exp(-abs(vD - 0.034) * 170.0) - 0.09 * exp(-vD * 140.0);')
    }
    m.customProgramCacheKey = () => 'head-wrap-v1'
    return m
  }, [])
  useEffect(() => () => geo.dispose(), [geo])
  useEffect(() => () => { mat.normalMap?.dispose(); mat.dispose() }, [mat])
  return <mesh name="headwrap" geometry={geo} material={mat} castShadow receiveShadow raycast={noHit} frustumCulled={false} />
}
