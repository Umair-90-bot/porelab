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

  let ready = false
  const unsubscribe = useStore.subscribe(s => {
    if (!s.sessionKey || s.paused) return
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (ready || useStore.getState().paused || !useStore.getState().sessionKey) return
      ready = true
      unsubscribe()
      platform.sdk?.game.gameReady()
    }))
  })
}
