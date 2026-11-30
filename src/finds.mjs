// Collections: the animals, flowers and quiet moments a traveler can sketch into the journal.
// Pure data and rules only (no DOM, no Three.js), so Node tests can cover them.
//
// A sketch subject appears on the path when its light and weather match, and some are rare:
// they only come by on some visits. Moments are recorded by resting a while in the right light
// or weather. Nothing here is required; it is a gentle reason to come back.

export const TIMES = Object.freeze(['daylight', 'sunset', 'starlight', 'dawn']);
export const WEATHERS = Object.freeze(['clear', 'rain', 'snow']);
export const TIME_NAMES = Object.freeze({ dawn: 'Dawn', daylight: 'Daylight', sunset: 'Golden sunset', starlight: 'Starlight' });
export const WEATHER_NAMES = Object.freeze({ clear: 'Clear', rain: 'Soft rain', snow: 'Snowfall' });

// Seconds of resting before a matching moment is written down.
export const REST_MOMENT_SECONDS = 4;
// The chance that a rare subject is about on any one visit to its world.
export const RARE_CHANCE = 0.35;

// Which weather each world can have, and how often it turns up when you arrive.
export const WEATHER_ODDS = Object.freeze({
  woods: Object.freeze({ clear: 0.55, rain: 0.28, snow: 0.17 }),
  'water-city': Object.freeze({ clear: 0.55, rain: 0.3, snow: 0.15 }),
  'starfall-dunes': Object.freeze({ clear: 0.8, rain: 0.2 }),
  'bamboo-sanctuary': Object.freeze({ clear: 0.5, rain: 0.35, snow: 0.15 }),
  'sunset-village': Object.freeze({ clear: 0.55, rain: 0.25, snow: 0.2 }),
});

const freezeAll = (list) => Object.freeze(list.map((item) => Object.freeze({
  ...item,
  times: item.times ? Object.freeze([...item.times]) : undefined,
  weather: item.weather ? Object.freeze([...item.weather]) : undefined,
  sprite: item.sprite ? Object.freeze({ ...item.sprite }) : undefined,
})));

// sprite: h is the drawn height in world units, aspect is width / height, y lifts it off the
// path, back is how far behind the walking line it stands (drawn a little smaller and hazier).
// motion: breathe | bob | flutter | sway | hop | swim. water: swims in the canal behind the
// path (the background layer), with a soft reflection, rather than standing on the walkway.
const SUBJECTS = [
  // Whispering Woods
  {
    id: 'woods-asters', sceneId: 'woods', kind: 'flower', x: -8.6, subject: 'the wild asters',
    name: 'Wild asters', hint: 'Along the path, in any weather',
    body: 'Little purple stars at the edge of the trail, each one with a sunny middle.',
    sprite: { h: 0.7, aspect: 1.4, y: 0.06, motion: 'sway' },
  },
  {
    id: 'woods-mushrooms', sceneId: 'woods', kind: 'flower', x: -4.5, subject: 'the mushrooms', weather: ['rain'],
    name: 'Rain mushrooms', hint: 'Only after rain begins',
    body: 'A ring of speckled caps that pushed up through the moss as soon as the rain arrived.',
    sprite: { h: 0.56, aspect: 1.5, y: 0.04, motion: 'breathe' },
  },
  {
    id: 'woods-owl', sceneId: 'woods', kind: 'animal', x: -1.2, subject: 'the tawny owl', times: ['starlight'],
    name: 'Tawny owl', hint: 'Only by starlight',
    body: 'Round as a loaf on its stump, it turned its head all the way round to look at you.',
    sprite: { h: 0.92, aspect: 0.8, y: 0.04, motion: 'breathe' },
  },
  {
    id: 'woods-fox', sceneId: 'woods', kind: 'animal', x: 8.6, subject: 'the red fox', times: ['dawn', 'sunset'], rare: true,
    name: 'Red fox', hint: 'Rare. Some dawns and sunsets',
    body: 'It paused by the falls with one paw raised, watched your companion, then trotted off unbothered.',
    sprite: { h: 0.64, aspect: 1.55, y: 0.05, motion: 'breathe' },
  },
  // Water City
  {
    id: 'water-geraniums', sceneId: 'water-city', kind: 'flower', x: -8.6, subject: 'the geraniums',
    name: 'Window-box geraniums', hint: 'On the quay, in any weather',
    body: 'Someone keeps these red geraniums watered every morning. They lean toward the canal.',
    sprite: { h: 0.62, aspect: 1.5, y: 0.04, motion: 'sway' },
  },
  {
    id: 'water-moths', sceneId: 'water-city', kind: 'animal', x: -4.8, subject: 'the lamplight moths', times: ['starlight', 'sunset'],
    name: 'Lamplight moths', hint: 'When the lamps are lit',
    body: 'Soft moths circling the lamp by the bridge, their wings dusted gold where the light touched.',
    sprite: { h: 1.9, aspect: 0.42, y: 0.0, motion: 'flutter' },
  },
  {
    id: 'water-kingfisher', sceneId: 'water-city', kind: 'animal', x: -0.3, subject: 'the kingfisher', times: ['dawn', 'daylight'],
    name: 'Kingfisher', hint: 'Mornings and afternoons',
    body: 'A flash of blue on a mooring post, then perfectly still, watching the water for a glint.',
    sprite: { h: 0.98, aspect: 0.62, y: 0.0, motion: 'breathe' },
  },
  {
    id: 'water-ducklings', sceneId: 'water-city', kind: 'animal', x: 4.0, subject: 'the ducklings', weather: ['rain'],
    name: 'Mallard and ducklings', hint: 'Only in the rain',
    body: 'A mother duck and four ducklings, delighted with the rain, paddling in a tidy line.',
    sprite: { h: 0.5, aspect: 2.4, y: 0.47, motion: 'swim', water: true },
  },
  {
    id: 'water-swan', sceneId: 'water-city', kind: 'animal', x: 8.6, subject: 'the swan', times: ['dawn', 'daylight', 'sunset'], rare: true,
    name: 'Mute swan', hint: 'Rare. Glides through by day',
    body: 'It drifted under the bridge without a ripple, as if the canal were made just for it.',
    sprite: { h: 0.56, aspect: 1.2, y: 0.46, motion: 'swim', water: true },
  },
  // Starfall Dunes
  {
    id: 'dunes-primrose', sceneId: 'starfall-dunes', kind: 'flower', x: -8.6, subject: 'the evening primrose', times: ['starlight', 'dawn', 'sunset'],
    name: 'Desert primrose', hint: 'Opens from dusk until dawn',
    body: 'Pale petals that unfold when the sand cools, glowing faintly like small moons.',
    sprite: { h: 0.6, aspect: 1.4, y: 0.04, motion: 'sway' },
  },
  {
    id: 'dunes-rainblooms', sceneId: 'starfall-dunes', kind: 'flower', x: -4.8, subject: 'the rain blooms', weather: ['rain'],
    name: 'Rain-woken blooms', hint: 'Only when it rains in the desert',
    body: 'Seeds that waited years for water opened all at once, a carpet of pink and gold.',
    sprite: { h: 0.56, aspect: 2.0, y: 0.03, motion: 'sway' },
  },
  {
    id: 'dunes-jerboa', sceneId: 'starfall-dunes', kind: 'animal', x: -0.3, subject: 'the jerboa', times: ['starlight'],
    name: 'Jerboa', hint: 'Only by starlight',
    body: 'Tiny, with a tufted tail far longer than itself. It hopped in neat zigzags around the dog.',
    sprite: { h: 0.46, aspect: 1.5, y: 0.03, motion: 'hop' },
  },
  {
    id: 'dunes-beetle', sceneId: 'starfall-dunes', kind: 'animal', x: 4.0, subject: 'the sand beetle', times: ['daylight', 'dawn'],
    name: 'Sand beetle', hint: 'In the warm daylight',
    body: 'A shiny beetle stepping carefully over the ripples, leaving a line of tiny footprints.',
    sprite: { h: 0.3, aspect: 1.4, y: 0.03, motion: 'breathe' },
  },
  {
    id: 'dunes-sandcat', sceneId: 'starfall-dunes', kind: 'animal', x: 8.6, subject: 'the sand cat', times: ['sunset', 'starlight'], rare: true,
    name: 'Sand cat', hint: 'Rare. Some evenings',
    body: 'Small and sandy with big ears, it sat by the warm stones and blinked slowly at the fire.',
    sprite: { h: 0.6, aspect: 1.2, y: 0.03, motion: 'breathe' },
  },
  // Bamboo Sanctuary
  {
    id: 'bamboo-camellia', sceneId: 'bamboo-sanctuary', kind: 'flower', x: -8.6, subject: 'the camellias',
    name: 'Camellias', hint: 'By the gate, in any weather',
    body: 'Glossy leaves and rose-red blooms. A fallen flower lay face up on the stones.',
    sprite: { h: 0.76, aspect: 1.25, y: 0.04, motion: 'sway' },
  },
  {
    id: 'bamboo-tanuki', sceneId: 'bamboo-sanctuary', kind: 'animal', x: -4.8, subject: 'the tanuki', times: ['starlight', 'sunset'],
    name: 'Tanuki', hint: 'In the evening and at night',
    body: 'A round little raccoon dog with a masked face, nosing under the bamboo for fallen seeds.',
    sprite: { h: 0.56, aspect: 1.45, y: 0.04, motion: 'breathe' },
  },
  {
    id: 'bamboo-frog', sceneId: 'bamboo-sanctuary', kind: 'animal', x: -0.3, subject: 'the tree frog', weather: ['rain'],
    name: 'Tree frog', hint: 'Only in the rain',
    body: 'A bright green frog on a stone, throat puffing, singing to the rain.',
    sprite: { h: 0.38, aspect: 1.3, y: 0.03, motion: 'breathe' },
  },
  {
    id: 'bamboo-redpanda', sceneId: 'bamboo-sanctuary', kind: 'animal', x: 4.0, subject: 'the red panda', times: ['dawn', 'daylight'], rare: true,
    name: 'Red panda', hint: 'Rare. Some mornings',
    body: 'It curled its striped tail around its paws and chewed a bamboo leaf very seriously.',
    sprite: { h: 0.64, aspect: 1.35, y: 0.04, motion: 'breathe' },
  },
  {
    id: 'bamboo-warbler', sceneId: 'bamboo-sanctuary', kind: 'animal', x: 8.6, subject: 'the bush warbler', times: ['dawn'],
    name: 'Bush warbler', hint: 'Only at dawn',
    body: 'A small olive bird on a bamboo stem, singing its long, rising morning song.',
    sprite: { h: 1.1, aspect: 0.7, y: 0.0, motion: 'breathe' },
  },
  // Sunset Village
  {
    id: 'village-morningglory', sceneId: 'sunset-village', kind: 'flower', x: -8.6, subject: 'the morning glories', times: ['dawn', 'daylight'],
    name: 'Morning glories', hint: 'Open in the morning and day',
    body: 'Blue trumpets climbing a bamboo trellis. They close again by evening.',
    sprite: { h: 1.0, aspect: 0.75, y: 0.02, motion: 'sway' },
  },
  {
    id: 'village-hedgehog', sceneId: 'sunset-village', kind: 'animal', x: -4.8, subject: 'the hedgehog', times: ['starlight', 'sunset'],
    name: 'Hedgehog', hint: 'In the evening and at night',
    body: 'A hedgehog snuffling along the garden wall, stopping now and then to sniff the air.',
    sprite: { h: 0.4, aspect: 1.55, y: 0.03, motion: 'breathe' },
  },
  {
    id: 'village-snail', sceneId: 'sunset-village', kind: 'animal', x: -0.3, subject: 'the snail', weather: ['rain'],
    name: 'Garden snail', hint: 'Only in the rain',
    body: 'Out for a rainy stroll, leaving a silver trail across the stepping stones.',
    sprite: { h: 0.3, aspect: 1.6, y: 0.03, motion: 'breathe' },
  },
  {
    id: 'village-robin', sceneId: 'sunset-village', kind: 'animal', x: 4.0, subject: 'the robin', weather: ['snow'],
    name: 'Winter robin', hint: 'Only in the snow',
    body: 'Feathers fluffed against the cold, it hopped closer, hoping you had crumbs.',
    sprite: { h: 0.42, aspect: 1.1, y: 0.03, motion: 'hop' },
  },
  {
    id: 'village-pheasant', sceneId: 'sunset-village', kind: 'animal', x: 8.6, subject: 'the golden pheasant', times: ['sunset', 'dawn'], rare: true,
    name: 'Golden pheasant', hint: 'Rare. Some dawns and sunsets',
    body: 'Gold, scarlet and a long patterned tail. It walked beneath the blossom tree like it owned it.',
    sprite: { h: 0.72, aspect: 1.9, y: 0.03, motion: 'breathe' },
  },
];

const MOMENTS = [
  { id: 'woods-mist', sceneId: 'woods', times: ['dawn'], name: 'Morning mist', hint: 'Rest here at dawn', body: 'Mist lay over the meadow like a blanket being folded away, one corner at a time.' },
  { id: 'woods-rain', sceneId: 'woods', weather: ['rain'], name: 'Rain on the leaves', hint: 'Rest here in the rain', body: 'You listened to the rain ticking on a thousand leaves, each one a different note.' },
  { id: 'woods-snow', sceneId: 'woods', weather: ['snow'], name: 'First snow', hint: 'Rest here in the snow', body: 'The woods went hushed. Your companion snapped happily at the falling flakes.' },
  { id: 'water-rain', sceneId: 'water-city', weather: ['rain'], name: 'Rain on the canals', hint: 'Rest here in the rain', body: 'Rings spread across the water faster than you could count them.' },
  { id: 'water-snow', sceneId: 'water-city', weather: ['snow'], name: 'Snow on the bridges', hint: 'Rest here in the snow', body: 'Snow settled on the railings and gondola covers, and the whole city spoke more softly.' },
  { id: 'water-lamps', sceneId: 'water-city', times: ['starlight'], name: 'Lamps on the water', hint: 'Rest here by starlight', body: 'Every lamp had a twin in the canal, wobbling gently whenever a boat went by.' },
  { id: 'dunes-dawn', sceneId: 'starfall-dunes', times: ['dawn'], name: 'First light on the dunes', hint: 'Rest here at dawn', body: 'The dune crests turned pink one by one, as if someone were lighting them.' },
  { id: 'dunes-rain', sceneId: 'starfall-dunes', weather: ['rain'], name: 'Rain in the desert', hint: 'Rest here in the rare rain', body: 'The air smelled of wet stone. The sand darkened and drank every drop.' },
  { id: 'dunes-stars', sceneId: 'starfall-dunes', times: ['starlight'], weather: ['clear'], name: 'Under the Milky Way', hint: 'Rest here on a clear night', body: 'So many stars that the dark between them looked like a path you could walk.' },
  { id: 'bamboo-mist', sceneId: 'bamboo-sanctuary', times: ['dawn'], name: 'Mist in the grove', hint: 'Rest here at dawn', body: 'The stalks faded into the mist, row after row, until only their sound was left.' },
  { id: 'bamboo-rain', sceneId: 'bamboo-sanctuary', weather: ['rain'], name: 'Rain through bamboo', hint: 'Rest here in the rain', body: 'Rain drummed on the broad leaves and dripped in slow, round drops onto the stones.' },
  { id: 'bamboo-snow', sceneId: 'bamboo-sanctuary', weather: ['snow'], name: 'Snow-bent stalks', hint: 'Rest here in the snow', body: 'A stalk bowed under its snow, then sprang up with a soft whump and a shower of white.' },
  { id: 'village-bells', sceneId: 'sunset-village', times: ['sunset'], name: 'Evening bells', hint: 'Rest here at sunset', body: 'A bell rang somewhere up the hill, and the swallows wheeled once around the rooftops.' },
  { id: 'village-rain', sceneId: 'sunset-village', weather: ['rain'], name: 'Rain on the rooftops', hint: 'Rest here in the rain', body: 'Water ran in silver threads from every curved roof edge.' },
  { id: 'village-snow', sceneId: 'sunset-village', weather: ['snow'], name: 'Snow in the village', hint: 'Rest here in the snow', body: 'Warm windows, white roofs, and blossom petals and snowflakes falling together.' },
];

export const FIND_SUBJECTS = freezeAll(SUBJECTS.map((item) => ({ radius: 1.05, ...item, collectable: 'subject' })));
export const FIND_MOMENTS = freezeAll(MOMENTS.map((item) => ({ kind: 'moment', ...item, collectable: 'moment' })));
export const ALL_FINDS = Object.freeze(Object.fromEntries([...FIND_SUBJECTS, ...FIND_MOMENTS].map((find) => [find.id, find])));

export function findsForScene(sceneId) {
  return Object.freeze({
    subjects: FIND_SUBJECTS.filter((find) => find.sceneId === sceneId),
    moments: FIND_MOMENTS.filter((find) => find.sceneId === sceneId),
  });
}

export function isValidTime(time) {
  return TIMES.includes(time);
}

export function isValidWeather(weather) {
  return WEATHERS.includes(weather);
}

export function weatherAllowed(sceneId, weather) {
  return weather === 'clear' || Object.hasOwn(WEATHER_ODDS[sceneId] ?? {}, weather);
}

// Conditions are { time, weather }. A find with no times or weather list fits any.
export function matchesConditions(find, conditions = {}) {
  const time = isValidTime(conditions.time) ? conditions.time : 'daylight';
  const weather = isValidWeather(conditions.weather) ? conditions.weather : 'clear';
  if (find.times && !find.times.includes(time)) return false;
  if (find.weather && !find.weather.includes(weather)) return false;
  return true;
}

// Rare subjects get a fresh chance every time the traveler arrives in their world.
export function rollRareFinds(sceneId, random = Math.random) {
  const present = {};
  for (const find of FIND_SUBJECTS) {
    if (find.sceneId === sceneId && find.rare) present[find.id] = random() < RARE_CHANCE;
  }
  return present;
}

export function rollWeather(sceneId, random = Math.random) {
  const odds = WEATHER_ODDS[sceneId] ?? { clear: 1 };
  let roll = random() * Object.values(odds).reduce((sum, value) => sum + value, 0);
  for (const [weather, chance] of Object.entries(odds)) {
    roll -= chance;
    if (roll < 0) return weather;
  }
  return 'clear';
}

// The next weather this world allows, for the Weather button.
export function stepWeather(sceneId, weather) {
  const allowed = WEATHERS.filter((item) => weatherAllowed(sceneId, item));
  const index = allowed.indexOf(weather);
  return allowed[(index + 1) % allowed.length];
}

export function visibleSubjects(sceneId, conditions, rare = {}) {
  return FIND_SUBJECTS.filter((find) => find.sceneId === sceneId
    && matchesConditions(find, conditions)
    && (!find.rare || rare[find.id] === true));
}

export function findHint(find) {
  return find.hint;
}
