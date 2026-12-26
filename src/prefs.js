import { platform } from './platform.js'
// Remembers the last menu choices between visits (face, skin tone, hair, blemish amount, sound).
const KEY = 'asmr3d.prefs.v1'
const FIELDS = ['character', 'complexion', 'density', 'muted', 'volume', 'ambient', 'towelPrep', 'best', 'active']

export function loadPrefs() {
  try {
    const raw = platform.sdk ? platform.data : typeof localStorage !== 'undefined' && localStorage.getItem(KEY)
    const o = raw ? JSON.parse(raw) : {}
    const out = {}
    for (const k of FIELDS) if (o[k] !== undefined) out[k] = o[k]
    return out
  } catch { return {} }
}

export function savePrefs(state) {
  try {
    const o = {}
    for (const k of FIELDS) o[k] = state[k]
    if (platform.sdk) return platform.save(JSON.stringify(o))
    localStorage.setItem(KEY, JSON.stringify(o))
  } catch { /* private mode / storage full: the menu simply won't remember */ }
}
