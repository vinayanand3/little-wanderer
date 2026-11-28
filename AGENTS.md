# Little Wanderer — Agent Instructions

## Mission
Build an original, calming, cinematic 2.5D side-scrolling exploration game featuring a small traveler and a dog. The reference video is the visual benchmark, not a source of assets to copy. Read `docs/GAME_DESIGN.md`, `docs/ART_DIRECTION.md`, and `docs/DEVELOPMENT_PLAN.md` before modifying the project.

## Non-negotiable rules
- No combat, enemies, health bars, death, fall damage, countdowns, scores, leaderboards, game-over screens, forced objectives or penalties for inactivity.
- No mandatory collectibles, grinding, daily streaks, urgency, intrusive notifications or startling effects. Every activity is optional; players may rest indefinitely.
- Describe the game as designed for relaxation, not as clinically proven to reduce cortisol.
- Use original or properly licensed artwork and audio; record provenance and license. Do not extract third-party game art from the reference video for distribution.
- A polished single environment takes precedence over multiple unfinished environments. Never present placeholders as finished artwork.

## Technical contract
- Browser-first desktop game, Three.js with a pinned CDN import map in `index.html`; native ES modules, no bundler, no npm install, no backend required.
- Run with `python3 -m http.server 8000` from the root. Run tests with `node --test tests/*.test.mjs`. Use `.mjs` for shared pure modules or a root `package.json` containing only `{"type":"module"}` if using `.js` modules in Node. Tests must not need browser/CDN imports.
- Use an orthographic camera and layered illustrated planes, with selective geometry and shaders. Preserve a stable side-on composition. Use delta-time movement and capped frame delta, deterministic scene data, and explicit resource disposal.
- No remote asset hotlinks except the pinned Three.js CDN; store approved art/audio locally. Handle missing assets and CDN failures visibly; never report a failed load as success.
- Use browser-native Web Audio after a user gesture, with independent volumes and mute. Store settings and journal locally with versioned, validated storage and graceful fallback.
- Keep modules focused; use data-driven scene and interaction definitions. Avoid global mutable state, duplicate event listeners and unbounded particles. Respect reduced motion, keyboard focus, and pause on loss of visibility.

## Ownership and coordination
Use parallel agents only when the environment actually supports them. Otherwise execute these roles sequentially. Role names are labels, not assumed callable tools.

| Role | Responsibility |
|---|---|
| @artwork | Concept, style guide, asset preparation, provenance, manifest |
| @world | Scene composition, terrain, parallax, lighting and transitions |
| @animation | Traveler/dog sprites, rigs, animation clips and anchors |
| @physics | Input, movement, camera and companion following |
| @gameplay | Interactions, rest mode, journal and persistence |
| @audio | Ambient sound and environmental effects |
| @interface | HTML/CSS, menus, accessibility and integration |
| @verifier | Unit tests, browser checks, visual comparison and performance |

Agree on scene schema, coordinate system, asset manifest and module interfaces before parallel editing. Assign one owner to shared files (`index.html`, `src/app.js`, schemas); coordinate changes rather than overwriting others. Do not modify unrelated files. Inspect existing project state before edits.

## Work procedure
1. Inspect the supplied `references/reference.mp4` if available, and extract representative frames using local tooling if supported. If inaccessible, state that and use the approved art direction; do not invent observations.
2. Produce a concept, asset inventory and vertical-slice plan. If image generation is unavailable, request/propose required assets and continue with clearly labeled temporary scaffolding; do not claim visual acceptance.
3. Implement Whispering Woods first, end-to-end. Run tests and inspect actual browser screenshots at 1920×1080 and a smaller desktop viewport.
4. Compare screenshots against approved concept and reference frames for composition, depth, style, character scale and motion. Record differences and fixes.
5. Only expand after the vertical-slice gates in the development plan pass. Keep a runnable build at every milestone.

## Definition of done
A deliverable is complete only when implemented, tested, playable and documented. Record commands, actual test outcomes, screenshot paths, asset gaps, assumptions and unresolved defects. Never claim browser verification, artwork generation or performance measurements that did not occur. Keep visual acceptance separate from functional acceptance.
