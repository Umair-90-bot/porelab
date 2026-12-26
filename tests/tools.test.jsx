import * as THREE from 'three'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import { computeBoundsTree } from 'three-mesh-bvh'
import { loadGlbMesh } from '../tools/glb.mjs'
import { sim } from '../src/sim.js'
import { useStore } from '../src/store.js'
import { reshapeHead } from '../src/lib/faceShape.js'
import { generateBlemishes } from '../src/lib/generateBlemishes.js'
import { BLEMISH_TYPES } from '../src/lib/blemishTypes.js'
import ExtractionSystem from '../src/components/ExtractionSystem.jsx'
import PeelStrip from '../src/components/PeelStrip.jsx'
import Effects from '../src/components/Effects.jsx'
import Tools from '../src/components/Tools.jsx'
import SkinImperfections from '../src/components/SkinImperfections.jsx'
import Towel from '../src/components/Towel.jsx'
const ok = (c, m) => { if (!c) { console.log('FAIL:', m); process.exitCode = 1; throw new Error(m) } else console.log('  ok -', m) }

const character = 'female'
const src = loadGlbMesh(`public/models/${character}.glb`)
const g = reshapeHead(src.geometry, character); g.computeBoundsTree = computeBoundsTree; g.computeBoundsTree()
const head = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); head.updateMatrixWorld(true)
sim.head = head
let painted = 0
sim.skin = { mark() {}, paint() { painted++ }, stamp() {}, sample: () => 0.3, update() {}, scaleAt: () => 800 }
sim.skinMaterial = { userData: { uniforms: { uWarmth: { value: 0 } } } }
sim.blemishes = generateBlemishes(head, character, 'normal')
const total = {}; for (const b of sim.blemishes) if (!BLEMISH_TYPES[b.type].decor) total[b.type] = (total[b.type] || 0) + 1
useStore.getState().initStats('k1', total, {})
useStore.setState({ started: true, towelPrep: false, towelDone: true, towelOn: false, sessionKey: 'k1', tool: 'vacuum' })
sim.menuOpen = false
const r = await ReactThreeTestRenderer.create(<><Towel /><ExtractionSystem /><PeelStrip /><Effects /><Tools /><SkinImperfections /></>, { width: 1000, height: 800, camera: { position: [0, 0.15, 3.3], fov: 32, near: 0.03, far: 40 } })
const inp = sim.input
const step = async (n = 1) => { await r.advanceFrames(n, 0.016) }
const px = (p) => { const v = p.clone().project(sim.camera); inp.ndc.set(v.x, v.y); inp.x = (v.x * 0.5 + 0.5) * 1000; inp.y = (0.5 - v.y * 0.5) * 800 }
inp.inside = true; await step(3)
ok(sim.towel.phase === 'none', 'no towel with the preparation off')
const removed = () => sim.blemishes.filter((b) => b.removed).length
// the blemish of a type whose nearest neighbour (any type, still on the face) is the farthest away
const isolated = (type) => {
  let best = null, bd = -1
  for (const b of sim.blemishes) {
    if (b.type !== type || b.removed) continue
    let nn = 9; for (const o of sim.blemishes) if (o !== b && !o.removed) nn = Math.min(nn, o.pos.distanceTo(b.pos))
    if (nn > bd) { bd = nn; best = b }
  }
  return best
}
const press = async (n) => { inp.down = true; inp.pressed = true; await step(n) }
const release = async () => { inp.down = false; inp.released = true; await step(2) }

console.log('Whiteheads (no lancet needed, creamy pop)')
const wh = isolated('whitehead'); useStore.setState({ tool: 'vacuum' }); px(wh.pos); await step(2)
await press(90); await release()
ok(wh.removed, 'a whitehead comes out with the vacuum directly')
ok(removed() === 1, 'and only that one')

console.log('Blackheads: vacuum / tweezers / loop')
const bh = isolated('blackhead'); px(bh.pos); await step(2); await press(100); await release()
ok(bh.removed && removed() === 2, 'vacuum removes one blackhead')
useStore.setState({ tool: 'tweezers' }); await step(2)
const bh2 = isolated('blackhead'); px(bh2.pos); await step(2); inp.down = true; inp.pressed = true; await step(1)
for (let i = 0; i < 40; i++) { inp.y -= 3; await step(1) }
ok(bh2.removed && removed() === 3, 'tweezers pull one blackhead out')
await step(10); await release(); await step(15)
const rest1 = sim.effects.wipeAt(new THREE.Vector3(0, 0, 0.5), 0)
ok(rest1 === 0, 'effects api alive')
useStore.setState({ tool: 'loop' }); await step(2)
const bh3 = isolated('blackhead'); px(bh3.pos); await step(2); await press(80); await release()
ok(bh3.removed && removed() === 4, 'loop squeezes one blackhead out')

console.log('Dense cluster: no chain removal')
useStore.setState({ tool: 'vacuum' }); await step(2)
// the tightest pair of blackheads on the face
let pair = null, best = 1
for (const a of sim.blemishes) for (const b of sim.blemishes) if (a !== b && !a.removed && !b.removed && a.type === 'blackhead' && b.type === 'blackhead' && a.pos.distanceTo(b.pos) < best) { best = a.pos.distanceTo(b.pos); pair = [a, b] }
console.log(`     tightest pair of blackheads is ${best.toFixed(4)} apart`)
const before = removed()
px(pair[0].pos); await step(2); await press(65); px(pair[1].pos); await step(180)
ok(removed() === before + 1 && pair[0].removed && !pair[1].removed, 'the vacuum took the one under the cursor, its closest neighbour stays')
await release()

console.log('Pimples: lancet then loop; moles stay')
const pm = isolated('pimple'); useStore.setState({ tool: 'loop' }); await step(2)
px(pm.pos); await step(2); await press(120)
ok(!pm.removed, 'a closed pimple cannot be squeezed before it is opened')
await release()
useStore.setState({ tool: 'lancet' }); await step(2); px(pm.pos); await step(2)
inp.down = true; inp.pressed = true; await step(3); await release(); await step(10)
ok(pm.opened, 'the lancet opens it')
useStore.setState({ tool: 'loop' }); await step(2); px(pm.pos); await step(2); await press(160); await release()
ok(pm.removed, 'then the loop expresses it (its own, longer behaviour)')
const mole = sim.blemishes.find((b) => b.type === 'mole')
useStore.setState({ tool: 'vacuum' }); await step(2); px(mole.pos); await step(2); await press(120); await release()
ok(!mole.removed, 'moles cannot be removed')

console.log('Gunk on the skin + cloth')
useStore.setState({ tool: 'tweezers' }); await step(2)
const bh4 = isolated('blackhead'); px(bh4.pos); await step(2); inp.down = true; inp.pressed = true; await step(1)
for (let i = 0; i < 40; i++) { inp.y -= 3; await step(1) }
await step(15); await release(); await step(120)
ok(sim.effects.wipeAt(new THREE.Vector3(0, 0, 9), 0.0001) === 0, 'sanity: a far-away wipe touches nothing')
const pieces = sim.effects.restPieces()
ok(pieces.length >= 1, `the dropped material is lying on the skin (${pieces.length} piece)`)
const sp = pieces[0].clone().project(sim.camera); console.log(`     piece is at screen px (${Math.round((sp.x * 0.5 + 0.5) * 1000)}, ${Math.round((0.5 - sp.y * 0.5) * 800)}); the pore was at (${Math.round(inp.x)}, ${Math.round(inp.y + 120)})`)
const wipeTarget = pieces[0].clone()
useStore.setState({ tool: 'pad' }); await step(2); px(wipeTarget); await step(2); inp.down = true; inp.pressed = true; await step(1)
// the pulled material was carried ~120 px above the pore before being dropped: wipe the area it landed in
const startNdcY = inp.ndc.y - 0.12
for (let pass = 0; pass < 3; pass++) {
  for (let i = 0; i < 60; i++) { inp.y -= 2.5; inp.ndc.y = startNdcY + (pass * 0.02) + i * 0.0045; inp.x += (i % 2 ? 3 : -3); inp.ndc.x += (i % 2 ? 0.006 : -0.006); await step(1) }
  for (let i = 0; i < 60; i++) { inp.y += 2.5; inp.ndc.y -= 0.0045; inp.x += (i % 2 ? 3 : -3); inp.ndc.x += (i % 2 ? 0.006 : -0.006); await step(1) }
}
await release(); await step(60)
const left = sim.effects.restPieces()
ok(left.length < pieces.length && left.length >= 1 && left.every((p) => p.distanceTo(wipeTarget) > 1e-4), `the cloth wiped away the material it passed over (${pieces.length} → ${left.length} pieces); material elsewhere stays until wiped too`)

console.log('Peel strip on the nose')
useStore.setState({ tool: 'strip' }); await step(2)
const nose = sim.blemishes.filter((b) => b.region === 'nose' && b.type === 'blackhead' && !b.removed).sort((a, b) => Math.hypot(a.pos.x, a.pos.y - 0.02) - Math.hypot(b.pos.x, b.pos.y - 0.02))[0]
px(nose.pos); await step(2); inp.down = true; inp.pressed = true; await step(1); await step(90)
const S = sim.strip
ok(S.items.length >= 10 && !S.items.some((it) => ['mole', 'pimple', 'inflamed', 'pustule', 'whitehead'].includes(it.b.type)), `strip grips only pores (${S.items.length})`)
for (let i = 0; i < 220; i++) { inp.x += 3; await step(1); if (S.phase === 'carry') break }
ok(S.phase === 'carry' && S.items.every((it) => it.b.removed), 'peel completes and every gripped pore is out')
await release(); await step(100)

useStore.setState({ tool: 'tweezers' })
const quick = isolated('blackhead')
px(quick.pos)
inp.origin = { x: inp.x, y: inp.y, ndc: inp.ndc.clone() }
inp.y += 110
inp.ndc.y -= 0.275
inp.pressed = inp.released = true
inp.inside = inp.down = false
await step(2)
ok(quick.removed, 'coalesced drag uses the original target and final release distance')

console.log('Removed stay removed')
const stillRemoved = sim.blemishes.filter((b) => b.removed).length
await step(300)
ok(sim.blemishes.filter((b) => b.removed).length === stillRemoved, 'nothing comes back')
console.log('\nTOOL REGRESSION PASSED'); process.exit(0)
