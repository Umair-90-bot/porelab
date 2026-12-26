import * as THREE from 'three'

// ---------------------------------------------------------------------------------------------
// Face proportions + soft cavity shading, applied ONCE to a private copy of the loaded head geometry
// (the cached GLB is never modified). Everything after this – blemish placement, the BVH, hair-free head wrap,
// towel, eyelids – works on the reshaped surface, so it all stays consistent.
//
//  1. Shorter forehead: everything above the brow ridge is compressed vertically by ~12 %, with a smooth
//     transition so the brows, eyes and eyelids (all below y = 0.30) are untouched.
//  2. Youthful volume: soft lips and slightly fuller cheeks (small displacements along the surface normal).
//  3. Cavity shading ("baked ambient occlusion"): darkens eye sockets, nostrils, the lip line and skin creases,
//     stored as vertex colours that the skin shader multiplies in.
// ---------------------------------------------------------------------------------------------

export const FOREHEAD = { a: 0.30, b: 0.42, c: 0.14 }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// y after the forehead compression (monotonic: derivative stays > 0.8)
export function mapY(y) {
  const { a, b, c } = FOREHEAD
  return y <= a ? y : a + (y - a) * (1 - c * smooth(a, b, y))
}

// Where the head wrap's lower edge runs (reshaped coordinates): high at the centre of the forehead,
// dropping at the temples and above the ears, low at the back. theta = angle from straight ahead.
// (it rises over the ears so the ears and their tops stay free, then drops behind them)
const WRAP_EDGE = [[0, 0.585], [0.4, 0.575], [0.7, 0.535], [1.0, 0.49], [1.3, 0.47], [1.75, 0.45], [2.1, 0.33], [2.5, 0.17], [2.9, 0.07], [3.1416, 0.05]]
export function wrapEdgeY(x, z) {
  const a = Math.abs(Math.atan2(x, z))
  for (let i = 1; i < WRAP_EDGE.length; i++) {
    if (a <= WRAP_EDGE[i][0]) {
      const [a0, y0] = WRAP_EDGE[i - 1], [a1, y1] = WRAP_EDGE[i]
      return y0 + ((a - a0) / (a1 - a0)) * (y1 - y0)
    }
  }
  return WRAP_EDGE[WRAP_EDGE.length - 1][1]
}

const LIPS = { c: [0, -0.19], r: [0.17, 0.056] } // measured: lower lip bottom ≈ -0.265, upper lip top ≈ -0.12
const CHEEKS = [[-0.28, -0.07], [0.28, -0.07]]

// Normals averaged over vertices that share a position (the GLB splits vertices at UV seams, which would otherwise show as seams).
function weldedAnalysis(g) {
  const pos = g.attributes.position, idx = g.index
  const n = pos.count
  const key = new Map()
  const group = new Int32Array(n)
  let ng = 0
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`
    let id = key.get(k)
    if (id === undefined) { id = ng++; key.set(k, id) }
    group[i] = id
  }
  const gp = new Float32Array(ng * 3), gn = new Float32Array(ng * 3)
  for (let i = 0; i < n; i++) { const g3 = group[i] * 3; gp[g3] = pos.getX(i); gp[g3 + 1] = pos.getY(i); gp[g3 + 2] = pos.getZ(i) }
  const nb = Array.from({ length: ng }, () => new Set())
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3(), e = new THREE.Vector3()
  for (let f = 0; f < idx.count; f += 3) {
    const ia = idx.getX(f), ib = idx.getX(f + 1), ic = idx.getX(f + 2)
    a.fromBufferAttribute(pos, ia); b.fromBufferAttribute(pos, ib); c.fromBufferAttribute(pos, ic)
    fn.copy(e.subVectors(b, a)).cross(c.clone().sub(a)) // area-weighted face normal
    const ga = group[ia], gb = group[ib], gc = group[ic]
    for (const g_ of [ga, gb, gc]) { gn[g_ * 3] += fn.x; gn[g_ * 3 + 1] += fn.y; gn[g_ * 3 + 2] += fn.z }
    nb[ga].add(gb); nb[ga].add(gc); nb[gb].add(ga); nb[gb].add(gc); nb[gc].add(ga); nb[gc].add(gb)
  }
  for (let g_ = 0; g_ < ng; g_++) {
    const l = Math.hypot(gn[g_ * 3], gn[g_ * 3 + 1], gn[g_ * 3 + 2]) || 1
    gn[g_ * 3] /= l; gn[g_ * 3 + 1] /= l; gn[g_ * 3 + 2] /= l
  }
  return { group, gp, gn, nb, ng }
}

export function reshapeHead(source, character) {
  const g = source.clone() // shares nothing we modify: position/normal/color are replaced below
  const pos = new THREE.BufferAttribute(new Float32Array(source.attributes.position.array), 3)
  g.setAttribute('position', pos)
  const lipAmt = character === 'female' ? 0.0085 : 0.0055
  const cheekAmt = character === 'female' ? 0.0065 : 0.0045
  const nrm = source.attributes.normal

  // 1+2: displacement (uses the ORIGINAL normals so bumps follow the original surface)
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i)
    const front = smooth(0.1, 0.35, z) // volume only on the front of the face
    let d = 0
    if (front > 0) {
      // lips: elliptical falloff
      const lx = (x - LIPS.c[0]) / (LIPS.r[0] * 0.55), ly = (y - LIPS.c[1]) / (LIPS.r[1] * 1.35)
      const lr = lx * lx + ly * ly
      if (lr < 1) d += lipAmt * Math.pow(1 - lr, 1.6) * front
      // cheeks
      for (const [cx, cy] of CHEEKS) {
        const dx = (x - cx) / 0.17, dy = (y - cy) / 0.17
        const r2 = dx * dx + dy * dy
        if (r2 < 1) d += cheekAmt * Math.pow(1 - r2, 1.8) * front
      }
    }
    pos.setXYZ(i, x + nx * d, mapY(y + ny * d), z + nz * d)
  }

  // normals + cavity shading on the welded surface
  const W = weldedAnalysis(g)
  // recompute normals from the final positions (weldedAnalysis already used them)
  const N = new Float32Array(pos.count * 3), col = new Float32Array(pos.count * 3)
  const cav = new Float32Array(W.ng)
  const p = new THREE.Vector3(), q = new THREE.Vector3(), nn = new THREE.Vector3()
  for (let gi = 0; gi < W.ng; gi++) {
    p.set(W.gp[gi * 3], W.gp[gi * 3 + 1], W.gp[gi * 3 + 2])
    nn.set(W.gn[gi * 3], W.gn[gi * 3 + 1], W.gn[gi * 3 + 2])
    q.set(0, 0, 0)
    for (const j of W.nb[gi]) { q.x += W.gp[j * 3]; q.y += W.gp[j * 3 + 1]; q.z += W.gp[j * 3 + 2] }
    q.multiplyScalar(1 / Math.max(1, W.nb[gi].size)).sub(p)
    cav[gi] = q.dot(nn) // > 0: the surface dips here (neighbours sit above it)
  }
  // two smoothing passes so single noisy vertices do not turn into dark dots
  let cur = cav
  for (let pass = 0; pass < 2; pass++) {
    const nxt = new Float32Array(W.ng)
    for (let gi = 0; gi < W.ng; gi++) {
      let s = cur[gi] * 2, c = 2
      for (const j of W.nb[gi]) { s += cur[j]; c++ }
      nxt[gi] = s / c
    }
    cur = nxt
  }
  for (let i = 0; i < pos.count; i++) {
    const gi = W.group[i]
    N[i * 3] = W.gn[gi * 3]; N[i * 3 + 1] = W.gn[gi * 3 + 1]; N[i * 3 + 2] = W.gn[gi * 3 + 2]
    const ao = 1 - 0.42 * Math.min(1, Math.max(0, cur[gi] / 0.0045))
    col[i * 3] = ao; col[i * 3 + 1] = ao * 0.985; col[i * 3 + 2] = ao * 0.97 // a touch of warmth in the shade
  }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.computeBoundingBox(); g.computeBoundingSphere()
  g.boundsTree = undefined
  return g
}
