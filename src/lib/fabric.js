import * as THREE from 'three'

// Procedural cloth textures (no image files): a woven / terry-cloth normal map and a soft fibre bump.
// Returns null when there is no DOM (tests, server).
function height(size, fn) {
  const h = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = fn(x / size, y / size, x, y)
  return h
}
function toNormalTexture(h, size, strength) {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas'); c.width = c.height = size
  const g = c.getContext('2d'), img = g.createImageData(size, size)
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength
    const l = Math.hypot(dx, dy, 1)
    const o = (y * size + x) * 4
    img.data[o] = (-dx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[o + 3] = 255
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 4
  return t
}
let seed = 1
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

// cotton weave: over/under threads + a little fibre noise
export function makeWeaveNormal(size = 256, repeat = 10) {
  seed = 7
  const noise = new Float32Array(size * size).map(() => rnd())
  const h = height(size, (u, v, x, y) => {
    const tx = Math.sin(u * Math.PI * 2 * 32) * 0.5 + 0.5, ty = Math.sin(v * Math.PI * 2 * 32) * 0.5 + 0.5
    const over = (Math.floor(u * 32) + Math.floor(v * 32)) % 2 === 0
    return (over ? tx * 0.8 + ty * 0.2 : ty * 0.8 + tx * 0.2) + noise[y * size + x] * 0.25
  })
  const t = toNormalTexture(h, size, 1.2)
  if (t) t.repeat.set(repeat, repeat)
  return t
}

// terry cloth for the damp facial towel: tiny loops
export function makeTerryNormal(size = 256, repeat = 12) {
  seed = 11
  const loops = []
  for (let i = 0; i < 900; i++) loops.push([rnd(), rnd(), 0.006 + rnd() * 0.008])
  const h = height(size, (u, v) => {
    let s = 0
    for (let k = 0; k < loops.length; k++) {
      const [lx, ly, r] = loops[k]
      let dx = Math.abs(u - lx), dy = Math.abs(v - ly)
      dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy)
      const d = Math.hypot(dx, dy)
      if (d < r * 2) s += Math.exp(-(d * d) / (r * r))
    }
    return Math.min(1.4, s)
  })
  const t = toNormalTexture(h, size, 0.9)
  if (t) t.repeat.set(repeat, repeat)
  return t
}
