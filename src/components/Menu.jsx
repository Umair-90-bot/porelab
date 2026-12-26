import { platform } from '../platform.js'
import { useEffect, useRef } from 'react'
import { useStore } from '../store.js'
import { COMPLEXIONS, DENSITY } from '../data/regions.js'

export default function Menu({ onReady }) {
  const s = useStore()
  useEffect(() => {
    if (!s.paused && !s.started) onReady?.()
  }, [s.paused, s.started, onReady])
  const startRef = useRef(null)
  useEffect(() => { if (!s.started) startRef.current?.focus({ preventScroll: true }) }, [s.started])
  if (s.started) return null
  return (
    <div className="menu-wrap" role="dialog" aria-modal="true" aria-label="Start menu">
      <div className="menu">
        <header className="menu-head">
          <span className="brand-mark">✦</span>
          <div><h1>PoreLab</h1><p>{s.best ? 'Best session - ' + s.best + (s.best === 1 ? ' pore cleared' : ' pores cleared') : '3D extraction studio - headphones recommended'}</p></div>
        </header>

        <section>
          <h3>Face</h3>
          <div className="faces">
            {[['female', 'Female model', 'Soft, youthful features'], ['male', 'Male model', 'Defined, youthful features']].map(([k, name, sub]) => (
              <button key={k} className={`face ${s.character === k ? 'on' : ''}`} onClick={() => s.setCharacter(k)} aria-pressed={s.character === k}>
                <b>{name}</b><small>{sub}</small>
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Skin tone</h3>
          <div className="swatches">
            {Object.entries(COMPLEXIONS).map(([k, c]) => (
              <button key={k} className={`swatch big ${s.complexion === k ? 'on' : ''}`} style={{ background: c.color }} onClick={() => s.setComplexion(k)} title={c.label} aria-label={c.label} />
            ))}
          </div>
        </section>

        <section>
          <h3>Skin condition</h3>
          <div className="seg">
            {Object.entries(DENSITY).map(([k, d]) => (
              <button key={k} className={s.density === k ? 'on' : ''} onClick={() => s.setDensity(k)}><b>{d.label}</b><small>{d.hint}</small></button>
            ))}
          </div>
        </section>

        <div className="menu-actions">
          <button className="start" ref={startRef} onClick={s.startGame}>{s.run.startedAt && Object.keys(s.stats.removed).length ? "Resume session" : "Begin session"} ▸</button>
          <button className="soundtoggle" onClick={() => s.setTowelPrep(!s.towelPrep)} aria-pressed={s.towelPrep}>{s.towelPrep ? '♨ Warm towel preparation on' : '♨ Warm towel preparation off'}</button>
          <div className="soundrow">
            {!platform.sdk && <button className="soundtoggle" onClick={() => s.setMuted(!s.muted)} aria-pressed={!s.muted}>{s.muted ? '🔇 Sound off' : '🔊 Sound on'}</button>}
            <button className="soundtoggle" onClick={() => s.setAmbient(!s.ambient)} aria-pressed={s.ambient}>{s.ambient ? '🌙 Calm ambience on' : '🌙 Calm ambience off'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
