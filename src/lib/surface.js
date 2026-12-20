import * as THREE from 'three'
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh'

// BVH-accelerated raycasting so we can cast against the head every frame cheaply.
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree
THREE.Mesh.prototype.raycast = acceleratedRaycast

const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _pc = new THREE.Vector3()
const _na = new THREE.Vector3(), _nb = new THREE.Vector3(), _nc = new THREE.Vector3()
const _bary = new THREE.Vector3()
const _ray = new THREE.Raycaster()
_ray.firstHitOnly = true
const _origin = new THREE.Vector3()
const _down = new THREE.Vector3(0, 0, -1)

// Turn a raycast intersection into smooth normal + UV on the original mesh.
export function hitInfo(head, hit, out = null) {
  const g = head.geometry
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, idx = g.index
  const f = hit.faceIndex
  const ia = idx.getX(f * 3), ib = idx.getX(f * 3 + 1), ic = idx.getX(f * 3 + 2)
  _pa.fromBufferAttribute(pos, ia); _pb.fromBufferAttribute(pos, ib); _pc.fromBufferAttribute(pos, ic)
  THREE.Triangle.getBarycoord(hit.point, _pa, _pb, _pc, _bary)
  const r = out || { point: new THREE.Vector3(), normal: new THREE.Vector3(), uv: new THREE.Vector2(), face: 0, distance: 0 }
  r.point.copy(hit.point)
  _na.fromBufferAttribute(nor, ia); _nb.fromBufferAttribute(nor, ib); _nc.fromBufferAttribute(nor, ic)
  r.normal.set(0, 0, 0).addScaledVector(_na, _bary.x).addScaledVector(_nb, _bary.y).addScaledVector(_nc, _bary.z).normalize()
  r.uv.set(
    uv.getX(ia) * _bary.x + uv.getX(ib) * _bary.y + uv.getX(ic) * _bary.z,
    uv.getY(ia) * _bary.x + uv.getY(ib) * _bary.y + uv.getY(ic) * _bary.z,
  )
  r.face = f
  r.distance = hit.distance
  return r
}

// Project straight onto the front of the face at (x, y).
export function surfaceAt(head, x, y) {
  _origin.set(x, y, 3)
  _ray.set(_origin, _down)
  const h = _ray.intersectObject(head, false)[0]
  return h ? hitInfo(head, h) : null
}
