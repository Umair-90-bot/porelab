// DEV ONLY. Keeps the last few errors so a dev note can say what was going wrong when it was written.
const MAX = 20
const entries = []
let installed = false

const fmt = (v) => {
  try {
    if (v instanceof Error) return v.stack || v.message
    if (typeof v === 'string') return v
    return JSON.stringify(v)
  } catch { return String(v) }
}
const push = (level, message) => {
  entries.push({ t: new Date().toISOString(), level, message: String(message).slice(0, 800) })
  if (entries.length > MAX) entries.shift()
}

export function installDevLog() {
  if (installed || typeof window === 'undefined') return
  installed = true
  const orig = console.error
  console.error = (...args) => {
    try { push('console.error', args.map(fmt).join(' ')) } catch { /* never break logging */ }
    orig.apply(console, args)
  }
  window.addEventListener('error', (e) => push('window.onerror', `${e.message} @ ${e.filename}:${e.lineno}:${e.colno}`))
  window.addEventListener('unhandledrejection', (e) => push('unhandledrejection', fmt(e.reason)))
}

export const recentErrors = () => entries.slice()
