# Little Wanderer — Development Plan

## Scope and execution
Build one complete Whispering Woods vertical slice before expanding. Browser desktop first; mobile and native distribution are out of scope. Keep the game runnable at every milestone. No npm install or bundler. Agent roles in AGENTS.md are ownership labels; use actual supported parallel tooling or work sequentially.

## Proposed project layout
```
AGENTS.md
README.md
index.html
package.json                 # optional type:module only
styles.css
docs/{GAME_DESIGN,ART_DIRECTION,DEVELOPMENT_PLAN}.md
references/reference.mp4     # user supplies
assets/manifest.json
assets/LICENSES.md
src/app.js
src/world.js
src/terrain.js
src/environment.js
src/movement.js
src/companion.js
src/camera.js
src/animation.js
src/interactions.js
src/progression.js
src/memories.js
src/relaxation.js
src/audio.js
src/particles.js
src/ui.js
src/storage.js
src/scenes/woods.js
tests/{world,gameplay}.test.mjs
```
Adapt layout to existing code rather than duplicating modules. README documents launch, controls, features, limitations and test commands.

## Shared contracts (agree before parallel changes)
- World coordinates: X horizontal, Y up, Z depth. Gameplay on fixed Z; world units consistent with character art scale. Terrain exports pure `groundY(x)` and `clampX(x)`; authored walkable bounds and safe spawn.
- Scene data: `{id,name,bounds,spawn,layers,terrain,interactions,audio,presets}`. Layer entries include assetId, depth, parallax, world bounds and anchor; interactions include stable ID, anchor, radius and action ID.
- Input state: direction -1/0/1, slow, jumpPressed, interactPressed, restPressed and other edge-triggered actions. Movement update takes dt, input, state, terrain and produces safe position/velocity/animation state.
- Companion update accepts dt, traveler state and terrain; animation system maps state to named clips without owning physics. Interaction controller emits semantic events; UI/audio/journal subscribe through explicit interfaces.
- App owns renderer, scene lifecycle, input registration, update loop, pause/rest/scenic modes, asset loading and disposal. Use a capped dt (e.g. 0.05 s), no time-dependent changes while hidden except safe persistence. Dispose textures, geometry, materials, audio nodes and listeners on transitions, with shared asset reference counting where needed.
- Pure logic must be importable in Node without DOM or Three.js CDN. Keep browser adapters separate. Validate save and scene data, use deterministic test fixtures.

## Milestone 0 — Reference and art readiness
Owner @artwork with @verifier. Inspect reference if available, capture frame stills locally if possible; document unavailable material. Produce concept, palette, character reference, layer breakdown and manifest. Decide asset-generation/cleanup method based on actual tool availability. Do not make unlicensed asset copies. Gate: approved or explicitly provisional concept and clear asset status. If final art unavailable, build scaffolding only and report visual gate blocked.

## Milestone 1 — Visual vertical slice
@world: build one continuous Woods path with seven depth groups, cottage, river and waterfall; stable camera composition and no exposed edges. @animation: implement traveler/dog walk/idle/sit and pet clips with anchored frames. @physics: safe grounded movement, optional hop, slower shift movement, dog following, scenic view. @audio: ambient sound, water, leaves, mist and soft chimes. @gameplay: pet dog, observe butterflies, sit beside waterfall; rest mode, optional journal entries. @interface: minimal HUD, menus, settings, favicon. Integrate native lighting, golden sunset and starlight T toggle; use authored variants or restrained overlays. Gate: all three activities playable, rest indefinite, camera and animations smooth, no stress mechanics; functional and visual verification recorded separately. Do not expand if visual gate fails.

## Milestone 2 — Reusable systems
Refactor working slice into data-driven scene definitions and reusable interaction/animation/effect modules. Implement versioned saves, Continue Journey, journal, location selection, scene crossfades, audio controls and reduced motion. Test corrupt/unavailable localStorage, repeated interactions, pause, scene lifecycle and focus loss. Gate: re-enter Woods without lost state or duplicate listeners; no unimplemented destination presented as playable.

## Milestone 3 — World expansion
Add Water City, then Starfall Dunes, Bamboo Sanctuary, Sunset Village individually. Each requires a coherent concept, independent layers, original assets, ambient mix, safe path, dog behavior and at least three completed optional activities. Implement remaining proposed activities where feasible; report backlog explicitly. Run regression tests and visual gates for every scene before moving on. All implemented destinations can be revisited without collecting memories.

## Milestone 4 — Polish and release
Improve art consistency, foot sliding, camera interpolation, audio crossfades, transparent edges, tile seams and shader effects. Test desktop Chrome and other available browsers, 1920×1080 and 1280×720, resize and high-DPI. Cap device pixel ratio as needed (e.g. 1.5–2); bound particles, reuse textures/materials and lazy-load scenes. Aim for 60 fps on a typical desktop and usable 30 fps fallback; report measured hardware/browser/frame timing, not assumed performance. Verify accessible controls, focus, contrast, mute and reduced motion. Document final feature matrix and limitations.

## Verification matrix
| Area | Automated or manual check |
|---|---|
| Terrain | Pure tests for ground height, finite values, bounds, safe spawn, continuous walking route |
| Movement | Direction, shift speed, dt cap, safe hop/landing, boundary clamp |
| Companion | Follow distance, hysteresis, catch-up, transition reposition, no blocking |
| Interactions | Radius, nearest deterministic target, repeatability, cancellation, unique memory IDs |
| Persistence | Round-trip, invalid/corrupt storage, version handling, settings |
| Modes | Rest/scenic entry-exit, pause input, reduced motion, three preset cycle |
| Browser | Launch, keyboard controls, companion, three interactions, journal, menu, audio gesture, reload, resize, no uncaught errors or failed runtime asset requests |
| Visual | Screenshots at key landmarks and all presets; compare against concept using art rubric; inspect animation and parallax in motion |
| Lifecycle | Repeated transitions; no duplicated events/audio, no unbounded particle growth or obvious resource leaks |

Commands from root:
```
node --test tests/*.test.mjs
python3 -m http.server 8000
```
Open `http://localhost:8000` using available browser tooling. If browser automation is unavailable, provide exact manual test steps and mark browser checks unverified. CDN internet access is necessary for first load; do not claim offline support. Capture actual screenshots and logs only when tools support it.

## Release gates and reporting
- Functional: tests pass and actual gameplay verified; zero uncaught console errors in checked flows.
- Visual: approved concept comparison, no placeholder art, coherent depth/animation, no seams at bounds, all three presets checked. Human visual approval required.
- Calm/accessibility: no forbidden mechanics; rest indefinitely; audio/motion adjustable; keyboard UI usable.
- Performance: measured frame timings, texture limits and lifecycle checked on available devices; document gaps.
- Deliver source, local assets/provenance, tests, README and evidence. Report implemented vs deferred features, commands/results, screenshots, missing assets and decisions. Never claim a gate passed without evidence.

## Initial Codex task
Read AGENTS.md and all docs, inspect existing files and reference video, identify available art/browser tools, and implement Milestone 0 plus the Whispering Woods vertical slice. Coordinate ownership and interfaces before parallel work. Focus on a beautiful playable single environment. Verify actual behavior and visual quality before expansion. If art creation is blocked, clearly distinguish functional scaffolding from final artwork and list exact missing assets.
