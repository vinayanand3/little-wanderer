// Chapter cards: a storybook title that fades in when you arrive in a world.
// Pure data helpers so the wording can be tested without a browser.

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const WEATHER_PHRASES = Object.freeze({
  rain: 'in soft rain',
  snow: 'in falling snow',
});

const DEFAULT_TIMES = Object.freeze({
  daylight: 'in the afternoon',
  sunset: 'at golden hour',
  starlight: 'under the stars',
  dawn: 'at first light',
});

export function chapterRoman(index) {
  return Number.isInteger(index) && index >= 0 && index < NUMERALS.length ? NUMERALS[index] : '';
}

export function chapterNumeral(index) {
  const roman = chapterRoman(index);
  return roman ? `Chapter ${roman}` : 'Chapter';
}

// "Along the river, at first light" or, in weather, "Along the river, at first light, in soft rain".
export function chapterLine(scene, preset = 'daylight', weather = 'clear') {
  const chapter = scene?.chapter ?? {};
  const when = chapter[preset] ?? DEFAULT_TIMES[preset] ?? DEFAULT_TIMES.daylight;
  const parts = [chapter.lead, when, WEATHER_PHRASES[weather]].filter(Boolean);
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function chapterCard(scene, index, preset, weather) {
  return {
    numeral: chapterNumeral(index),
    name: scene?.name ?? '',
    line: chapterLine(scene, preset, weather),
  };
}
