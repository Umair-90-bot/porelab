import * as THREE from 'three'

// Strand toolkit shared by hair and eyelashes.
//   makeCollider(head)                 → pushes points out of the head mesh (uses the BVH), so strands drape over the real surface
//   simulate(collider, root, opts)     → a polyline: starts along dir0, bends with gravity, slides over the head
//   buildStrandGeometry(paths, ...)    → ONE merged BufferGeometry of thin 3-sided tapered tubes with per-vertex shade
// Everything is deterministic (seeded RNG by the caller) and runs once when a face is loaded.

const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3()
const _na = new THREE.Vector3(), _nb = new THREE.Vector3(), _nc = new THREE.Vector3(), _bary = new THREE.Vector3()
const _target = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 }

export function makeCollider(head) {
  const g = head.geometry
  const pos = g.attributes.position, nor = g.attributes.normal, idx = g.index, bvh = g.boundsTree
  return {
    // Nearest point on the head to p: fills out.point / out.normal / out.dist (unsigned distance). Returns out.
    query(p, out) {
      const hit = bvh.closestPointToPoint(p, _target)
      const f = hit.faceIndex
      const ia = idx.getX(f * 3), ib = idx.getX(f * 3 + 1), ic = idx.getX(f * 3 + 2)
      _a.fromBufferAttribute(pos, ia); _b.fromBufferAttribute(pos, ib); _c.fromBufferAttribute(pos, ic)
      THREE.Triangle.getBarycoord(hit.point, _a, _b, _c, _bary)
      _na.fromBufferAttribute(nor, ia); _nb.fromBufferAttribute(nor, ib); _nc.fromBufferAttribute(nor, ic)
      out.normal.set(0, 0, 0).addScaledVector(_na, _bary.x).addScaledVector(_nb, _bary.y).addScaledVector(_nc, _bary.z).normalize()
      out.point.copy(hit.point)
      out.dist = hit.distance
      return out
    },
    // Keep point p at least `clear` above the surface. Returns true (and fills nOut) if it had to be moved.
    push(p, clear, nOut) {
      const hit = bvh.closestPointToPoint(p, _target)
      if (!hit) return false
      const f = hit.faceIndex
      const ia = idx.getX(f * 3), ib = idx.getX(f * 3 + 1), ic = idx.getX(f * 3 + 2)
      _a.fromBufferAttribute(pos, ia); _b.fromBufferAttribute(pos, ib); _c.fromBufferAttribute(pos, ic)
      THREE.Triangle.getBarycoord(hit.point, _a, _b, _c, _bary)
      _na.fromBufferAttribute(nor, ia); _nb.fromBufferAttribute(nor, ib); _nc.fromBufferAttribute(nor, ic)
      _n.set(0, 0, 0).addScaledVector(_na, _bary.x).addScaledVector(_nb, _bary.y).addScaledVector(_nc, _bary.z).normalize()
      _p.copy(p).sub(hit.point)
      const side = _p.dot(_n) // < 0 means the point is inside the head
      if (side < clear) {
        p.copy(hit.point).addScaledVector(_n, clear)
        nOut.copy(_n)
        return true
      }
      return false
    },
  }
}

// opts: { dir0:Vector3, length, segments, gravity:Vector3 (strength baked in), stiff:0..1 (how long it keeps its initial direction),
//         clear, wave }
export function simulate(collider, rootP, rootN, opts, rng) {
  const { dir0, length, segments, gravity, stiff = 0.5, clear = 0.0018, wave = 0.0 } = opts
  const path = []
  const p = rootP.clone().addScaledVector(rootN, 0.0006)
  const d = dir0.clone().normalize()
  const step = length / segments
  const nOut = new THREE.Vector3()
  path.push(p.clone())
  const ph = rng() * 6.28
  for (let i = 1; i <= segments; i++) {
    const k = i / segments
    // gravity takes over gradually along the strand
    const gw = Math.max(0, k - stiff * 0.6)
    d.addScaledVector(gravity, gw * 0.9)
    if (wave) { d.x += Math.sin(ph + k * 5) * wave; d.z += Math.cos(ph * 1.3 + k * 4) * wave }
    d.normalize()
    p.addScaledVector(d, step)
    if (collider.push(p, clear, nOut)) {
      const into = d.dot(nOut)
      if (into < 0) d.addScaledVector(nOut, -into).normalize() // slide along the surface instead of going through it
    }
    path.push(p.clone())
  }
  return path
}

// paths: Vector3[][], radii: [root, tip], shade(i)→ brightness factor per strand
export function buildStrandGeometry(paths, { rootR = 0.0015, tipR = 0.0003, shade = () => 1 } = {}) {
  let rings = 0
  for (const pa of paths) rings += pa.length
  const posA = new Float32Array(rings * 3 * 3), norA = new Float32Array(rings * 3 * 3), colA = new Float32Array(rings * 3 * 3)
  let triCount = 0
  for (const pa of paths) triCount += (pa.length - 1) * 6
  const index = new Uint32Array(triCount * 3)
  let v = 0, ii = 0
  const T = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3()
  const ANG = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]
  paths.forEach((pa, si) => {
    const n = pa.length
    const base = v
    const sh = shade(si)
    U.set(0, 0, 0)
    for (let i = 0; i < n; i++) {
      const prev = pa[Math.max(0, i - 1)], next = pa[Math.min(n - 1, i + 1)]
      T.subVectors(next, prev).normalize()
      if (U.lengthSq() === 0) { U.set(0, 1, 0); if (Math.abs(T.y) > 0.9) U.set(1, 0, 0) }
      U.addScaledVector(T, -U.dot(T)).normalize() // parallel transport keeps the tube from twisting
      V.crossVectors(T, U)
      const k = i / (n - 1)
      const r = rootR + (tipR - rootR) * Math.pow(k, 0.8)
      const bright = sh * (0.72 + 0.4 * k) // roots darker, tips lighter
      for (let s = 0; s < 3; s++) {
        const cx = Math.cos(ANG[s]), cy = Math.sin(ANG[s])
        const o = v * 3
        posA[o] = pa[i].x + (U.x * cx + V.x * cy) * r
        posA[o + 1] = pa[i].y + (U.y * cx + V.y * cy) * r
        posA[o + 2] = pa[i].z + (U.z * cx + V.z * cy) * r
        norA[o] = U.x * cx + V.x * cy; norA[o + 1] = U.y * cx + V.y * cy; norA[o + 2] = U.z * cx + V.z * cy
        colA[o] = colA[o + 1] = colA[o + 2] = bright
        v++
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let s = 0; s < 3; s++) {
        const s2 = (s + 1) % 3
        const a = base + i * 3 + s, b = base + i * 3 + s2, c = base + (i + 1) * 3 + s, d = base + (i + 1) * 3 + s2
        index[ii++] = a; index[ii++] = b; index[ii++] = c
        index[ii++] = b; index[ii++] = d; index[ii++] = c
      }
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(posA, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(norA, 3))
  g.setAttribute('color', new THREE.BufferAttribute(colA, 3))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  g.computeBoundingSphere()
  return g
}
