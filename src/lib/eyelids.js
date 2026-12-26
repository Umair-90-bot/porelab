import * as THREE from 'three'
import { EYES } from '../data/eyes.js'
import { surfaceAt } from './surface.js'
import { makeCollider, simulate, buildStrandGeometry } from './strands.js'
import { mulberry32 } from './rng.js'

// Eyelashes: thin tapered strands rooted on the measured lid margin, lying down over the lower lid and cheek
// (these eyes are closed). Built once per model by the same path simulation the hair uses, so they never poke into skin.
function lashLine(character) {
  const E = EYES[character]
  const curve = (ax) => { // linear interpolation of the measured lash line
    const xs = E.lash.x, ys = E.lash.y
    if (ax <= xs[0]) return ys[0]
    for (let i = 1; i < xs.length; i++) if (ax <= xs[i]) return ys[i - 1] + ((ax - xs[i - 1]) / (xs[i] - xs[i - 1])) * (ys[i] - ys[i - 1])
    return ys[ys.length - 1]
  }
  const x0 = E.lash.x[0], x1 = E.lash.x[E.lash.x.length - 1]
  return { curve, x0, x1 }
}

// Tapered contact shadow where the two lids meet, projected onto the measured groove.
export function buildLidMargin(head, character) {
  const { curve, x0, x1 } = lashLine(character)
  return buildDecal(head, {
    cx: (x0 + x1) / 2, cy: 0, rx: (x1 - x0) / 2, ry: 0.006,
    color: [0.075, 0.027, 0.019], alpha: 0.76, power: 0.65,
    nx: 48, ny: 6, contour: curve, lift: 0.0015,
  })
}

export function buildLashes(head, character) {
  const { curve, x0, x1 } = lashLine(character)
  const rng = mulberry32(character === 'male' ? 77 : 177)
  const collider = makeCollider(head)
  const perEye = character === 'male' ? 46 : 66
  const paths = []
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < perEye; i++) {
      const t = (i + rng() * 0.8) / perEye // 0 inner corner … 1 outer corner
      const ax = x0 + t * (x1 - x0)
      const s = surfaceAt(head, sgn * ax, curve(ax))
      if (!s) continue
      const outward = sgn * (0.15 + 0.7 * t) // lashes fan outwards toward the outer corner
      const dir0 = new THREE.Vector3(outward * 0.5, -1, 0).addScaledVector(s.normal, 0.45).normalize()
      dir0.x += (rng() - 0.5) * 0.32
      const base = character === 'male' ? 0.024 : 0.034
      const length = (base + (character === 'male' ? 0.012 : 0.02) * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5)) * (0.85 + rng() * 0.3)
      paths.push(simulate(collider, s.point, s.normal, {
        dir0, length: length * (0.48 + 0.36 * Math.sin(t * Math.PI)), segments: 4, gravity: new THREE.Vector3(0, -0.35, 0), stiff: 0.2, clear: 0.0016, wave: 0.0,
      }, rng))
    }
  }
  // short, fine lower lashes just below the lid margin (they point down and a little outwards)
  const lowerCount = Math.round(perEye * 0.5)
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < lowerCount; i++) {
      const t = 0.12 + ((i + rng() * 0.8) / lowerCount) * 0.8
      const ax = x0 + t * (x1 - x0)
      const s = surfaceAt(head, sgn * ax, curve(ax) - 0.005)
      if (!s) continue
      const dir0 = new THREE.Vector3(sgn * (0.1 + 0.5 * t) * 0.4, -1, 0).addScaledVector(s.normal, 0.3).normalize()
      paths.push(simulate(collider, s.point, s.normal, {
        dir0, length: (character === 'male' ? 0.011 : 0.014) * (0.8 + rng() * 0.5), segments: 3, gravity: new THREE.Vector3(0, -0.2, 0), stiff: 0.2, clear: 0.0014, wave: 0,
      }, rng))
    }
  }
  return buildStrandGeometry(paths, { rootR: 0.00078, tipR: 0.0002, shade: () => 0.9 + rng() * 0.2 })
}

// A soft vertex-alpha patch lying on the skin: an ellipse whose opacity fades smoothly to nothing at the edge.
//   color [r,g,b] (linear-ish 0..1), alpha = peak opacity, power = how quickly it fades, mirror = also put it on the other side of the face
export function buildDecal(head, { cx, cy, rx, ry, color, alpha, power = 1.3, mirror = true, lift = 0.0011, nx = 22, ny = 12, contour = null }) {
  const sides = mirror ? [-1, 1] : [1]
  const P = [], C = [], I = []
  for (const sgn of sides) {
    const off = P.length / 3
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx) * 2 - 1, v = (j / ny) * 2 - 1
        const rho = Math.hypot(u, v)
        const x = (mirror ? sgn * cx : cx) + u * rx, y = (contour ? contour(Math.abs(x)) : cy) + v * ry
        const s = surfaceAt(head, x, y)
        const p = s ? s.point.clone().addScaledVector(s.normal, lift) : new THREE.Vector3(x, y, 0)
        P.push(p.x, p.y, p.z)
        C.push(color[0], color[1], color[2], rho >= 1 ? 0 : Math.pow(1 - rho * rho, power) * alpha)
      }
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = off + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1
      I.push(a, b, c, b, d, c)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4))
  g.setIndex(I)
  g.computeVertexNormals()
  return g
}

// Soft rose shading over each upper eyelid.
export function buildLidTint(head, character) {
  const E = EYES[character].lid
  return buildDecal(head, { ...E, color: [0.69, 0.43, 0.41], alpha: 0.45 })
}

// The fold above the lid: a soft brown crescent along the crease, so the lid reads as a rounded fold of skin.
export function buildCreaseShade(head, character) {
  const E = EYES[character].lid
  return buildDecal(head, { cx: E.cx, cy: E.cy + E.ry * 1.15, rx: E.rx * 1.05, ry: E.ry * 0.6, color: [0.36, 0.22, 0.2], alpha: 0.31, power: 1.0 })
}

// Natural lip colour (kept inside the lips, soft at the edges); drawn with a glossy material.
export function buildLipTint(head, character) {
  const female = character === 'female'
  return buildDecal(head, { cx: 0, cy: -0.192, rx: 0.1, ry: 0.07, color: female ? [0.74, 0.34, 0.36] : [0.62, 0.38, 0.37], alpha: female ? 0.55 : 0.35, power: 0.7, mirror: false, nx: 34, ny: 16, lift: 0.0013 })
}

// A little shadow under the brows gives them body.
export function buildBrowShade(head, character) {
  return buildDecal(head, { cx: 0.2, cy: character === 'male' ? 0.318 : 0.31, rx: 0.14, ry: 0.024, color: [0.3, 0.2, 0.17], alpha: 0.15, power: 0.9 })
}
