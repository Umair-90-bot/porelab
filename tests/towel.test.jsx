import * as THREE from 'three'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import { computeBoundsTree } from 'three-mesh-bvh'
import { loadGlbMesh } from '../tools/glb.mjs'
import { sim } from '../src/sim.js'
import { useStore } from '../src/store.js'
import { reshapeHead } from '../src/lib/faceShape.js'
import { generateBlemishes } from '../src/lib/generateBlemishes.js'
import { makeCollider } from '../src/lib/strands.js'
import ExtractionSystem from '../src/components/ExtractionSystem.jsx'
import PeelStrip from '../src/components/PeelStrip.jsx'
import Effects from '../src/components/Effects.jsx'
import Towel from '../src/components/Towel.jsx'
const ok = (c, m) => { if (!c) { console.log('FAIL:', m); process.exitCode = 1; throw new Error(m) } else console.log('  ok -', m) }

for (const character of ['female', 'male']) {
  console.log(`\n=== ${character} ===`)
  const src = loadGlbMesh(`public/models/${character}.glb`)
  const g = reshapeHead(src.geometry, character); g.computeBoundsTree = computeBoundsTree; g.computeBoundsTree()
  const head = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); head.updateMatrixWorld(true)
  sim.head = head
  sim.skin = { mark() {}, paint() {}, stamp() {}, sample: () => 0.3, update() {}, scaleAt: () => 800 }
  sim.skinMaterial = { userData: { uniforms: { uWarmth: { value: 0 } } } }
  sim.blemishes = generateBlemishes(head, character, 'normal')
  const total = {}; for (const b of sim.blemishes) if (b.type !== 'mole') total[b.type] = (total[b.type] || 0) + 1
  const st = useStore.getState()
  st.initStats(`${character}-1`, total, {})
  useStore.setState({ started: true, tool: 'vacuum', towelPrep: true, towelOn: false, towelDone: true, sessionKey: `${character}-1` })
  sim.menuOpen = false

  const r = await ReactThreeTestRenderer.create(<><Towel /><ExtractionSystem /><PeelStrip /><Effects /></>, { width: 1000, height: 800, camera: { position: [0, 0.15, 3.3], fov: 32, near: 0.03, far: 40 } })
  const inp = sim.input, T = sim.towel
  const step = async (n = 1) => { await r.advanceFrames(n, 0.016) }
  await step(3)
  ok(T.phase === 'covering' && useStore.getState().towelOn && !useStore.getState().towelDone, 'towel goes on when the session starts (covering, towelOn)')

  // --- the cloth really conforms to the face and sits outside the skin
  const col = makeCollider(head), sf = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0 }
  let inside = 0, nan = 0, near = 1e9, far = 0
  const pos = r.scene.allChildren.find((c) => c.instance.name === 'towel').instance.children[0].geometry.attributes.position
  const q = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    q.fromBufferAttribute(pos, i)
    if (![q.x, q.y, q.z].every(Number.isFinite)) nan++
    col.query(q, sf); const side = q.clone().sub(sf.point).dot(sf.normal)
    if (side < 0.0015) inside++
    near = Math.min(near, sf.dist); far = Math.max(far, sf.dist)
  }
  ok(nan === 0 && inside === 0, `towel vertices all finite and outside the skin (${pos.count} vertices, closest ${near.toFixed(4)}, farthest ${far.toFixed(3)})`)
  // coverage of the landmarks the brief names: forehead, nose, cheeks, chin
  const probe = { forehead: [0, 0.45], nose: [0, 0.03], cheekL: [-0.28, -0.07], cheekR: [0.28, -0.07], chin: [0, -0.34] }
  for (const [name, [x, y]] of Object.entries(probe)) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1)); ray.firstHitOnly = true
    const h = ray.intersectObject(head, false)[0]
    let best = 9; for (let i = 0; i < pos.count; i++) { q.fromBufferAttribute(pos, i); best = Math.min(best, q.distanceTo(h.point)) }
    ok(best < 0.04, `towel lies over the ${name} (${(best * 1000).toFixed(0)} mm-units from the skin point)`)
  }
  // wrap edge: the towel must not be visible above the wrap, nor over the eyes' lashes ... it covers them, that is expected
  ok(sim.towel.len > 0.9 && sim.towel.len < 1.8, `towel length along the face ${sim.towel.len.toFixed(2)}`)

  // --- tools are locked while the towel is on
  const bh = sim.blemishes.find((b) => b.type === 'blackhead')
  const px = (p) => { const v = p.clone().project(sim.camera); inp.ndc.set(v.x, v.y); inp.x = (v.x * 0.5 + 0.5) * 1000; inp.y = (0.5 - v.y * 0.5) * 800 }
  inp.inside = true; px(bh.pos); await step(2)
  inp.down = true; inp.pressed = true; await step(100)
  inp.down = false; inp.released = true; await step(2)
  ok(!bh.removed, 'vacuum does nothing to blemishes while the towel is on')
  ok(T.phase === 'covering', 'a plain press does not lift it')

  // --- early release springs back
  px(new THREE.Vector3(0, 0.1, 0.52)); await step(2)
  inp.down = true; inp.pressed = true; await step(1)
  for (let i = 0; i < 30; i++) { inp.y -= 4; await step(1) }
  ok(T.phase === 'peeling' && T.peel > 0.1 && T.peel < 0.9, `dragging up starts lifting from the chin (peel ${T.peel.toFixed(2)}, dir ${T.dir})`)
  inp.down = false; inp.released = true; await step(1)
  ok(T.phase === 'covering', 'letting go early puts the towel back')
  await step(80); ok(T.peel === 0, 'and it settles flat again')

  // --- full lift
  inp.down = true; inp.pressed = true; await step(1)
  for (let i = 0; i < 200; i++) { inp.y -= 4; await step(1); if (T.phase === 'carry') break }
  ok(T.phase === 'carry', `full drag lifts it clear of the face → carried by the fingers`)
  ok(useStore.getState().towelOn, 'still counts as "towel on" until it is put aside (no tools yet)')
  inp.down = false; inp.released = true; await step(1)
  ok(T.phase === 'fall' && useStore.getState().towelDone && !useStore.getState().towelOn, 'letting go drops it; the session begins (towelDone)')
  ok(sim.skinMaterial.userData.uniforms.uWarmth.value > 0, `skin is warm after the towel (uWarmth ${sim.skinMaterial.userData.uniforms.uWarmth.value.toFixed(2)})`)
  await step(100)
  ok(T.phase === 'none', 'towel fades away completely')

  // --- the face is revealed and tools work again
  const before = sim.blemishes.filter((b) => b.removed).length
  px(bh.pos); await step(2)
  inp.down = true; inp.pressed = true; await step(100)
  ok(bh.removed && sim.blemishes.filter((b) => b.removed).length === before + 1, 'after the towel, the vacuum removes exactly ONE blemish')
  await step(40)
  ok(sim.blemishes.filter((b) => b.removed).length <= before + 2, 'holding the vacuum on a dense patch does not chain-remove its neighbours (pause between extractions)')
  inp.down = false; inp.released = true; await step(2)

  // --- the "Lift towel" button / Enter path
  useStore.setState({ sessionKey: `${character}-2` })
  useStore.getState().initStats(`${character}-2`, total, {})
  sim.blemishes = generateBlemishes(head, character, 'normal')
  await step(3)
  ok(T.phase === 'covering', 'a new session puts the towel back on')
  T.auto = true
  for (let i = 0; i < 400; i++) { await step(1); if (T.phase === 'fall' || T.phase === 'none') break }
  ok(useStore.getState().towelDone && !useStore.getState().towelOn, 'the button / Enter path lifts it and starts the session by itself')

  // --- towel preparation switched off
  useStore.setState({ towelPrep: false, sessionKey: `${character}-3` }); await step(3)
  ok(T.phase === 'none' && useStore.getState().towelDone, 'with the preparation switched off the session starts straight away')
  await r.unmount()
}
console.log('\nTOWEL STAGE CHECKS PASSED'); process.exit(0)
