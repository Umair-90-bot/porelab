import { sim } from './sim.js'
import { useStore } from './store.js'

export const shots = { before: null }

// Grab the "before" picture once a fresh session has settled on the full-face view.
function delayWhilePlaying(callback, ms) {
  let start, timer, remaining = ms
  const resume = () => {
    start = performance.now()
    timer = setTimeout(() => { stop(); callback() }, remaining)
  }
  const stop = useStore.subscribe((next, prev) => {
    if (next.paused === prev.paused) return
    if (!next.paused) resume()
    else { clearTimeout(timer); remaining -= performance.now() - start }
  })
  if (!useStore.getState().paused) resume()
  return () => { stop(); clearTimeout(timer) }
}
let timer
export function captureBefore() {
  if (shots.key === useStore.getState().sessionKey && shots.before) return
  shots.key = useStore.getState().sessionKey
  timer?.()
  shots.before = null
  timer = delayWhilePlaying(() => {
    const st = useStore.getState()
    if (st.started && !st.towelOn && !st.paused && !st.finishing && !st.results && !Object.keys(st.stats.removed).length && sim.capture) shots.before = sim.capture()
  }, 120)
}

// Fly back to the full face, take the "after" picture, then open the results card.
export async function finishTreatment() {
  const st = useStore.getState()
  if (st.results || st.finishing) return
  const progress = Object.values(st.stats.removed).reduce((a, b) => a + b, 0)
  if (!st.sessionKey || progress < 1) {
    useStore.getState().say('Complete at least one extraction before finishing', 'info', 1800)
    return
  }
  useStore.setState({ finishing: true })
  st.resetView()
  sim.audio.silenceLoops()
  await new Promise((r) => delayWhilePlaying(r, 1300))
  const current = useStore.getState()
  if (!current.finishing || current.sessionKey !== st.sessionKey || !current.started) {
    useStore.setState({ finishing: false })
    return
  }
  const after = sim.capture ? sim.capture() : null
  const s = useStore.getState()
  const removed = Object.values(s.stats.removed).reduce((a, b) => a + b, 0)
  const total = Object.values(s.stats.total).reduce((a, b) => a + b, 0)
  useStore.setState({
    best: Math.max(s.best, removed),
    finishing: false,
    results: {
      before: shots.before, after, removed, total,
      left: Math.max(0, total - removed),
      byTool: s.run.byTool, longest: s.run.longest, onStrip: s.run.onStrip, strips: s.run.strips,
      opened: s.stats.opened, seconds: Math.max(1, Math.round((performance.now() - s.run.startedAt) / 1000)),
      character: s.character,
    },
  })
}
