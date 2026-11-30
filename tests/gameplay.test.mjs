import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WALK_SPEED,
  SLOW_WALK_SPEED,
  ALL_MEMORIES,
  BOUNDS,
  LANDMARKS,
  SCENE_LIST,
  SCENE_ORDER,
  SCENES,
  SPAWN,
  changeScene,
  clampX,
  createGame,
  getActiveInteraction,
  getAdjacentScene,
  getPrompt,
  getScene,
  groundY,
  isValidSceneId,
  stepPreset,
  trailExitDirection,
  updateGame,
} from '../src/gameplay.mjs';

const STEP = 1 / 60;

function progress(state, seconds, input = {}) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) updateGame(state, input, STEP);
}

function press(state, input) {
  return updateGame(state, input, STEP);
}

test('all five scenes export complete deterministic definitions', () => {
  assert.deepEqual(SCENE_ORDER, [
    'woods',
    'water-city',
    'starfall-dunes',
    'bamboo-sanctuary',
    'sunset-village',
  ]);
  assert.equal(SCENE_LIST.length, 5);
  assert.equal(isValidSceneId('woods'), true);
  assert.equal(isValidSceneId('sunset-village'), true);
  assert.equal(isValidSceneId('unknown'), false);
  assert.equal(getScene('unknown').id, 'woods');

  for (const scene of SCENE_LIST) {
    assert.equal(SCENES[scene.id], scene);
    assert.ok(scene.name.length > 0);
    assert.ok(scene.bounds.min < scene.bounds.max);
    assert.ok(scene.spawn >= scene.bounds.min && scene.spawn <= scene.bounds.max);
    assert.ok(scene.cameraLimit > 0);
    assert.ok(scene.plateAsset.startsWith('backgrounds/') && scene.plateAsset.endsWith('.webp'));
    assert.ok(Number.isFinite(scene.pathPosition) && Number.isFinite(scene.plateWidth));
    assert.ok(scene.parallax && typeof scene.parallax.midground === 'number');
    assert.ok(scene.tones && typeof scene.tones.daylight === 'number');
    assert.ok(scene.effects && typeof scene.effects.ambient === 'string');
    assert.ok(scene.audio && Array.isArray(scene.audio.chord) && scene.audio.chord.length >= 3);
    assert.ok(scene.interactions.length >= 4);

    for (let x = scene.bounds.min; x <= scene.bounds.max; x += 0.5) {
      assert.equal(Number.isFinite(groundY(x, scene)), true);
    }

    const seen = new Set();
    for (const interaction of scene.interactions) {
      assert.equal(seen.has(interaction.id), false);
      seen.add(interaction.id);
      assert.ok(Object.hasOwn(ALL_MEMORIES, interaction.memoryId));
      if (interaction.target !== 'dog') {
        assert.ok(interaction.target >= scene.bounds.min && interaction.target <= scene.bounds.max);
      }
    }
  }
});

test('the trail has a safe spawn and stops at either edge when you release the key', () => {
  assert.equal(createGame().traveler.x, SPAWN);
  assert.equal(createGame().location, 'woods');
  for (let x = BOUNDS.min; x <= BOUNDS.max; x += 0.01) assert.equal(groundY(x), 0);
  for (const direction of [-1, 1]) {
    const edge = direction > 0 ? BOUNDS.max : BOUNDS.min;
    const state = createGame({ x: edge - direction * 0.02 });
    progress(state, 0.15, { direction });
    assert.equal(state.traveler.x, edge);
    assert.equal(state.traveler.vx, 0);
    assert.equal(trailExitDirection(state), direction);
    progress(state, 0.5);
    assert.equal(state.trailFade, 0);
    assert.equal(state.traveler.x, edge);
    progress(state, 0.15, { direction: -direction });
    assert.ok(direction * (state.traveler.x - edge) < 0);
  }
});

test('holding outward traverses seamlessly across all five worlds in either direction', () => {
  assert.equal(getAdjacentScene('woods', 1).id, 'water-city');
  assert.equal(getAdjacentScene('woods', -1).id, 'sunset-village');
  assert.equal(getAdjacentScene({ location: 'sunset-village' }, 1).id, 'woods');
  assert.equal(stepPreset('daylight', 1), 'sunset');
  assert.equal(stepPreset('sunset', 1), 'starlight');
  assert.equal(stepPreset('starlight', 1), 'dawn');
  assert.equal(stepPreset('dawn', 1), 'daylight');
  assert.equal(stepPreset('daylight', -1), 'dawn');
  assert.equal(stepPreset('dawn', -1), 'starlight');
  assert.equal(stepPreset('starlight', -1), 'sunset');
  assert.equal(stepPreset('sunset', -1), 'daylight');
  assert.equal(stepPreset('invalid', 1), 'sunset');

  for (const direction of [1, -1]) {
    const edge = direction > 0 ? BOUNDS.max : BOUNDS.min;
    const state = createGame({ location: 'woods', x: edge, memories: ['pet'] });
    const visited = [];
    for (let i = 0; i < 60 * 75 && visited.length < SCENE_ORDER.length; i++) {
      const event = press(state, { direction });
      const currentScene = getScene(state.location);
      assert.ok(state.traveler.x >= currentScene.bounds.min && state.traveler.x <= currentScene.bounds.max);
      assert.ok(state.dog.x >= currentScene.bounds.min && state.dog.x <= currentScene.bounds.max);
      if (!event.sceneChanged) continue;
      visited.push(event.sceneChanged);
      assert.equal(event.looped, true);
      assert.equal(event.sceneDirection, direction);
      assert.equal(state.location, event.sceneChanged);
      assert.equal(state.trailFade, 1);
      assert.equal(state.trailArriving, true);
      assert.equal(Math.sign(state.cameraX), -direction);
      assert.equal(state.traveler.facing, direction);
      assert.equal(state.dog.facing, direction);
      assert.ok(direction * (state.traveler.x - state.dog.x) > 1);
    }
    const expected = direction > 0
      ? ['water-city', 'starfall-dunes', 'bamboo-sanctuary', 'sunset-village', 'woods']
      : ['sunset-village', 'bamboo-sanctuary', 'starfall-dunes', 'water-city', 'woods'];
    assert.deepEqual(visited, expected);
    assert.deepEqual(state.memories, ['pet']);
    assert.ok(state.clock > 0);
  }
});

test('movement accelerates, decelerates, supports slow walk, and caps delta', () => {
  const normal = createGame({ x: 0 });
  const slow = createGame({ x: 0 });
  press(normal, { direction: 1 });
  assert.ok(normal.traveler.vx > 0 && normal.traveler.vx < WALK_SPEED);
  progress(normal, 1, { direction: 1 });
  progress(slow, 1, { direction: 1, slow: true });
  assert.equal(normal.traveler.vx, WALK_SPEED);
  assert.equal(slow.traveler.vx, SLOW_WALK_SPEED);
  assert.ok(normal.traveler.x > slow.traveler.x);
  const previousX = normal.traveler.x;
  updateGame(normal, { direction: 1 }, 12);
  assert.ok(Math.abs(normal.traveler.x - previousX - WALK_SPEED * 0.05) < 1e-12);
  progress(normal, 0.5);
  assert.equal(normal.traveler.vx, 0);
  assert.equal(normal.traveler.animation, 'idle');
});

test('hop is safe and landing returns to the authored ground', () => {
  const state = createGame();
  press(state, { jumpPressed: true });
  assert.ok(state.traveler.y > 0);
  assert.equal(state.traveler.animation, 'hop');
  assert.equal(getPrompt(state), null);
  progress(state, 1);
  assert.equal(state.traveler.y, groundY(state.traveler.x));
  assert.equal(state.traveler.vy, 0);
  assert.equal(state.traveler.animation, 'idle');
});

test('companion trails sustained movement and settles after a reversal and stop', () => {
  const state = createGame({ x: -4 });
  progress(state, 4, { direction: 1 });
  assert.ok(state.dog.x < state.traveler.x - 0.8);
  assert.ok(state.dog.x > state.traveler.x - 1.7);
  progress(state, 4, { direction: -1 });
  progress(state, 3);
  assert.ok(state.dog.x > state.traveler.x + 0.85);
  assert.ok(state.dog.x < state.traveler.x + 1.25);
  assert.equal(state.dog.vx, 0);
});

test('companion remains within bounds when the traveler moves end to end', () => {
  const state = createGame({ x: BOUNDS.min });
  for (const direction of [1, -1]) {
    for (let i = 0; i < 1100; i++) {
      press(state, { direction });
      assert.ok(state.dog.x >= BOUNDS.min && state.dog.x <= BOUNDS.max);
    }
  }
});

test('pet can be repeated and records one memory', () => {
  const state = createGame();
  assert.equal(getPrompt(state)?.id, 'pet');
  assert.deepEqual(press(state, { interactPressed: true }), { memory: 'pet', action: 'pet', find: null });
  assert.equal(state.traveler.animation, 'pet');
  progress(state, 1);
  assert.equal(state.dog.animation, 'wag');
  progress(state, 2);
  assert.equal(state.activity, null);
  assert.deepEqual(press(state, { interactPressed: true }), { memory: null, action: 'pet', find: null });
  assert.deepEqual(state.memories, ['pet']);
  press(state, { direction: 1 });
  assert.equal(state.activity, null);
});

test('the dog sits and wags after petting, then rejoins the walk', () => {
  const state = createGame();
  press(state, { interactPressed: true });
  progress(state, 3);
  assert.equal(state.activity, null);
  assert.equal(state.traveler.animation, 'idle');
  assert.equal(state.dog.animation, 'happy');
  assert.ok(Math.abs(state.dog.x - state.traveler.x) < 0.72);

  const start = state.traveler.x;
  progress(state, 0.8, { direction: 1 });
  assert.equal(state.petResponse, 0);
  assert.ok(state.traveler.x > start);
  assert.equal(state.dog.animation, 'walk');

  const stationary = createGame();
  press(stationary, { interactPressed: true });
  progress(stationary, 5.5);
  assert.equal(stationary.petResponse, 0);
  assert.notEqual(stationary.dog.animation, 'happy');
});

test('nearest interaction selects butterflies and remains repeatable after cancellation', () => {
  const state = createGame({ x: LANDMARKS.butterflies + 0.3 });
  assert.equal(getPrompt(state)?.id, 'butterflies');
  press(state, { interactPressed: true });
  progress(state, 10);
  assert.equal(state.activity, 'butterflies');
  assert.equal(getActiveInteraction(state)?.hideHud, true);
  assert.equal(getPrompt(state), null);
  press(state, { interactPressed: true });
  assert.equal(state.activity, null);
  assert.equal(getPrompt(state)?.id, 'butterflies');
});

test('Whispering Woods bird and leaf interactions animate poses, complete cleanly, and record unique memories', () => {
  const birdState = createGame({ x: LANDMARKS.bird - 0.25 });
  assert.equal(getPrompt(birdState)?.id, 'bird');
  assert.deepEqual(press(birdState, { interactPressed: true }), { memory: 'bird', action: 'bird', find: null });
  assert.equal(birdState.activity, 'bird');
  assert.equal(birdState.traveler.animation, 'pet');
  assert.equal(birdState.traveler.facing, 1);
  assert.ok(birdState.activityTime > 0);
  progress(birdState, 0.5);
  assert.equal(birdState.dog.animation, 'wag');
  progress(birdState, 2.5);
  assert.equal(birdState.activity, null);
  assert.equal(birdState.traveler.animation, 'idle');
  assert.deepEqual(press(birdState, { interactPressed: true }), { memory: null, action: 'bird', find: null });
  assert.deepEqual(birdState.memories, ['bird']);

  const leafState = createGame({ x: LANDMARKS.leaf + 0.25 });
  assert.equal(getPrompt(leafState)?.id, 'leaf');
  assert.deepEqual(press(leafState, { interactPressed: true }), { memory: 'leaf', action: 'leaf', find: null });
  assert.equal(leafState.activity, 'leaf');
  assert.equal(leafState.traveler.animation, 'pet');
  assert.equal(leafState.traveler.facing, -1);
  progress(leafState, 3);
  assert.equal(leafState.activity, null);
  assert.deepEqual(leafState.memories, ['leaf']);
});

test('waterfall and ordinary rest support indefinite sitting and movement resumes play', () => {
  const state = createGame({ x: LANDMARKS.waterfall });
  assert.equal(getPrompt(state)?.id, 'waterfall');
  press(state, { interactPressed: true });
  const x = state.traveler.x;
  progress(state, 120);
  assert.equal(state.activity, 'waterfall');
  assert.equal(state.mode, 'rest');
  assert.equal(state.traveler.animation, 'sit');
  assert.equal(state.dog.animation, 'sit');
  assert.equal(state.traveler.x, x);
  press(state, { direction: 1 });
  assert.equal(state.mode, 'play');
  assert.equal(state.activity, null);
  assert.ok(state.traveler.x > x);
  press(state, { restPressed: true });
  assert.equal(state.mode, 'rest');
  press(state, { cancelPressed: true });
  assert.equal(state.mode, 'play');
});

test('scenic mode holds the camera, then restores damped follow', () => {
  const state = createGame({ x: 0 });
  progress(state, 0.5, { direction: 1 });
  const hold = state.cameraX;
  press(state, { scenicPressed: true });
  progress(state, 4);
  assert.equal(state.mode, 'scenic');
  assert.equal(state.cameraX, hold);
  press(state, { direction: 1 });
  assert.equal(state.mode, 'play');
  assert.ok(state.cameraX > hold && state.cameraX < state.traveler.x);
});

test('changeScene switches cleanly across all worlds, repositions dog safely, and preserves memories', () => {
  const state = createGame({ x: 6, memories: ['pet', 'waterfall'] });
  press(state, { restPressed: true });
  progress(state, 2);
  const clockBefore = state.clock;

  assert.equal(changeScene(state, 'nonexistent'), false);
  assert.equal(state.location, 'woods');

  for (const scene of SCENE_LIST) {
    assert.equal(changeScene(state, scene.id), true);
    assert.equal(state.location, scene.id);
    assert.equal(state.traveler.x, scene.spawn);
    assert.ok(state.dog.x >= scene.bounds.min && state.dog.x <= scene.bounds.max);
    assert.ok(Math.abs(state.dog.x - state.traveler.x) >= 0.9 && Math.abs(state.dog.x - state.traveler.x) <= 1.2);
    assert.equal(state.mode, 'play');
    assert.equal(state.activity, null);
    assert.equal(state.trailFade, 0);
    assert.deepEqual(state.memories, ['pet', 'waterfall']);
    assert.equal(state.clock, clockBefore);
  }

  // Edge spawn repositions dog inward inside bounds
  assert.equal(changeScene(state, 'water-city', { x: -10 }), true);
  assert.equal(state.traveler.x, -10);
  assert.ok(state.dog.x > state.traveler.x && state.dog.x <= clampX(10, 'water-city'));
});

test('every interaction across all five worlds works, repeats cleanly, and records unique memories', () => {
  const state = createGame();
  const discovered = new Set();

  for (const scene of SCENE_LIST) {
    for (const interaction of scene.interactions) {
      const targetX = interaction.target === 'dog' ? scene.spawn : interaction.target;
      assert.equal(changeScene(state, scene.id, { x: targetX }), true);
      const prompt = getPrompt(state);
      assert.equal(prompt?.id, interaction.id, `Expected prompt ${interaction.id} in ${scene.id}`);

      const first = press(state, { interactPressed: true });
      assert.equal(first.action, interaction.id);
      if (discovered.has(interaction.memoryId)) {
        assert.equal(first.memory, null);
      } else {
        assert.equal(first.memory, interaction.memoryId);
        discovered.add(interaction.memoryId);
      }

      if (interaction.kind === 'rest') {
        progress(state, 5);
        assert.equal(state.mode, 'rest');
        assert.equal(state.traveler.animation, 'sit');
        assert.equal(state.dog.animation, 'sit');
        press(state, { cancelPressed: true });
        assert.equal(state.mode, 'play');
        assert.equal(state.activity, null);
      } else if (interaction.kind === 'observe') {
        progress(state, 5);
        assert.equal(state.activity, interaction.id);
        press(state, { interactPressed: true });
        assert.equal(state.activity, null);
      } else {
        progress(state, 3.2);
        assert.equal(state.activity, null);
      }

      // Repeatable without duplicating memory
      const second = press(state, { interactPressed: true });
      assert.equal(second.action, interaction.id);
      assert.equal(second.memory, null);
    }
  }

  assert.equal(state.memories.length, Object.keys(ALL_MEMORIES).length);
});

test('camera eases ahead of the traveler in the walking direction and holds the lead at rest', () => {
  const state = createGame({ x: 0 });
  progress(state, 3, { direction: 1 });
  assert.ok(state.cameraX > state.traveler.x, 'camera leads to the right');
  const lead = state.cameraX - state.traveler.x;
  progress(state, 4);
  assert.ok(state.cameraX - state.traveler.x > lead * 0.9, 'lead holds when standing still');
  progress(state, 6, { direction: -1 });
  assert.ok(state.cameraX < state.traveler.x, 'camera leads to the left after turning');
});
