import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { sim } from '../sim.js'
import { useStore } from '../store.js'
import { STRAND_COLORS } from '../lib/blemishTypes.js'
import { useStripMaterial, STRIP_W, STRIP_H } from './PeelStrip.jsx'

const noHit = () => null
const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _toCam = new THREE.Vector3()
const _n = new THREE.Vector3(), _ax = new THREE.Vector3(), _x = new THREE.Vector3(), _z = new THREE.Vector3()
const _m = new THREE.Matrix4(), _want = new THREE.Quaternion(), _desired = new THREE.Vector3()
const _plane = new THREE.Plane(), _ray = new THREE.Ray(), _c0 = new THREE.Vector3()

// How each tool sits relative to the surface normal and the camera (weights: normal, right, up, toward-camera).
// The handle always points up/right on screen, so the tip and the work area stay visible.
const POSE = {
  vacuum: { w: [0.62, 0.42, 0.52, 0.1], lift: 0.012 },
  tweezers: { w: [0.5, 0.5, 0.6, 0.2], lift: 0.004 },
  loop: { w: [0.55, 0.5, 0.55, 0.15], lift: 0.003 },
  lancet: { w: [0.5, 0.55, 0.55, 0.2], lift: 0.012 },
  strip: { w: [0.75, 0.3, 0.45, 0.1], lift: 0.007 },
  pad: { w: [0.8, 0.3, 0.42, 0.05], lift: 0.006 },
  brush: { w: [0.62, 0.45, 0.52, 0.05], lift: 0.005 },
}

function useMaterials() {
  return useMemo(() => ({
    steel: new THREE.MeshStandardMaterial({ color: '#eceff3', metalness: 0.9, roughness: 0.28, envMapIntensity: 1.6 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: '#8b9097', metalness: 0.85, roughness: 0.38, envMapIntensity: 1.4 }),
    rubber: new THREE.MeshStandardMaterial({ color: '#2c2f35', roughness: 0.75, metalness: 0.05 }),
    body: new THREE.MeshPhysicalMaterial({ color: '#ecebe6', metalness: 0.25, roughness: 0.28, clearcoat: 0.5 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#dff6f9', transparent: true, opacity: 0.26, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false,
      clearcoat: 1, clearcoatRoughness: 0.05,
    }),
    teal: new THREE.MeshStandardMaterial({ color: '#5fd6cc', emissive: '#1f7f78', emissiveIntensity: 0.3, roughness: 0.35, metalness: 0.4 }),
    pad: new THREE.MeshStandardMaterial({ color: '#f6f3ee', roughness: 1 }),
    skinFinger: new THREE.MeshStandardMaterial({ color: '#d8a38a', roughness: 0.6 }),
    bristle: new THREE.MeshStandardMaterial({ color: '#f2eee6', roughness: 0.7 }),
    brushBase: new THREE.MeshStandardMaterial({ color: '#8fd3cb', roughness: 0.4, metalness: 0.2 }),
    fill: new THREE.MeshPhysicalMaterial({ color: '#c9b99a', roughness: 0.3, clearcoat: 0.8, transparent: true, opacity: 0.5 }),
  }), [])
}

// ---------------------------------------------------------------- tool models (tip at origin, body along +Y)

const CH_STRANDS = 150
function Vacuum({ m }) {
  const fill = useRef(), seal = useRef(), led = useRef(), shake = useRef(), strands = useRef()
  const strandGeo = useMemo(() => { const g = new THREE.CylinderGeometry(0.55, 1, 1, 4, 1); g.rotateX(Math.PI / 2); return g }, [])
  // a pre-built tangle of golden threads; the first n (lowest first) become visible as the chamber fills
  const tangle = useMemo(() => {
    const arr = []
    for (let i = 0; i < CH_STRANDS; i++) {
      const r = Math.sqrt(Math.random()) * 0.03, a = Math.random() * Math.PI * 2
      arr.push({
        x: Math.cos(a) * r, z: Math.sin(a) * r, rank: Math.random(),
        rx: (Math.random() - 0.5) * 2.2, ry: Math.random() * Math.PI * 2, rz: (Math.random() - 0.5) * 0.9,
        len: 0.026 + Math.random() * 0.032, th: 0.0011 + Math.random() * 0.0009, c: STRAND_COLORS[i % STRAND_COLORS.length],
      })
    }
    return arr.sort((p, q) => p.rank - q.rank)
  }, [])
  const placed = useRef(-1)
  const fillGeo = useMemo(() => { const g = new THREE.CylinderGeometry(0.034, 0.034, 0.15, 24); g.translate(0, 0.075, 0); return g }, [])
  useFrame((s) => {
    const ch = useStore.getState().chamber
    fill.current.scale.y = Math.max(0.0001, ch.fill)
    fill.current.visible = ch.fill > 0.002
    // threads: visible count follows the fill level; each sits at a height inside the filled part
    const SM = strands.current
    if (SM) {
      const n = Math.min(CH_STRANDS, ch.count * 5)
      const key = n * 1000 + Math.round(ch.fill * 100)
      if (placed.current !== key) {
        const d = new THREE.Object3D()
        for (let i = 0; i < n; i++) {
          const t = tangle[i]
          const yTop = 0.025 + ch.fill * 0.12
          d.position.set(t.x, 0.01 + (i / Math.max(1, n)) * (yTop - 0.01) + (Math.random() * 0.004), t.z)
          d.rotation.set(t.rx, t.ry, t.rz)
          d.scale.set(t.th, t.th, t.len)
          d.updateMatrix()
          SM.setMatrixAt(i, d.matrix)
          SM.setColorAt(i, new THREE.Color(t.c))
        }
        SM.count = n
        SM.instanceMatrix.needsUpdate = true
        if (SM.instanceColor) SM.instanceColor.needsUpdate = true
        placed.current = key
      }
    }
    m.fill.color.set(ch.color)
    const on = sim.tool.suction
    seal.current.material.emissiveIntensity = 0.3 + on * 2.2
    const pulse = 1 + on * 0.05 * Math.sin(s.clock.elapsedTime * 38)
    seal.current.scale.set(pulse, pulse, pulse)
    led.current.material.emissiveIntensity = 0.4 + on * 2
    shake.current.position.x = (Math.random() - 0.5) * 0.0012 * on
    shake.current.position.z = (Math.random() - 0.5) * 0.0012 * on
  })
  return (
    <group ref={shake}>
      {/* silicone seal ring */}
      <mesh ref={seal} position={[0, 0.002, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.teal.clone()} castShadow raycast={noHit}>
        <torusGeometry args={[0.024, 0.0065, 12, 36]} />
      </mesh>
      {/* clear nozzle */}
      <mesh position={[0, 0.034, 0]} material={m.glass} raycast={noHit}>
        <cylinderGeometry args={[0.04, 0.025, 0.065, 36, 1, true]} />
      </mesh>
      {/* collection chamber */}
      <mesh position={[0, 0.145, 0]} material={m.glass} raycast={noHit}>
        <cylinderGeometry args={[0.04, 0.04, 0.16, 36, 1, true]} />
      </mesh>
      <mesh ref={fill} position={[0, 0.07, 0]} geometry={fillGeo} material={m.fill} raycast={noHit} />
      <instancedMesh ref={strands} position={[0, 0.07, 0]} args={[strandGeo, undefined, CH_STRANDS]} frustumCulled={false} raycast={noHit}>
        <meshPhysicalMaterial roughness={0.3} clearcoat={0.7} emissive="#3b2a0a" emissiveIntensity={0.3} />
      </instancedMesh>
      <mesh position={[0, 0.067, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.steel} castShadow raycast={noHit}>
        <torusGeometry args={[0.04, 0.004, 8, 36]} />
      </mesh>
      <mesh position={[0, 0.226, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.steel} castShadow raycast={noHit}>
        <torusGeometry args={[0.04, 0.004, 8, 36]} />
      </mesh>
      {/* body */}
      <mesh position={[0, 0.355, 0]} material={m.body} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.046, 0.05, 0.26, 36]} />
      </mesh>
      <mesh position={[0, 0.49, 0]} material={m.darkSteel} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.05, 0.047, 0.03, 36]} />
      </mesh>
      <mesh ref={led} position={[0.0, 0.4, 0.047]} material={m.teal.clone()} raycast={noHit}>
        <sphereGeometry args={[0.0075, 12, 10]} />
      </mesh>
      <mesh position={[0, 0.33, 0.047]} material={m.darkSteel} raycast={noHit}>
        <cylinderGeometry args={[0.011, 0.011, 0.012, 20]} />
      </mesh>
    </group>
  )
}

function Tweezers({ m }) {
  const L = 0.34
  const a = useRef(), b = useRef(), g = useRef()
  const open = useRef(0.05)
  useFrame((_, dt) => {
    const T = sim.tool
    const hover = sim.target && !T.grab ? 0.085 : 0.05
    const want = T.closed > 0.5 ? 0.0 : hover
    open.current += (want - open.current) * Math.min(1, dt * 22)
    a.current.rotation.z = -open.current
    b.current.rotation.z = open.current
  })
  return (
    <group ref={g} position={[0, L, 0]}>
      <group ref={a}>
        <mesh position={[-0.00175, -L / 2, 0]} material={m.steel} castShadow raycast={noHit}><boxGeometry args={[0.0035, L, 0.012]} /></mesh>
        <mesh position={[-0.00175, -L + 0.008, 0]} material={m.darkSteel} castShadow raycast={noHit}><boxGeometry args={[0.0036, 0.016, 0.0125]} /></mesh>
      </group>
      <group ref={b}>
        <mesh position={[0.00175, -L / 2, 0]} material={m.steel} castShadow raycast={noHit}><boxGeometry args={[0.0035, L, 0.012]} /></mesh>
        <mesh position={[0.00175, -L + 0.008, 0]} material={m.darkSteel} castShadow raycast={noHit}><boxGeometry args={[0.0036, 0.016, 0.0125]} /></mesh>
      </group>
      <mesh position={[0, 0.004, 0]} material={m.steel} castShadow raycast={noHit}><boxGeometry args={[0.012, 0.012, 0.012]} /></mesh>
    </group>
  )
}

function Loop({ m }) {
  const ring = useRef()
  useFrame(() => {
    const p = sim.tool.pressure
    ring.current.material.emissive.setRGB(0.5 * p, 0.12 * p, 0.1 * p)
  })
  return (
    <group>
      <mesh ref={ring} rotation={[Math.PI / 2, 0, 0]} material={m.steel.clone()} castShadow raycast={noHit}>
        <torusGeometry args={[0.021, 0.0035, 10, 44]} />
      </mesh>
      <mesh position={[0.026, 0.012, 0]} rotation={[0, 0, -0.4]} material={m.steel} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.0042, 0.0042, 0.04, 12]} />
      </mesh>
      <mesh position={[0.036, 0.22, 0]} rotation={[0, 0, -0.04]} material={m.steel} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.0058, 0.0058, 0.38, 14]} />
      </mesh>
      <mesh position={[0.04, 0.34, 0]} material={m.rubber} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.012, 0.012, 0.15, 20]} />
      </mesh>
      {[0.28, 0.3, 0.32, 0.34, 0.36, 0.38, 0.4].map((y) => (
        <mesh key={y} position={[0.04, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.darkSteel} raycast={noHit}>
          <torusGeometry args={[0.0122, 0.0013, 6, 20]} />
        </mesh>
      ))}
    </group>
  )
}

function Lancet({ m }) {
  return (
    <group>
      {/* blade: flattened 4-sided cone, apex = tip at origin */}
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI, 0, Math.PI / 4]} scale={[1, 1, 0.3]} material={m.steel} castShadow raycast={noHit}>
        <coneGeometry args={[0.0055, 0.04, 4]} />
      </mesh>
      <mesh position={[0, 0.047, 0]} material={m.darkSteel} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.0055, 0.004, 0.016, 14]} />
      </mesh>
      <mesh position={[0, 0.07, 0]} material={m.darkSteel} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.0042, 0.0075, 0.04, 16]} />
      </mesh>
      <mesh position={[0, 0.2, 0]} material={m.steel} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.0078, 0.0078, 0.23, 20]} />
      </mesh>
      {[0.12, 0.14, 0.16, 0.18, 0.2, 0.22, 0.24, 0.26, 0.28].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.darkSteel} raycast={noHit}>
          <torusGeometry args={[0.0079, 0.0009, 6, 18]} />
        </mesh>
      ))}
      <mesh position={[0, 0.325, 0]} material={m.rubber} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.0085, 0.006, 0.03, 16]} />
      </mesh>
    </group>
  )
}

function StripTool({ m }) {
  const mat = useStripMaterial()
  const g = useRef(), f = useRef()
  useFrame((_, dt) => {
    const ph = sim.strip.phase
    if (g.current) g.current.visible = ph === 'none'
    if (f.current) {
      f.current.visible = ph === 'applied'
      const press = sim.input.down ? 0.0 : 0.012
      f.current.position.y += (press - f.current.position.y) * Math.min(1, dt * 16)
    }
  })
  return (
    <>
    {/* a single fingertip once the strip is on the skin: press and hold to make it grip */}
    <group ref={f} visible={false}>
      <mesh position={[0, 0.06, 0.012]} rotation={[0.45, 0, 0]} material={m.skinFinger} castShadow raycast={noHit}>
        <capsuleGeometry args={[0.0105, 0.1, 6, 12]} />
      </mesh>
    </group>
    <group ref={g}>
      <mesh position={[0, 0.0012, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat} raycast={noHit}>
        <planeGeometry args={[STRIP_W, STRIP_H]} />
      </mesh>
      {/* pinching fingers */}
      <mesh position={[-0.026, 0.045, 0.004]} rotation={[0, 0, 0.55]} material={m.skinFinger} castShadow raycast={noHit}>
        <capsuleGeometry args={[0.0095, 0.06, 6, 12]} />
      </mesh>
      <mesh position={[0.026, 0.045, 0.004]} rotation={[0, 0, -0.55]} material={m.skinFinger} castShadow raycast={noHit}>
        <capsuleGeometry args={[0.0095, 0.06, 6, 12]} />
      </mesh>
      <mesh position={[0.0, 0.1, 0.02]} rotation={[0.35, 0, 0]} material={m.skinFinger} castShadow raycast={noHit}>
        <capsuleGeometry args={[0.018, 0.1, 6, 14]} />
      </mesh>
    </group>
    </>
  )
}

function Pad({ m }) {
  const padMat = useMemo(() => m.pad.clone(), [m])
  const g = useRef()
  const clean = useMemo(() => new THREE.Color('#f6f3ee'), [])
  const dirty = useMemo(() => new THREE.Color('#d9c48e'), [])
  useFrame((_, dt) => {
    padMat.color.copy(clean).lerp(dirty, Math.min(1, sim.tool.dirt))
    const press = sim.input.down ? 0.88 : 1
    g.current.scale.y += (press - g.current.scale.y) * Math.min(1, dt * 14)
  })
  return (
    <group>
      <group ref={g}>
        <mesh position={[0, 0.007, 0]} material={padMat} castShadow raycast={noHit}>
          <cylinderGeometry args={[0.062, 0.062, 0.014, 48]} />
        </mesh>
        <mesh position={[0, 0.007, 0]} rotation={[Math.PI / 2, 0, 0]} material={padMat} castShadow raycast={noHit}>
          <torusGeometry args={[0.062, 0.0075, 12, 48]} />
        </mesh>
      </group>
      {/* pinching fingers */}
      <mesh position={[-0.024, 0.056, 0.004]} rotation={[0.0, 0, 0.55]} material={m.skinFinger} castShadow raycast={noHit}>
        <capsuleGeometry args={[0.0105, 0.07, 6, 12]} />
      </mesh>
      <mesh position={[0.024, 0.056, 0.004]} rotation={[0.0, 0, -0.55]} material={m.skinFinger} castShadow raycast={noHit}>
        <capsuleGeometry args={[0.0105, 0.07, 6, 12]} />
      </mesh>
      <mesh position={[0.0, 0.12, 0.02]} rotation={[0.35, 0, 0]} material={m.skinFinger} castShadow raycast={noHit}>
        <capsuleGeometry args={[0.019, 0.1, 6, 14]} />
      </mesh>
    </group>
  )
}

function Brush({ m }) {
  const spin = useRef()
  const bristles = useRef()
  const count = 460
  const geo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.0017, 0.0024, 0.026, 5)
    g.translate(0, 0.013, 0)
    return g
  }, [])
  useMemo(() => null, [])
  const setup = (mesh) => {
    if (!mesh) return
    const d = new THREE.Object3D()
    const golden = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < count; i++) {
      const r = 0.047 * Math.sqrt((i + 0.5) / count)
      const a = i * golden
      d.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
      d.rotation.set((Math.random() - 0.5) * 0.15, 0, (Math.random() - 0.5) * 0.15)
      d.scale.set(1, 0.85 + Math.random() * 0.3, 1)
      d.updateMatrix()
      mesh.setMatrixAt(i, d.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  useFrame((_, dt) => {
    sim.tool.spinAngle = (sim.tool.spinAngle || 0) + sim.tool.spin * 34 * dt
    spin.current.rotation.y = sim.tool.spinAngle
  })
  return (
    <group>
      <group ref={spin}>
        <instancedMesh ref={(r) => { bristles.current = r; setup(r) }} args={[geo, m.bristle, count]} frustumCulled={false} castShadow raycast={noHit} />
        <mesh position={[0, 0.032, 0]} material={m.brushBase} castShadow raycast={noHit}>
          <cylinderGeometry args={[0.053, 0.05, 0.012, 40]} />
        </mesh>
      </group>
      <mesh position={[0, 0.06, 0]} material={m.darkSteel} castShadow raycast={noHit}>
        <cylinderGeometry args={[0.02, 0.03, 0.045, 24]} />
      </mesh>
      <mesh position={[0, 0.2, 0]} material={m.body} castShadow raycast={noHit}>
        <capsuleGeometry args={[0.02, 0.2, 8, 20]} />
      </mesh>
      <mesh position={[0, 0.2, 0.0205]} material={m.teal.clone()} raycast={noHit}>
        <cylinderGeometry args={[0.007, 0.007, 0.006, 16]} />
      </mesh>
    </group>
  )
}

// ---------------------------------------------------------------- pose rig

export default function Tools() {
  const tool = useStore((s) => s.tool)
  const rig = useRef()
  const { camera, gl } = useThree()
  const mats = useMaterials()

  useFrame((state, delta) => {
    const dt = Math.min(delta, sim.maxDt)
    const T = sim.tool, inp = sim.input
    const cfg = POSE[useStore.getState().tool]
    const R = rig.current
    if (!R) return
    const stripBusy = useStore.getState().tool === 'strip' && sim.strip && sim.strip.phase !== 'none'
    const towelBusy = !!sim.towel && (sim.towel.phase === 'covering' || sim.towel.phase === 'peeling' || sim.towel.phase === 'carry')
    R.visible = inp.inside && !towelBusy && !(stripBusy && sim.strip.phase !== 'applied')
    T.visible = inp.inside
    if (!inp.inside) { T.snap = true; return }

    camera.updateMatrixWorld()
    _right.setFromMatrixColumn(camera.matrixWorld, 0)
    _up.setFromMatrixColumn(camera.matrixWorld, 1)

    // ---- where the tip should be
    const hit = sim.hit
    const tool_ = useStore.getState().tool
    let lift = cfg.lift
    if (tool_ === 'vacuum') lift = 0.004 + 0.009 * (1 - T.suction)
    if (tool_ === 'lancet') lift = 0.012 - 0.0125 * Math.sin(Math.PI * Math.min(1, T.actT))
    if (tool_ === 'loop') lift = 0.003 - 0.0025 * T.pressure
    if (tool_ === 'pad') lift = 0.006 - 0.003 * (inp.down ? 1 : 0)
    if (tool_ === 'brush') lift = 0.006 - 0.003 * (inp.down ? 1 : 0)

    if (hit) {
      _n.copy(hit.normal)
      _desired.copy(hit.point).addScaledVector(_n, lift)
    } else {
      // off the face: hang the tool at the cursor, at the depth of the face centre, turned toward the camera
      state.raycaster.setFromCamera(inp.ndc, camera)
      _ray.copy(state.raycaster.ray)
      _c0.set(0, 0.17, 0.5)
      _toCam.copy(camera.position).sub(_c0).normalize()
      _plane.setFromNormalAndCoplanarPoint(_toCam, _c0)
      const p = _ray.intersectPlane(_plane, _z)
      _desired.copy(p || _c0)
      _n.copy(camera.position).sub(_desired).normalize()
      _desired.addScaledVector(_n, 0.05)
    }

    // tweezers pulling a plug: the tips follow the plug upward
    const g = T.grab
    if (tool_ === 'tweezers' && g && !T.success) {
      _desired.copy(g.pos).addScaledVector(g.normal, Math.max(0.002, g.plugLen))
      _n.copy(g.normal)
    }

    // ---- axis (tip -> handle)
    _toCam.copy(camera.position).sub(_desired).normalize()
    const w = cfg.w
    _ax.set(0, 0, 0).addScaledVector(_n, w[0]).addScaledVector(_right, w[1]).addScaledVector(_up, w[2]).addScaledVector(_toCam, w[3]).normalize()
    _x.copy(_right).addScaledVector(_ax, -_right.dot(_ax)).normalize()
    _z.crossVectors(_x, _ax)
    _m.makeBasis(_x, _ax, _z)
    _want.setFromRotationMatrix(_m)

    if (T.snap) { T.pos.copy(_desired); T.quat.copy(_want); T.snap = false }
    else {
      T.pos.lerp(_desired, 1 - Math.exp(-dt * 48))
      T.quat.slerp(_want, 1 - Math.exp(-dt * 14))
    }
    R.position.copy(T.pos)
    R.quaternion.copy(T.quat)
    T.tip.copy(T.pos)
    T.axis.copy(_ax)
  }, -2)

  return (
    <group ref={rig} visible={false} userData={{ hideInShot: true }}>
      {tool === 'vacuum' && <Vacuum m={mats} />}
      {tool === 'tweezers' && <Tweezers m={mats} />}
      {tool === 'loop' && <Loop m={mats} />}
      {tool === 'lancet' && <Lancet m={mats} />}
      {tool === 'strip' && <StripTool m={mats} />}
      {tool === 'pad' && <Pad m={mats} />}
      {tool === 'brush' && <Brush m={mats} />}
    </group>
  )
}
