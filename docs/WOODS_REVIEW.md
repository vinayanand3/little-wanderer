# Whispering Woods visual review

## Clear-air meadow revision

`reference_2.mp4` shows Cloud Pass moving from daylight through sunset to night. The new meadow draws on its broad grassy slopes, open sky, and readable distant silhouettes. The original Little Wanderer cottage, path, and waterfall positions guided the new panorama. The edited source is [quiet-woods-panorama.png](../references/art-source/quiet-woods-panorama.png).

The renderer uses one panorama with seven smoothly joined parallax depth bands. The trail is pinned to the gameplay coordinates and the cottage occupies one band. Cloud drift is confined to the open upper sky. Water shimmer stays inside the river and cascade, and the nine ambient particles fade before recycling. Scenic View eases to a 4.5% wider orthographic frame around the traveler's feet. Reduce motion keeps the original framing, stills the clouds and water, hides ambient particles, and weakens parallax.

The implementation draws on Meng To's guides for [parallax](https://github.com/MengTo/Skills/tree/main/agent-skills/3d/endless-riding-parallax), [particles and sky](https://github.com/MengTo/Skills/tree/main/agent-skills/3d/ride-particles-and-clouds), and [subject-locked framing](https://github.com/MengTo/Skills/tree/main/agent-skills/3d/scroll-fisheye-dolly-zoom). The review from the first panorama follows below.

All 14 tests from `node --test tests/*.test.mjs` passed. The Chromium 151 browser suite passed at 1920 × 1080 and 1280 × 720 with no reported errors. It checked scenic widening and return, fixed framing in Reduce motion, and both trail-loop directions. Reviewed the [cottage](../output/playwright/start.png), [waterfall](../output/playwright/waterfall.png), and [Scenic View](../output/playwright/scenic.png) in play. The [browser report](../output/playwright/report.json) records the run.

<details>
<summary>Built-in ImageGen prompt</summary>

Use case: illustration-story, production panorama texture for the 2.5D orthographic side-scrolling Little Wanderer game. Image 1 is the existing Little Wanderer panorama, the edit target and exact layout reference. Image 2 is a Cloud Pass contact sheet, use only the idea of open grassy hills, broad unobstructed sky, and weighty distant terrain. Create a new original serenity pass of image 1, in a true 3:1 ultra-wide canvas (2172x724 or larger of same aspect). Hold the path location and proportions precisely: flat continuous dry horizontal walking trail centered at 85% image height, from full left to full right; a shallow teal river in a thin horizontal band immediately behind it, from about 72% to 81% image height. The lower 14% is simply painted grasses and a few ground rocks, restrained and dark. Preserve cottage centered at x=29%, its foundation on the far riverbank, similar to the original but with darker unlit windows and plenty of breathing room. Put a lower, gentler original cascade centered x=73%, spanning x=65% to x=82%, as thin ribbons slipping down visible dark slate shelves into the river; very little spray, clear rocks at its foot. Open up huge amounts of sky above both features: aim for mostly visible clear soft blue sky in the upper third, with two or three simple wide ivory cloud forms high up and a soft sage mountain ridge and treeline marking distance. Remove the existing dense overhead red canopy, sun shafts, and crowded foreground leaves. Use occasional wind-shaped trees at far left and far right and one small group near the cottage, scattered soft green meadow slopes, muted sage, blue-green, pale straw, a very few copper autumn accents. Paint broad readable shapes first, restrained small detail close to the cottage and banks, watercolor-gouache storybook realism with clean edges and matte diffuse morning light. Quiet, sunlit, open, unhurried, excellent illustration craft. Clean air, no mist, no bloom, no lens effects, no dramatic rim light. Level straight-on side view with no path curving in depth. No people, animals, motorcycle, fortress, UI, logos, text, frame, margins, or inset views. Fill the full canvas with this single continuous original landscape.

</details>

## Reference study

The supplied clip is 86.42 seconds long at 1920 × 1080 and 60 fps. FFmpeg extracted representative frames into [references/frames](../references/frames). The [autumn contact sheet](../references/frames/autumn-contact.jpg) samples approximately 44 to 64 seconds, including the transition out of the woods. Full-resolution stills include the [cottage stretch](../references/frames/woods-46s.jpg), the [open path](../references/frames/woods-52s.jpg) and [the falls](../references/frames/woods-61s.jpg).

| Aspect | Observation from the reference | Choice for the slice |
| --- | --- | --- |
| Composition | A level trail sits in the lower quarter, with water behind it and darker vegetation framing the bottom. The cottage, clearings and waterfall arrive as separate views along the walk. | The path is anchored at 81% of the viewport. The cottage fills the starting view and an open riverbank leads to a broad basalt cascade. |
| Figure scale | The traveler is about 10–15% of frame height in the sampled walking views. The dog is a few times shorter. The cap and coat remain legible against the environment. | The standing traveler occupies about 15% of viewport height at 16:9. The dog is about 6%. Red knit, mustard and olive carry across the four poses. |
| Paint and depth | Cool violet hills, hazy tree silhouettes, a reflective river, warm midground trees, leaf litter and dark foreground ferns create separation. Strong near silhouettes make the vista read at a glance. | Original oil-style brushwork, a misty blue distance, amber canopies, teal water and darker fern clusters. Seven rendered groups share an opaque backplate and independent foreground artwork. |
| Light | Warm highlights pick out the leaves and trail. The water and distant hills supply a cooler counterpoint. The waterfall is the brightest element in its view. | Honey light from the left, cool teal shadows and a bright cascade. Sunset and starlight use grades on the daylight paint. |
| Camera and motion | Adjacent samples show horizontal tracking at a stable elevation, holds during quiet actions, and a landmark-framed waterfall. Windblown leaves and the changing water sheet add motion while figures pause. The moving traveler changes silhouette and the dog adjusts pace and distance. | Orthographic damped follow, fixed scenic view, bounded leaf drift, responsive butterflies, foliage sway, ripple and mist. The stand, sit and interaction poses blend into and out of a distance-driven gait. Individual legs have separate stance and swing phases. |

## Concept and art inventory

The [original master concept](../references/whispering-woods-concept.png) is provisional at 1672 × 941. The game panorama follows its warm canopy, cottage, bright cascade and fern foreground. It widens the river and splits the cottage and waterfall across the journey to give each landmark room. The concept quality target is a soft, open teal center over an amber and rust foreground. Key colors include honey `#e4b36a`, rust `#a44a2e`, fern `#495038`, water `#3a7678` and atmospheric blue `#7b8fa0`.

[Source artwork](../references/art-source), the [runtime manifest](../assets/manifest.json), and [provenance](../assets/LICENSES.md) record generated and procedural assets. The seven depth groups use factors 0.05, 0.15, 0.63, 0.78, 1.00, 1.20 and 1.50. The path is registered against the continuous plate. Separate images provide distant trees, maples, ferns and overhead branches. A mask isolates the cool sky backdrop and separate water and path shader passes preserve a continuous riverbank.

The built-in OpenAI ImageGen prompt set covered four images:

1. A side-on, wide autumn concept with mossy cottage, double waterfall, reflective teal river, continuous path at 80% of frame height, and a small mustard-coated traveler with a tawny terrier.
2. A continuous, character-free environment panorama with the cottage at a quarter of the width, a waterfall near two thirds, a level path at 82% of frame height, and layered autumn forest in honey light.
3. A transparent four-by-two pose sheet. The traveler stands, walks, sits and kneels to pet. The terrier stands, walks, sits and sniffs. Clothing, collar, fur, profile and lighting stay consistent.
4. A transparent four-item vegetation sheet with misty trees, a full amber maple, russet and emerald ferns, and an overhanging branch.

## Visual iterations and remaining criteria

- Composition and figure scale follow the reference. The cottage reads on entry and the falls dominate the right end. The reference has a wider sky opening and brighter individual color masses. The slice has a denser, more intimate canopy and cooler water. The concept puts both landmarks in one still, while the playable framing separates them.
- The first screenshot exposed the prompt covering the traveler. Moving it below the path preserved both silhouettes. A split ground pass removed riverbank shear. A cool-pixel sky mask replaced a warp that had visibly stretched the red canopy near the waterfall.
- The foreground and architecture have coherent painted edges. The cottage, cliff and river share a backplate, so independent depth within those landmarks remains limited.
- The eight poses, contact shadows and pet reach are visible in the browser captures. Walk and trot use 16-frame atlases cut from the original artwork, with individual stance and swing poses for both boots and all four paws. Dedicated hop and turnaround artwork and more detailed upper-body motion remain art tasks.
- Water uses restrained masked distortion, flow shimmer and mist. Lighting presets grade the same baked plate. An authored night plate would provide a distinctly nocturnal sky, different reflections and more convincing window light.
- The implementation is confined to Whispering Woods. Subjective visual acceptance still requires human review of the concept and playable slice.

## Verification evidence

- `node --test tests/*.test.mjs` passed all 12 tests.
- Chromium 151 passed the end-to-end suite at 1920 × 1080 and 1280 × 720 with zero console errors, uncaught exceptions, failed requests, or missing runtime artwork. The suite exercised a gesture-started audio context, all three interactions, rest and scenic view, keyboard menu isolation, both path edges, the journal, settings, reload and re-entry.
- [Cottage and arrival](../output/playwright/start.png), [petting](../output/playwright/pet.png), [butterflies](../output/playwright/butterflies.png), [waterfall rest](../output/playwright/waterfall.png), [far path end](../output/playwright/path-end.png), [left edge](../output/playwright/left-edge.png), [sunset](../output/playwright/sunset.png), [starlight](../output/playwright/starlight.png), and the [smaller desktop view](../output/playwright/smaller-desktop.png).
- The [walk and rest recording](../output/playwright/walk-and-rest.mp4) shows the grounded path and the relative motion of the cottage, foreground ferns and framing leaves. The updated [walk-cycle recording](../output/playwright/walk-cycle.mp4) and [close-up frames](../output/playwright/walk-cycle-frames.png) show the boots and paws alternating their reach, plant and lift in Chrome.
- The [browser report](../output/playwright/report.json) records render and state evidence. The final 1080p SwiftShader run recorded a median frame interval of 82.3 ms and p95 of 83.4 ms. The software renderer missed the 30 fps fallback target. Water effects were limited to masked regions and full-frame multisampling was removed during iteration.
- A pre-gait [hardware timing sample](../output/playwright/hardware-timing.json) in Chrome 158 with Metal on an Apple M1 Pro recorded 16.7 ms median and p95 at 1080p, about 60 fps over 64 intervals at the starting view. This sample covers a single machine and view.
