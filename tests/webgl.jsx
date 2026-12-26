// Standalone browser integration test. Uses the real scene, no SDK or persistence.
import { createRoot } from 'react-dom/client'
import Scene from '../src/components/Scene.jsx'
import { sim } from '../src/sim.js'
import { useStore } from '../src/store.js'
import { finishTreatment } from '../src/finish.js'

const out = document.querySelector('pre'), button = document.querySelector('button')
const log = line => { out.textContent += line + '\n' }
const state = useStore.getState
const input = sim.input
useStore.setState({ started: true, towelPrep: false, character: 'female', density: 'normal', ambient: false, muted: false, volume: 0.5 })
sim.menuOpen = false
createRoot(document.getElementById('scene')).render(<Scene />)
let frames = 0, heap = 0
async function wait(ms, action) {
  const start = performance.now()
  do {
    await new Promise(resolve => requestAnimationFrame(resolve))
    frames++
    heap = Math.max(heap, performance.memory?.usedJSHeapSize || 0)
    action?.(Math.min(1, (performance.now() - start) / ms))
  } while (performance.now() - start < ms)
}
const ok = (test, label) => log((test ? 'PASS ' : 'FAIL ') + label)
const count = () => Object.values(state().stats.removed).reduce((a,b) => a+b, 0)
const choose = (type, region) => sim.blemishes.filter(b => !b.removed && b.type === type && (!region || region === b.region)).sort((a,b) => b.normal.z - a.normal.z)[0]
const point = pos => {
  const v = pos.clone().project(sim.camera)
  input.ndc.set(v.x,v.y)
  input.x = (1+v.x)*document.querySelector('canvas').clientWidth/2
  input.y = (1-v.y)*document.querySelector('canvas').clientHeight/2
  input.inside = true
}
async function press(tool,pos) {
  state().setTool(tool)
  point(pos)
  await wait(180)
  input.pressed = input.down = true
  await wait(100)
}
async function lift() {
  input.down = false
  input.released = true
  await wait(250)
}
async function run() {
  button.disabled = true
  sim.audio.init()
  const analyser = sim.audio.ctx.createAnalyser()
  sim.audio.output.connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  const peak = () => { analyser.getFloatTimeDomainData(samples); return Math.max(...samples.map(Math.abs)) }
  frames = 0
  const start = performance.now()
  const first = choose('blackhead','nose')
  await press('vacuum',first.pos)
  log('Aim ' + first.id + ' hit ' + sim.target?.id + ' tool ' + state().tool)
  await wait(550)
  ok(peak() > 0.00001, 'Web Audio signal')
  await wait(900)
  ok(first.removed, 'selected pore visible from initial view')
  point(choose('blackhead','nose').pos)
  await wait(1450)
  log('Removed ' + count() + ' chamber ' + state().chamber.count + ' down ' + input.down)
  ok(count() === 1 && state().chamber.count === 1, 'one vacuum extraction per hold')
  await lift()
  await press('tweezers',choose('whitehead','nose').pos)
  const y = input.y
  await wait(650, f => { input.y = y-90*f })
  await lift()
  ok(state().run.byTool.tweezers === 1, 'tweezer pull')
  const p = choose('pimple')
  await press('lancet',p.pos)
  await lift()
  ok(p.opened && !p.removed, 'lancet opens only')
  await press('loop',p.pos)
  await wait(1700)
  await lift()
  ok(p.removed && state().run.byTool.loop === 1, 'loop extraction')
  await wait(900)
  const pieces = sim.effects.restPieces()
  ok(pieces.length > 0, 'material remains')
  const afterLoop = count()
  ok(afterLoop === 3, 'three single extractions')
  await press('pad',pieces[0])
  await wait(550,f => {input.ndc.x += Math.sin(f*12)*0.001})
  await lift()
  log('Material ' + pieces.length + ' to ' + sim.effects.restPieces().length)
  ok(sim.effects.restPieces().length < pieces.length && count() === afterLoop, 'cotton clears material')
  sim.skin.paint(p.face,p.uv,0.03,1,0.8)
  const residue = () => sim.skin.sample(p.uv.x,p.uv.y,1)
  const before = residue()
  await press('brush',p.pos)
  await wait(800)
  log('Residue ' + before.toFixed(2) + ' to ' + residue().toFixed(2))
  ok(sim.tool.spin > 0.8 && residue() < before && count() === afterLoop, 'brush cleans residue')
  await lift()
  await press('strip',choose('blackhead','nose').pos)
  await wait(1800)
  const x = input.x, n = sim.strip.items.length
  await wait(1100,f => {input.x = x+340*f})
  ok(n > 0 && state().run.onStrip === n, 'strip removes ' + n + ' bonded pores')
  await lift()
  state().setMuted(true)
  await wait(2300)
  ok(peak() < 0.00001, 'mute after reverb')
  for (const sign of [1,-1]) {
    state().nudgeView(sign*8,sign*8)
    await wait(1600)
    const v = sim.camera.position.clone()
    const az = Math.atan2(v.x,v.z-0.3)
    ok(az*sign > 0.88 && Math.abs(az)<0.96, 'front orbit ' + az.toFixed(2))
  }
  log('Mean ' + (frames*1000/(performance.now()-start)).toFixed(1) + ' fps')
  log('Sampled heap max ' + (heap/1048576).toFixed(1) + ' MiB')
  await finishTreatment()
  ok(state().results?.removed === count() && !!state().results?.after, 'results and photo')
  log('Done')
}
button.onclick = () => run().catch(e=>log('FAIL '+e.message))
async function ready() {
  while (!state().sessionKey || !sim.camera) await wait(50)
  log('Scene ' + Math.round(performance.now()) + ' ms')
  button.disabled = false
}
ready()
