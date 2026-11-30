// Tall painted structures span the upper bands, so they share one depth there to stay upright.
// The depth split sits at the waterline, where a shear reads as water.
const PARALLAX = Object.freeze({
  sky: 0.84,
  far: 0.84,
  background: 0.84,
  midground: 0.92,
  gameplay: 1.00,
  foreground: 1.10,
  near: 1.18,
});

export const waterCity = Object.freeze({
  id: 'water-city',
  name: 'Water City',
  subtitle: 'Pastel canals, arched bridges, and drifting gondolas',
  // The chapter card shown on arrival: where you are walking, and when.
  chapter: Object.freeze({
    lead: 'By the canals',
    daylight: 'early evening',
    sunset: 'at sundown',
    starlight: 'by lamplight',
    dawn: 'as the city wakes',
  }),
  bounds: Object.freeze({ min: -10, max: 10 }),
  spawn: -7,
  cameraLimit: 7,
  plateAsset: 'backgrounds/water-city.webp',
  clearColor: 0x324148,
  pathPosition: 0.19,
  plateWidth: 28.8,
  parallax: PARALLAX,
  presetNames: Object.freeze({ daylight: 'Early evening' }),
  tones: Object.freeze({
    daylight: 0xffffff,
    sunset: 0xffd2b3,
    starlight: 0x7b98c4,
  }),
  // Repainted for dusk: a peach-to-lavender sky, the sun low behind the domes,
  // lamplit windows and long warm reflections in the canal.
  atmosphere: Object.freeze({
    sun: Object.freeze({ u: 0.928, v: 0.677, radius: 0.04, strength: 0.6 }),
    sunColor: 0xffc596,
    haze: 0xe9cbc6,
    hazeStrength: 0.12,
    dusk: 0.35,
    warmth: 0.8,
    // Still canal water holds a near-mirror image of the houses.
    reflections: 0.45,
    cloudShadows: false,
    framing: 0.45,
    fireflies: false,
  }),
  effects: Object.freeze({
    ambient: 'water-city',
    waterBand: Object.freeze({ minY: 0.21, maxY: 0.38, softness: 0.02 }),
    fallsBand: null,
    // Window glass that lights up at dusk (centre and half extents in plate UV).
    // The painting already has lamplit windows, so no extra panes are lit in code.
    windows: Object.freeze([]),
    // Soft halos on a few of the painted lamplit windows.
    glowSpots: Object.freeze([
      Object.freeze({ u: 0.645, v: 0.530, radius: 0.03, intensity: 0.5 }),
      Object.freeze({ u: 0.805, v: 0.560, radius: 0.03, intensity: 0.5 }),
    ]),
  }),
  landmarks: Object.freeze({
    bridge: -5,
    boat: -2.5,
    birds: 2,
    musician: 6,
  }),
  interactions: Object.freeze([
    Object.freeze({
      id: 'pet',
      label: 'Pet your companion',
      radius: 1.45,
      target: 'dog',
      kind: 'pet',
      memoryId: 'pet',
      hideHud: false,
      note: '',
    }),
    Object.freeze({
      id: 'boat',
      label: 'Watch the gondolas drift',
      radius: 1.4,
      target: -2.5,
      kind: 'observe',
      memoryId: 'boat',
      hideHud: true,
      note: 'Watching the canal boats · Walk to continue',
    }),
    Object.freeze({
      id: 'birds',
      label: 'Feed the canal birds',
      radius: 1.35,
      target: 2,
      kind: 'moment',
      memoryId: 'birds',
      hideHud: false,
      note: 'Sharing crumbs by the water · Walk to continue',
    }),
    Object.freeze({
      id: 'musician',
      label: 'Listen to the street musician',
      radius: 1.45,
      target: 6,
      kind: 'rest',
      memoryId: 'musician',
      hideHud: true,
      note: 'Listening by the canal · Walk to continue',
    }),
  ]),
  memories: Object.freeze({
    boat: Object.freeze({
      id: 'boat',
      sceneId: 'water-city',
      sceneName: 'Water City',
      title: 'Painted ripples',
      body: 'A gondola slipped beneath the stone arch, folding pastel rooftops into slow, shimmering ribbons.',
    }),
    birds: Object.freeze({
      id: 'birds',
      sceneId: 'water-city',
      sceneName: 'Water City',
      title: 'Wings along the quay',
      body: 'Canal birds gathered in soft fluttered arcs, tilting their heads while your dog watched politely.',
    }),
    musician: Object.freeze({
      id: 'musician',
      sceneId: 'water-city',
      sceneName: 'Water City',
      title: 'Strings over water',
      body: 'A slow melody drifted across the footbridge, lingering in the warm air long after each note faded.',
    }),
  }),
  audio: Object.freeze({
    windFreq: 310,
    windLevel: 0.16,
    waterFreq: 240,
    waterBase: 0.22,
    waterPeak: 0.35,
    waterFocusX: -2.5,
    waterSpread: 14,
    birdStyle: 'gull',
    birdInterval: 14,
    chord: Object.freeze([146.83, 220.0, 277.18, 329.63]),
    chordInterval: 16,
    chordLevel: 0.017,
    // Lo-fi band: tempo, drum feel and four bars of chords (MIDI notes, root first).
    lofi: Object.freeze({
      bpm: 70,
      drums: 'full',
      chords: Object.freeze([[50, 53, 57, 64], [55, 59, 62, 65], [48, 52, 55, 62], [57, 60, 64, 67]].map(Object.freeze)),
    }),
  }),
});

export default waterCity;
