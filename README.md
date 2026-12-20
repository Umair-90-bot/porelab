# Derma / ASMR — 3D Extraction Studio

React + Vite + Three.js (React Three Fiber + Drei). Uses the real GLB heads in `public/models/`.

## Run (Windows PowerShell)
```
npm.cmd install
npm.cmd run dev
```
Open http://localhost:5173/

## Controls
**Mouse:** left button uses the tool · right-drag orbits · wheel zooms
**Touch (phone / tablet):** one finger uses the tool (the tip sits just above your fingertip so it never hides the pore) · two fingers rotate and zoom · tool dock along the bottom (left edge in landscape)
**Keyboard:** arrow keys orbit · + / − zoom · 0 reset view · 1–7 pick tool · M mute

Tap **Finish** (top right) to fly back to the full face, take the "after" photo and open the results card (before/after, pores removed, longest thread, how many on the strip, …). The card can be saved or shared as an image.
- Region buttons (top) fly the camera to forehead / nose / cheeks / chin

## Tool rules (all per-blemish)
| Tool | Works on | How |
|---|---|---|
| Micro vacuum | blackhead, filament, enlarged pore, opened whitehead/pimple/pustule/inflamed | hold on ONE blemish; chamber fills |
| Tweezers | blackhead, filament, opened whitehead | click to grab, drag away to pull; release early = springs back |
| Extraction loop | everything extractable (after lancet where needed) | hold to press; material is squeezed out and lies on the skin |
| Lancet | closed whitehead / pimple / pustule / inflamed | click to open (required before extraction) |
| Peel strip | blackhead, filament, enlarged pore | tap to lay it on, press and hold so it grips (longer = more pores bond), then press and drag away to peel. Pores under the peel front pop out one by one and golden filaments hang from the underside; keep dragging until it comes free, release to drop it. Let go early and it lays back down |
| Cotton cloth | skin | soft wipe: wipes residue + loose material, soothes redness; never removes blemishes. Soft fabric sound that follows stroke speed and pans with the cursor |
| Cleansing brush | skin | scrubs residue clean; never removes blemishes |

## Architecture (src/)
- `store.js` UI state (zustand) · `sim.js` mutable per-frame state · `audio.js` procedural Web-Audio ASMR
- `components/Character.jsx` GLB + skin material + eyebrows + session generation
- `components/CameraController.jsx` limited orbit, region fly-to, reset, nudge/zoom
- `components/SkinImperfections.jsx` instanced blemishes with individual state
- `components/Tools.jsx` seven 3D tool models + cursor/surface pose rig
- `components/PeelStrip.jsx` the peel strip: conforms to the face, curls as it peels, filaments on its underside
- `finish.js` + `components/Results.jsx` before/after capture and the results card
- `components/ExtractionSystem.jsx` raycasting, target picking, per-tool mechanics
- `components/Effects.jsx` extracted material + particles
- `lib/skinState.js` UV-space painted redness / residue / open-pore map · `lib/skinMaterial.js` shader
- `data/regions.js`, `lib/blemishTypes.js` tunable regions, counts, sizes, durations

## Model notes
The GLB diffuse textures have swapped R/B channels (`TEXTURES_ARE_BGR` in `lib/skinMaterial.js`; set false if you replace them) and flat normal maps, so a procedural micro-normal supplies pores. Complexion presets retint the diffuse in the shader.


## Developer chat (development only)

While `npm run dev` is running, press **F1** in the game (or tap the small ✎ button, bottom-left, on touch devices):

1. a screenshot of the current frame is taken first (the chat is never in it),
2. a small note window opens with the screenshot attached — type what is wrong, **Enter** sends, **Esc** closes and the game carries on. While it is open, game input (tools, shortcuts, camera keys) is ignored.

Each note is saved in `.devnotes/` as `<timestamp>_<words>.png` + `.json` (the note, scene = model/region, tool, cursor position on the face, camera, progress, last 20 errors, `status: "new"`).
`.devnotes/` is git-ignored. The feature exists only in the dev server: the chat code is behind `import.meta.env.DEV` and the save endpoint is a dev-server-only Vite plugin, so `npm run build` contains none of it.

### Having Claude fix the notes
Open the project folder in Claude Code and run **`/process-notes`** (defined in `.claude/commands/process-notes.md`). For every `new` note it looks at the screenshot, finds and fixes the cause, runs `npm run build`, makes **one commit per note** (the note text is in the commit message) and marks the note `processed` with a short summary. Undo any fix with `git revert <hash>`.

- The project must be a git repository: `git init && git add -A && git commit -m "baseline"` once.
- Commit or stash your own work first, or at least keep it out of the files a note is about: the command refuses to mix its fix into files you have uncommitted changes in.
- `node tools/notes.mjs status` shows every note and its state (`new → processing → processed | skipped`). `reset <id>` puts an interrupted note back to `new`.
