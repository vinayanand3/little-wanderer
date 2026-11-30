import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_MEMORIES,
  BOUNDS,
  SCENE_LIST,
  SPAWN,
  changeScene,
  createGame,
} from '../src/gameplay.mjs';
import {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  loadSave,
  normalizeSave,
  normalizeSettings,
  saveGame,
} from '../src/storage.mjs';

function memoryStorage() {
  const entries = new Map();
  return { getItem: (key) => entries.get(key), setItem: (key, value) => entries.set(key, value) };
}

test('save round-trips safe position, known memories and settings', () => {
  const storage = memoryStorage();
  const state = createGame({ x: 3.5, memories: ['pet'], collection: ['woods-owl'] });
  const settings = { ...DEFAULT_SETTINGS, muted: true, preset: 'dawn', weather: 'snow', reducedMotion: true };
  assert.equal(saveGame(storage, state, settings), true);
  assert.deepEqual(loadSave(storage), { version: 1, location: 'woods', x: 3.5, memories: ['pet'], collection: ['woods-owl'], settings });
});

test('save round-trips across all five scenes and validates memories from every world', () => {
  const storage = memoryStorage();
  const allIds = Object.keys(ALL_MEMORIES);
  const state = createGame({ x: 0, memories: allIds });

  for (const scene of SCENE_LIST) {
    changeScene(state, scene.id, { x: 2.25 });
    assert.equal(saveGame(storage, state, DEFAULT_SETTINGS), true);
    const loaded = loadSave(storage);
    assert.deepEqual(loaded, {
      version: 1,
      location: scene.id,
      x: 2.25,
      memories: allIds,
      collection: [],
      settings: DEFAULT_SETTINGS,
    });
  }
});

test('corrupt, unavailable or incompatible data falls back safely', () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, '{unfinished');
  assert.equal(loadSave(storage), null);
  assert.equal(normalizeSave({ version: 2, location: 'woods' }), null);
  assert.equal(normalizeSave({ version: 1, location: 'unknown' }), null);
  assert.equal(normalizeSave({ version: 1, location: 'toString' }), null);
  const brokenStorage = {
    getItem() { throw new Error('permission denied'); },
    setItem() { throw new Error('quota exceeded'); },
  };
  assert.equal(loadSave(brokenStorage), null);
  assert.equal(saveGame(brokenStorage, createGame(), DEFAULT_SETTINGS), false);
});

test('malformed values are sanitized and unsafe positions are clamped', () => {
  const save = normalizeSave({
    version: 1,
    location: 'woods',
    x: 999,
    memories: ['pet', 'pet', 'toString', 'constructor', 'waterfall', 'lantern', 'koi', '???', null],
    collection: ['woods-owl', 'woods-owl', 'toString', 'pet', 'dunes-stars', 7],
    settings: { music: -1, ambience: 2, effects: '.5', muted: 'true', preset: 'invalid', weather: 'hail', hideHud: true },
  });
  assert.deepEqual(save.collection, ['woods-owl', 'dunes-stars']);
  assert.deepEqual(normalizeSave({ version: 1, location: 'woods' }).collection, []);
  assert.equal(save.x, BOUNDS.max);
  assert.deepEqual(save.memories, ['pet', 'waterfall', 'lantern', 'koi']);
  assert.deepEqual(save.settings, { ...DEFAULT_SETTINGS, music: 0, ambience: 1, hideHud: true });
  assert.equal(normalizeSave({ version: 1, location: 'woods', x: '7' }).x, SPAWN);
  assert.equal(normalizeSave({ version: 1, location: 'sunset-village', x: -999 }).x, -10);
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
});

test('the slow day cycle setting defaults off and only accepts true', () => {
  assert.equal(DEFAULT_SETTINGS.timeFlow, false);
  assert.equal(normalizeSettings({ timeFlow: true }).timeFlow, true);
  assert.equal(normalizeSettings({ timeFlow: 'yes' }).timeFlow, false);
  assert.equal(normalizeSettings(undefined).timeFlow, false);
});
