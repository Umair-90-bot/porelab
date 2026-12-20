import * as THREE from 'three'

// UV-space "skin state" map painted on the CPU:  R = redness · G = residue/oil · B = open pore.
// The skin shader samples it with the model's own UVs, so every mark follows the real surface and no
// effect is global — each stamp only touches the texels around one extraction.
export const CH = { r: 0, g: 1, b: 2 }

export class SkinState {
  constructor(size = 1024) {
    this.size = size
    this.data = new Uint8Array(size * size * 4) // uploaded to the GPU
    this.acc = new Float32Array(size * size * 4) // float master so tiny per-frame amounts accumulate
    this.tex = new THREE.DataTexture(this.data, size, size, THREE.RGBAFormat)
    this.tex.magFilter = THREE.LinearFilter
    this.tex.minFilter = THREE.LinearFilter
    this.tex.generateMipmaps = false
    this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping
    this.tex.colorSpace = THREE.NoColorSpace
    this.tex.needsUpdate = true
    this.dirty = false
    this.marks = []
    this.texelScale = null // texels per world unit, per triangle (lazy)
    this.geometry = null
  }

  bindGeometry(geometry) {
    this.geometry = geometry
    const tris = geometry.index.count / 3
    this.texelScale = new Float32Array(tris).fill(-1)
  }

  clear() {
    this.data.fill(0)
    this.acc.fill(0)
    this.marks.length = 0
    this.dirty = true
  }

  // texels per world unit around a triangle (UV-area / surface-area)
  scaleAt(face) {
    const cached = this.texelScale[face]
    if (cached > 0) return cached
    const g = this.geometry
    const idx = g.index.array, pos = g.attributes.position, uv = g.attributes.uv
    const a = idx[face * 3], b = idx[face * 3 + 1], c = idx[face * 3 + 2]
    const pa = new THREE.Vector3().fromBufferAttribute(pos, a)
    const pb = new THREE.Vector3().fromBufferAttribute(pos, b)
    const pc = new THREE.Vector3().fromBufferAttribute(pos, c)
    const wArea = pb.clone().sub(pa).cross(pc.clone().sub(pa)).length() * 0.5
    const ux = uv.getX(b) - uv.getX(a), uy = uv.getY(b) - uv.getY(a)
    const vx = uv.getX(c) - uv.getX(a), vy = uv.getY(c) - uv.getY(a)
    const uArea = Math.abs(ux * vy - uy * vx) * 0.5
    const s = wArea > 1e-12 && uArea > 1e-12 ? Math.sqrt(uArea / wArea) * this.size : this.size * 0.4
    this.texelScale[face] = THREE.MathUtils.clamp(s, 40, 4000)
    return this.texelScale[face]
  }

  // Soft round stamp. mode: +1 add, -1 erase. amount 0..1
  stamp(u, v, radiusTexels, ch, amount, mode = 1) {
    const S = this.size, d = this.data, a = this.acc
    const cx = u * S, cy = v * S
    const R = Math.max(1.2, radiusTexels)
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(S - 1, Math.ceil(cx + R))
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(S - 1, Math.ceil(cy + R))
    const inv = 1 / (R * R)
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy
        const q = 1 - (dx * dx + dy * dy) * inv
        if (q <= 0) continue
        const w = q * q * amount * 255
        const i = (y * S + x) * 4 + ch
        const v = mode > 0 ? Math.min(255, a[i] + w) : Math.max(0, a[i] - w)
        a[i] = v
        d[i] = v
      }
    }
    this.dirty = true
  }

  sample(u, v, ch) {
    const S = this.size
    const x = Math.min(S - 1, Math.max(0, Math.floor(u * S)))
    const y = Math.min(S - 1, Math.max(0, Math.floor(v * S)))
    return this.acc[(y * S + x) * 4 + ch] / 255
  }

  // worldRadius -> texels using the local UV density of the hit triangle
  paint(face, uv, worldRadius, ch, amount, mode = 1) {
    this.stamp(uv.x, uv.y, worldRadius * this.scaleAt(face), ch, amount, mode)
  }

  // Paint and register a fade (e.g. redness/open pores relax over time). `owner` delays the fade until it is removed.
  mark(face, uv, worldRadius, ch, amount, life, keep = 0.2, owner = null) {
    this.paint(face, uv, worldRadius, ch, amount, 1)
    this.marks.push({
      u: uv.x, v: uv.y, rad: worldRadius * this.scaleAt(face), ch, left: amount * (1 - keep), rate: (amount * (1 - keep)) / life, owner,
    })
  }

  update(dt) {
    const ms = this.marks
    for (let i = ms.length - 1; i >= 0; i--) {
      const m = ms[i]
      if (m.owner && !m.owner.removed) continue
      const dec = Math.min(m.left, m.rate * dt)
      this.stamp(m.u, m.v, m.rad, m.ch, dec, -1)
      m.left -= dec
      if (m.left <= 1e-4) ms.splice(i, 1)
    }
    if (this.dirty) {
      this.tex.needsUpdate = true
      this.dirty = false
    }
  }
}
