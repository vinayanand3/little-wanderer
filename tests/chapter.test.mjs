import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterCard, chapterLine, chapterNumeral } from '../src/chapter.mjs';
import { SCENE_LIST } from '../src/gameplay.mjs';
import { PRESETS } from '../src/gameplay.mjs';

test('every world names its walk for every light', () => {
  for (const scene of SCENE_LIST) {
    for (const preset of PRESETS) {
      const line = chapterLine(scene, preset, 'clear');
      assert.ok(scene.chapter?.[preset], `${scene.id} has a ${preset} line`);
      assert.match(line, /^[A-Z]/);
      assert.ok(!line.includes('undefined'));
    }
  }
});

test('weather joins the chapter line', () => {
  const woods = SCENE_LIST[0];
  assert.equal(chapterLine(woods, 'dawn', 'rain'), 'Along the river, at first light, in soft rain');
  assert.equal(chapterLine(woods, 'starlight', 'snow'), 'Along the river, under the stars, in falling snow');
  assert.equal(chapterLine(woods, 'daylight', 'clear'), 'Along the river, late afternoon');
});

test('chapter numerals follow the trail order and fall back gracefully', () => {
  assert.equal(chapterNumeral(0), 'Chapter I');
  assert.equal(chapterNumeral(4), 'Chapter V');
  assert.equal(chapterNumeral(-1), 'Chapter');
  const card = chapterCard({ name: 'Somewhere' }, 2, 'sunset', 'clear');
  assert.deepEqual(card, { numeral: 'Chapter III', name: 'Somewhere', line: 'At golden hour' });
});
