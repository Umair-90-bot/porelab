import { useStore } from './store.js'
import { platform } from './platform.js'
import { sim } from './sim.js'

export function connectLifecycle() {
  let pausedAt = null
  platform.update = () => {
    const paused = platform.sdk ? platform.paused : document.hidden
    sim.audio.block(paused || !platform.enabled)
    if (paused === useStore.getState().paused) return
    document.getElementById('root').inert = paused
    if (paused) {
      pausedAt = performance.now()
      if (sim.audio.ctx?.state === 'running') sim.audio.ctx.suspend().catch(() => {})
      Object.assign(sim.input, { down: false, inside: false, pressed: false, released: true })
      sim.audio.silenceLoops()
      platform.flush()
      useStore.setState({ paused })
    } else {
      sim.audio.ctx?.resume().catch(() => {})
      const elapsed = performance.now() - pausedAt
      useStore.setState(s => ({ paused, run: { ...s.run, startedAt: s.run.startedAt + elapsed } }))
    }
  }
  if (!platform.sdk) document.addEventListener('visibilitychange', platform.update)
  platform.update()
}

// A committed menu is interactive even while the optional 3D preview is streaming.
// Cross-origin offscreen frames can defer requestAnimationFrame indefinitely.
export function menuMounted() {
  if (platform.ready || useStore.getState().paused) return
  platform.ready = true
  performance.mark('menu-ready')
  platform.sdk?.game.gameReady()
}
