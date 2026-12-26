import { platform } from '../platform.js'
import { useEffect, useRef } from 'react'
import { useStore } from '../store.js'

const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`

function rows(r) {
  return [
    ['Longest thread', r.longest ? `${r.longest.toFixed(1)} mm` : '—'],
    ['On the strip', r.onStrip],
    ['Suctioned', r.byTool.vacuum || 0],
    ['Pulled with tweezers', r.byTool.tweezers || 0],
    ['Squeezed out', r.byTool.loop || 0],
    ['Opened with lancet', r.opened],
    ['Still left', r.left],
    ['Time', fmtTime(r.seconds)],
  ]
}

function loadImg(src) {
  return new Promise((res) => {
    if (!src) return res(null)
    const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src
  })
}

// Draw the shareable card (portrait, like a receipt) and return it as a PNG blob.
async function renderCard(r) {
  const W = 900, H = 1280
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')
  g.fillStyle = '#ece9e1'; g.fillRect(0, 0, W, H)
  g.fillStyle = '#26211d'; g.font = '700 40px Manrope, system-ui, sans-serif'; g.fillText('Pore extraction', 54, 90)
  g.fillStyle = '#7b736b'; g.font = '500 22px Manrope, system-ui, sans-serif'
  g.textAlign = 'right'; g.fillText(r.character === 'male' ? 'Male model' : 'Female model', W - 54, 88); g.textAlign = 'left'
  const [b, a] = await Promise.all([loadImg(r.before), loadImg(r.after)])
  const iw = 380, ih = 380, y0 = 130
  for (const [img, x, label] of [[b, 54, 'Before'], [a, W - 54 - iw, 'After']]) {
    g.fillStyle = '#d9d4ca'; g.fillRect(x, y0, iw, ih)
    if (img) {
      const s = Math.max(iw / img.width, ih / img.height)
      g.save(); g.beginPath(); g.rect(x, y0, iw, ih); g.clip()
      g.drawImage(img, x + (iw - img.width * s) / 2, y0 + (ih - img.height * s) / 2, img.width * s, img.height * s)
      g.restore()
    }
    g.fillStyle = '#7b736b'; g.font = '500 20px Manrope, system-ui, sans-serif'; g.fillText(label, x, y0 + ih + 32)
  }
  g.fillStyle = '#7b736b'; g.font = '500 22px Manrope, system-ui, sans-serif'; g.fillText('Pores removed', 54, 640)
  g.fillStyle = '#26211d'; g.font = '300 190px Manrope, system-ui, sans-serif'; g.fillText(String(r.removed), 50, 810)
  g.fillStyle = '#7b736b'; g.font = '500 26px Manrope, system-ui, sans-serif'; g.fillText(`of ${r.total}`, 54, 856)
  let y = 930
  g.font = '500 26px Manrope, system-ui, sans-serif'
  for (const [k, v] of rows(r)) {
    g.fillStyle = '#7b736b'; g.textAlign = 'left'; g.fillText(k, 54, y)
    g.fillStyle = '#26211d'; g.textAlign = 'right'; g.fillText(String(v), W - 54, y)
    g.strokeStyle = '#d3cec3'; g.beginPath(); g.moveTo(54, y + 14); g.lineTo(W - 54, y + 14); g.stroke()
    y += 42
  }
  g.textAlign = 'left'; g.fillStyle = '#9a9288'; g.font = '500 18px Manrope, system-ui, sans-serif'
  g.fillText('Visual simulation — not a medical or skincare device.', 54, H - 40)
  return new Promise((res) => c.toBlob(res, 'image/png'))
}

export default function Results() {
  const results = useStore((s) => s.results)
  const resetSession = useStore((s) => s.resetSession)
  const ref = useRef()
  useEffect(() => { if (results) ref.current?.focus() }, [results])
  if (!results) return null
  const r = results

  const save = async () => {
    const blob = await renderCard(r)
    if (!blob) return
    const file = new File([blob], 'pore-extraction.png', { type: 'image/png' })
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Pore extraction' }); return }
    } catch (error) { if (error?.name === 'AbortError') return }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = 'pore-extraction.png'; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const close = () => useStore.getState().setResults(null)

  return (
    <div className="results-wrap" role="dialog" aria-modal="true" aria-label="Results">
      <div className="results" tabIndex={-1} ref={ref}>
        <h2>{r.left ? "Treatment summary" : "All clear"} <small>{r.character === 'male' ? 'Male model' : 'Female model'}</small></h2>
        <div className="ba">
          <figure>{r.before ? <img src={r.before} alt="Before" /> : <div className="ph" />}<figcaption>Before</figcaption></figure>
          <figure>{r.after ? <img src={r.after} alt="After" /> : <div className="ph" />}<figcaption>After</figcaption></figure>
        </div>
        <div className="big"><span>Pores removed</span><strong>{r.removed}</strong><em>of {r.total}</em></div>
        <progress style={{width:"100%",accentColor:"#d5a087"}} aria-label="Treatment complete" value={r.removed} max={r.total || 1} />
        <dl>{rows(r).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="actions">
          {!platform.sdk && <button className="primary" onClick={save}>Save / share image</button>}
          <button onClick={() => { close(); resetSession() }}>Play again</button>
          <button onClick={close}>See what’s left</button>
        </div>
      </div>
    </div>
  )
}
