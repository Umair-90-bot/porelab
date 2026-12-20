// DEV ONLY. Snapshot of "where the player is" for a dev note. Pure reads – never mutates game state.
import { useStore } from '../store.js'
import { sim } from '../sim.js'

const r = (n) => Math.round(n * 1e4) / 1e4
const vec = (v) => (v ? { x: r(v.x), y: r(v.y), z: r(v.z) } : null)

export function collectContext() {
  const st = useStore.getState()
  const total = Object.values(st.stats.total).reduce((a, b) => a + b, 0)
  const removed = Object.values(st.stats.removed).reduce((a, b) => a + b, 0)
  const cursor = sim.input
  const strip = sim.strip
  return {
    scene: {
      name: `${st.character}/${st.region}`, // "level": which model, looking at which face region
      character: st.character, complexion: st.complexion, region: st.region, tool: st.tool, sessionKey: st.sessionKey,
    },
    player: {
      // this game has no avatar: "position" is the tool cursor on the face
      cursor: {
        ndc: { x: r(cursor.ndc.x), y: r(cursor.ndc.y) }, clientPx: { x: Math.round(cursor.x), y: Math.round(cursor.y) },
        insideCanvas: !!cursor.inside, buttonDown: !!cursor.down, pointerType: cursor.pointerType || null,
      },
      hitPointOnFace: vec(sim.hit && sim.hit.point),
      targetBlemish: sim.target ? { id: sim.target.id, type: sim.target.type, region: sim.target.region, removed: !!sim.target.removed } : null,
      strip: strip ? { phase: strip.phase, press: r(strip.press), peel: r(strip.peel), pores: strip.items.length } : null,
    },
    camera: sim.camera ? { position: vec(sim.camera.position), fov: r(sim.camera.fov) } : null,
    progress: { removed, total, opened: st.stats.opened },
    env: {
      viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
      coarsePointer: !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches),
      userAgent: navigator.userAgent,
    },
  }
}
