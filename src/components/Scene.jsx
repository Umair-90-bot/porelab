import { Suspense } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import { useEffect, useRef } from 'react'
import { useStore } from '../store.js'
import { sim } from '../sim.js'
import * as THREE from 'three'
import Character from './Character.jsx'
import CameraController from './CameraController.jsx'
import SkinImperfections from './SkinImperfections.jsx'
import Effects from './Effects.jsx'
import Tools from './Tools.jsx'
import PeelStrip from './PeelStrip.jsx'
import Towel from './Towel.jsx'
import ExtractionSystem from './ExtractionSystem.jsx'
import InputController from './InputController.jsx'

// phones / tablets: lighter shadows and a lower pixel ratio so it stays smooth
const LOW_POWER = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches

// Keeps the whole face in frame on tall (portrait) screens by widening the field of view.
function ResponsiveFov() {
  const { camera, size } = useThree()
  useEffect(() => {
    const a = size.width / Math.max(1, size.height)
    const fov = a >= 0.9 ? 32 : Math.min(56, 32 + (0.9 - a) * 62)
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix() }
  }, [camera, size.width, size.height])
  return null
}

// While the start menu is open, slide the face aside so it stays visible next to (or above) the menu panel.
function MenuFraming() {
  const { camera, size } = useThree()
  const cur = useRef({ x: 0, y: 0 })
  useFrame((_, dt) => {
    const open = !useStore.getState().started
    const portrait = size.width < 660 || (size.width <= 900 && size.height > size.width)
    const tx = open && !portrait ? -Math.min(215, size.width * 0.23) : 0
    const ty = open && portrait ? size.height * 0.27 : 0
    const k = Math.min(1, dt * 6)
    const zoom = open ? (portrait ? 0.54 : Math.min(1, size.width / size.height * 0.72)) : 1
    if (Math.abs(camera.zoom - zoom) > 0.0001) {
      camera.zoom += (zoom - camera.zoom) * k
      camera.updateProjectionMatrix()
    }
    cur.current.x += (tx - cur.current.x) * k
    cur.current.y += (ty - cur.current.y) * k
    const settled = tx === 0 && ty === 0 && Math.abs(cur.current.x) < 0.5 && Math.abs(cur.current.y) < 0.5
    if (settled) { if (camera.view && camera.view.enabled) camera.clearViewOffset() }
    else camera.setViewOffset(size.width, size.height, cur.current.x, cur.current.y, size.width, size.height)
  })
  return null
}

// Lets the UI grab a still of the current view (used by the results card).
function FrameMeter() {
  const sample = useRef({ frames: 0, start: performance.now() })
  useFrame(({ gl }) => {
    const s = sample.current, now = performance.now()
    s.frames++
    if (now - s.start < 3000) return
    const el = document.getElementById('meter')
    const ready = performance.getEntriesByName('menu-ready')[0]?.startTime
    const heap = performance.memory?.usedJSHeapSize
    if (el) el.textContent = (ready ? Math.round(ready) + ' ms / ' : '') + (heap ? (heap / 1048576).toFixed(1) + ' MiB / ' : '') + (1000 * s.frames / (now - s.start)).toFixed(1) + ' fps / ' + gl.info.render.calls + ' calls / ' + gl.info.render.triangles + ' triangles'
    s.frames = 0
    s.start = now
  })
  return null
}

function Capture() {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    sim.capture = (mime = 'image/jpeg', quality = 0.88) => {
      const hidden = []
      scene.traverse((o) => { if (o.userData && o.userData.hideInShot && o.visible) { o.visible = false; hidden.push(o) } })
      const shot = camera.clone()
      shot.clearViewOffset()
      shot.zoom = 1
      shot.position.set(0, 0.17, 3.4)
      shot.lookAt(0, 0.17, 0.3)
      shot.updateProjectionMatrix()
      try {
        gl.render(scene, shot)
        return gl.domElement.toDataURL(mime, quality)
      } finally {
        hidden.forEach(o => { o.visible = true })
      }
    }
    return () => { sim.capture = null }
  }, [gl, scene, camera])
  return null
}

function Lights() {
  return (
    <>
      <ambientLight intensity={0.25} />
      {/* key: warm, from upper right-front, casts the tool shadows onto the skin */}
      <directionalLight
        position={[1.8, 2.0, 2.8]} intensity={1.85} color="#fff1e6" castShadow
        shadow-mapSize={LOW_POWER ? [1024, 1024] : [1536, 1536]} shadow-bias={-0.0004} shadow-normalBias={0.012}
        shadow-camera-left={-1.1} shadow-camera-right={1.1} shadow-camera-top={1.3} shadow-camera-bottom={-1.1}
        shadow-camera-near={0.5} shadow-camera-far={9} shadow-radius={5}
      />
      {/* fill + rim */}
      <directionalLight position={[-2.4, 0.4, 2.2]} intensity={0.48} color="#cfdcff" />
      <directionalLight position={[-0.6, 1.6, -2.4]} intensity={1.15} color="#ffd9c4" />
      {/* faint warm bounce from below the face (light off a white towel / table): keeps the skin from looking flat and grey */}
      <directionalLight position={[0, -1.4, 2.2]} intensity={0.32} color="#ffc9b0" />
      <Environment resolution={128} frames={1} environmentIntensity={0.62}>
        <Lightformer form="rect" intensity={3} color="#fff4ec" position={[2.5, 2.5, 3]} scale={[4, 3, 1]} onUpdate={(s) => s.lookAt(0, 0, 0)} />
        <Lightformer form="rect" intensity={1.2} color="#bcd0ff" position={[-3, 1, 2]} scale={[3, 3, 1]} onUpdate={(s) => s.lookAt(0, 0, 0)} />
        <Lightformer form="rect" intensity={1.1} color="#f2f4ff" position={[0, 5, 0]} scale={[10, 10, 1]} onUpdate={(s) => s.lookAt(0, 0, 0)} />
        <Lightformer form="rect" intensity={0.7} color="#ffe9dc" position={[0, -4, 2]} scale={[10, 6, 1]} onUpdate={(s) => s.lookAt(0, 0, 0)} />
        <Lightformer form="rect" intensity={0.9} color="#ffffff" position={[0, 1, -6]} scale={[14, 8, 1]} onUpdate={(s) => s.lookAt(0, 0, 0)} />
        <Lightformer form="rect" intensity={0.8} color="#ffffff" position={[5, 0, 0]} scale={[6, 6, 1]} onUpdate={(s) => s.lookAt(0, 0, 0)} />
        <Lightformer form="rect" intensity={0.8} color="#ffffff" position={[-5, 0, 0]} scale={[6, 6, 1]} onUpdate={(s) => s.lookAt(0, 0, 0)} />
        <Lightformer form="ring" intensity={1.4} color="#ffffff" position={[0, 0.2, 4]} scale={2.5} onUpdate={(s) => s.lookAt(0, 0, 0)} />
      </Environment>
    </>
  )
}

export default function Scene({ children }) {
  const paused = useStore(s => s.paused)
  return (
    <Canvas frameloop={paused ? "never" : "always"}
      shadows="percentage"
      camera={{ position: [0, 0.17, 3.4], fov: 32, near: 0.03, far: 40 }}
      dpr={LOW_POWER ? [1, 1.5] : [1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      fallback={<div className="webgl-notice" role="alert">3D graphics are unavailable. Enable WebGL or try a supported browser.</div>}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 0.92
        const canvas = gl.domElement
        const lost = e => { e.preventDefault(); useStore.setState({ webglStatus: 'lost' }); sim.input.down = false; sim.audio.silenceLoops() }
        const restored = () => useStore.setState({ webglStatus: '' })
        canvas.addEventListener('webglcontextlost', lost)
        canvas.addEventListener('webglcontextrestored', restored)
      }}
    >
      <Lights />
      <ResponsiveFov />
      <MenuFraming />
      <Capture />
      {location.hash === '#perf' && <FrameMeter />}
      <Suspense fallback={null}>
        <Character />
      </Suspense>
      <CameraController />
      <InputController />
      <SkinImperfections />
      <Effects />
      <Tools />
      <PeelStrip />
      <Towel />
      <ExtractionSystem />
      {children}
    </Canvas>
  )
}
