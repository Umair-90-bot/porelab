import * as THREE from 'three'
import { wrapEdgeY } from './faceShape.js'
import { makeCollider } from './strands.js'

// The white spa head wrap: a thick soft-fabric shell grown from the real scalp surface.
//   • lower edge follows wrapEdgeY() (high on the forehead, low at the temples/nape), so brows, eyes and the whole
//     face stay visible; the edge is a rolled "headband" that settles into the skin (thickness → 0 at the very edge)
//   • two sets of diagonal folds + fine noise = overlapping wrapped layers
//   • a gathered knot at the back of the crown where the cloth is tucked
// The shell is always offset OUTWARD along the head normal, so it can never sink into the head.

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// small deterministic value noise
function hash(x, y, z) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295 }
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const xf = x - xi, yf = y - yi, zf = z - zi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf)
  const L = (a, b, t) => a + (b - a) * t
  return L(
    L(L(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), L(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
    L(L(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), L(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w) * 2 - 1
}

function subdivide(P, N, I) {
  const cache = new Map()
  const mid = (a, b) => {
    const k = a < b ? `${a}_${b}` : `${b}_${a}`
    let m = cache.get(k)
    if (m === undefined) {
      m = P.length / 3
      P.push((P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2)
      const nx = N[a * 3] + N[b * 3], ny = N[a * 3 + 1] + N[b * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2], l = Math.hypot(nx, ny, nz) || 1
      N.push(nx / l, ny / l, nz / l)
      cache.set(k, m)
    }
    return m
  }
  const out = []
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f], b = I[f + 1], c = I[f + 2]
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
    out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
  }
  return out
}

const KNOT = new THREE.Vector3(0, 0.79, -0.24)

export function wrapThickness(x, y, z, d) {
  const edge = smooth(-0.006, 0.002, d) // 0 right at the edge → the cloth lies on the skin
  const roll = 0.019 * Math.exp(-Math.pow((d - 0.014) / 0.013, 2)) // rolled headband
  const body = 0.011 + 0.011 * smooth(0.03, 0.22, d) // soft padding that grows toward the crown
  // wrapped strips: each strip rises gently and ends in a lap edge where the next strip overlaps it
  const p1 = 44 * (0.8 * x + 0.55 * y + 0.35 * z) + 2.0 * noise3(x * 6, y * 6, z * 6)
  const saw = p1 / (Math.PI * 2) - Math.floor(p1 / (Math.PI * 2))
  const lap = 0.0105 * smooth(0.0, 0.4, saw) * (1 - smooth(0.9, 1.0, saw))
  const p2 = 24 * (-0.7 * x + 0.6 * y + 0.4 * z) + 3.1 * noise3(x * 5 + 9, y * 5, z * 5)
  const fold = (lap + 0.0065 * (0.5 + 0.5 * Math.sin(p2))) * smooth(0.025, 0.1, d)
  const fine = 0.0018 * noise3(x * 38, y * 38, z * 38) * smooth(0.0, 0.05, d)
  // gathered knot
  const kx = x - KNOT.x, ky = y - KNOT.y, kz = z - KNOT.z
  const kd = Math.hypot(kx, ky, kz)
  const swirl = Math.atan2(kx, kz)
  const knot = (0.05 * Math.exp(-Math.pow(kd / 0.105, 2)) + 0.009 * Math.sin(16 * swirl + 38 * kd) * Math.exp(-Math.pow(kd / 0.15, 2)))
  return 0.0012 + edge * (roll + body + fold + fine) + knot * smooth(0.04, 0.12, d) // 0.0012: never sinks into the skin
}

export function buildHeadWrap(head) {
  const g = head.geometry
  const pos = g.attributes.position, nor = g.attributes.normal, idx = g.index
  const P = [], N = []
  for (let i = 0; i < pos.count; i++) { P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); N.push(nor.getX(i), nor.getY(i), nor.getZ(i)) }
  // candidate triangles: near or above the wrap edge
  let I = []
  for (let f = 0; f < idx.count; f += 3) {
    const a = idx.getX(f), b = idx.getX(f + 1), c = idx.getX(f + 2)
    const cx = (P[a * 3] + P[b * 3] + P[c * 3]) / 3, cy = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, cz = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3
    if (cy > wrapEdgeY(cx, cz) - 0.05) I.push(a, b, c)
  }
  I = subdivide(P, N, I) // one level: ~0.007 edges, fine enough for the folds, light enough for phones
  const vd = (v) => P[v * 3 + 1] - wrapEdgeY(P[v * 3], P[v * 3 + 2])
  // keep every triangle that reaches the wrapped side of the edge; the shader trims the exact edge line
  const keep = []
  for (let f = 0; f < I.length; f += 3) {
    if (Math.max(vd(I[f]), vd(I[f + 1]), vd(I[f + 2])) > -0.002) keep.push(I[f], I[f + 1], I[f + 2])
  }
  // compact vertices (and guarantee every vertex ends up outside the skin, even on the sharp ear / temple creases)
  const collider = makeCollider(head)
  const q = new THREE.Vector3(), nO = new THREE.Vector3()
  const remap = new Map(), outP = [], outUV = [], outD = []
  const ids = keep.map((v) => {
    let m = remap.get(v)
    if (m === undefined) {
      m = outP.length / 3; remap.set(v, m)
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]
      const d = y - wrapEdgeY(x, z)
      const t = wrapThickness(x, y, z, d)
      q.set(x + N[v * 3] * t, y + N[v * 3 + 1] * t, z + N[v * 3 + 2] * t)
      collider.push(q, 0.0009, nO)
      outP.push(q.x, q.y, q.z)
      outUV.push(Math.atan2(x, z) * 1.6, y * 3.2)
      outD.push(d)
    }
    return m
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUV, 2))
  geo.setAttribute('aD', new THREE.Float32BufferAttribute(outD, 1)) // height above the wrap edge: the shader cuts the cloth exactly at 0
  geo.setIndex(ids)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}
