import { woods } from './woods.mjs';
import { waterCity } from './water-city.mjs';
import { starfallDunes } from './starfall-dunes.mjs';
import { bambooSanctuary } from './bamboo-sanctuary.mjs';
import { sunsetVillage } from './sunset-village.mjs';

export const DEFAULT_SCENE_ID = 'woods';

export const SCENE_ORDER = Object.freeze([
  'woods',
  'water-city',
  'starfall-dunes',
  'bamboo-sanctuary',
  'sunset-village',
]);

export const SCENES = Object.freeze({
  woods,
  'water-city': waterCity,
  'starfall-dunes': starfallDunes,
  'bamboo-sanctuary': bambooSanctuary,
  'sunset-village': sunsetVillage,
});

export const SCENE_LIST = Object.freeze(SCENE_ORDER.map((id) => SCENES[id]));

const memoryMap = {};
for (const scene of SCENE_LIST) {
  for (const [id, entry] of Object.entries(scene.memories)) {
    if (!Object.hasOwn(memoryMap, id)) memoryMap[id] = entry;
  }
}
export const ALL_MEMORIES = Object.freeze(memoryMap);

export function isValidSceneId(id) {
  return typeof id === 'string' && Object.hasOwn(SCENES, id);
}

export function getScene(id) {
  return isValidSceneId(id) ? SCENES[id] : SCENES[DEFAULT_SCENE_ID];
}

export { woods, waterCity, starfallDunes, bambooSanctuary, sunsetVillage };
