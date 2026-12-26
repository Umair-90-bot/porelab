// Dev utility: load a .glb head model in plain Node (no browser) as a THREE.Mesh with a BVH,
// so layout / hair / eyelid code can be tested against the REAL geometry.
import fs from 'node:fs'
import * as THREE from 'three'
import { computeBoundsTree } from 'three-mesh-bvh'
import '../src/lib/surface.js'

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

export function loadGlbMesh(file) {
  const buf = fs.readFileSync(file)
  let off = 12, json = null, bin = null
  while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4)
    const data = buf.subarray(off + 8, off + 8 + len)
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'))
    else if (type === 0x004e4942) bin = data
    off += 8 + len
  }
  const read = (idx) => {
    const a = json.accessors[idx], bv = json.bufferViews[a.bufferView]
    const C = COMP[a.componentType], n = NUM[a.type]
    const stride = bv.byteStride || n * C.BYTES_PER_ELEMENT
    const base = (bv.byteOffset || 0) + (a.byteOffset || 0)
    const out = new C(a.count * n)
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength)
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) {
      const p = base + i * stride + k * C.BYTES_PER_ELEMENT
      out[i * n + k] = C === Float32Array ? dv.getFloat32(p, true) : C === Uint32Array ? dv.getUint32(p, true) : C === Uint16Array ? dv.getUint16(p, true) : dv.getUint8(p)
    }
    return new THREE.BufferAttribute(out, n)
  }
  const prim = json.meshes[0].primitives[0]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', read(prim.attributes.POSITION))
  if (prim.attributes.NORMAL !== undefined) g.setAttribute('normal', read(prim.attributes.NORMAL))
  if (prim.attributes.TEXCOORD_0 !== undefined) g.setAttribute('uv', read(prim.attributes.TEXCOORD_0))
  g.setIndex(read(prim.indices))
  if (!g.attributes.normal) g.computeVertexNormals()
  g.computeBoundsTree = computeBoundsTree
  g.computeBoundsTree()
  g.computeBoundingBox()
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial())
  mesh.name = 'head'
  mesh.updateMatrixWorld(true)
  return mesh
}
