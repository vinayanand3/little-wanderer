import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_FINDS,
  FIND_MOMENTS,
  FIND_SUBJECTS,
  REST_MOMENT_SECONDS,
  WEATHER_ODDS,
  matchesConditions,
  rollRareFinds,
  rollWeather,
  stepWeather,
  visibleSubjects,
  weatherAllowed,
} from '../src/finds.mjs';
import {
  SCENE_LIST,
  SKETCH_SECONDS,
  createGame,
  getActivityNote,
  getPrompt,
  getVisibleFinds,
  setConditions,
  updateGame,
} from '../src/gameplay.mjs';

const always = () => 0;
const never = () => 0.99;

function press(state, input) {
  return updateGame(state, input, 0.016);
}
function wait(state, seconds) {
  let event = null;
  const events = [];
  for (let t = 0; t < seconds; t += 0.05) {
    event = updateGame(state, {}, 0.05);
    if (event.find) events.push(event.find);
  }
  return events;
}

test('every world has its own sketches, at least one rare visitor and three moments', () => {
  for (const scene of SCENE_LIST) {
    const subjects = FIND_SUBJECTS.filter((find) => find.sceneId === scene.id);
    const moments = FIND_MOMENTS.filter((find) => find.sceneId === scene.id);
    assert.ok(subjects.length >= 4, scene.id);
    assert.ok(subjects.some((find) => find.rare), scene.id);
    assert.equal(moments.length, 3, scene.id);
    for (const find of subjects) {
      assert.ok(find.x > scene.bounds.min && find.x < scene.bounds.max, find.id);
      assert.ok(find.sprite.h > 0 && find.sprite.aspect > 0, find.id);
      // A subject never shares a spot with one of the world's own interactions.
      for (const interaction of scene.interactions) {
        if (typeof interaction.target === 'number') assert.ok(Math.abs(interaction.target - find.x) > 1.1, `${find.id} near ${interaction.id}`);
      }
      for (const weather of find.weather ?? []) assert.ok(weatherAllowed(scene.id, weather), find.id);
    }
    assert.ok(WEATHER_ODDS[scene.id]);
  }
  assert.equal(Object.keys(ALL_FINDS).length, FIND_SUBJECTS.length + FIND_MOMENTS.length);
});

test('conditions decide which subjects appear, and rare ones need a lucky visit', () => {
  assert.equal(matchesConditions(ALL_FINDS['woods-owl'], { time: 'starlight', weather: 'rain' }), true);
  assert.equal(matchesConditions(ALL_FINDS['woods-owl'], { time: 'daylight', weather: 'clear' }), false);
  assert.equal(matchesConditions(ALL_FINDS['woods-mushrooms'], { time: 'daylight', weather: 'rain' }), true);
  assert.equal(matchesConditions(ALL_FINDS['woods-asters'], { time: 'bogus', weather: 'bogus' }), true);
  const ids = (list) => list.map((find) => find.id);
  assert.deepEqual(ids(visibleSubjects('woods', { time: 'daylight', weather: 'clear' })), ['woods-asters']);
  assert.deepEqual(ids(visibleSubjects('woods', { time: 'dawn', weather: 'clear' }, { 'woods-fox': true })), ['woods-asters', 'woods-fox']);
  assert.deepEqual(ids(visibleSubjects('woods', { time: 'dawn', weather: 'clear' }, { 'woods-fox': false })), ['woods-asters']);
  assert.deepEqual(rollRareFinds('woods', always), { 'woods-fox': true });
  assert.deepEqual(rollRareFinds('woods', never), { 'woods-fox': false });
});

test('weather rolls stay within what each world allows', () => {
  assert.equal(rollWeather('woods', () => 0), 'clear');
  assert.equal(rollWeather('woods', () => 0.999), 'snow');
  for (let i = 0; i < 50; i++) assert.notEqual(rollWeather('starfall-dunes', () => i / 50), 'snow');
  assert.equal(stepWeather('woods', 'clear'), 'rain');
  assert.equal(stepWeather('woods', 'rain'), 'snow');
  assert.equal(stepWeather('woods', 'snow'), 'clear');
  assert.equal(stepWeather('starfall-dunes', 'rain'), 'clear');
  assert.equal(weatherAllowed('starfall-dunes', 'snow'), false);
});

test('sketching a subject records it once, then it can still be watched', () => {
  const state = createGame({ location: 'woods', x: -1.2 }, { random: never, conditions: { time: 'starlight', weather: 'clear' } });
  assert.deepEqual(getVisibleFinds(state).map((find) => find.id), ['woods-asters', 'woods-owl']);
  assert.equal(getPrompt(state).label, 'Sketch the tawny owl');
  const event = press(state, { interactPressed: true });
  assert.equal(event.find, 'woods-owl');
  assert.equal(state.activity, 'woods-owl');
  assert.equal(getActivityNote(state), 'Sketching the tawny owl · Walk to continue');
  assert.equal(state.dog.animation === 'sit' || state.dog.animation === 'walk' || state.dog.animation === 'trot', true);
  wait(state, SKETCH_SECONDS + 0.2);
  assert.equal(state.activity, null);
  assert.deepEqual(state.collection, ['woods-owl']);
  assert.equal(getPrompt(state).label, 'Watch the tawny owl');
  assert.equal(press(state, { interactPressed: true }).find, null);
  assert.equal(getActivityNote(state), 'Watching the tawny owl · Walk to continue');
  assert.deepEqual(state.collection, ['woods-owl']);

  setConditions(state, { time: 'daylight' });
  press(state, { direction: 1 });
  assert.equal(getVisibleFinds(state).some((find) => find.id === 'woods-owl'), false);
});

test('resting in the right weather records a moment once', () => {
  const state = createGame({ location: 'woods', x: -7 }, { random: never, conditions: { time: 'daylight', weather: 'rain' } });
  press(state, { restPressed: true });
  assert.equal(state.mode, 'rest');
  assert.deepEqual(wait(state, REST_MOMENT_SECONDS - 1), []);
  assert.deepEqual(wait(state, 1.5), ['woods-rain']);
  assert.deepEqual(wait(state, 6), []);
  press(state, { direction: 1 });
  press(state, { restPressed: true });
  assert.deepEqual(wait(state, REST_MOMENT_SECONDS + 1), []);
  assert.deepEqual(state.collection, ['woods-rain']);
});
