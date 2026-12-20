import { useCallback, useEffect, useRef, useState } from 'react'
import { sim } from '../sim.js'
import { collectContext } from './context.js'
import { recentErrors } from './devlog.js'

// DEV ONLY – this file is never part of a production build (see main.jsx).
// F1  → screenshot of the current frame FIRST, then open the note window.
// Esc → close, the game carries on. While open, the game ignores all input.

const css = `
.devchat-backdrop{position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,.12)}
.devchat{position:fixed;z-index:9999;left:14px;bottom:14px;width:min(380px,calc(100vw - 28px));padding:12px;border:1px solid #4a4e5a;border-radius:12px;background:#15171c;color:#e8eaee;font:13px/1.4 system-ui,sans-serif;box-shadow:0 14px 50px rgba(0,0,0,.6)}
.devchat h4{margin:0 0 8px;font-size:12px;letter-spacing:.06em;color:#e6c46c;display:flex;justify-content:space-between}
.devchat h4 span{color:#7e8493;font-weight:400;letter-spacing:0}
.devchat .thumb{display:block;width:100%;max-height:150px;object-fit:contain;border-radius:8px;background:#0c0d10;margin-bottom:8px}
.devchat .nothumb{padding:18px;text-align:center;border-radius:8px;background:#0c0d10;color:#7e8493;margin-bottom:8px}
.devchat textarea{width:100%;box-sizing:border-box;min-height:70px;resize:vertical;padding:8px;border:1px solid #3a3d47;border-radius:8px;background:#0e1014;color:inherit;font:inherit}
.devchat .row{display:flex;gap:8px;align-items:center;margin-top:8px}
.devchat .hint{flex:1;color:#7e8493;font-size:11px}
.devchat button{padding:7px 14px;border:0;border-radius:8px;background:#e6c46c;color:#2a2108;font-weight:700;cursor:pointer}
.devchat button.ghost{background:#272a32;color:#c9ccd4}
.devchat button:disabled{opacity:.45;cursor:default}
.devchat .ok{color:#8fd19e}.devchat .err{color:#ff8f8f}
.devchat-fab{position:fixed;z-index:9990;left:10px;bottom:10px;width:34px;height:34px;border-radius:50%;border:1px solid #4a4e5a;background:rgba(21,23,28,.7);color:#e6c46c;cursor:pointer;opacity:.55;font-size:15px}
.devchat-fab:hover{opacity:1}
`

function releaseGameInput() {
  const inp = sim.input
  if (inp.down) inp.released = true
  inp.down = false
  inp.inside = false
  sim.audio.silenceLoops()
}

export default function DevChat() {
  const [open, setOpen] = useState(false)
  const [shot, setShot] = useState(null)
  const [note, setNote] = useState('')
  const [status, setStatus] = useState({ kind: 'idle' })
  const areaRef = useRef(null)
  const ctxRef = useRef(null)

  const close = useCallback(() => {
    sim.devChatOpen = false
    setOpen(false)
  }, [])

  const openChat = useCallback(() => {
    if (sim.devChatOpen) return
    // 1) capture first: at this moment no chat element exists, and it is DOM anyway, never inside the WebGL frame
    let dataUrl = null
    try { dataUrl = sim.capture ? sim.capture('image/png') : null } catch (e) { console.error('[devchat] screenshot failed', e) }
    ctxRef.current = collectContext()
    // 2) only then block the game and show the window
    sim.devChatOpen = true
    releaseGameInput()
    setShot(dataUrl)
    setNote('')
    setStatus({ kind: 'idle' })
    setOpen(true)
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'F1') { e.preventDefault(); e.stopPropagation(); openChat() }
      else if (e.key === 'Escape' && sim.devChatOpen) { e.preventDefault(); e.stopPropagation(); close() }
    }
    window.addEventListener('keydown', onKey, true) // capture phase: runs before any game handler
    return () => window.removeEventListener('keydown', onKey, true)
  }, [openChat, close])

  useEffect(() => { if (open) areaRef.current?.focus() }, [open])
  useEffect(() => () => { sim.devChatOpen = false }, [])

  const send = async () => {
    const text = note.trim()
    if (!text || status.kind === 'saving') return
    setStatus({ kind: 'saving' })
    try {
      const res = await fetch('/__devnotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Devnotes': '1' },
        body: JSON.stringify({ note: text, screenshot: shot, context: { ...ctxRef.current, errors: recentErrors() } }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || `${res.status} ${res.statusText}`)
      setStatus({ kind: 'saved', id: j.id })
      setTimeout(close, 1100)
    } catch (e) {
      setStatus({ kind: 'error', message: String(e.message || e) })
    }
  }

  const onAreaKey = (e) => {
    e.stopPropagation() // typing must never reach the game's shortcut handlers
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() }
  }

  return (
    <>
      <style>{css}</style>
      {!open && <button className="devchat-fab" title="Dev note (F1)" aria-label="Dev note" onClick={openChat}>✎</button>}
      {open && (
        <>
          <div className="devchat-backdrop" />
          <div className="devchat" role="dialog" aria-label="Developer note">
            <h4>DEV NOTE <span>F1 opens · Esc closes</span></h4>
            {shot ? <img className="thumb" src={shot} alt="Screenshot attached to this note" /> : <div className="nothumb">No screenshot available</div>}
            <textarea
              ref={areaRef} value={note} placeholder="What's wrong here?" maxLength={4000}
              onChange={(e) => setNote(e.target.value)} onKeyDown={onAreaKey} onKeyUp={(e) => e.stopPropagation()}
            />
            <div className="row">
              <span className={`hint ${status.kind === 'saved' ? 'ok' : status.kind === 'error' ? 'err' : ''}`}>
                {status.kind === 'saved' ? `Saved ✓ ${status.id}` : status.kind === 'error' ? `Not saved: ${status.message}` : status.kind === 'saving' ? 'Saving…' : 'Enter sends · Shift+Enter new line'}
              </span>
              <button className="ghost" onClick={close}>Close</button>
              <button onClick={send} disabled={!note.trim() || status.kind === 'saving' || status.kind === 'saved'}>Send</button>
            </div>
          </div>
        </>
      )}
    </>
  )
}
