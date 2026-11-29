import {
  ALL_MEMORIES,
  DEFAULT_SCENE_ID,
  PRESETS,
  clampX,
  getScene,
  isValidSceneId,
} from './gameplay.mjs';

export const STORAGE_KEY = 'little-wanderer:journey';
export const DEFAULT_SETTINGS = Object.freeze({
  music: 0.28,
  ambience: 0.65,
  effects: 0.45,
  muted: false,
  preset: 'daylight',
  reducedMotion: false,
  hideHud: false,
  timeFlow: false,
});

function volume(value, fallback) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
}

export function normalizeSettings(value) {
  return {
    music: volume(value?.music, DEFAULT_SETTINGS.music),
    ambience: volume(value?.ambience, DEFAULT_SETTINGS.ambience),
    effects: volume(value?.effects, DEFAULT_SETTINGS.effects),
    muted: value?.muted === true,
    preset: PRESETS.includes(value?.preset) ? value.preset : DEFAULT_SETTINGS.preset,
    reducedMotion: value?.reducedMotion === true,
    hideHud: value?.hideHud === true,
    timeFlow: value?.timeFlow === true,
  };
}

export function normalizeSave(value) {
  if (!value || value.version !== 1 || !isValidSceneId(value.location)) return null;
  const scene = getScene(value.location);
  const memories = Array.isArray(value.memories) ? value.memories : [];
  return {
    version: 1,
    location: scene.id,
    x: clampX(value.x ?? scene.spawn, scene),
    memories: [...new Set(memories.filter((id) => typeof id === 'string' && Object.hasOwn(ALL_MEMORIES, id)))],
    settings: normalizeSettings(value.settings),
  };
}

export function loadSave(storage) {
  try {
    const source = storage ?? globalThis.localStorage;
    return normalizeSave(JSON.parse(source?.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

export function saveGame(storage, state, settings) {
  try {
    const destination = storage ?? globalThis.localStorage;
    if (!destination) return false;
    const location = isValidSceneId(state?.location) ? state.location : DEFAULT_SCENE_ID;
    const save = normalizeSave({
      version: 1,
      location,
      x: state?.traveler?.x,
      memories: state?.memories,
      settings,
    });
    if (!save) return false;
    destination.setItem(STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}
