import * as THREE from 'three'
import { mulberry32 } from './rng.js'
import { BLEMISH_TYPES } from './blemishTypes.js'
import { wrapEdgeY } from './faceShape.js'
import { regionsFor, exclusionsFor, inEllipse, LAYOUT, REGION_LIST, DENSITY } from '../data/regions.js'
import { surfaceAt } from './surface.js'

const Z = new THREE.Vector3(0, 0, 1)
const PLACE_ORDER = ['inflamed', 'pustule', 'mole', 'pimple', 'whitehead', 'bigpore', 'blackhead', 'filament']
const CLUSTERED = new Set(['blackhead', 'filament', 'bigpore', 'whitehead']) // pores gather in patches; moles and pimples are scattered

// Scatter every blemish on the real head surface (ray-projected), each with its own state.
export function generateBlemishes(head, character, density = 'normal') {
  const rng = mulberry32(character === 'male' ? 90210 : 31337)
  const regions = regionsFor(character)
  const excl = exclusionsFor()
  const mult = (DENSITY[density] || DENSITY.normal).mult
  const list = []
  // A straight Z projection can see under the nose where a perspective camera cannot.
  const view = new THREE.Vector3(0, 0.17, 3.4)
  const sight = new THREE.Raycaster()
  sight.firstHitOnly = true
  const direction = new THREE.Vector3()
  const SPACING = 1.12 // centre distance as a multiple of the two radii: nearly touching, like real pores

  for (const region of REGION_LIST) {
    const e = regions[region]
    const wanted = LAYOUT[region]

    // a few patch centres per region; clustered types gather around them
    const patches = []
    const nPatches = region === 'nose' ? 3 : 4
    for (let k = 0; k < nPatches; k++) {
      const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * 0.8
      patches.push([e.c[0] + Math.cos(a) * rr * e.r[0], e.c[1] + Math.sin(a) * rr * e.r[1]])
    }
    const spread = Math.min(e.r[0], e.r[1]) * 0.62
    const gauss = () => (rng() + rng() + rng() - 1.5) * 1.6 // roughly N(0,1)

    for (const type of PLACE_ORDER) {
      const T = BLEMISH_TYPES[type]
      const base = wanted[type] || 0
      const n = type === 'mole' ? base : Math.round(base * mult)
      for (let k = 0; k < n; k++) {
        for (let attempt = 0; attempt < 220; attempt++) {
          let x, y
          if (CLUSTERED.has(type) && rng() < 0.78) {
            const c = patches[Math.floor(rng() * patches.length)]
            x = c[0] + gauss() * spread
            y = c[1] + gauss() * spread * (e.r[1] / e.r[0] + 0.35)
            if (!inEllipse(x, y, e, 0.004)) continue
          } else {
            const a = rng() * Math.PI * 2, rr = Math.sqrt(rng())
            x = e.c[0] + Math.cos(a) * rr * e.r[0]
            y = e.c[1] + Math.sin(a) * rr * e.r[1]
          }
          if (excl.some((z) => inEllipse(x, y, z))) continue
          const s = surfaceAt(head, x, y)
          if (!s || s.normal.z < 0.4) continue
          if (s.point.y > wrapEdgeY(s.point.x, s.point.z) - 0.03) continue // keep clear of the head wrap's rolled edge
          const r = T.r[0] + rng() * (T.r[1] - T.r[0])
          let ok = true
          for (const o of list) {
            if (o.pos.distanceTo(s.point) < (o.r + r) * SPACING + 0.0015) { ok = false; break }
          }
          if (!ok) continue
          sight.set(view, direction.subVectors(s.point, view).normalize())
          const front = sight.intersectObject(head, false)[0]
          if (!front || front.point.distanceToSquared(s.point) > 1e-8) continue
          const q = new THREE.Quaternion().setFromUnitVectors(Z, s.normal)
          q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, rng() * Math.PI * 2))
          list.push({
            id: list.length, type, region,
            pos: s.point.clone(), normal: s.normal.clone(), uv: s.uv.clone(), face: s.face,
            r, quat: q,
            opened: false, removed: false, removeT: 0,
            progress: 0, flatten: 0, swell: 0,
            plugLen: 0, plugDir: s.normal.clone(),
            colorDirty: true, // head layer colour needs (re)writing
            // individual look: stretched / rounded shape, shade, and (whiteheads) how skin-coloured they are
            ax: 0.82 + rng() * 0.46, ay: 0.82 + rng() * 0.46,
            shade: 0.82 + rng() * 0.36,
            skinMix: type === 'whitehead' ? rng() * 0.75 : 0,
          })
          break
        }
      }
    }
  }
  return list
}

// Redness halo around inflamed lesions; fades only after the lesion is removed.
export function paintInherent(skin, list) {
  for (const b of list) {
    const T = BLEMISH_TYPES[b.type]
    // Soft contact shading in the existing UV map anchors each plug to its opening.
    if (b.type === 'blackhead' || b.type === 'bigpore') skin.mark(b.face, b.uv, b.r * 1.65, 2, 0.32, 12, 0, b)
    if (b.type === 'whitehead') skin.mark(b.face, b.uv, b.r * 1.75, 0, 0.13, 18, 0, b)
    if (T && T.halo) skin.mark(b.face, b.uv, b.r * 2.6, 0, T.halo, 110, 0.12, b)
  }
}
