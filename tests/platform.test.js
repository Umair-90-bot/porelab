import assert from 'node:assert/strict'
import { platform } from '../src/platform.js'
import { loadPrefs, savePrefs } from '../src/prefs.js'
import { AudioManager } from '../src/audio.js'
const audio = new AudioManager()
audio.output = { gain: { value: 1 } }
let pause, resume, enable, saved, frames = 0
platform.sdk = {
  system: { isAudioEnabled: () => false, onAudioEnabledChange: cb => enable = cb, onPause: cb => pause = cb, onResume: cb => resume = cb },
  game: { firstFrameReady: () => frames++, loadData: async () => '{"best":12}', saveData: async data => saved = JSON.parse(data) }
}
platform.update = () => audio.block(platform.paused || !platform.enabled)
await platform.init()
platform.update()
assert.equal(frames, 1)
assert.equal(loadPrefs().best,12)
assert.equal(audio.output.gain.value,0)
enable(true)
assert.equal(audio.output.gain.value,1)
pause()
assert.equal(audio.output.gain.value,0)
enable(false)
resume()
assert.equal(audio.output.gain.value,0)
savePrefs({best: 14, character: 'male'})
await platform.flush()
assert.deepEqual(saved,{best:14, character:'male'})
console.log('SDK mock checks passed')
