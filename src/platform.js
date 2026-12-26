export const platform = {
  sdk: globalThis.ytgame?.IN_PLAYABLES_ENV ? globalThis.ytgame : null,
  data: null,
  writable: false,
  paused: false,
  enabled: true,
  update() {},
  loadTimeoutMs: 4000,
  saveAttempts: 3,
  async timed(promise, ms, label) {
    let timer
    try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms) })]) }
    finally { clearTimeout(timer) }
  },
  async init() {
    if (!this.sdk) return
    const { system, game } = this.sdk
    game.firstFrameReady()
    this.enabled = system.isAudioEnabled()
    system.onAudioEnabledChange(enabled => { this.enabled = enabled; this.update() })
    system.onPause(() => { this.paused = true; this.update() })
    system.onResume(() => { this.paused = false; this.update() })
    try {
      this.data = await this.timed(game.loadData(), this.loadTimeoutMs, 'Cloud load')
      this.writable = true
    } catch (error) { this.loadError = error; this.sdk.health?.logWarning(); setTimeout(() => this.sdk.health?.logWarning(), 0) }
  },
  async submitBest(value) {
    if (!this.sdk || !this.writable || !Number.isSafeInteger(value) || value < 1) return
    try {
      await this.sdk.engagement.sendScore({ value })
      this.submitted = value
    } catch { this.sdk.health?.logWarning() }
  },
  save(data) {
    if (!this.writable) return
    this.pending = data
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 400)
  },
  async flush() {
    clearTimeout(this.timer)
    if (!this.pending || this.saving) return
    this.saving = true
    const data = this.pending
    this.pending = null
    try {
      let error
      for (let attempt = 0; attempt < this.saveAttempts; attempt++) {
        try { await this.sdk.game.saveData(data); error = null; break }
        catch (e) { error = e; if (attempt + 1 < this.saveAttempts) await new Promise(r => setTimeout(r, 250 * (attempt + 1))) }
      }
      if (error) throw error
      this.data = data
      const { best } = JSON.parse(data)
      if (best > (this.submitted || 0) && !this.paused) await this.submitBest(best)
    } catch { this.pending ??= data; this.sdk.health?.logWarning() }
    finally { this.saving = false }
    if (this.pending && this.pending !== data) this.save(this.pending)
  }
}
