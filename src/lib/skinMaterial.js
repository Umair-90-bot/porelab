import * as THREE from 'three'
import { BASE_SKIN, COMPLEXIONS } from '../data/regions.js'

// The GLB diffuse textures are stored with swapped R/B channels (they read blue-grey). Set to false if you
// replace the textures with correctly-encoded ones.
export const TEXTURES_ARE_BGR = true

export function createSkinMaterial({ map, orm, skinTex, microNormal }) {
  microNormal.repeat.set(14, 14)
  const mat = new THREE.MeshPhysicalMaterial({
    map,
    roughnessMap: orm,
    metalnessMap: orm,
    roughness: 0.68,
    metalness: 1.0,
    normalMap: microNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    sheen: 0.55,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#ff9f8a'),
    clearcoat: 0.06,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.7,
    vertexColors: true, // baked cavity shading from faceShape.js (eye sockets, nostrils, lip line, creases)
  })
  const uniforms = {
    uSkinState: { value: skinTex },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uSwapBGR: { value: TEXTURES_ARE_BGR ? 1 : 0 },
    uWarmth: { value: 0 }, // 0..1: warm, flushed and slightly moist skin after the hot towel (set by the towel stage)
  }
  mat.userData.uniforms = uniforms
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uSkinState;
uniform vec3 uTint;
uniform float uSwapBGR;
uniform float uWarmth;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.bgr, uSwapBGR);
diffuseColor.rgb *= uTint;
vec4 skinSS = texture2D(uSkinState, vMapUv);
float ssRed = clamp(skinSS.r, 0.0, 1.0);
vec3 flushed = diffuseColor.rgb * vec3(1.35, 0.5, 0.45) + vec3(0.045, 0.0, 0.0);
diffuseColor.rgb = mix(diffuseColor.rgb, flushed, ssRed * 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.22, 0.15, 0.13), pow(skinSS.b, 0.8) * 0.92);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.5, 0.3), skinSS.g * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 0.9, 0.86), uWarmth * 0.7);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.1, skinSS.g * 0.85);
roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.75, ssRed * 0.5);
roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.55, uWarmth * 0.8);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vec3(0.6, 0.14, 0.09) * 0.07; // cheap sub-surface warmth`)
  }
  mat.customProgramCacheKey = () => 'skin-material-v2'
  return mat
}

const srgb2lin = (c) => {
  c /= 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

// Retarget the model's average skin tone to a complexion preset (multiplicative, keeps all texture detail).
export function applyComplexion(material, character, complexionKey) {
  const base = BASE_SKIN[character]
  const target = COMPLEXIONS[complexionKey].target
  const t = material.userData.uniforms.uTint.value
  t.set(
    srgb2lin(target[0]) / srgb2lin(base[0]),
    srgb2lin(target[1]) / srgb2lin(base[1]),
    srgb2lin(target[2]) / srgb2lin(base[2]),
  )
}
