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

## Collections, time of day and weather

Each world has a page in the Memory Journal. Beside its postcards of memories, the page holds:

- **Sketches** of four or five animals and flowers that appear on the path in the right conditions: the tawny owl only by starlight, mushrooms after rain, a robin in the snow, ducklings that love the rain. One in each world is rare and only comes by on some visits. Walk up and press `E` (or tap the prompt) to sketch it. Undiscovered sketches show a faint silhouette and a gentle hint.
- **Moments** written down by resting (`R`) a while in the right light or weather, such as morning mist at dawn, rain on the canals, or the Milky Way on a clear desert night.

Light moves through daylight, golden sunset, starlight and dawn. Rain and snow drift in over several seconds: rain greys the light and adds a soft hiss, snow cools it and muffles the wind, and dawn lays a low mist. The desert gets rain but never snow. Collecting is optional, never timed, and nothing is lost by skipping it. All the sketch art is drawn in code (`src/sketches.js`); `tools/sketch-sheet.html` shows every drawing on one page.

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
| T | Cycle daylight, golden sunset, starlight and dawn |
| W | Cycle the weather this world allows (clear, rain, snow) |
| M | Mute or unmute |
| J | Open the Memory Journal |
| Esc | Back or pause |

On a phone or tablet, hold the arrow buttons or either side of the screen to walk, and tap the prompt or the Rest, Scenic view, Light and Weather buttons. Landscape gives the widest view.

Walking past the right or left edge of any trail continues seamlessly into the adjacent world and naturally advances (or steps back) the time of day across daylight, golden sunset, starlight and dawn, and brings that world's own weather, or jump directly to any world from **Pause (`Esc`) → Visit Another Location**, and press `T` or `W` anytime to choose the light or weather. Release the key or turn around whenever you like.

Choose **Settings** for music, ambience and effects levels, reduced motion, HUD visibility, and **Let time and weather pass slowly**, which moves to the next light every five minutes with a gentle minute-long fade, sometimes bringing new weather. Audio begins after starting or continuing. Your current location, safe position, discovered memories (grouped by location in the Memory Journal), and preferences are saved in the current browser.

Scenic View gently widens the frame around the traveler, and Rest Mode slowly settles the frame a little closer over about half a minute. The camera leads slightly in the walking direction, worlds dissolve into each other through a warm dusk curtain, and the HUD fades after a few quiet seconds and returns on any key, tap or mouse movement. Once you have walked through a world, walking alone no longer brings it back. Reduce motion keeps the usual framing, stills clouds, water shimmer, starlight twinkle, the title-screen drift and crossfade transitions, and scales back parallax.

## Verification

Run `node --test tests/*.test.mjs` for the dependency-free unit tests covering all five scene definitions, gameplay, collections, and storage. To run Chromium browser checks, keep the local server running and use an existing Playwright installation:

```sh
PLAYWRIGHT_MODULE=/absolute/path/to/playwright node tests/browser-smoke.cjs
```

The browser check writes screenshots and `report.json` to `output/playwright/`. See [Woods visual review](docs/WOODS_REVIEW.md) for reference observations, artwork decisions, verification history, and open visual criteria. The art manifest and provenance are in `assets/`.
