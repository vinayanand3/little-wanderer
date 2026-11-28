# Little Wanderer — Art Direction & Asset Pipeline

## Target
Premium painterly cinematic 2.5D storybook adventure. Prioritize rich illustrated backgrounds, atmospheric depth, soft warm lighting, coherent proportions and organic motion. The reference video is an aesthetic benchmark; create original compositions and characters. Avoid low-poly demo visuals, generic primitive trees, flat-color terrain, mismatched AI assets and harsh postprocessing.

## Visual bible
- Landscape 16:9 composition; target 1920×1080. Traveler approximately 12–20% of viewport height, dog smaller; scenery dominates.
- Side-on orthographic viewpoint; stable horizon and carefully framed landmarks. Reserve a continuous readable walking path in the lower third, with foreground vegetation that frames rather than obscures the player.
- Whispering Woods palette: amber, ochre, rust, muted green, cool teal water, atmospheric blue-gray distance. Soft golden light from a consistent direction (proposed upper left). Shadows are soft, distant contrast lower, foreground silhouettes richer.
- Use texture brushwork, irregular natural silhouettes, layered vegetation, painted highlights and subtle haze. Preserve painterly values rather than applying strong physically based lighting to flat art.
- Each later scene has its own palette: Water City pastel peach/teal; Starfall Dunes indigo/silver/amber; Bamboo Sanctuary jade/moss; Sunset Village blush/gold/lavender. Keep character palette recognizable everywhere.

## Art production gates
1. Inspect available reference frames and record composition/scale/lighting observations separately from proposed choices.
2. Create one original master concept of Whispering Woods showing the traveler and dog on the path beside waterfall, cottage and autumn trees. Aim for 3840×2160 or higher; approve composition before final production.
3. Create layered artwork using the master as reference. Paint/inpaint hidden areas behind removed objects; do not simply cut out a flattened image and leave holes. Use overlapping sections to allow scrolling. Generate consistent props separately with transparency.
4. Produce character turnaround and pose sheets using the approved design as a fixed reference; lock proportions, clothing, colors and silhouettes.
5. Clean alpha edges, remove halos, align sprite anchors, verify frame sizes and continuity, export and register assets.
6. Assemble a playable visual slice; compare actual screenshots to the master and refine. If no image-generation or image-editing capability is available, document the gap and use temporary art explicitly marked provisional. Functional readiness is not visual approval.

## Seven depth layers
| Layer | Example parallax factor | Contents |
|---|---:|---|
| Sky | 0.05 | Sky, distant mountain shapes |
| Far | 0.15 | Distant forest silhouettes |
| Background | 0.35 | Far trees, distant waterfall |
| Midground | 0.65 | Cottages, trees, river banks |
| Gameplay | 1.00 | Walkable path, traveler, dog, interactions |
| Foreground | 1.20 | Bushes, rocks, grasses |
| Near foreground | 1.50 | Framing branches and leaves |

Factors are starting values, not rigid requirements. Use explicit layer transforms relative to camera displacement; do not accidentally apply camera motion twice. Tune reduced-motion factors toward 1.0 or suppress moving decorative layers. Keep authored layer extents larger than viewport travel, or use overlapping segments with hidden seams. Ensure alpha ordering and occlusion are intentional; prevent depth fighting. Test both ends of paths and resizing.

## Asset inventory — vertical slice
| Asset | Initial target |
|---|---|
| Master concept | 1 |
| Layered background panoramas | 5–7 visual depth groups |
| Ground segments | 3–5 |
| Trees, bushes | 15–25 reusable variants |
| Rocks, flowers, logs, props | 20–30 reusable variants |
| Waterfall and river masks | 1 set |
| Traveler clips | idle, walk, hop, sit, pet |
| Dog clips | idle, walk, trot, sit, sniff/wag |
| Interaction art | dog, butterflies, waterfall seating |
| Effects | leaves, pollen, water spray, mist |
| Audio | 4–6 ambient/music layers |

Counts are planning targets, not requirements to generate redundant art. Prefer fewer excellent assets. Panoramas may be 4096–8192 px wide only where supported; query renderer texture limits and split large images. Use transparent PNG/WebP, sRGB color textures, consistent scale, and texture filtering suitable for illustration. Keep editable source files separate from optimized runtime assets where available.

## Character animation specification
Use side-view illustrated sprites or a hybrid 2D rig. Traveler walk: target 8–12 aligned frames per cycle; idle 4–8 frames or subtle rigged breathing/blinking; authored sit and pet transitions. Dog walk/trot: 8–12 frames where feasible; tail wag, sniff and sitting as discrete clips or secondary animation. Tune frame rates to distance traveled to avoid foot sliding; start at 10–12 fps for walk cycles. Use consistent foot/paw anchors, frame dimensions and scale. Mirror only where asymmetrical clothing or lighting remains credible; otherwise author both directions. Provide state transitions idle/walk/hop/sit/interact and idle/walk/trot/sit/sniff for dog. Synchronize pet interaction poses and exit safely. No independently generated inconsistent frames accepted as final.

## Rendering and effects
Three.js orthographic scene with textured planes and selective geometry. Use MeshBasicMaterial or custom shader for baked illustration; apply subtle overlays for time presets. A starlight preset cannot realistically relight all baked art: use authored variants or restrained tint/overlay, disclose limitations. Water: masked UV distortion, scrolling foam and subtle reflection texture; waterfall: vertically scrolling texture, mist and spray. Trees: masked sway near tips, anchored trunks. Leaves: bounded particles with slow varied trajectories. Clouds and fireflies drift gently. Use soft contact shadows, subtle bloom only if needed, no hard camera shake, no rapid flashing. Keep compositing coherent across day/sunset/night. Reduced motion disables most decorative motion and avoids abrupt changes.

## Asset organization
```
assets/
  backgrounds/  parallax/  props/  textures/  effects/
  characters/traveler/  characters/dog/  audio/
  manifest.json
  LICENSES.md
references/  # reference.mp4, extracted frames, concept approvals (not runtime assets)
```
Manifest entries: id, relative path, scene, layer, dimensions, anchor, scale, optional atlas/frame metadata, provenance/license, status (draft/approved/placeholder). Sprite atlas metadata includes clip name, frame rectangles, durations, loop and anchor. Never load arbitrary unverified asset paths from storage. Record source/tool, date and rights for each asset; do not assume AI generation establishes exclusive rights.

## Visual acceptance rubric
Capture actual game screenshots at start, waterfall, cottage and path end, plus a short movement recording where available. Compare to approved concept/reference for: composition and character scale; five or more visibly distinct depth layers (seven targeted); cohesive brushwork and palette; no holes/seams or visible placeholders; correct feet/contact shadows; natural companion animation; convincing water and foliage motion; readable HUD; stable camera; cohesive lighting in all presets. Inspect at full resolution and in motion. Record pass/fail and defects per category. Human approval of subjective artistic fidelity is required before calling the scene reference-quality; tests alone cannot prove beauty.
