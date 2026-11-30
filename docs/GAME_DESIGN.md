# Little Wanderer — Game Design Document

## Vision
A traveler and their loyal dog explore beautiful worlds at their own pace, discovering small moments of companionship, nature and wonder. A quiet illustrated adventure for desktop browsers. No medical efficacy claim. The reference-inspired side-scrolling presentation is a design target; the interactions below are proposed game features, not claims about the original video.

## Core loop
Explore → notice an optional interaction → engage or observe → receive gentle visual/audio feedback → optionally record a memory → continue wandering or rest.

A session may last five minutes or an hour. There is no required session length, completion quota or performance ranking. All locations become freely selectable as they are implemented; discovering a path can reveal a location but must not gate it behind tasks or collection counts.

## Controls
| Input | Action |
|---|---|
| A/D or Left/Right | Walk horizontally |
| Shift (hold) | Slower walk |
| Space | Small safe hop where terrain supports it |
| E | Interact with nearest eligible object or pet dog |
| R | Enter/leave Rest Mode |
| C | Toggle stationary scenic camera view |
| T | Cycle native/daylight, golden sunset, starlight presets |
| M | Mute/unmute |
| J | Memory Journal |
| Esc | Pause/back |

Movement exits rest or scenic view without penalty. Menus capture keyboard input; gameplay keys must not activate behind menus. Provide on-screen control help and remapping-friendly input abstraction. Avoid forcing players to jump; paths must remain traversable by walking.

## Traveler and companion
Traveler: small semi-realistic storybook figure with mustard coat, red cap, green backpack. Walk, idle, hop, sit, pet and interact; use smooth acceleration/deceleration and contact shadows. Initial walk target 1.6 world units/s, slow walk 0.8; tune to artwork and comfort. Clamp to safe authored terrain; softly return to last safe position if needed, never display a failure.

Dog: consistent original appearance; follow using a desired trailing distance (~1 world unit), hysteresis, acceleration and gentle catch-up. Idle, walk, trot, sit, sniff and wag. No blocking collisions. On transitions reposition safely near traveler. Petting uses synchronized poses; no care meters, hunger or abandonment penalties.

## Environments
| Location | Atmosphere | Optional interactions |
|---|---|---|
| Whispering Woods | Golden autumn forest, cottage, river, waterfall | Pet dog, observe butterflies, sit by waterfall, help bird, collect leaf |
| Water City | Venetian-inspired canals, pastel buildings, bridges, gondolas | Boat ride, feed birds, listen to musician, flower market, watch reflections |
| Starfall Dunes | Blue night dunes, stars, lanterns, caravan | Walk beside caravan, fly kite, observe constellations, campfire rest, shooting stars |
| Bamboo Sanctuary | Bamboo, filtered light, stream, traditional gate | Observe koi, listen to bamboo, cross bridge, sit by stream, explore paths |
| Sunset Village | Cherry blossoms, wooden houses, pagoda, warm sky | Light lantern, visit garden, observe blossoms, sit under tree, watch sunset |

Phase 1 implements only Whispering Woods, with three complete interactions: pet dog, observe butterflies, sit beside waterfall. Other activities are backlog, not advertised as available until implemented. Each environment has a unique palette and ambient mix; lighting presets preserve its identity.

## Interaction system
Each interactable defines id, scene id, world anchor, radius, prompt, optional animation/audio cue, optional memory id and action. Select the nearest eligible target deterministically; display one small contextual prompt. E starts the action, and movement/E/Esc can exit longer actions. Prevent accidental repeated triggers; no penalties. Petting remains available when dog is nearby. No intrusive tutorial.

## Rest and scenic modes
Rest: traveler and dog sit safely together; ambient sound, foliage, water and sky continue. Fade nonessential HUD; no notifications or timer. R or movement exits. Scenic mode: C holds a comfortable view of the current scenery, no forced camera orbit; C or movement returns smoothly to follow. Reduced motion minimizes parallax and particles while preserving gameplay.

## Journal and saves
Memories are illustrated postcards or short descriptive entries, not points. A first meaningful interaction can unlock a unique entry; repeated interactions remain enjoyable without duplication. The journal has one page per world. Each page holds that world's memory postcards plus its collection: sketches of animals and flowers, and moments written down by resting in a given light or weather (see `src/finds.mjs`). Undiscovered entries show a faint silhouette or blank card with a gentle hint ("Only by starlight", "Rest here in the rain"), and a quiet tally such as "4 of 12 found here" invites return visits without percentages, rewards or pressure. Rare subjects get a fresh 35% chance on each visit to their world. Save schema v1: location, safe position, discovered memory IDs, collection IDs (optional, added later), audio volumes, mute, lighting preset, weather, reduced-motion preference.

## Time of day and weather
Light cycles daylight, golden sunset, starlight and dawn (T, crossing a trail, or the slow time setting). Each arrival rolls weather from the world's own odds (the desert never snows); W cycles it by hand. Rain greys the light, hides the sun, adds a soft hiss and quiets birds; snow cools and pales the light and muffles the wind; dawn adds a rosy sky and low mist. Weather fades in over several seconds, and reduced motion keeps the tint but stops falling rain and snow. Conditions decide which sketch subjects are on the path and which moments can be recorded. Validate and migrate or reset safely on corrupt storage. Save after significant changes, not every frame. Continue Journey restores last safe state. No network accounts.

## Interface
Minimal glass HUD: location name, lantern/paw/journal icons, sound/settings controls. Subtle serif headings, readable text and contrast; fade interaction prompt smoothly. Main menu: Start Journey, Continue Journey (when save exists), Journal, Settings. Pause: Resume, Visit Another Location (implemented destinations only), Settings, Main Menu. Settings: music/ambience/effects sliders, mute, reduced motion, hide HUD, control help. Inline original SVG favicon. Menus must support keyboard navigation, focus visibility and accessible labels.

## Audio and rewards
Layer gentle wind, birds, water and subtle original/licensed music; crossfade scene changes. Soft Web Audio chime for discoveries, no loud stingers. Audio starts only after explicit gesture; no autoplay errors. All actions work with audio muted.

## Success criteria
A new player can walk, understand companion behavior, engage all three MVP interactions, rest, open the journal, adjust settings and resume without instructions beyond lightweight controls. A player who does nothing experiences an animated, pleasant scene indefinitely. No prohibited stress mechanic is introduced.
