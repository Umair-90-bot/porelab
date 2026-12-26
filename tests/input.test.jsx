import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { bindInput } from '../src/components/InputController.jsx'
import { connectLifecycle, menuMounted } from '../src/lifecycle.js'
import { platform } from '../src/platform.js'
import { sim } from '../src/sim.js'
import { useStore } from '../src/store.js'

const dom = new JSDOM('<main id="root"><canvas></canvas></main>')
globalThis.window = dom.window
globalThis.document = window.document
globalThis.requestAnimationFrame = cb => setTimeout(cb, 0)
const el = document.querySelector('canvas')
el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 700 })
let pause, resume, enable, ready = 0
platform.sdk = {
  game: {firstFrameReady() {}, gameReady() { ready++ }, loadData: async () => ''},
  system: {isAudioEnabled: () => true, onPause: fn => pause = fn, onResume: fn => resume = fn, onAudioEnabledChange: fn => enable = fn}
}
await platform.init()
connectLifecycle()
sim.menuOpen = false
const off = bindInput(el)
useStore.setState({sessionKey: 't', started: true})
const touch = (type, pointerId) => el.dispatchEvent(Object.assign(new window.Event('pointer' + type, {bubbles:true}), {pointerId, pointerType:'touch', clientX:200, clientY:350}))
touch('down',1)
assert.ok(sim.input.down && sim.input.y < 350)
touch('down',2)
assert.ok(!sim.input.down && !sim.input.pressed)
touch('up',2)
touch('up',1)
touch('down',3)
assert.ok(sim.input.down)
pause()
menuMounted()
assert.ok(useStore.getState().paused && !sim.input.down && sim.audio.blocked && document.getElementById('root').inert)
await new Promise(r => setTimeout(r,20))
assert.equal(ready,0)
enable(false)
resume()
menuMounted()
menuMounted()
assert.ok(!useStore.getState().paused && sim.audio.blocked)
enable(true)
assert.ok(!sim.audio.blocked)
touch('down',4)
assert.ok(sim.input.down)
touch('cancel',4)
assert.ok(!sim.input.down)
await new Promise(r => setTimeout(r,20))
assert.equal(ready,1)
off()
dom.window.close()
console.log('Pointer and lifecycle checks passed')
