// The audio engine against a fake Web Audio graph: every loop and one-shot must run without throwing.
import { AudioManager } from '../src/audio.js'
const mk = () => new Proxy(function () {}, { get: (t, k) => (k === 'currentTime' ? 0 : k === 'sampleRate' ? 44100 : k === 'state' ? 'running' : mk()), set: () => true, apply: () => mk() })
const real = new Float32Array(200000)
const ctx = new Proxy({}, { get: (t, k) => k === 'currentTime' ? 0 : k === 'sampleRate' ? 44100 : k === 'state' ? 'running' : k === 'destination' ? mk() : k === 'createBuffer' ? (ch, n) => { if (n > real.length) throw new Error('buffer too big'); return { getChannelData: () => real } } : () => mk() })
globalThis.window = { AudioContext: function () { return ctx } }
const A = new AudioManager(); A.init()
A.setVolume(0.5); A.setMuted(true); A.setMuted(false); A.setAmbient(false); A.setAmbient(true)
for (const n of ['vacuum', 'wipe', 'brush', 'press', 'peel']) { A.setLoop(n, 0.5, 0.5); A.setLoop(n, 0) }
A.setPan('wipe', 0.3)
for (const f of ['click', 'slurp', 'pluck', 'squelch', 'prick', 'tick', 'drop', 'release', 'plink', 'full', 'rustle', 'clothPat', 'stripPat', 'crinkle', 'stripPop', 'stripTug', 'stripLift', 'pop']) A[f](1, 0.2)
A.silenceLoops()
console.log('AUDIO ENGINE OK: reverb + ambience init, toggles, all loops and one-shots (incl. whitehead pop)')
