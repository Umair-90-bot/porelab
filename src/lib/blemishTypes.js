// Per-type configuration for every kind of skin imperfection.
// needsOpen: must be opened with the lancet before it can be extracted.
// dur: seconds of sustained effort per tool; material: what comes out.
export const BLEMISH_TYPES = {
  blackhead: {
    label: 'Blackhead', r: [0.0052, 0.0095], domeH: 0.14, color: '#382420', rough: 0.62,
    needsOpen: false, tools: ['vacuum', 'tweezers', 'loop', 'strip'], dur: { vacuum: 0.9, loop: 0.8 }, pullPx: 55, stringy: true,
    redness: 0.22, residue: 0.35, volume: 0.02,
    material: { color: '#2a2320', len: 0.02, thick: 0.0042 },
  },
  whitehead: {
    // small raised pale / skin-coloured bump: a gentle press pops it, no lancet needed. Creamy, not stringy.
    label: 'Whitehead', r: [0.0048, 0.0092], domeH: 0.52, color: '#f3e9d6', rough: 0.42, cream: true,
    needsOpen: false, tools: ['vacuum', 'tweezers', 'loop'], dur: { vacuum: 0.75, loop: 0.65 }, pullPx: 42,
    redness: 0.3, residue: 0.5, volume: 0.03,
    head: { scale: 0.0, openScale: 0.3, openColor: '#c99a80' },
    material: { color: '#f1e6cb', len: 0.012, thick: 0.0065 },
  },
  filament: {
    label: 'Sebaceous filament', r: [0.0055, 0.008], domeH: 0.22, color: '#99725b', rough: 0.5,
    needsOpen: false, tools: ['vacuum', 'tweezers', 'loop', 'strip'], dur: { vacuum: 0.7, loop: 0.7 }, pullPx: 50, stringy: true,
    redness: 0.1, residue: 0.2, volume: 0.012,
    material: { color: '#cdc49c', len: 0.032, thick: 0.0024 },
  },
  pimple: {
    label: 'Small pimple', r: [0.012, 0.016], domeH: 0.5, color: '#c4786a', rough: 0.4,
    needsOpen: true, tools: ['vacuum', 'loop'], dur: { vacuum: 1.3, loop: 1.1 }, pullPx: 70,
    redness: 0.5, residue: 0.6, volume: 0.045, halo: 0.5,
    head: { scale: 0.38, color: '#f1e4c8', openScale: 0.3, openColor: '#8b2b27' },
    material: { color: '#f0e0b2', len: 0.02, thick: 0.007 },
  },
  inflamed: {
    label: 'Inflamed pimple', r: [0.02, 0.026], domeH: 0.5, color: '#a8504a', rough: 0.35,
    needsOpen: true, tools: ['loop', 'vacuum'], dur: { vacuum: 2.2, loop: 1.7 }, pullPx: 90,
    redness: 0.95, residue: 0.8, volume: 0.08, halo: 0.9,
    head: { scale: 0.3, color: '#ecd48a', openScale: 0.26, openColor: '#701c1b' },
    material: { color: '#e8d27c', len: 0.028, thick: 0.01 },
  },
  pustule: {
    label: 'Pustule', r: [0.013, 0.017], domeH: 0.5, color: '#cf847a', rough: 0.35,
    needsOpen: true, tools: ['vacuum', 'loop'], dur: { vacuum: 1.4, loop: 1.2 }, pullPx: 75,
    redness: 0.65, residue: 0.7, volume: 0.06, halo: 0.65,
    head: { scale: 0.52, color: '#f2dc8e', openScale: 0.36, openColor: '#8e3a2c' },
    material: { color: '#efd978', len: 0.022, thick: 0.0085 },
  },
  // Moles are part of the face, not a problem to treat: they show up (flat or raised, sometimes large) but no tool removes them.
  mole: {
    label: 'Mole', r: [0.0065, 0.0135], domeH: 0.12, color: '#593c2e', rough: 0.55, decor: true,
    needsOpen: false, tools: [], dur: {}, pullPx: 0,
    redness: 0, residue: 0, volume: 0,
    material: { color: '#4a2f24', len: 0.01, thick: 0.004 },
  },
  bigpore: {
    label: 'Enlarged pore', r: [0.009, 0.013], domeH: 0.065, color: '#684131', rough: 0.55,
    needsOpen: false, tools: ['vacuum', 'loop', 'strip'], dur: { vacuum: 1.0, loop: 0.9 }, pullPx: 55, stringy: true,
    redness: 0.15, residue: 0.3, volume: 0.035,
    material: { color: '#d6c28a', len: 0.022, thick: 0.0048 },
  },
}

export const TYPE_ORDER = ['blackhead', 'whitehead', 'filament', 'pimple', 'inflamed', 'pustule', 'bigpore'] // treatable types only (moles are decor)

// Golden sebum-thread colours used for filaments (strip underside, vacuum chamber, tweezers).
export const STRAND_COLORS = ['#e6c46c', '#d9b45a', '#f1dd93', '#caa24a', '#efd07a']
