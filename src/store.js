import { platform } from './platform.js'
import { loadPrefs } from './prefs.js'
import { create } from 'zustand'

export const TOOLS = [
  { id: 'vacuum', name: 'Micro vacuum', desc: 'Hold to suck one blemish', icon: '◉' },
  { id: 'tweezers', name: 'Tweezers', desc: 'Grab, then drag away to pull', icon: '⌁' },
  { id: 'loop', name: 'Extraction loop', desc: 'Hold to press & squeeze out', icon: '◎' },
  { id: 'strip', name: 'Peel strip', desc: 'Press on, then drag to peel', icon: '▤' },
  { id: 'lancet', name: 'Lancet', desc: 'Click to open a closed blemish', icon: '✦' },
  { id: 'pad', name: 'Cotton cloth', desc: 'Drag to wipe softly', icon: '▭' },
  { id: 'brush', name: 'Cleansing brush', desc: 'Hold to scrub clean', icon: '✺' },
]

const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback)
const saved = (() => {
  const o = loadPrefs()
  return {
    character: pick(o.character, ['female', 'male'], 'female'),
    complexion: pick(o.complexion, ['fair', 'light', 'medium', 'tan', 'deep'], 'light'),
    density: pick(o.density, ['light', 'normal', 'heavy'], 'normal'),
    best: Number.isSafeInteger(o.best) && o.best > 0 ? o.best : 0,
    active: o.active && o.active.version === 1 && Array.isArray(o.active.removedIds) ? o.active : null,
    muted: !platform.sdk && o.muted === true,
    ambient: o.ambient !== false,
    towelPrep: o.towelPrep !== false,
    volume: typeof o.volume === 'number' && o.volume >= 0 && o.volume <= 1 ? o.volume : 0.7,
  }
})()
const emptyChamber = () => ({ fill: 0, color: '#c9b99a', count: 0 })
const emptyRun = () => ({ byTool: {}, longest: 0, onStrip: 0, strips: 0, startedAt: 0, finishedAt: 0 })

export const useStore = create((set, get) => ({
  // selection
  best: saved.best,
  active: saved.active,
  paused: false,
  webglStatus: '',
  tutorialStep: saved.active?.tutorialStep ?? (saved.best ? -1 : 0),
  started: false, // false → the start menu is showing
  character: saved.character,
  complexion: saved.complexion,
  density: saved.density, // blemish amount: light | normal | heavy (see data/regions.js)
  tool: 'vacuum',
  region: 'full',
  // camera commands (consumed by CameraController)
  viewNonce: 0,
  nudge: null,
  zoomCmd: null,
  // audio
  volume: saved.volume,
  muted: saved.muted,
  ambient: saved.ambient, // quiet ambient chord under the sounds
  towelPrep: saved.towelPrep, // start every session with the warm damp towel on the face
  // session
  sessionNonce: 0,
  sessionKey: null, // set once blemishes have been generated for the current session
  stats: { total: {}, removed: {}, remainingByRegion: {}, opened: 0 },
  run: emptyRun(),
  results: null, // { before, after, ... } while the results card is open
  finishing: false,
  towelOn: false, // the warm towel is on the face (preparation stage)
  towelDone: true, // false from the moment the towel goes on until it is lifted off
  panel: null, // small screens: 'menu' | 'stats' | null
  chamber: emptyChamber(),
  hint: { text: '', tone: 'info', id: 0 },

  setCharacter: (character) => set((s) => s.character === character ? s : {
    character, active: null, region: 'full', viewNonce: s.viewNonce + 1,
    sessionNonce: s.started ? s.sessionNonce : s.sessionNonce + 1,
  }),
  setAmbient: (ambient) => set({ ambient }),
  setTowelPrep: (towelPrep) => set({ towelPrep }),
  startGame: () => set(s => ({ started: true, panel: null, run: { ...s.run, startedAt: performance.now() - (s.elapsed || 0) } })),
  openMenu: () => set(s => ({ elapsed: performance.now() - s.run.startedAt, started: false, panel: null, region: 'full', viewNonce: s.viewNonce + 1 })),
  setComplexion: (complexion) => set({ complexion }),
  setDensity: (density) => set((s) => s.density === density ? s : s.started ? { hint: { ...s.hint, text: 'Finish or reset this treatment before changing skin condition', id: s.hint.id + 1 } } : ({ active: null, density, sessionNonce: s.sessionNonce + 1, chamber: emptyChamber(), sessionKey: null })),
  setTool: (tool) => set({ tool, hint: { text: '', tone: 'info', id: get().hint.id + 1 } }),
  focusRegion: (region) => set((s) => ({ region, viewNonce: s.viewNonce + 1 })),
  resetView: () => set((s) => ({ region: 'full', viewNonce: s.viewNonce + 1 })),
  nudgeView: (dx, dy) => set({ nudge: { dx, dy, id: Math.random() } }),
  zoomView: (dir) => set({ zoomCmd: { dir, id: Math.random() } }),
  setVolume: (volume) => set({ volume }),
  setMuted: (muted) => set({ muted }),
  resetSession: () => set((s) => ({ active: null, sessionNonce: s.sessionNonce + 1, started: false, run: emptyRun(), stats: { total: {}, removed: {}, remainingByRegion: {}, opened: 0 }, elapsed: 0, region: 'full', viewNonce: s.viewNonce + 1, chamber: emptyChamber(), sessionKey: null, results: null, finishing: false })),
  setPanel: (panel) => set((s) => ({ panel: s.panel === panel ? null : panel })),
  setResults: (results) => set({ results }),
  advanceTutorial: () => set(s => ({ tutorialStep: s.tutorialStep >= 0 ? (s.tutorialStep >= 2 ? -1 : s.tutorialStep + 1) : -1 })),

  // called by the simulation
  initStats: (key, total, remainingByRegion) =>
    set({ elapsed: 0, sessionKey: key, stats: { total, removed: {}, remainingByRegion, opened: 0 }, run: { ...emptyRun(), startedAt: performance.now() } }),
  recordExtraction: (type, region, tool = 'vacuum', len = 0) =>
    set((s) => ({
      run: {
        ...s.run,
        byTool: { ...s.run.byTool, [tool]: (s.run.byTool[tool] || 0) + 1 },
        longest: Math.max(s.run.longest, len),
        onStrip: s.run.onStrip + (tool === 'strip' ? 1 : 0),
      },
      stats: {
        ...s.stats,
        removed: { ...s.stats.removed, [type]: (s.stats.removed[type] || 0) + 1 },
        remainingByRegion: { ...s.stats.remainingByRegion, [region]: Math.max(0, (s.stats.remainingByRegion[region] || 0) - 1) },
      },
    })),
  recordStrip: () => set((s) => ({ run: { ...s.run, strips: s.run.strips + 1 } })),
  recordOpened: () => set((s) => ({ stats: { ...s.stats, opened: s.stats.opened + 1 } })),
  addToChamber: (volume, color) =>
    set((s) => {
      const fill = Math.min(1, s.chamber.fill + volume)
      // running colour average so the chamber content tints with what was collected
      const w = Math.min(0.5, volume * 3)
      const mix = (a, b) => Math.round(a + (b - a) * w)
      const p = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
      const a = p(s.chamber.color), b = p(color)
      const hex = '#' + [mix(a[0], b[0]), mix(a[1], b[1]), mix(a[2], b[2])].map((n) => n.toString(16).padStart(2, '0')).join('')
      return { chamber: { fill, color: hex, count: s.chamber.count + 1 } }
    }),
  emptyChamber: () => set({ chamber: emptyChamber() }),
  // hold (ms): keep this message on screen, so routine status updates don't immediately replace a warning
  say: (text, tone = 'info', hold = 0) => {
    const h = get().hint
    const now = performance.now()
    if (h.text === text) return
    if (hold === 0 && h.until && h.until > now) return
    set({ hint: { text, tone, id: h.id + 1, until: hold ? now + hold : 0 } })
  },
}))
