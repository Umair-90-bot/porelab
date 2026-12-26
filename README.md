# PoreLab

PoreLab is a free-to-play ASMR skincare simulator for the browser. Prepare the skin, select treatment tools, and clear pores in an interactive 3D facial. Finish a session to view and save a before-and-after results card.

See [release checks](RELEASE.md) for packaging, SDK behavior and known limitations.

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
| Micro vacuum | blackhead, filament, enlarged pore, whitehead, opened pimple/pustule/inflamed | hold on ONE blemish; chamber fills |
| Tweezers | blackhead, filament, whitehead | click to grab, drag away to pull; release early = springs back |
| Extraction loop | everything extractable (after lancet where needed) | hold to press; material is squeezed out and lies on the skin |
| Lancet | closed pimple / pustule / inflamed | click to open (required before extraction) |
| Peel strip | blackhead, filament, enlarged pore | press to lay it on, keep holding so it grips (longer = more pores bond), then drag away to peel. Pores under the peel front pop out one by one and golden filaments hang from the underside; keep dragging until it comes free, release to drop it. Let go early and it lays back down |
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


## Faces, head wrap, towel (visual & gameplay upgrade)
- **Faces** (`src/lib/faceShape.js`): both models are reshaped once at load from a private copy of the GLB (the file is never modified): the forehead above the brow ridge is ~12 % shorter (eyes and brows untouched), lips and cheeks get soft youthful volume, and cavity shading (eye sockets, nostrils, lip line, creases) is baked into vertex colours that the skin shader multiplies in.
- **Eyes, lips, brows** (`src/lib/eyelids.js`, measured lid margins in `src/data/eyes.js`): upper + lower lashes along the measured lid line, a rose lid tint and a soft crease shadow, glossy natural lip colour, 460 tapered brow hairs per side that grow the way real brows do.
- **White spa head wrap** (`src/lib/headWrap.js`, `src/components/HeadWrap.jsx`): replaces hair. A thick soft-cotton shell grown from the real scalp: rolled headband edge, overlapping wrapped strips, a gathered knot at the back, woven-cloth normal map and sheen. Its lower edge (`wrapEdgeY`) keeps the whole face, brows, eyes and ears free. It stays on all session. The shader trims the cloth exactly at the edge.
- **Blemishes**: ≈ 315 treatable ones at *Normal* (≈ 150 blackheads, ≈ 92 whiteheads, ≈ 32 filaments, ≈ 28 enlarged pores) + 14 larger pimples (pimples, inflamed, pustules) across forehead, cheeks and chin; *Light* ≈ 260, *Heavy* ≈ 385. They gather in irregular patches (`generateBlemishes.js`), every one has its own shape, shade and size, whiteheads range from pale to nearly skin-coloured, and all sit on the real surface, aligned to its normal. Moles are decor only.
- **Warm damp towel stage** (`src/components/Towel.jsx`): after *Begin session* the face is covered by a towel draped over forehead, nose, cheeks and chin (rays from a cylinder onto the head, smoothed so it bridges eye sockets/nostrils like cloth, pushed out of the skin), with steam. Press and drag to lift it (up = from the chin, down = from the forehead; let go early and it settles back), or press **Enter** / the **Lift towel** button. When it is put aside the session starts and the skin is warm and slightly moist (fades over ~45 s). Switch it off in the menu with *Warm towel preparation*.
- **Extraction**: one blemish at a time (nearest to the cursor inside the suction / tweezer / loop reach), a fresh press for every vacuum extraction and a short pause after each loop extraction so dense patches are never swept away at once; whiteheads pop directly (creamy pop, no lancet), blackheads give stringy golden filaments, larger pimples must be opened with the lancet and then expressed.
- Hair and its menu options were removed on purpose (the wrap replaces them).

## Tests (no browser needed)
`npm run test:logic` runs eight headless suites against the real models: face reshaping + wrap + eyelid geometry, blemish layout (counts, distribution, surface integration, clear zones), the towel stage end-to-end, every tool (vacuum / tweezers / loop / lancet / strip / cloth / moles / dense-cluster protection), the menu, the audio engine, touch input and mocked SDK callbacks. It cannot test what only a GPU / real browser can show: how it looks, touch events on a phone, console output in a browser, or frame rate.

## Sound
All sounds go through a soft room reverb and a warm, rounded master tone; the cloth is deliberately quiet. *Calm ambience* is a very quiet slowly-breathing chord, switch it off in the menu if you prefer silence between actions.
