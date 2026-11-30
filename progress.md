Original prompt: You are the lead developer and creative director for Little Wanderer, a cinematic, painterly, low-stress 2.5D exploration game.

Read all four project instruction files before beginning:

- AGENTS.md
- docs/GAME_DESIGN.md
- docs/ART_DIRECTION.md
- docs/DEVELOPMENT_PLAN.md

Study the reference video located at references/reference.mp4. Extract representative frames and analyze the visual composition, character proportions, artwork, environmental depth, lighting, camera movement, and animation.

Follow the visual-first development strategy defined in the documentation.

Use parallel development agents where supported, with clear ownership and coordinated interfaces.

Begin with Milestone 0 and Milestone 1: the Whispering Woods vertical slice.

Prioritize:

1. High-quality original cinematic environment artwork.
2. Seven-layer parallax scenery.
3. Consistent traveler and dog character artwork.
4. Smooth character and companion animations.
5. Environmental animation and atmospheric effects.
6. Peaceful exploration and interactive gameplay.
7. Ambient audio and Rest Mode.
8. Automated tests and browser verification.

Use available image-generation capabilities to create high-quality artwork. If those capabilities are unavailable, identify the missing assets and required artwork explicitly rather than substituting primitive geometry and claiming visual completion.

Build a runnable Three.js game using CDN imports, without npm installation or a bundler.

Run the game locally, capture actual screenshots, compare them with the reference video and concept artwork, and iteratively improve the visual quality.

Do not expand into additional environments until Whispering Woods passes the functional and visual acceptance criteria.

Begin implementation.

## Run log

- Read the four project documents. Extracted reference frames and generated a provisional original concept before committing to runtime artwork.
- Assigned individual ownership for scene rendering, character animation, and gameplay with storage/tests. Integrated the UI, application loop, audio and browser verification in the main implementation.
- Browser screenshots exposed prompt overlap, riverbank shearing and stretched canopy paint. Moved the prompt below the path and corrected the parallax compositing.
- See [the visual review](docs/WOODS_REVIEW.md) for evidence and open visual criteria.
- Browser run confirmed playable interactions, rest, scenic view, lighting, preferences and persistence. Fixed Escape opening and immediately dismissing the native pause dialog. Recorded two desktop viewport sizes and a short walk-and-rest clip.
- All 12 Node tests and the Chromium end-to-end run passed. The concept, gait artwork, lighting and software performance caveats are recorded in the visual review.
- Replaced static-stance deformation with 16-frame gaits for both characters. Boots and paws plant, move rearward relative to the body, then lift and swing forward. Verified the updated atlases in real Chrome gameplay in both directions, with close-up frames and zero console errors in the full browser rerun.
- Added a visible companion response after petting. The dog briefly sits beside the traveler, faces them and wags its tail. Movement transitions directly back to following. Added unit and browser regressions.
- Added a two-way trail loop. Holding the outward direction through the tree-cover fade brings both characters onto the opposite end. Releasing or turning back before the crossing lets the player stay. A crossing saves the new safe position immediately.
- Reworked the background using the open meadow composition in `references/reference_2.mp4`. The original ImageGen revision replaces the dense canopy with clear sky, quieter slopes and a low cascade. Applied the linked GitHub guides to gentler parallax, slow sky drift, faded particle recycling and a subject-anchored Scenic View. Fixed cottage shear by moving depth transitions into the water and skyline. All 14 Node tests and the Chromium suite at both desktop sizes passed. See the current screenshots and run details in [the visual review](docs/WOODS_REVIEW.md).
- Expanded to a data-driven 5-world architecture (`src/scenes/*.mjs`) covering Whispering Woods (plus fledgling bird and autumn leaf interactions), Water City, Starfall Dunes, Bamboo Sanctuary, and Sunset Village, with multi-scene rendering, procedural Web Audio crossfading, richer Sunset/Starlight shaders, sprite edge-hairline fix, and dedicated hop pose wiring.
- Integrated multi-scene UI in `index.html`, `styles.css`, and `src/app.js`: added **Pause → Visit Another Location** panel with current-location indicator, smooth `#trail-curtain` crossfade transitions (respecting Reduced Motion), dynamic title/HUD location labels and activity mode notes, Memory Journal grouped by location (discovered entries only), and `location`/`locationName` in `window.render_game_to_text()`. Full browser verification across all 5 worlds is pending `@verifier`.
- Wired seamless cross-world trail traversal in `src/app.js` (handling `event.sceneChanged` behind `#trail-curtain` with serialized `setScene` guards and dynamic `#trail-hint` naming the adjacent destination), passed `activityTime` to `world.render(...)`, and added gentle memory-recorded feedback (`#mode-note` + subtle Journal icon glow respecting Reduced Motion).
- Added collections, time of day and weather (Nov 30 2026). Each world has a journal page with 4 or 5 code-drawn sketch subjects (one rare per world, 35% per visit) and 3 rest moments, gated by light (now including dawn) and weather (clear, rain, snow per world odds). New modules: `src/finds.mjs` (data and rules), `src/sketches.js` (drawings), `src/find-subjects.js` (subjects on the path), `src/weather.js` (rain, snow, dawn mist). Plate shader gains a `weatherMix` uniform; audio gains a rain bed. Unit tests cover finds, sketching, rest moments and saves; the browser smoke covers dawn, the Weather key, sketching and the per-world journal pages.
