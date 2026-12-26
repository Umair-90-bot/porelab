import { JSDOM } from 'jsdom'
const dom = new JSDOM('<!doctype html><body><div id="root"></div></body>', { url: 'http://localhost:5173/', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Event', 'KeyboardEvent', 'MouseEvent', 'Node', 'localStorage']) { try { globalThis[k] = dom.window[k] } catch { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true }) } }
globalThis.IS_REACT_ACT_ENVIRONMENT = true
localStorage.setItem('asmr3d.prefs.v1', JSON.stringify({ character: 'male', complexion: 'tan', density: 'heavy', muted: true, volume: 7, towelPrep: false, hairStyle: 'rainbow' }))
const { act } = await import('react'); const { createRoot } = await import('react-dom/client')
const { useStore } = await import('../src/store.js'); const { default: Menu } = await import('../src/components/Menu.jsx')
const { savePrefs, loadPrefs } = await import('../src/prefs.js')
const ok = (c, m) => { if (!c) { console.log('FAIL:', m); process.exitCode = 1; throw new Error(m) } else console.log('  ok -', m) }
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)]
const click = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) }) }
let st = useStore.getState()
ok(st.character === 'male' && st.complexion === 'tan' && st.density === 'heavy' && st.muted === true && st.towelPrep === false, 'last visit\'s choices restored')
ok(st.volume === 0.7 && !('hairStyle' in st), 'invalid saved volume falls back; no hair setting any more')
const root = createRoot(document.getElementById('root')); await act(async () => { root.render(<Menu />) })
ok(!!$('.menu') && !document.body.textContent.match(/Hair/i), 'menu shown, and it has no hair section')
await click($$('.face')[0]); ok(useStore.getState().character === 'female', 'face card')
const n0 = useStore.getState().sessionNonce
await click($$('.menu section')[2].querySelectorAll('button')[1]); ok(useStore.getState().density === 'normal' && useStore.getState().sessionNonce === n0 + 1, 'Normal density regenerates the session')
const towelBtn = $$('.soundtoggle').find((b) => /towel/i.test(b.textContent)); ok(!!towelBtn && /off/.test(towelBtn.textContent), 'towel preparation toggle shown (off, as saved)')
await click(towelBtn); ok(useStore.getState().towelPrep === true, 'toggle turns the towel preparation on')
savePrefs(useStore.getState()); ok(loadPrefs().towelPrep === true && loadPrefs().character === 'female', 'saved for next time')
await click($('.start')); ok(useStore.getState().started === true && !$('.menu'), 'Begin session starts')
console.log('MENU CHECKS PASSED'); process.exit(0)
