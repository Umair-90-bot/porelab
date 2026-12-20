// Procedural ASMR audio (Web Audio API) — no external sound files needed.
// Continuous sounds (vacuum, wipe, brush, loop-pressure) are driven by interaction intensity;
// one-shots (pops, squelches, clicks) fire on events.
export class AudioManager {
  constructor() {
    this.ctx = null
    this.master = null
    this.volume = 0.7
    this.muted = false
    this.loops = {}
    this.noise = null
    this.pink = null
  }

  // Must be called from a user gesture (browsers keep AudioContext suspended until then).
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume()
      return
    }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    this.ctx = new AC()
    this.master = this.ctx.createGain()
    const comp = this.ctx.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.ratio.value = 4
    // soft top end: nothing harsh reaches the ears
    const soft = this.ctx.createBiquadFilter()
    soft.type = 'highshelf'; soft.frequency.value = 6500; soft.gain.value = -5
    this.master.connect(comp).connect(soft).connect(this.ctx.destination)
    this._applyGain()
    this.noise = this._noiseBuffer(false)
    this.pink = this._noiseBuffer(true)
  }

  _applyGain() {
    if (!this.master) return
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * 0.9, this.ctx.currentTime, 0.03)
  }
  setVolume(v) { this.volume = v; this._applyGain() }
  setMuted(m) { this.muted = m; this._applyGain() }

  _noiseBuffer(pink) {
    const len = this.ctx.sampleRate * 2
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const d = buf.getChannelData(0)
    if (!pink) {
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    } else {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856
        b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
        b6 = w * 0.115926
      }
    }
    return buf
  }

  _src(buffer, loop = false) {
    const s = this.ctx.createBufferSource()
    s.buffer = buffer
    s.loop = loop
    if (loop) s.loopStart = Math.random()
    return s
  }

  // ---------- continuous loops ----------
  _ensureLoop(name) {
    if (this.loops[name] || !this.ctx) return this.loops[name]
    const c = this.ctx
    const out = c.createGain(); out.gain.value = 0; out.connect(this.master)
    const L = { out }
    if (name === 'vacuum') {
      L.n = this._src(this.pink, true)
      L.bp = c.createBiquadFilter(); L.bp.type = 'bandpass'; L.bp.frequency.value = 900; L.bp.Q.value = 0.9
      const ng = c.createGain(); ng.gain.value = 0.9
      L.n.connect(L.bp).connect(ng).connect(out)
      L.o = c.createOscillator(); L.o.type = 'triangle'; L.o.frequency.value = 118
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420
      const og = c.createGain(); og.gain.value = 0.22
      L.o.connect(lp).connect(og).connect(out)
      L.lfo = c.createOscillator(); L.lfo.frequency.value = 0.35
      const lg = c.createGain(); lg.gain.value = 120
      L.lfo.connect(lg).connect(L.bp.frequency); L.lfo.start()
      L.n.start(); L.o.start()
    } else if (name === 'wipe') {
      // cotton cloth: two layers of soft pink noise, slowly breathing, panned with the cursor
      const pan = c.createStereoPanner ? c.createStereoPanner() : null
      L.pan = pan
      const bus = c.createGain()
      if (pan) { bus.connect(pan).connect(out) } else bus.connect(out)
      // body: warm low-mid fabric hush
      L.n = this._src(this.pink, true)
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180
      L.lp = c.createBiquadFilter(); L.lp.type = 'lowpass'; L.lp.frequency.value = 1900; L.lp.Q.value = 0.4
      const body = c.createGain(); body.gain.value = 0.9
      L.n.connect(hp).connect(L.lp).connect(body).connect(bus)
      // fibre: airy upper layer that swells with stroke speed, kept quiet and rounded
      L.n2 = this._src(this.pink, true)
      L.bp = c.createBiquadFilter(); L.bp.type = 'bandpass'; L.bp.frequency.value = 1700; L.bp.Q.value = 0.55
      L.fibre = c.createGain(); L.fibre.gain.value = 0.0
      L.n2.connect(L.bp).connect(L.fibre).connect(bus)
      // slow breathing so it never sounds like a static hiss
      L.lfo = c.createOscillator(); L.lfo.type = 'sine'; L.lfo.frequency.value = 0.7
      const lg = c.createGain(); lg.gain.value = 0.18
      L.lfo.connect(lg).connect(body.gain); L.lfo.start()
      L.n.start(); L.n2.start()
    } else if (name === 'brush') {
      L.n = this._src(this.noise, true)
      L.bp = c.createBiquadFilter(); L.bp.type = 'bandpass'; L.bp.frequency.value = 3600; L.bp.Q.value = 0.6
      const am = c.createGain(); am.gain.value = 0.6
      L.lfo = c.createOscillator(); L.lfo.type = 'sawtooth'; L.lfo.frequency.value = 26
      const lg = c.createGain(); lg.gain.value = 0.38
      L.lfo.connect(lg).connect(am.gain); L.lfo.start()
      L.n.connect(L.bp).connect(am).connect(out)
      L.o = c.createOscillator(); L.o.type = 'sine'; L.o.frequency.value = 170
      const og = c.createGain(); og.gain.value = 0.05
      L.o.connect(og).connect(out)
      L.n.start(); L.o.start()
    } else if (name === 'peel') {
      // strip tearing away from skin: soft crackle (random-ish amplitude chopping) + a little paper body
      L.n = this._src(this.noise, true)
      L.bp = c.createBiquadFilter(); L.bp.type = 'bandpass'; L.bp.frequency.value = 2400; L.bp.Q.value = 0.8
      const am = c.createGain(); am.gain.value = 0.5
      L.lfo = c.createOscillator(); L.lfo.type = 'square'; L.lfo.frequency.value = 31
      const lg = c.createGain(); lg.gain.value = 0.45
      L.lfo.connect(lg).connect(am.gain); L.lfo.start()
      const lfo2 = c.createOscillator(); lfo2.type = 'sawtooth'; lfo2.frequency.value = 7.3
      const lg2 = c.createGain(); lg2.gain.value = 0.25
      lfo2.connect(lg2).connect(am.gain); lfo2.start()
      L.n.connect(L.bp).connect(am).connect(out)
      L.n3 = this._src(this.pink, true)
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900
      const pg = c.createGain(); pg.gain.value = 0.35
      L.n3.connect(lp).connect(pg).connect(out)
      L.n.start(); L.n3.start()
    } else if (name === 'press') {
      // soft squeeze/creak while the loop presses on skin
      L.o = c.createOscillator(); L.o.type = 'triangle'; L.o.frequency.value = 80
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300
      const og = c.createGain(); og.gain.value = 0.5
      L.o.connect(lp).connect(og).connect(out)
      L.n = this._src(this.pink, true)
      L.bp = c.createBiquadFilter(); L.bp.type = 'bandpass'; L.bp.frequency.value = 700; L.bp.Q.value = 3
      const ng = c.createGain(); ng.gain.value = 0.35
      L.n.connect(L.bp).connect(ng).connect(out)
      L.o.start(); L.n.start()
    }
    this.loops[name] = L
    return L
  }

  // level 0..1, optional param (0..1) shifts pitch/brightness
  setLoop(name, level, param = 0) {
    if (!this.ctx) return
    const L = this._ensureLoop(name)
    if (!L) return
    const t = this.ctx.currentTime
    const peak = { vacuum: 0.32, wipe: 0.34, brush: 0.4, press: 0.22, peel: 0.3 }[name] || 0.3
    L.out.gain.setTargetAtTime(level * peak, t, level > 0 ? 0.05 : 0.12)
    if (name === 'vacuum') {
      L.bp.frequency.setTargetAtTime(750 + param * 900, t, 0.08)
      L.o.frequency.setTargetAtTime(112 + param * 70, t, 0.1)
    } else if (name === 'wipe') {
      L.lp.frequency.setTargetAtTime(1300 + level * 1400, t, 0.08)
      L.bp.frequency.setTargetAtTime(1400 + level * 900, t, 0.1)
      L.fibre.gain.setTargetAtTime(level * 0.55, t, 0.1)
    } else if (name === 'peel') {
      L.lfo.frequency.setTargetAtTime(22 + param * 40, t, 0.05)
      L.bp.frequency.setTargetAtTime(1800 + param * 1800, t, 0.06)
    } else if (name === 'brush') {
      L.lfo.frequency.setTargetAtTime(20 + param * 14, t, 0.1)
      L.bp.frequency.setTargetAtTime(3000 + param * 1400, t, 0.1)
      L.o.frequency.setTargetAtTime(150 + param * 90, t, 0.1)
    } else if (name === 'peel') {
      // strip tearing away from skin: soft crackle (random-ish amplitude chopping) + a little paper body
      L.n = this._src(this.noise, true)
      L.bp = c.createBiquadFilter(); L.bp.type = 'bandpass'; L.bp.frequency.value = 2400; L.bp.Q.value = 0.8
      const am = c.createGain(); am.gain.value = 0.5
      L.lfo = c.createOscillator(); L.lfo.type = 'square'; L.lfo.frequency.value = 31
      const lg = c.createGain(); lg.gain.value = 0.45
      L.lfo.connect(lg).connect(am.gain); L.lfo.start()
      const lfo2 = c.createOscillator(); lfo2.type = 'sawtooth'; lfo2.frequency.value = 7.3
      const lg2 = c.createGain(); lg2.gain.value = 0.25
      lfo2.connect(lg2).connect(am.gain); lfo2.start()
      L.n.connect(L.bp).connect(am).connect(out)
      L.n3 = this._src(this.pink, true)
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900
      const pg = c.createGain(); pg.gain.value = 0.35
      L.n3.connect(lp).connect(pg).connect(out)
      L.n.start(); L.n3.start()
    } else if (name === 'press') {
      L.o.frequency.setTargetAtTime(70 + param * 60, t, 0.1)
      L.bp.frequency.setTargetAtTime(500 + param * 900, t, 0.1)
    }
  }

  // stereo position of the cloth (-1 left .. 1 right), follows the cursor
  setPan(name, x) {
    const L = this.loops[name]
    if (L && L.pan) L.pan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, x)), this.ctx.currentTime, 0.08)
  }

  // ---------- one-shots ----------
  _env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(peak, t + a)
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
  }
  _burst({ type = 'bandpass', f0 = 1500, f1 = null, q = 1, dur = 0.08, peak = 0.5, buf = 'noise', delay = 0 }) {
    if (!this.ctx) return
    const t = this.ctx.currentTime + delay
    const s = this._src(buf === 'pink' ? this.pink : this.noise)
    const f = this.ctx.createBiquadFilter(); f.type = type; f.Q.value = q
    f.frequency.setValueAtTime(f0, t)
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur)
    const g = this.ctx.createGain()
    this._env(g, t, 0.004, peak, dur)
    s.connect(f).connect(g).connect(this.master)
    s.start(t, Math.random()); s.stop(t + dur + 0.05)
  }
  _tone({ f0 = 400, f1 = 100, dur = 0.1, peak = 0.4, type = 'sine', delay = 0 }) {
    if (!this.ctx) return
    const t = this.ctx.currentTime + delay
    const o = this.ctx.createOscillator(); o.type = type
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
    const g = this.ctx.createGain()
    this._env(g, t, 0.003, peak, dur)
    o.connect(g).connect(this.master)
    o.start(t); o.stop(t + dur + 0.05)
  }

  click(v = 1) {
    this._burst({ type: 'highpass', f0: 3200, dur: 0.02, peak: 0.35 * v })
    this._tone({ f0: 2300, f1: 1800, dur: 0.025, peak: 0.12 * v })
  }
  // vacuum: wet slurp + soft pop as the plug leaves the pore
  slurp(size = 1) {
    this._burst({ f0: 1700, f1: 380, q: 3, dur: 0.22, peak: 0.55 * size, buf: 'pink' })
    this._tone({ f0: 520, f1: 90, dur: 0.1, peak: 0.45 * size })
    this._burst({ f0: 1300, q: 1.2, dur: 0.05, peak: 0.25, delay: 0.02 })
  }
  // tweezers: small plucking "tk-pop"
  pluck(size = 1) {
    this._burst({ type: 'highpass', f0: 2600, dur: 0.02, peak: 0.3 })
    this._tone({ f0: 380, f1: 120, dur: 0.07, peak: 0.4 * size, delay: 0.015 })
    this._burst({ f0: 900, f1: 300, q: 2, dur: 0.12, peak: 0.3 * size, buf: 'pink', delay: 0.02 })
  }
  // loop: squishy squeeze
  squelch(size = 1) {
    this._burst({ f0: 380, f1: 1700, q: 4.5, dur: 0.28, peak: 0.55 * size, buf: 'pink' })
    this._tone({ f0: 240, f1: 620, dur: 0.12, peak: 0.28 * size, delay: 0.06 })
    this._tone({ f0: 700, f1: 160, dur: 0.09, peak: 0.3 * size, delay: 0.22 })
  }
  // lancet: crisp prick + tiny hiss
  prick() {
    this._burst({ type: 'highpass', f0: 5200, dur: 0.018, peak: 0.5 })
    this._burst({ f0: 3200, q: 2, dur: 0.14, peak: 0.16, buf: 'pink', delay: 0.02 })
    this._tone({ f0: 1400, f1: 700, dur: 0.05, peak: 0.1, delay: 0.01 })
  }
  tick() { this._burst({ type: 'highpass', f0: 4200, dur: 0.012, peak: 0.18 }) }
  drop() { this._tone({ f0: 900, f1: 300, dur: 0.06, peak: 0.12 }) }
  release() { this._burst({ type: 'highpass', f0: 2000, dur: 0.03, peak: 0.12 }) }
  plink() { this._tone({ f0: 1100, f1: 760, dur: 0.07, peak: 0.07, type: 'triangle' }) }
  full() { this._tone({ f0: 330, f1: 280, dur: 0.18, peak: 0.1, type: 'triangle' }) }

  // one tiny fabric grain: call repeatedly while the cloth moves (rate follows stroke length)
  rustle(v = 1, pan = 0) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const dur = 0.07 + Math.random() * 0.1
    const s = this._src(this.pink)
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'
    f.frequency.value = 900 + Math.random() * 1500; f.Q.value = 0.5 + Math.random() * 0.5
    const g = this.ctx.createGain()
    this._env(g, t, 0.02 + Math.random() * 0.02, (0.1 + Math.random() * 0.08) * v, dur)
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null
    if (p) { p.pan.value = Math.max(-0.8, Math.min(0.8, pan + (Math.random() - 0.5) * 0.2)); s.connect(f).connect(g).connect(p).connect(this.master) }
    else s.connect(f).connect(g).connect(this.master)
    s.start(t, Math.random()); s.stop(t + dur + 0.1)
  }
  // soft cloth landing on skin
  clothPat() {
    this._burst({ f0: 380, q: 0.7, dur: 0.12, peak: 0.28, buf: 'pink' })
    this._tone({ f0: 150, f1: 70, dur: 0.1, peak: 0.12 })
  }
  // strip laid on the face: gentle pat + tacky smack
  stripPat() {
    this._tone({ f0: 190, f1: 80, dur: 0.12, peak: 0.28 })
    this._burst({ f0: 900, f1: 500, q: 1.4, dur: 0.16, peak: 0.22, buf: 'pink' })
    this._burst({ type: 'highpass', f0: 3000, dur: 0.02, peak: 0.1, delay: 0.05 })
  }
  // strip pressed down: faint crinkle
  crinkle(v = 1) {
    this._burst({ type: 'highpass', f0: 2600 + Math.random() * 1200, dur: 0.03, peak: 0.1 * v })
    this._burst({ f0: 3400, q: 2, dur: 0.05, peak: 0.07 * v, delay: 0.02 })
  }
  // a pore giving way under the strip: stretch, then a soft 'tk'
  stripPop(size = 1) {
    this._tone({ f0: 300, f1: 760, dur: 0.07, peak: 0.12 * size, type: 'triangle' })
    this._burst({ type: 'highpass', f0: 3600, dur: 0.014, peak: 0.34 * size, delay: 0.065 })
    this._tone({ f0: 420, f1: 110, dur: 0.06, peak: 0.26 * size, delay: 0.068 })
  }
  // pore tugged but not freed
  stripTug() { this._tone({ f0: 280, f1: 520, dur: 0.09, peak: 0.07, type: 'triangle' }) }
  // strip lets go of the skin at the very end
  stripLift() {
    this._burst({ f0: 1200, f1: 3200, q: 1, dur: 0.2, peak: 0.2, buf: 'pink' })
  }

  silenceLoops() { for (const n of Object.keys(this.loops)) this.setLoop(n, 0) }
}
