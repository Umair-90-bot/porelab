import { sim } from './sim.js'
import { useStore } from './store.js'

export const shots = { before: null }

// Grab the "before" picture once a fresh session has settled on the full-face view.
export function captureBefore() {
  shots.before = null
  setTimeout(() => {
    const st = useStore.getState()
    if (st.region === 'full' && sim.capture) shots.before = sim.capture()
  }, 1900) // the towel needs a moment to fall away and the skin a moment to settle
}

// Fly back to the full face, take the "after" picture, then open the results card.
export async function finishTreatment() {
  const st = useStore.getState()
  if (st.results || st.finishing) return
  useStore.setState({ finishing: true })
  st.resetView()
  sim.audio.silenceLoops()
  await new Promise((r) => setTimeout(r, 1300))
  const after = sim.capture ? sim.capture() : null
  const s = useStore.getState()
  const removed = Object.values(s.stats.removed).reduce((a, b) => a + b, 0)
  const total = Object.values(s.stats.total).reduce((a, b) => a + b, 0)
  useStore.setState({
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
