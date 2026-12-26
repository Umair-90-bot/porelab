// Face reshaping + head wrap: geometry sanity on the REAL models.
import * as THREE from 'three'
import { computeBoundsTree } from 'three-mesh-bvh'
import { loadGlbMesh } from '../tools/glb.mjs'
import { reshapeHead, mapY, wrapEdgeY } from '../src/lib/faceShape.js'
import { buildHeadWrap } from '../src/lib/headWrap.js'
import { buildLidMargin, buildLashes, buildLidTint, buildCreaseShade, buildLipTint, buildBrowShade } from '../src/lib/eyelids.js'
import { makeCollider } from '../src/lib/strands.js'
let bad = 0
const ok = (c, m) => { if (!c) { bad++; console.log('  FAIL -', m) } else console.log('  ok -', m) }
let prev = -9, mono = true; for (let y = -1; y < 1.2; y += 0.001) { const m = mapY(y); if (m <= prev) mono = false; prev = m }
ok(mono, 'forehead mapping is monotonic (no folding of the surface)')
for (const c of ['male', 'female']) {
  console.log(c)
  const src = loadGlbMesh(`public/models/${c}.glb`)
  const g = reshapeHead(src.geometry, c); g.computeBoundsTree = computeBoundsTree; g.computeBoundsTree()
  const head = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); head.updateMatrixWorld(true)
  const a = src.geometry.attributes.position, b = g.attributes.position
  let nan = 0, eye = 0
  for (let i = 0; i < a.count; i++) {
    const d = Math.hypot(b.getX(i) - a.getX(i), b.getY(i) - a.getY(i), b.getZ(i) - a.getZ(i))
    if (!Number.isFinite(d)) nan++
    if (a.getY(i) > 0.12 && a.getY(i) < 0.27 && Math.abs(a.getX(i)) > 0.1 && Math.abs(a.getX(i)) < 0.36 && a.getZ(i) > 0.2) eye = Math.max(eye, d)
  }
  ok(nan === 0, 'no NaN after reshaping')
  ok(eye < 1e-6, 'eye region untouched (measured eyelid data stays valid)')
  ok(g.boundingBox.max.y < src.geometry.boundingBox.max.y - 0.05, `head is shorter on top (${src.geometry.boundingBox.max.y.toFixed(2)} → ${g.boundingBox.max.y.toFixed(2)})`)
  ok(!!g.attributes.color && g.attributes.color.count === b.count, 'cavity shading baked into vertex colours')
  const w = buildHeadWrap(head), P = w.attributes.position, col = makeCollider(head), sf = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0 }, q = new THREE.Vector3()
  let inside = 0, wnan = 0, minFace = 9
  for (let i = 0; i < P.count; i++) {
    q.fromBufferAttribute(P, i); if (![q.x, q.y, q.z].every(Number.isFinite)) wnan++
    col.query(q, sf); if (q.clone().sub(sf.point).dot(sf.normal) < 0) inside++
    // only geometry the shader keeps (aD >= 0, i.e. at or above the edge line) can be seen
    if (w.attributes.aD.getX(i) >= 0 && q.z > 0.3 && Math.abs(q.x) < 0.34 && q.y < wrapEdgeY(q.x, q.z) - 0.03) minFace = Math.min(minFace, q.y)
  }
  ok(wnan === 0 && inside === 0, `wrap shell never enters the skin (${P.count} vertices, ${w.index.count / 3} triangles)`)
  ok(minFace > 5, 'no wrap geometry on the face below its edge (eyebrows, eyelids, features stay visible)')
  let lowest = 9; for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i); if (q.z > 0.3 && Math.abs(q.x) < 0.34) lowest = Math.min(lowest, q.y) }
  ok(lowest > 0.45, `lowest wrap point on the front of the face is well above the brows (y ${lowest.toFixed(2)} vs brows ≈ 0.33)`)
  ok(w.index.count / 3 < 25000, 'wrap is light enough for phones')
  for (const [k, geo] of Object.entries({ margin: buildLidMargin(head, c), lashes: buildLashes(head, c), lid: buildLidTint(head, c), crease: buildCreaseShade(head, c), lips: buildLipTint(head, c), brow: buildBrowShade(head, c) })) {
    const p = geo.attributes.position; let n = 0, u = 0
    for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); if (![q.x, q.y, q.z].every(Number.isFinite)) n++; col.query(q, sf); if (q.clone().sub(sf.point).dot(sf.normal) < -0.0003) u++ }
    ok(n === 0 && u === 0, `${k}: finite and resting on / above the skin (${p.count} vertices)`)
  }
}
console.log(bad ? `\n${bad} CHECK(S) FAILED` : '\nSHAPE + WRAP + FACE DETAIL CHECKS PASSED')
process.exit(bad ? 1 : 0)
