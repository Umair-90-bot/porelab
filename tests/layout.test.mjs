import * as THREE from 'three'
import { computeBoundsTree } from 'three-mesh-bvh'
import { loadGlbMesh } from '../tools/glb.mjs'
import { reshapeHead, wrapEdgeY } from '../src/lib/faceShape.js'
import { generateBlemishes } from '../src/lib/generateBlemishes.js'
import { BLEMISH_TYPES } from '../src/lib/blemishTypes.js'
import { exclusionsFor, inEllipse } from '../src/data/regions.js'
import { makeCollider } from '../src/lib/strands.js'
let bad = 0
const chk = (c, m) => { if (!c) { bad++; console.log('   FAIL:', m) } }
for (const ch of ['male', 'female']) {
  const src = loadGlbMesh(`public/models/${ch}.glb`)
  const g = reshapeHead(src.geometry, ch); g.computeBoundsTree = computeBoundsTree; g.computeBoundsTree()
  const head = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); head.updateMatrixWorld(true)
  const col = makeCollider(head), s = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0 }
  for (const d of ['light', 'normal', 'heavy']) {
    const t0 = performance.now(); const list = generateBlemishes(head, ch, d); const ms = performance.now() - t0
    const by = {}; for (const b of list) by[b.type] = (by[b.type] || 0) + 1
    const treat = list.filter((b) => !BLEMISH_TYPES[b.type].decor).length
    const big = (by.pimple || 0) + (by.inflamed || 0) + (by.pustule || 0)
    console.log(`${ch.padEnd(6)} ${d.padEnd(6)} treatable ${treat}  blackhead ${by.blackhead} whitehead ${by.whitehead} filament ${by.filament || 0} bigpore ${by.bigpore} | larger pimples ${big} | moles ${by.mole}  (${ms.toFixed(0)} ms)`)
    chk(treat >= 250 && treat <= 400, `treatable count ${treat} outside 250-400`)
    chk(big >= 8 && big <= 15, `larger pimples ${big} outside 8-15`)
    chk(by.blackhead >= 100 && by.whitehead >= 60, 'hundreds of blackheads/whiteheads')
    // geometry integration
    let off = 0, tilt = 0, excl = 0, high = 0, overlap = 0, maxOff = 0
    const regionCount = {}
    const camera = new THREE.PerspectiveCamera(32, 1, 0.03, 40)
    camera.position.set(0, 0.17, 3.4)
    camera.lookAt(0, 0.17, 0.3)
    camera.updateMatrixWorld()
    const ray = new THREE.Raycaster()
    for (let i = 0; i < list.length; i++) {
      const b = list[i]
      ray.setFromCamera(b.pos.clone().project(camera), camera)
      const first = ray.intersectObject(head, false)[0]
      chk(first && first.point.distanceTo(b.pos) < 0.0001, ch + ' hidden pore ' + b.id)
      col.query(b.pos, s); maxOff = Math.max(maxOff, s.dist)
      if (s.dist > 0.0006) off++
      if (s.normal.dot(b.normal) < 0.97) tilt++
      if (exclusionsFor().some((z) => inEllipse(b.pos.x, b.pos.y, z, 0))) excl++
      if (b.pos.y > wrapEdgeY(b.pos.x, b.pos.z) - 0.025) high++
      regionCount[b.region] = (regionCount[b.region] || 0) + 1
      for (let j = i + 1; j < list.length; j++) if (b.pos.distanceTo(list[j].pos) < (b.r + list[j].r) * 1.02) overlap++
    }
    console.log(`        on-surface: off ${off}, normals misaligned ${tilt}, in eye/lip zones ${excl}, under wrap edge ${high}, overlapping ${overlap}, max distance from skin ${maxOff.toExponential(1)} | per region ${JSON.stringify(regionCount)}`)
    chk(off === 0 && tilt === 0 && excl === 0 && high === 0 && overlap === 0, 'integration')
    if (d === 'normal') {
      // every region used by the three faces: pimples across forehead, cheeks and chin
      const bigRegions = new Set(list.filter((b) => ['pimple', 'inflamed', 'pustule'].includes(b.type)).map((b) => b.region))
      console.log('        larger pimples appear in:', [...bigRegions].join(', '))
      chk(['forehead', 'cheekL', 'cheekR', 'chin'].every((r) => bigRegions.has(r)), 'larger pimples on forehead, both cheeks and chin')
    }
  }
}
console.log(bad ? `\n${bad} CHECK(S) FAILED` : '\nALL LAYOUT CHECKS PASSED')
if (bad) process.exit(1)
