import * as THREE from 'three'
import { makeCollider, simulate, buildStrandGeometry } from './strands.js'
import { mulberry32 } from './rng.js'

// Scalp = every head vertex above a hairline that dips at the temples and runs down to the nape.
// angle from straight ahead (0) → hairline height
const HAIRLINE = [[0, 0.79], [0.45, 0.77], [0.8, 0.68], [1.1, 0.52], [1.45, 0.36], [1.75, 0.32], [2.4, 0.14], [3.14, -0.05]]
function hairlineY(theta) {
  const a = Math.abs(theta)
  for (let i = 1; i < HAIRLINE.length; i++) {
    if (a <= HAIRLINE[i][0]) {
      const [a0, y0] = HAIRLINE[i - 1], [a1, y1] = HAIRLINE[i]
      return y0 + ((a - a0) / (a1 - a0)) * (y1 - y0)
    }
  }
  return HAIRLINE[HAIRLINE.length - 1][1]
}
export const inScalp = (x, y, z) => y > hairlineY(Math.atan2(x, z)) && y > -0.08

export const HAIR_STYLES = {
  short: { label: 'Short', segments: 4, count: 7500, lift: 0.55, gravity: 0.12, capOffset: 0.0045, rootR: 0.0026, tipR: 0.0006 },
  long: { label: 'Long', segments: 9, count: 8000, lift: 0.3, gravity: 0.55, capOffset: 0.007, rootR: 0.0029, tipR: 0.0007 },
}
export const HAIR_COLORS = {
  black: { label: 'Black', color: '#1b1613' },
  brown: { label: 'Brown', color: '#4a2f1d' },
  auburn: { label: 'Auburn', color: '#7a3a22' },
  blonde: { label: 'Blonde', color: '#c8a45f' },
  grey: { label: 'Grey', color: '#9b9a98' },
}
export const defaultHairStyle = (character) => (character === 'male' ? 'short' : 'long')

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// quality 0..1 scales the strand count (phones)
export function buildHair(head, character, style, quality = 1) {
  const S = HAIR_STYLES[style]
  if (!S) return null
  const g = head.geometry
  const pos = g.attributes.position, nor = g.attributes.normal, idx = g.index
  const rng = mulberry32(character === 'male' ? 1234 : 4321)

  // --- scalp triangles
  const tris = []
  const area = []
  let total = 0
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let f = 0; f < idx.count / 3; f++) {
    const ia = idx.getX(f * 3), ib = idx.getX(f * 3 + 1), ic = idx.getX(f * 3 + 2)
    if (!inScalp(pos.getX(ia), pos.getY(ia), pos.getZ(ia)) || !inScalp(pos.getX(ib), pos.getY(ib), pos.getZ(ib)) || !inScalp(pos.getX(ic), pos.getY(ic), pos.getZ(ic))) continue
    a.fromBufferAttribute(pos, ia); b.fromBufferAttribute(pos, ib); c.fromBufferAttribute(pos, ic)
    const ar = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() * 0.5
    tris.push([ia, ib, ic]); total += ar; area.push(total)
  }

  // --- cap: the scalp surface pushed out a little, so skin never shows between strands
  const capPos = [], capNor = [], capIdx = []
  const remap = new Map()
  const vid = (i) => {
    if (!remap.has(i)) {
      remap.set(i, capPos.length / 3)
      const n = new THREE.Vector3().fromBufferAttribute(nor, i)
      capPos.push(pos.getX(i) + n.x * S.capOffset, pos.getY(i) + n.y * S.capOffset, pos.getZ(i) + n.z * S.capOffset)
      capNor.push(n.x, n.y, n.z)
    }
    return remap.get(i)
  }
  for (const t of tris) capIdx.push(vid(t[0]), vid(t[1]), vid(t[2]))
  const cap = new THREE.BufferGeometry()
  cap.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3))
  cap.setAttribute('normal', new THREE.Float32BufferAttribute(capNor, 3))
  cap.setIndex(capIdx)

  // --- strands
  const collider = makeCollider(head)
  const N = Math.round(S.count * quality)
  const paths = []
  const pick = () => {
    const r = rng() * total
    let lo = 0, hi = area.length - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (area[m] < r) lo = m + 1; else hi = m }
    return tris[lo]
  }
  const rootP = new THREE.Vector3(), rootN = new THREE.Vector3(), tmp = new THREE.Vector3()
  for (let s = 0; s < N; s++) {
    const [ia, ib, ic] = pick()
    let u = rng(), v = rng()
    if (u + v > 1) { u = 1 - u; v = 1 - v }
    const w = 1 - u - v
    a.fromBufferAttribute(pos, ia); b.fromBufferAttribute(pos, ib); c.fromBufferAttribute(pos, ic)
    rootP.set(0, 0, 0).addScaledVector(a, w).addScaledVector(b, u).addScaledVector(c, v)
    rootN.set(0, 0, 0)
      .addScaledVector(tmp.fromBufferAttribute(nor, ia), w).addScaledVector(tmp.fromBufferAttribute(nor, ib), u).addScaledVector(tmp.fromBufferAttribute(nor, ic), v).normalize()

    const sx = rootP.x >= 0 ? 1 : -1
    const front = rootP.z > 0.15
    // flow direction over the scalp
    const flow = new THREE.Vector3()
    if (style === 'short') {
      if (front) flow.set(sx * 0.15, 0.55, -0.6) // combed up and back off the forehead
      else flow.set(0, -1, -0.1)
    } else if (front) flow.set(sx * 0.9, -0.3, -0.7) // centre parting: swept to the sides, behind the ears
    else flow.set(0, -1, -0.15)
    const t = flow.addScaledVector(rootN, -flow.dot(rootN)).normalize()
    const dir0 = new THREE.Vector3().copy(rootN).multiplyScalar(S.lift).addScaledVector(t, 1 - S.lift)
    const jit = style === 'long' ? 0.2 : 0.35
    dir0.x += (rng() - 0.5) * jit; dir0.y += (rng() - 0.5) * jit; dir0.z += (rng() - 0.5) * jit

    let length
    if (style === 'short') length = (0.022 + 0.062 * smooth(0.35, 0.85, rootP.y)) * (0.8 + rng() * 0.4)
    else length = (0.44 + rng() * 0.2) * (front ? 0.8 : 1)
    paths.push(simulate(collider, rootP, rootN, {
      dir0, length, segments: S.segments, gravity: new THREE.Vector3(0, -S.gravity, style === 'long' ? -0.08 : 0),
      stiff: style === 'short' ? 0.8 : 0.35, clear: 0.0022, wave: style === 'long' ? 0.015 : 0.012,
    }, rng))
  }
  const shadeRng = mulberry32(99)
  const strands = buildStrandGeometry(paths, { rootR: S.rootR, tipR: S.tipR, shade: () => 0.8 + shadeRng() * 0.4 })
  return { cap, strands, paths }
}
