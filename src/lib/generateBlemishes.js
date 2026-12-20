import * as THREE from 'three'
import { mulberry32 } from './rng.js'
import { BLEMISH_TYPES } from './blemishTypes.js'
import { regionsFor, exclusionsFor, inEllipse, LAYOUT, REGION_LIST } from '../data/regions.js'
import { surfaceAt } from './surface.js'

const Z = new THREE.Vector3(0, 0, 1)
const PLACE_ORDER = ['inflamed', 'pustule', 'pimple', 'whitehead', 'bigpore', 'blackhead', 'filament']

// Scatter every blemish on the real head surface (ray-projected), each with its own state.
export function generateBlemishes(head, character) {
  const rng = mulberry32(character === 'male' ? 90210 : 31337)
  const regions = regionsFor(character)
  const excl = exclusionsFor()
  const list = []

  for (const region of REGION_LIST) {
    const e = regions[region]
    const wanted = LAYOUT[region]
    for (const type of PLACE_ORDER) {
      const n = wanted[type] || 0
      const T = BLEMISH_TYPES[type]
      for (let k = 0; k < n; k++) {
        for (let attempt = 0; attempt < 120; attempt++) {
          const a = rng() * Math.PI * 2, rr = Math.sqrt(rng())
          const x = e.c[0] + Math.cos(a) * rr * e.r[0]
          const y = e.c[1] + Math.sin(a) * rr * e.r[1]
          if (excl.some((z) => inEllipse(x, y, z))) continue
          const s = surfaceAt(head, x, y)
          if (!s || s.normal.z < 0.4) continue
          const r = T.r[0] + rng() * (T.r[1] - T.r[0])
          let ok = true
          for (const o of list) {
            if (o.pos.distanceTo(s.point) < (o.r + r) * 1.7 + 0.01) { ok = false; break }
          }
          if (!ok) continue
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
    if (T.halo) skin.mark(b.face, b.uv, b.r * 2.6, 0, T.halo, 110, 0.12, b)
  }
}
