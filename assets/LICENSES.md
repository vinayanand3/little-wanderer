# Asset provenance

The original Whispering Woods panorama, traveler, and dog illustrations were generated for Little Wanderer with OpenAI ImageGen on November 26, 2026. The active Whispering Woods panorama, `backgrounds/quiet-woods.webp`, is an ImageGen edit of the original dated November 27, 2026 (`references/art-source/quiet-woods-panorama.png`). Runtime sprite crops retain clean transparent alpha. The two gait atlases (`characters/traveler/gait.webp` and `characters/dog/gait.webp`) are derived from the original walk crops by independently posing the limbs with `tools/build_walk_cycles.py`.

On November 28, 2026, five additional original storybook illustrations were generated via the project's AI image-generation workflow and archived as raw PNGs under `references/art-source/` before cropping, alpha cleaning, and WebP encoding:
- `characters/traveler/hop.webp` (`references/art-source/traveler-hop.png`) — dedicated mid-hop pose for the traveler, alpha-keyed with a 12px transparent margin.
- `backgrounds/water-city.webp` (`references/art-source/water-city-panorama.png`) — 3840×1280 Water City panorama.
- `backgrounds/starfall-dunes.webp` (`references/art-source/starfall-dunes-panorama.png`) — 3840×1280 Starfall Dunes panorama.
- `backgrounds/bamboo-sanctuary.webp` (`references/art-source/bamboo-sanctuary-panorama.png`) — 3840×1280 Bamboo Sanctuary panorama.
- `backgrounds/sunset-village.webp` (`references/art-source/sunset-village-panorama.png`) — 3840×1280 Sunset Village panorama.
- `effects/caravan.webp` (`references/art-source/caravan.png`) — 960×360 Starfall Dunes desert lantern caravan sprite, alpha-keyed with a 12px transparent margin.
- `effects/ferns.webp` (`references/art-source/foliage.png`) — 640×456 foreground painterly ferns extracted from the original foliage sheet.
- `effects/gondola.webp` (512×192), `effects/koi.webp` (320×140), `effects/songbird.webp` (256×160), and `effects/canal-bird.webp` (256×160) — original painterly prop sprites crafted locally in Python/PIL matching the project's storybook watercolor palette.

## Diorama repaint (November 29, 2026)

All five world panoramas were replaced on November 29, 2026 with new 3840×1280 plates that Vinay generated with an AI image tool from the project's art prompt pack (golden-hour miniature diorama style, no characters or animals painted in). They replace the earlier panoramas listed above, at the same paths:
- `backgrounds/quiet-woods.webp`: Whispering Woods, autumn forest with cottage and waterfall. Encoded as is.
- `backgrounds/water-city.webp`: Water City at dusk. Shifted up 32 px (the bottom foreground strip stretched to fill) so the quay lines up with the walking path.
- `backgrounds/starfall-dunes.webp`: Starfall Dunes at night with the oasis. Shifted up 13 px the same way.
- `backgrounds/bamboo-sanctuary.webp`: Bamboo Sanctuary. Encoded as is.
- `backgrounds/sunset-village.webp`: Sunset Village. Encoded as is.

The source PNGs are kept outside the repo, in the project's shared files (`little-wanderer/new-art/`).

Legacy unused files (`backgrounds/woods.webp` and `parallax/*`) were removed on November 28, 2026. The project uses AI-generated artwork under the applicable tool output terms; no exclusive copyright is asserted.

All scene audio and raster/shader effects are original procedural work produced in `src/audio.js` and `src/world.js`. They use synthesized noise, tones, canvas artwork, and local original panoramas. There are no sampled recordings or external asset requests.

The supplied `references/reference.mp4`, `references/reference_2.mp4`, and extracted frames are internal visual evaluation material. Keep them outside any release package. The game loads only the original project artwork.

Three.js is an MIT-licensed runtime dependency delivered from its pinned CDN URL.

The interface fonts in `assets/fonts/` are served locally under the SIL Open Font License 1.1. They are Fraunces (regular and italic, by the Fraunces Project Authors) for headings and Nunito (regular and semibold, by the Nunito Project Authors) for body text. The latin subsets were taken from the Fontsource 5 npm packages on November 29, 2026, and the license texts are `OFL-Fraunces.txt` and `OFL-Nunito.txt`.

## Character redraw (November 29, 2026)

The traveler and the dog were redrawn on November 29, 2026. Vinay generated the art with AI image tools from the project's character prompt pack (felt and wool storybook style). Every file under `characters/` now comes from that art:
- `characters/traveler/gait.webp`: a six-frame side walk in a 3×2 sheet. It uses frames 1, 2, 3, 5, 6 and 7 of the eight he supplied, because frames 4 and 8 repeated the stride pose.
- `characters/traveler/idle.webp`, `hop.webp`, `sit.webp` and `pet.webp`: single poses. In `pet.webp` the reaching arm is bent up slightly, so her hand rests on top of the dog's head. `walk.webp` is the first walk frame.
- `characters/dog/gait.webp`: an eight-frame trot in a 4×2 sheet. The two airborne frames were lowered to a third of their original lift.
- `characters/dog/idle.webp`, `sit.webp`, `sniff.webp` and `happy.webp`: single poses. `walk.webp` is the first trot frame.

Each image was cut out from its white background, cleaned of white fringe, scaled to a shared size and encoded to WebP. The source images, and the turnaround sheets used as references, are kept outside the repo in the project's shared files (`little-wanderer/new-art/characters/`).

## Collection sketches and weather (code-drawn)

The 24 animals and flowers in the journal collection (owl, fox, kingfisher, red panda, morning glories and the rest) are original drawings made in code with the Canvas 2D API in `src/sketches.js`, added on November 30, 2026. Rain streaks, snowflakes and dawn mist are drawn the same way in `src/weather.js`. No image files or third-party art are involved.
