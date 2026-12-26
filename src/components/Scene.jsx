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
    const portrait = size.width < 900 || size.height > size.width
    const tx = open && !portrait ? -size.width * 0.16 : 0
    const ty = open && portrait ? size.height * 0.2 : 0
    const k = Math.min(1, dt * 6)
    cur.current.x += (tx - cur.current.x) * k
    cur.current.y += (ty - cur.current.y) * k
    const settled = tx === 0 && ty === 0 && Math.abs(cur.current.x) < 0.5 && Math.abs(cur.current.y) < 0.5
    if (settled) { if (camera.view && camera.view.enabled) camera.clearViewOffset() }
    else camera.setViewOffset(size.width, size.height, cur.current.x, cur.current.y, size.width, size.height)
  })
  return null
}

// Lets the UI grab a still of the current view (used by the results card).
function Capture() {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    sim.capture = (mime = 'image/jpeg', quality = 0.88) => {
      const hidden = []
      scene.traverse((o) => { if (o.userData && o.userData.hideInShot && o.visible) { o.visible = false; hidden.push(o) } })
      gl.render(scene, camera)
      const url = gl.domElement.toDataURL(mime, quality)
      hidden.forEach((o) => { o.visible = true })
      return url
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
        position={[1.8, 2.0, 2.8]} intensity={2.1} color="#fff1e6" castShadow
        shadow-mapSize={LOW_POWER ? [1024, 1024] : [2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.012}
        shadow-camera-left={-1.1} shadow-camera-right={1.1} shadow-camera-top={1.3} shadow-camera-bottom={-1.1}
        shadow-camera-near={0.5} shadow-camera-far={9} shadow-radius={5}
      />
      {/* fill + rim */}
      <directionalLight position={[-2.4, 0.4, 2.2]} intensity={0.7} color="#cfdcff" />
      <directionalLight position={[-0.6, 1.6, -2.4]} intensity={1.15} color="#ffd9c4" />
      {/* faint warm bounce from below the face (light off a white towel / table): keeps the skin from looking flat and grey */}
      <directionalLight position={[0, -1.4, 2.2]} intensity={0.32} color="#ffc9b0" />
      <Environment resolution={256} frames={1} environmentIntensity={0.8}>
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
  return (
    <Canvas
      shadows
      camera={{ position: [0, 0.17, 3.4], fov: 32, near: 0.03, far: 40 }}
      dpr={LOW_POWER ? [1, 1.5] : [1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.05
      }}
    >
      <Lights />
      <ResponsiveFov />
      <MenuFraming />
      <Capture />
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
