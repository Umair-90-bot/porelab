export const platform = {
  sdk: globalThis.ytgame?.IN_PLAYABLES_ENV ? globalThis.ytgame : null,
  data: null,
  writable: false,
  paused: false,
  enabled: true,
  update() {},
  async init() {
    if (!this.sdk) return
    const { system, game } = this.sdk
    game.firstFrameReady()
    this.enabled = system.isAudioEnabled()
    system.onAudioEnabledChange(enabled => { this.enabled = enabled; this.update() })
    system.onPause(() => { this.paused = true; this.update() })
    system.onResume(() => { this.paused = false; this.update() })
    try {
      this.data = await game.loadData()
      this.writable = true
    } catch { this.sdk.health?.logWarning() }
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
      await this.sdk.game.saveData(data)
      this.data = data
      const { best } = JSON.parse(data)
      if (best > (this.submitted || 0) && !this.paused) await this.submitBest(best)
    } catch { this.pending ??= data; this.sdk.health?.logWarning() }
    finally { this.saving = false }
    if (this.pending && this.pending !== data) this.save(this.pending)
  }
}
