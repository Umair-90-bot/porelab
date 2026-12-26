import * as THREE from 'three'
import { AudioManager } from './audio.js'

// Mutable, per-frame simulation state. Kept outside React so pointer/tool/skin updates never trigger re-renders.
export const sim = {
  maxDt: 0.05, // per-frame timestep clamp (raised only by automated tests on slow software renderers)
  head: null, // THREE.Mesh of the current character
  blemishes: [],
  skin: null, // SkinState
  skinMaterial: null,
  character: null,
  camera: null,
  effects: null, // API installed by Effects.jsx
  audio: new AudioManager(),
  input: {
    ndc: new THREE.Vector2(),
    x: 0, y: 0, // client px
    inside: false,
    down: false,
    pressed: false, // true only on the frame the primary button went down
    released: false,
    speedPx: 0,
  },
  hit: null, // { point, normal, uv, face, distance }
  towel: null, // installed by Towel.jsx: warm damp facial towel stage
  strip: null, // installed by PeelStrip.jsx: { phase, items, peel, press, ... }
  menuOpen: true, // the start menu is showing (game input ignored)
  devChatOpen: false, // dev builds only: true while the developer chat is open (game input is ignored)
  capture: null, // (mime?, quality?) => dataURL of the current frame (installed by Capture in Scene.jsx)
  target: null, // blemish currently under the tool tip
  tool: {
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    tip: new THREE.Vector3(), // world position of the working tip
    axis: new THREE.Vector3(0, 1, 0), // unit vector from tip toward the handle
    snap: true,
    visible: false,
    // tweezers
    grab: null, pull: 0, success: false, grabX: 0, grabY: 0, closed: 0,
    // lancet / generic action animation
    actT: 1,
    // vacuum
    suction: 0,
    // loop
    pressure: 0,
    // brush / pad
    spin: 0, wipe: 0, dirt: 0,
  },
}

if (import.meta.env?.DEV && typeof window !== 'undefined') window.__sim = sim // debugging / automated tests
