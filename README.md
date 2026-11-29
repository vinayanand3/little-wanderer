# Little Wanderer

A quiet, desktop-browser exploration game designed for relaxation. Wander with your loyal dog across five illustrated worlds, pause for small moments of calm, and collect poetic memories at your own pace.

**▶ [Play Little Wanderer now on GitHub Pages](https://vinayanand3.github.io/little-wanderer/)**

## Worlds

All five worlds are freely visitable from **Pause (`Esc`) → Visit Another Location**:

- **Whispering Woods** — Golden autumn forest, cottage, river, and waterfall (pet your dog, watch butterflies, help a fledgling bird, collect an autumn leaf, sit by the waterfall).
- **Water City** — Pastel Venetian-inspired canals at early evening, with lamplit windows, gondolas and a pair of ducks (watch gondolas, feed canal birds, listen to a street musician, pet your dog).
- **Starfall Dunes** — Indigo night desert, a palm oasis where a fennec fox drinks, glowing lanterns, and starry sky (walk beside the lantern caravan, observe constellations, rest by the campfire, pet your dog).
- **Bamboo Sanctuary** — Jade bamboo grove, filtered light, and gentle stream where a crane fishes (observe koi, listen to wind in the bamboo, sit by the stream, pet your dog).
- **Sunset Village** — Cherry blossoms, warm wooden houses with a dozing cat, and distant pagoda (light a paper lantern, observe falling blossoms, sit under the blossom tree, pet your dog).

## Play locally

From this directory, run `python3 -m http.server 8000` and open [localhost:8000](http://localhost:8000). Choose **Start Journey** or **Continue Journey**. The game uses WebGL 2 and an internet connection to load Three.js 0.170.0 from its pinned CDN. Artwork is served locally and ambient audio is synthesized in the browser via Web Audio. No npm install, bundler, or backend is required.

| Key | Action |
| --- | --- |
| A / D or Left / Right | Walk |
| Shift | Walk slowly |
| Space | Hop |
| E | Interact |
| R | Enter or leave Rest Mode |
| C | Enter or leave scenic view |
| T | Cycle daylight, golden sunset, and starlight |
| M | Mute or unmute |
| J | Open the Memory Journal |
| Esc | Back or pause |

On a phone or tablet, hold the arrow buttons or either side of the screen to walk, and tap the prompt or the Rest, Scenic view and Light buttons. Landscape gives the widest view.

Walking past the right or left edge of any trail continues seamlessly into the adjacent world and naturally advances (or steps back) the time of day across daylight, golden sunset, and starlight—or jump directly to any world from **Pause (`Esc`) → Visit Another Location**, and press `T` anytime to override the lighting. Release the key or turn around whenever you like.

Choose **Settings** for music, ambience and effects levels, reduced motion, HUD visibility, and **Let time pass slowly**, which drifts from daylight to golden sunset to starlight every five minutes with a gentle minute-long fade. Audio begins after starting or continuing. Your current location, safe position, discovered memories (grouped by location in the Memory Journal), and preferences are saved in the current browser.

Scenic View gently widens the frame around the traveler, and Rest Mode slowly settles the frame a little closer over about half a minute. The camera leads slightly in the walking direction, worlds dissolve into each other through a warm dusk curtain, and the HUD fades after a few quiet seconds and returns on any key, tap or mouse movement. Once you have walked through a world, walking alone no longer brings it back. Reduce motion keeps the usual framing, stills clouds, water shimmer, starlight twinkle, the title-screen drift and crossfade transitions, and scales back parallax.

## Verification

Run `node --test tests/*.test.mjs` for the dependency-free unit tests covering all five scene definitions, gameplay, and storage. To run Chromium browser checks, keep the local server running and use an existing Playwright installation:

```sh
PLAYWRIGHT_MODULE=/absolute/path/to/playwright node tests/browser-smoke.cjs
```

The browser check writes screenshots and `report.json` to `output/playwright/`. See [Woods visual review](docs/WOODS_REVIEW.md) for reference observations, artwork decisions, verification history, and open visual criteria. The art manifest and provenance are in `assets/`.
