import {
  ALL_MEMORIES,
  DEFAULT_SCENE_ID,
  SCENE_LIST,
  SCENE_ORDER,
  SCENES,
  getScene,
  isValidSceneId,
  woods,
} from './scenes/index.mjs';

export {
  ALL_MEMORIES,
  DEFAULT_SCENE_ID,
  SCENE_LIST,
  SCENE_ORDER,
  SCENES,
  getScene,
  isValidSceneId,
};

export const BOUNDS = woods.bounds;
export const LANDMARKS = woods.landmarks;
export const SPAWN = woods.spawn;
export const PRESETS = Object.freeze(['daylight', 'sunset', 'starlight']);
export const MEMORIES = ALL_MEMORIES;

const TRAIL = 1.05;
const TRAIL_ENTRY_INSET = 1.2;
// Fading out while the traveler keeps walking past the edge, then a slower reveal on arrival,
// reads as time passing rather than a cut.
const TRAIL_FADE_OUT_SECONDS = 1.1;
const TRAIL_FADE_IN_SECONDS = 1.6;
// The camera leads the traveler slightly so they face open space, easing over turns.
export const CAMERA_LEAD = 1.3;
const CAMERA_LEAD_RATE = 0.9;
const CAMERA_FOLLOW_RATE = 2.2;
// A calm stroll: the traveler's walking pace, and the slower pace while holding the slow key.
export const WALK_SPEED = 1.1;
export const SLOW_WALK_SPEED = 0.55;
const DOG_TOP_SPEED = 1.9;
const HOP_SPEED = 2.4;
const GRAVITY = 9.4;
const PET_SECONDS = 2.8;
const PET_RESPONSE_SECONDS = 1.6;
export const MOMENT_SECONDS = 2.6;

function resolveScene(sceneOrId) {
  if (sceneOrId && typeof sceneOrId === 'object' && typeof sceneOrId.id === 'string') return sceneOrId;
  return getScene(sceneOrId);
}

export function clampX(x, sceneOrId = DEFAULT_SCENE_ID) {
  const scene = resolveScene(sceneOrId);
  return Math.min(scene.bounds.max, Math.max(scene.bounds.min, Number.isFinite(x) ? x : scene.spawn));
}

export function groundY(x = 0, sceneOrId = DEFAULT_SCENE_ID) {
  const scene = resolveScene(sceneOrId);
  return typeof scene.groundY === 'function' ? scene.groundY(x) : 0;
}

function clampCamera(x, scene) {
  return Math.min(scene.cameraLimit, Math.max(-scene.cameraLimit, x));
}

function approach(current, target, amount) {
  return current + Math.sign(target - current) * Math.min(Math.abs(target - current), amount);
}

// Like approach, but eased at both ends: a step that starts gently, settles softly near the
// target speed, and still lands on it exactly.
function easedApproach(current, target, rate, dt) {
  const gap = Math.abs(target - current);
  const settle = Math.max(0.3, Math.min(1, gap / 0.6));
  const start = Math.min(1, 0.45 + Math.abs(current) / 0.9);
  return approach(current, target, rate * settle * start * dt);
}

function actor(x, scene) {
  return { x, y: groundY(x, scene), vx: 0, vy: 0, facing: 1, animation: 'idle', distance: 0 };
}

function dogSpawnX(x, scene) {
  return clampX(x - scene.bounds.min < TRAIL ? x + TRAIL : x - TRAIL, scene);
}

export function stepPreset(preset, direction = 1) {
  const index = PRESETS.indexOf(preset);
  const base = index === -1 ? 0 : index;
  const step = direction < 0 ? -1 : 1;
  return PRESETS[(base + step + PRESETS.length) % PRESETS.length];
}

export function getAdjacentScene(stateOrLocation, direction = 1) {
  const currentId = typeof stateOrLocation === 'string' ? stateOrLocation : stateOrLocation?.location;
  const scene = getScene(currentId);
  const index = SCENE_ORDER.indexOf(scene.id);
  const step = direction < 0 ? -1 : 1;
  const nextIndex = (index + step + SCENE_ORDER.length) % SCENE_ORDER.length;
  return SCENES[SCENE_ORDER[nextIndex]];
}

export function createGame(save) {
  const location = isValidSceneId(save?.location) ? save.location : DEFAULT_SCENE_ID;
  const scene = getScene(location);
  const x = clampX(save?.x, scene);
  return {
    location: scene.id,
    traveler: actor(x, scene),
    dog: actor(dogSpawnX(x, scene), scene),
    cameraX: clampCamera(x, scene),
    cameraLead: 0,
    walkFacing: 1,
    mode: 'play',
    activity: null,
    activityTime: 0,
    petResponse: 0,
    trailFade: 0,
    trailArriving: false,
    clock: 0,
    memories: Array.isArray(save?.memories) ? [...save.memories] : [],
  };
}

export function changeScene(state, sceneId, options = {}) {
  if (!state || !isValidSceneId(sceneId)) return false;
  const scene = getScene(sceneId);
  const x = clampX(options.x ?? scene.spawn, scene);
  state.location = scene.id;
  state.traveler = actor(x, scene);
  state.dog = actor(dogSpawnX(x, scene), scene);
  state.cameraX = clampCamera(x, scene);
  state.cameraLead = 0;
  state.walkFacing = 1;
  state.mode = 'play';
  state.activity = null;
  state.activityTime = 0;
  state.petResponse = 0;
  state.trailFade = 0;
  state.trailArriving = false;
  return true;
}

function interactionPosition(interaction, state) {
  return interaction.target === 'dog' ? state.dog.x : interaction.target;
}

export function getActiveInteraction(state) {
  if (!state?.activity) return null;
  const scene = getScene(state.location);
  return scene.interactions.find((item) => item.id === state.activity) ?? null;
}

function nearestInteraction(state) {
  const scene = getScene(state.location);
  if (state.traveler.y > groundY(state.traveler.x, scene) + 0.03) return null;
  let nearest = null;
  let closest = Infinity;
  for (const interaction of scene.interactions) {
    const distance = Math.abs(interactionPosition(interaction, state) - state.traveler.x);
    if (distance <= interaction.radius && distance < closest) {
      nearest = interaction;
      closest = distance;
    }
  }
  return nearest;
}

export function getPrompt(state) {
  if (state.activity || state.mode !== 'play') return null;
  const interaction = nearestInteraction(state);
  return interaction ? { id: interaction.id, label: interaction.label, kind: interaction.kind } : null;
}

function openWalk(state) {
  state.activity = null;
  state.activityTime = 0;
  state.mode = 'play';
}

function startInteraction(state, interaction, event) {
  const { traveler } = state;
  state.activity = interaction.id;
  state.activityTime = 0;
  traveler.vx = 0;
  state.petResponse = 0;
  event.action = interaction.id;

  const targetX = interactionPosition(interaction, state);
  if (interaction.kind === 'pet' || interaction.kind === 'rest' || interaction.kind === 'moment') {
    traveler.facing = Math.sign(targetX - traveler.x) || traveler.facing;
  }
  if (interaction.kind === 'rest') {
    state.mode = 'rest';
  }

  const memoryId = interaction.memoryId;
  if (memoryId && !state.memories.includes(memoryId)) {
    state.memories.push(memoryId);
    event.memory = memoryId;
  }
}

function setMode(state, input, event) {
  const moving = input.direction || input.jumpPressed;
  if (moving || input.cancelPressed || input.restPressed || input.scenicPressed) state.petResponse = 0;
  if (moving || input.cancelPressed) {
    if (state.mode !== 'play' || state.activity) openWalk(state);
    return;
  }

  if (input.restPressed || input.scenicPressed) {
    const wanted = input.restPressed ? 'rest' : 'scenic';
    const toggleOff = state.mode === wanted;
    openWalk(state);
    if (!toggleOff) {
      state.mode = wanted;
      state.traveler.vx = 0;
    }
    return;
  }

  if (input.interactPressed) {
    if (state.activity || state.mode !== 'play') {
      openWalk(state);
    } else {
      const target = nearestInteraction(state);
      if (target) startInteraction(state, target, event);
    }
  }
}

function updateTraveler(state, scene, input, dt) {
  const { traveler, mode, activity } = state;
  const active = getActiveInteraction(state);
  const direction = mode === 'play' && !activity ? Math.sign(input.direction || 0) : 0;
  const grounded = traveler.y <= groundY(traveler.x, scene);
  const targetVelocity = direction * (input.slow ? SLOW_WALK_SPEED : WALK_SPEED);
  const previousX = traveler.x;

  if (direction) {
    traveler.facing = direction;
    state.walkFacing = direction;
  }
  traveler.vx = easedApproach(traveler.vx, targetVelocity, direction ? 6 : 7, dt);
  traveler.x = clampX(traveler.x + traveler.vx * dt, scene);
  if (traveler.x === previousX && dt > 0) traveler.vx = 0;
  traveler.distance += Math.abs(traveler.x - previousX);

  if (grounded && input.jumpPressed && mode === 'play' && !activity) traveler.vy = HOP_SPEED;
  if (dt > 0 && (!grounded || traveler.vy > 0)) {
    traveler.vy -= GRAVITY * dt;
    traveler.y += traveler.vy * dt;
  }
  if (traveler.y <= groundY(traveler.x, scene) && traveler.vy <= 0) {
    traveler.y = groundY(traveler.x, scene);
    traveler.vy = 0;
  }

  if (traveler.y > groundY(traveler.x, scene)) {
    traveler.animation = 'hop';
  } else if (mode === 'rest') {
    traveler.animation = 'sit';
  } else if (active?.kind === 'pet' || active?.kind === 'moment') {
    traveler.animation = 'pet';
  } else {
    traveler.animation = Math.abs(traveler.vx) > 0.07 ? 'walk' : 'idle';
  }
}

function dogDestination(state, scene) {
  const { traveler, dog, mode, activity, petResponse } = state;
  const stayingClose = activity === 'pet' || petResponse > 0;
  const currentSide = Math.sign(dog.x - traveler.x) || -traveler.facing;
  const trailSide = mode === 'rest' || activity || stayingClose ? currentSide : -state.walkFacing;
  // While petting, the dog stands close enough for her hand to rest on top of his head.
  const spacing = stayingClose ? 0.37 : mode === 'rest' ? 0.83 : TRAIL;
  const target = traveler.x + trailSide * spacing;
  return target === clampX(target, scene) ? target : clampX(traveler.x - trailSide * spacing, scene);
}

function updateDog(state, scene, dt) {
  const { traveler, dog, mode, activity, petResponse } = state;
  const active = getActiveInteraction(state);
  const target = dogDestination(state, scene);
  const gap = target - dog.x;
  const settled = Math.abs(gap) < (Math.abs(dog.vx) > 0.07 ? 0.08 : 0.17);
  const speed = settled ? 0 : Math.sign(gap) * Math.min(DOG_TOP_SPEED, Math.abs(gap) * 3.4);
  const previousX = dog.x;

  dog.vx = approach(dog.vx, speed, 7.5 * dt);
  dog.x = clampX(dog.x + dog.vx * dt, scene);
  if (dog.x === previousX && dt > 0) dog.vx = 0;
  dog.y = groundY(dog.x, scene);
  dog.distance += Math.abs(dog.x - previousX);
  if (Math.abs(dog.vx) > 0.14) {
    dog.facing = Math.sign(dog.vx);
    dog.animation = Math.abs(dog.vx) > 1.5 ? 'trot' : 'walk';
  } else if (activity === 'pet' || petResponse > 0) {
    dog.facing = Math.sign(traveler.x - dog.x) || dog.facing;
    dog.animation = petResponse > 0 ? 'happy' : 'wag';
  } else if (active?.kind === 'moment') {
    dog.facing = Math.sign(traveler.x - dog.x) || dog.facing;
    dog.animation = 'wag';
  } else if (mode === 'rest') {
    dog.facing = traveler.facing;
    dog.animation = 'sit';
  } else {
    dog.animation = state.clock % 9 > 7 ? 'sniff' : 'idle';
  }
}

export function trailExitDirection(state) {
  const scene = getScene(state.location);
  if (state.mode !== 'play' || state.activity || state.traveler.y > groundY(state.traveler.x, scene)) return 0;
  if (state.traveler.x === scene.bounds.max) return 1;
  if (state.traveler.x === scene.bounds.min) return -1;
  return 0;
}

function advanceTrail(state, scene, direction, dt, event) {
  const exit = trailExitDirection(state);
  const crossing = !state.trailArriving && exit !== 0 && exit === direction;
  const fadeStep = crossing ? dt / TRAIL_FADE_OUT_SECONDS : -dt / TRAIL_FADE_IN_SECONDS;
  state.trailFade = Math.min(1, Math.max(0, state.trailFade + fadeStep));
  if (state.trailFade === 0) state.trailArriving = false;
  if (!crossing || state.trailFade < 1) return;

  // Transition seamlessly to the adjacent world in SCENE_ORDER behind the curtain.
  const nextScene = getAdjacentScene(state, exit);
  const entry = (exit > 0 ? nextScene.bounds.min : nextScene.bounds.max) + exit * TRAIL_ENTRY_INSET;
  state.location = nextScene.id;
  state.traveler.x = entry;
  state.traveler.y = groundY(entry, nextScene);
  state.dog.x = clampX(entry - exit * TRAIL, nextScene);
  state.dog.y = groundY(state.dog.x, nextScene);
  state.traveler.facing = exit;
  state.dog.facing = exit;
  state.walkFacing = exit;
  state.traveler.vx = 0;
  state.dog.vx = 0;
  state.cameraLead = exit * CAMERA_LEAD;
  state.cameraX = clampCamera(entry + state.cameraLead, nextScene);
  state.trailArriving = true;
  event.looped = true;
  event.sceneChanged = nextScene.id;
  event.sceneDirection = exit;
}

export function updateGame(state, input = {}, delta = 0) {
  const dt = Math.min(0.05, Math.max(0, Number.isFinite(delta) ? delta : 0));
  const scene = getScene(state.location);
  const event = { memory: null, action: null };
  setMode(state, input, event);
  state.clock += dt;
  state.petResponse = Math.max(0, state.petResponse - dt);

  const active = getActiveInteraction(state);
  if (active?.kind === 'pet') {
    state.activityTime += dt;
    if (state.activityTime >= PET_SECONDS) {
      openWalk(state);
      state.petResponse = PET_RESPONSE_SECONDS;
    }
  } else if (active?.kind === 'moment') {
    state.activityTime += dt;
    if (state.activityTime >= MOMENT_SECONDS) {
      openWalk(state);
    }
  }

  updateTraveler(state, scene, input, dt);
  updateDog(state, scene, dt);
  advanceTrail(state, scene, Math.sign(input.direction || 0), dt, event);
  const currentScene = getScene(state.location);
  if (state.mode !== 'scenic') {
    // Lead toward the walking direction while moving; hold the lead when standing still.
    if (Math.abs(state.traveler.vx) > 0.07) {
      const leadTarget = Math.sign(state.traveler.vx) * CAMERA_LEAD;
      state.cameraLead += (leadTarget - state.cameraLead) * (1 - Math.exp(-CAMERA_LEAD_RATE * dt));
    }
    const target = clampCamera(state.traveler.x + state.cameraLead, currentScene);
    state.cameraX += (target - state.cameraX) * (1 - Math.exp(-CAMERA_FOLLOW_RATE * dt));
  }
  return event;
}
