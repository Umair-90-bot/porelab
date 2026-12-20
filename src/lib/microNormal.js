import * as THREE from 'three'
import { mulberry32 } from './rng.js'

// Generates a tileable skin micro-normal map (fine grain + pores). The GLB's own normal maps are
// effectively flat (std-dev ≈ 1/255), so this supplies the missing skin detail.
export function createMicroNormal(size = 512, seed = 11) {
  const rng = mulberry32(seed)
  const h = new Float32Array(size * size)

  // Tileable value noise at several octaves.
  const octave = (cells, amp) => {
    const grid = new Float32Array(cells * cells)
    for (let i = 0; i < grid.length; i++) grid[i] = rng()
    const sm = (t) => t * t * (3 - 2 * t)
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells
      const y0 = Math.floor(fy) % cells, y1 = (y0 + 1) % cells, ty = sm(fy - Math.floor(fy))
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells
        const x0 = Math.floor(fx) % cells, x1 = (x0 + 1) % cells, tx = sm(fx - Math.floor(fx))
        const a = grid[y0 * cells + x0], b = grid[y0 * cells + x1]
        const c = grid[y1 * cells + x0], d = grid[y1 * cells + x1]
        h[y * size + x] += amp * ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty)
      }
    }
  }
  octave(16, 0.5)
  octave(48, 0.35)
  octave(128, 0.22)

  // Pores: small Gaussian pits with wrap-around.
  const pores = 260
  for (let p = 0; p < pores; p++) {
    const cx = rng() * size, cy = rng() * size
    const rad = 2.2 + rng() * 2.6
    const depth = 0.55 + rng() * 0.6
    const R = Math.ceil(rad * 2.6)
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d2 = dx * dx + dy * dy
        const g = Math.exp(-d2 / (rad * rad))
        if (g < 0.01) continue
        const x = (((Math.floor(cx) + dx) % size) + size) % size
        const y = (((Math.floor(cy) + dy) % size) + size) % size
        h[y * size + x] -= depth * g
      }
    }
  }

  const data = new Uint8Array(size * size * 4)
  const strength = 2.4
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const i = (y * size + x) * 4
      data[i] = (dx * inv * 0.5 + 0.5) * 255
      data[i + 1] = (dy * inv * 0.5 + 0.5) * 255
      data[i + 2] = (inv * 0.5 + 0.5) * 255
      data[i + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 8
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}
