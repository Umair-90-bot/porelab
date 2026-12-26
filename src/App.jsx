import { platform } from './platform.js'
import { lazy, Suspense, useEffect } from 'react'
import { menuMounted } from './lifecycle.js'
import { useStore, TOOLS } from './store.js'
import { BLEMISH_TYPES, TYPE_ORDER } from './lib/blemishTypes.js'
import { REGION_LABELS, REGION_LIST, COMPLEXIONS } from './data/regions.js'
import { sim } from './sim.js'
import Results from './components/Results.jsx'
import Menu from './components/Menu.jsx'
import { savePrefs } from './prefs.js'
import { finishTreatment, captureBefore } from './finish.js'
import './App.css'

const Scene = lazy(() => import('./components/Scene.jsx'))

function Sidebar() {
  const s = useStore()
  return (
    <aside className={`sidebar ${s.panel === 'menu' ? 'open' : ''}`}>
      <button className="sheet-close" onClick={() => s.setPanel(null)} aria-label="Close">✕</button>
      <div className="panel-heading">CHARACTER</div>
      <div className="seg">
        {['female', 'male'].map((c) => (
          <button key={c} className={s.character === c ? 'on' : ''} onClick={() => s.setCharacter(c)}>{c === 'female' ? 'Female' : 'Male'}</button>
        ))}
      </div>
      <div className="swatches" title="Complexion">
        {Object.entries(COMPLEXIONS).map(([k, c]) => (
          <button key={k} className={`swatch ${s.complexion === k ? 'on' : ''}`} style={{ background: c.color }} onClick={() => s.setComplexion(k)} title={c.label} aria-label={c.label} />
        ))}
      </div>

      <div className="tools-block">
        <div className="panel-heading tools-heading">TREATMENT TOOLS</div>
        {TOOLS.map((t, i) => (
          <button key={t.id} className={`tool ${s.tool === t.id ? 'selected' : ''}`} onClick={() => s.setTool(t.id)}>
            <span className="tool-icon">{t.icon}</span>
            <span><b>{t.name}</b><small>{t.desc}</small></span>
            <kbd>{i + 1}</kbd>
          </button>
        ))}
      </div>

      <div className="panel-heading tools-heading">AUDIO</div>
      <div className="audio-row">
        {!platform.sdk && <button className={`mute ${s.muted ? 'on' : ''}`} onClick={() => s.setMuted(!s.muted)} title="Mute">{s.muted ? '🔇' : '🔊'}</button>}
        <input type="range" min="0" max="1" step="0.01" value={s.volume} onChange={(e) => s.setVolume(parseFloat(e.target.value))} aria-label="Volume" />
      </div>

      <button className="reset-button" onClick={() => { s.openMenu() }}>⌂ &nbsp; Main menu</button>
      <button className="reset-button" onClick={() => { if (window.confirm('Reset this treatment? Your current progress will be lost.')) { s.setPanel(null); s.resetSession() } }}>↻ &nbsp; Reset treatment</button>
    </aside>
  )
}

function Rightbar() {
  const { stats, chamber, emptyChamber, character, panel, setPanel, run } = useStore()
  const total = Object.values(stats.total).reduce((a, b) => a + b, 0)
  const removed = Object.values(stats.removed).reduce((a, b) => a + b, 0)
  return (
    <aside className={`rightbar ${panel === 'stats' ? 'open' : ''}`}>
      <button className="sheet-close" onClick={() => setPanel(null)} aria-label="Close">✕</button>
      <div className="panel-heading">SESSION</div>
      <div className="stat-card">
        <small>EXTRACTED</small>
        <strong>{String(removed).padStart(3, '0')}<span className="of"> / {String(total).padStart(3, '0')}</span></strong>
        <div className="progress"><span style={{ width: `${total ? (removed / total) * 100 : 0}%` }} /></div>
        <small className="sub">{stats.opened} opened with lancet · {run.onStrip} on strips</small>
      </div>

      <div className="panel-heading detail-heading">BY TYPE</div>
      <div className="types">
        {TYPE_ORDER.map((t) => (
          <div key={t} className="type-row">
            <span className="dot" style={{ background: BLEMISH_TYPES[t].color }} />
            <span>{BLEMISH_TYPES[t].label}</span>
            <b>{stats.removed[t] || 0}/{stats.total[t] || 0}</b>
          </div>
        ))}
      </div>

      <div className="panel-heading detail-heading">REMAINING BY AREA</div>
      <div className="types">
        {REGION_LIST.map((r) => (
          <div key={r} className="type-row"><span>{REGION_LABELS[r]}</span><b>{stats.remainingByRegion[r] ?? 0}</b></div>
        ))}
      </div>

      <div className="panel-heading detail-heading">VACUUM CHAMBER</div>
      <div className="chamber">
        <div className="gauge"><span style={{ height: `${chamber.fill * 100}%`, background: chamber.color }} /></div>
        <div>
          <b>{Math.round(chamber.fill * 100)}%</b>
          <small>{chamber.count} collected</small>
          <button className="mini" onClick={emptyChamber} disabled={chamber.fill === 0}>Empty</button>
        </div>
      </div>
      <div className="disclaimer">VISUAL SIMULATION<br />Not a medical or skincare device.<br />{character === 'male' ? 'Male' : 'Female'} model</div>
    </aside>
  )
}

function Dock() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  return (
    <nav className="dock" aria-label="Tools">
      {TOOLS.map((t) => (
        <button key={t.id} className={tool === t.id ? 'on' : ''} onClick={() => setTool(t.id)} aria-label={t.name} aria-pressed={tool === t.id}>
          <span className="ico">{t.icon}</span>
          <span className="lbl">{t.name.replace('Extraction ', '').replace('Micro ', '').replace('Cleansing ', '')}</span>
        </button>
      ))}
    </nav>
  )
}

function Hud() {
  const { stats, setPanel, finishing, results, towelOn } = useStore()
  const total = Object.values(stats.total).reduce((a, b) => a + b, 0)
  const removed = Object.values(stats.removed).reduce((a, b) => a + b, 0)
  return (
    <>
      <div className="hud">
        <button className="chip panel-toggle" onClick={() => setPanel('menu')} aria-label="Menu">☰</button>
        <button className="chip count" onClick={() => setPanel('stats')} aria-label="Session details">
          <strong>{removed}</strong><span>/ {total}</span>
          <i className="bar"><b style={{ width: `${total ? (removed / total) * 100 : 0}%` }} /></i>
        </button>
      </div>
      {towelOn
        ? <button className="chip finish" onClick={() => { sim.towel.auto = true }}>Lift towel ▴</button>
        : <button className="chip finish" disabled={finishing || !!results || !total} onClick={finishTreatment}>{finishing ? 'Developing…' : 'Finish'}</button>}
    </>
  )
}

function ViewportOverlay() {
  const s = useStore()
  return (
    <>
      <div className="regionbar">
        <button className={s.region === 'full' ? 'on' : ''} onClick={s.resetView}>{REGION_LABELS.full}</button>
        {REGION_LIST.map((r) => (
          <button key={r} className={s.region === r ? 'on' : ''} onClick={() => s.focusRegion(r)}>{REGION_LABELS[r]}{s.stats.remainingByRegion[r] === 0 ? ' \u2713' : ''}</button>
        ))}
      </div>
      <div className="viewctl">
        <button className="arrow" onClick={() => s.nudgeView(-0.15, 0)} title="Rotate left (←)">◀</button>
        <div className="col arrow">
          <button onClick={() => s.nudgeView(0, -0.1)} title="Look up (↑)">▲</button>
          <button onClick={() => s.nudgeView(0, 0.1)} title="Look down (↓)">▼</button>
        </div>
        <button className="arrow" onClick={() => s.nudgeView(0.15, 0)} title="Rotate right (→)">▶</button>
        <span className="sep arrow" />
        <button onClick={() => s.zoomView(1)} title="Zoom in (+)">＋</button>
        <button onClick={() => s.zoomView(-1)} title="Zoom out (−)">－</button>
        <button onClick={s.resetView} title="Reset view (0)">⌂</button>
      </div>
    </>
  )
}

const COARSE = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches

function HintBar() {
  const hint = useStore((s) => s.hint)
  return <div className={`hintbar ${hint.tone}`}>{hint.text || (COARSE ? 'Touch the face to begin' : 'Move over the face to begin')}</div>
}

export default function App() {
  const sessionKey = useStore((s) => s.sessionKey)
  useEffect(() => {
    const onKey = (e) => {
      if (useStore.getState().results || useStore.getState().paused || sim.devChatOpen || sim.menuOpen || (e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) return
      if (e.key === 'Enter' && useStore.getState().towelOn && sim.towel) { sim.towel.auto = true; return } // keyboard way to lift the towel
      const i = parseInt(e.key, 10)
      if (i >= 1 && i <= TOOLS.length) useStore.getState().setTool(TOOLS[i - 1].id)
      if (!platform.sdk && (e.key === 'm' || e.key === 'M')) useStore.getState().setMuted(!useStore.getState().muted)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const started = useStore((s) => s.started)
  const towelDone = useStore((s) => s.towelDone)
  useEffect(() => { if (sessionKey && towelDone && useStore.getState().started) captureBefore() }, [sessionKey, towelDone, started])

  // the start menu owns the keyboard and the mouse until a session begins
  useEffect(() => {
    sim.menuOpen = !started
    if (!started) { sim.input.down = false; sim.input.inside = false; sim.audio.silenceLoops() }
  }, [started])
  useEffect(() => {
    sim.menuOpen = !useStore.getState().started
    return useStore.subscribe((s, prev) => {
      if (['started', 'character', 'complexion', 'density', 'towelPrep', 'muted', 'volume', 'ambient', 'best', 'sessionKey', 'stats', 'run', 'chamber', 'towelDone', 'active', 'tutorialStep'].some((k) => s[k] !== prev[k])) {
        const active = s.sessionKey && s.started ? { version: 1, character: s.character, density: s.density, removedIds: sim.blemishes.filter(b => b.removed).map(b => b.id), stats: s.stats, run: s.run, chamber: s.chamber, elapsed: Math.max(0, performance.now() - s.run.startedAt), tutorialStep: s.tutorialStep } : s.active
        savePrefs({ ...s, active })
      }
    })
  }, [])
  const panel = useStore((s) => s.panel)
  const locked = useStore(s => !!s.results || s.finishing)

  return (
    <main className={started ? "studio" : "studio setup"}>
      <header className="topbar" inert={locked}>
        <div className="brand"><span className="brand-mark">✦</span><div><strong>PORELAB</strong><small>3D EXTRACTION STUDIO</small></div></div>
        <div className="status"><span className="live-dot" /> {sessionKey ? 'SIMULATION READY' : 'LOADING MODEL…'}</div>
        <button className="menu-btn" onClick={() => useStore.getState().openMenu()}>⌂ Menu</button>
      </header>
      <section className="workspace" inert={locked || !started}>
        <Sidebar />
        <section className="viewport">
          {started && <Hud />}
          {started && <ViewportOverlay />}
          <Suspense fallback={null}><Scene /></Suspense>
          {started && !sessionKey && <div className="preparing" role="status">Preparing face...</div>}
          {started && <HintBar />}
          {started && <Tutorial />}
          {started && <WebGLNotice />}
          {started && <Dock />}
          <div className="zoom-note">LEFT BUTTON · USE TOOL &nbsp;·&nbsp; RIGHT-DRAG · ROTATE &nbsp;·&nbsp; WHEEL · ZOOM</div>
        </section>
        <Rightbar />
        {panel && <div className="scrim" onClick={() => useStore.getState().setPanel(null)} />}
      </section>
      {location.hash === '#perf' && <output id="meter" style={{position:'fixed',top:0,right:0,background:'#111',color:'white',zIndex:100,pointerEvents:'none'}} />}
      <Results />
      <Menu onReady={menuMounted} />
    </main>
  )
}

function WebGLNotice() {
  const status = useStore(s => s.webglStatus)
  return status ? <div className="webgl-notice" role="alert">{status === 'lost' ? 'Graphics paused. Restoring the 3D view…' : '3D graphics are unavailable in this browser. Try reloading in a browser with WebGL enabled.'}</div> : null
}

function Tutorial() {
  const step = useStore(s => s.tutorialStep)
  const advance = useStore(s => s.advanceTutorial)
  const text = ['Welcome to PoreLab. First, lift the warm towel by dragging upward or pressing Enter.', 'Choose a tool from the dock. Vacuum extracts one blemish per press and hold.', 'Explore freely, or finish after an extraction to see your treatment summary.']
  if (step < 0) return null
  return <div className="tutorial-card" role="dialog" aria-label="First treatment guide"><small>FIRST TREATMENT · {step + 1} OF 3</small><p>{text[step]}</p><button onClick={advance}>{step === 2 ? 'Start exploring' : 'Next'}</button><button className="tutorial-skip" onClick={() => useStore.setState({ tutorialStep: -1 })}>Skip guide</button></div>
}
