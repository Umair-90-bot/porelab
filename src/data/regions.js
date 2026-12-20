// Facial regions, expressed in the models' own coordinate system (front = +Z, Y up, units ~ head height 1.9).
// Landmarks were measured from both GLBs with tools/analyze_models.py (eyes y≈0.22, nose tip y≈0, lips y≈-0.2).
// "Left"/"Right" are as the VIEWER sees them (screen-left = negative X).

export const REGION_LIST = ['forehead', 'nose', 'cheekL', 'cheekR', 'chin']

export const REGION_LABELS = {
  full: 'Full face',
  forehead: 'Forehead',
  nose: 'Nose',
  cheekL: 'Left cheek',
  cheekR: 'Right cheek',
  chin: 'Chin',
}

// Elliptical sampling zones in front-projected (x,y). c = centre, r = radii.
export function regionsFor(character) {
  const chinY = character === 'male' ? -0.305 : -0.325
  return {
    forehead: { c: [0, 0.57], r: [0.3, 0.17] },
    nose: { c: [0, 0.05], r: [0.095, 0.165] },
    cheekL: { c: [-0.28, -0.07], r: [0.115, 0.14] },
    cheekR: { c: [0.28, -0.07], r: [0.115, 0.14] },
    chin: { c: [0, chinY], r: [0.125, 0.05] },
  }
}

// Zones where nothing may be placed (closed eyelids, lips).
export function exclusionsFor() {
  return [
    { c: [-0.235, 0.22], r: [0.16, 0.065] },
    { c: [0.235, 0.22], r: [0.16, 0.065] },
    { c: [0, -0.2], r: [0.17, 0.048] },
  ]
}

export function inEllipse(x, y, e, pad = 0) {
  const dx = (x - e.c[0]) / (e.r[0] + pad)
  const dy = (y - e.c[1]) / (e.r[1] + pad)
  return dx * dx + dy * dy <= 1
}

// Camera framing per region. target = (x,y) on the face; dist = distance from target; az/polar = orbit angles.
export function focusFor(region) {
  switch (region) {
    case 'forehead':
      return { xy: [0, 0.56], dist: 1.05, az: 0, polar: 1.5 }
    case 'nose':
      return { xy: [0, 0.06], dist: 0.85, az: 0, polar: 1.57 }
    case 'cheekL':
      return { xy: [-0.27, -0.06], dist: 0.95, az: -0.42, polar: 1.57 }
    case 'cheekR':
      return { xy: [0.27, -0.06], dist: 0.95, az: 0.42, polar: 1.57 }
    case 'chin':
      return { xy: [0, -0.3], dist: 0.9, az: 0, polar: 1.68 }
    default:
      return { xy: [0, 0.2], dist: 3.1, az: 0, polar: 1.57 }
  }
}

// How many blemishes of each type each region receives.
export const LAYOUT = {
  forehead: { blackhead: 8, whitehead: 7, pimple: 3, pustule: 1, bigpore: 5 },
  nose: { blackhead: 14, filament: 22, whitehead: 2, bigpore: 8, pimple: 1 },
  cheekL: { blackhead: 3, whitehead: 4, filament: 5, pimple: 3, inflamed: 1, pustule: 1, bigpore: 8 },
  cheekR: { blackhead: 3, whitehead: 4, filament: 5, pimple: 3, pustule: 1, inflamed: 1, bigpore: 8 },
  chin: { blackhead: 5, whitehead: 3, pimple: 2, inflamed: 1, pustule: 2, bigpore: 5 },
}

export const COMPLEXIONS = {
  fair: { label: 'Fair', color: '#f0d2c2', target: [238, 206, 190] },
  light: { label: 'Light', color: '#e2b8a0', target: [226, 184, 160] },
  medium: { label: 'Medium', color: '#cd9b78', target: [205, 155, 120] },
  tan: { label: 'Tan', color: '#ac7855', target: [172, 120, 85] },
  deep: { label: 'Deep', color: '#6e4834', target: [110, 72, 52] },
}

// Average sRGB colour of each model's (channel-corrected) diffuse texture, used to retarget the complexion.
export const BASE_SKIN = {
  male: [182.1, 167.7, 147.1],
  female: [181.8, 170.9, 159.0],
}
