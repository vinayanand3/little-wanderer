import { createWorld } from './world.js';
import {
  createGame,
  updateGame,
  getPrompt,
  getActiveInteraction,
  trailExitDirection,
  getAdjacentScene,
  stepPreset,
  changeScene,
  getScene,
  SCENE_LIST,
  PRESETS,
  MEMORIES,
} from './gameplay.mjs';
import { DEFAULT_SETTINGS, loadSave, saveGame } from './storage.mjs';
import { createAudio } from './audio.js';

const byId = (id) => document.getElementById(id);
const title = byId('title-screen');
const hud = byId('hud');
const dialog = byId('panel');
const modeNote = byId('mode-note');
const prompt = byId('prompt');
const trailCurtain = byId('trail-curtain');
const trailHint = byId('trail-hint');
const canvas = byId('woods');
const gameRoot = byId('game');
if (window.matchMedia?.('(pointer: coarse)').matches) document.body.classList.add('touch');
const journalButton = hud.querySelector('[data-panel="journal"]');
const saved = loadSave();
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let settings = { ...DEFAULT_SETTINGS, reducedMotion: motionPreference.matches, ...saved?.settings };
let game = createGame(saved);
let hasSave = Boolean(saved);
let started = false;
let time = 0;
let previous = 0;
let animationFrame;
let manualTime = false;
let lastSaveX = game.traveler.x;
let savedAt = 0;
let currentMessage = '';
let focusReturn;
let switchingScene = false;
let sceneFade = 0;
let sceneRequestId = 0;
let memoryNoticeUntil = 0;
const initialScene = getScene(game.location);
const audio = createAudio(initialScene);
const world = await createWorld(canvas, initialScene);
const held = new Set();
const pressed = new Set();
const movementKeys = new Set(['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
const actions = {
  Space: 'jumpPressed',
  KeyE: 'interactPressed',
  KeyR: 'restPressed',
  KeyC: 'scenicPressed',
};
const presetNames = { daylight: 'Daylight', sunset: 'Golden sunset', starlight: 'Starlight' };
const modeNotes = {
  rest: 'Resting · Press R or walk to continue',
  scenic: 'Scenic view · Press C or walk to continue',
};
const panelNames = {
  pause: 'Journey paused',
  locations: 'Visit Another Location',
  settings: 'Settings',
  journal: 'Memory Journal',
};
const settingsFields = Object.keys(DEFAULT_SETTINGS).filter((name) => name !== 'preset');
const lifetime = new AbortController();
// Location changes dissolve through a warm dusk curtain (see #trail-curtain in styles.css).
const LOCATION_FADE_MS = 900;
// The title screen drifts slowly across the scenery while it waits.
const TITLE_PAN_RANGE = 2.6;
const TITLE_PAN_SPEED = 0.045;
// The HUD steps back after a quiet spell and returns on any input.
const HUD_IDLE_SECONDS = 5;
let lastInputAt = 0;
let hudResting = false;
// The optional slow day cycle moves to the next light every few minutes and fades over about a minute.
const TIME_FLOW_PHASE_SECONDS = 300;
const TIME_FLOW_BLEND_RATE = 0.06;
const TIME_FLOW_BLEND_SECONDS = 75;
let timeFlowClock = 0;
let slowLightUntil = -Infinity;

function listen(target, event, fn) {
  target.addEventListener(event, fn, { signal: lifetime.signal });
}
function easeInOut(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}
function waitMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}
function persist() {
  if (started || hasSave) {
    hasSave = true;
    saveGame(undefined, game, settings);
    lastSaveX = game.traveler.x;
    savedAt = time;
  }
}
function syncAssetWarning(assetsMissing = []) {
  const warning = byId('asset-warning');
  if (assetsMissing.length) {
    warning.textContent = 'Scenery artwork missing: ' + assetsMissing.join(', ');
    warning.hidden = false;
  } else {
    warning.textContent = '';
    warning.hidden = true;
  }
}
function syncSceneLabels() {
  const scene = getScene(game.location);
  byId('chapter-name').textContent = scene.name;
  byId('location-name').textContent = scene.name;
  canvas.setAttribute('aria-label', `Side view of ${scene.name}`);
  syncPresetLabel();
}
function setMessage(message) {
  if (currentMessage === message) return;
  currentMessage = message;
  modeNote.textContent = message;
  modeNote.hidden = !message;
}
function syncUI() {
  title.hidden = started;
  const activeInteraction = getActiveInteraction(game);
  hud.hidden = !started || settings.hideHud || game.mode !== 'play' || Boolean(activeInteraction?.hideHud);
  byId('continue').hidden = !hasSave;
  const trailOpacity = started ? easeInOut(game.trailFade) : 0;
  const curtainOpacity = switchingScene ? sceneFade : trailOpacity;
  trailCurtain.style.opacity = curtainOpacity.toFixed(3);
  const exitDir = started && !switchingScene ? trailExitDirection(game) : 0;
  trailHint.hidden = !exitDir;
  if (exitDir) {
    const nextScene = getAdjacentScene(game, exitDir);
    const hintText = `Keep walking to enter ${nextScene.name}`;
    if (trailHint.textContent !== hintText) trailHint.textContent = hintText;
  }
  const companionResponse = game.petResponse > 0;
  const candidate = started && !switchingScene && !companionResponse ? getPrompt(game) : null;
  prompt.hidden = !candidate;
  if (candidate && prompt.lastElementChild.textContent !== candidate.label) {
    prompt.lastElementChild.textContent = candidate.label;
  }
  const memoryNoticeActive = started && time < memoryNoticeUntil;
  journalButton?.classList.toggle('journal-pulse', memoryNoticeActive);
  const quiet = started && !memoryNoticeActive && !hud.contains(document.activeElement)
    && time - lastInputAt > HUD_IDLE_SECONDS;
  if (quiet !== hudResting) {
    hudResting = quiet;
    hud.classList.toggle('hud-resting', quiet);
  }
  modeNote.classList.toggle('companion-response', !hud.hidden);
  const baseNote = companionResponse
    ? 'Your companion settles beside you'
    : activeInteraction?.note || modeNotes[game.mode] || '';
  const note = memoryNoticeActive
    ? (baseNote ? `${baseNote} · New memory recorded in Journal` : 'New memory recorded in Journal')
    : baseNote;
  setMessage(started && !settings.hideHud ? note : '');
}
function syncAudio() {
  audio.settings(settings);
  audio.active(started && !dialog.open && !document.hidden);
}
// A world can name its own light, such as Water City's evening in place of daylight.
function syncPresetLabel() {
  const scene = getScene(game.location);
  byId('preset-label').textContent = scene?.presetNames?.[settings.preset] ?? presetNames[settings.preset];
}
function syncSettings() {
  syncPresetLabel();
  document.body.classList.toggle('reduced-motion', Boolean(settings.reducedMotion));
  const mute = byId('mute');
  mute.setAttribute('aria-pressed', String(settings.muted));
  mute.setAttribute('aria-label', settings.muted ? 'Unmute audio' : 'Mute audio');
  syncAudio();
}
function updateSettings() {
  syncSettings();
  syncUI();
  persist();
}
function cycleLight() {
  slowLightUntil = -Infinity;
  timeFlowClock = 0;
  settings.preset = PRESETS[(PRESETS.indexOf(settings.preset) + 1) % PRESETS.length];
  updateSettings();
}
function toggleMute() {
  settings.muted = !settings.muted;
  updateSettings();
}

// Frame each postcard on the part of the painting where the memory happened.
function postcardFraming(entry) {
  const scene = SCENE_LIST.find((item) => item.id === entry.sceneId);
  if (!scene?.plateAsset) return null;
  const interaction = scene.interactions.find((item) => item.memoryId === entry.id);
  const worldX = typeof interaction?.target === 'number' ? interaction.target : scene.spawn;
  const u = 0.5 + worldX / (scene.plateWidth ?? 28.8);
  return { plate: scene.plateAsset, x: Math.round(Math.min(1, Math.max(0, u)) * 1000) / 10 };
}

function showJournal() {
  const entries = byId('entries');
  entries.replaceChildren();
  const discovered = game.memories
    .map((id) => MEMORIES[id])
    .filter(Boolean);
  if (!discovered.length) {
    const empty = document.createElement('p');
    empty.textContent = 'Quiet moments you discover will appear here.';
    entries.append(empty);
    return;
  }
  const grouped = new Map();
  for (const scene of SCENE_LIST) grouped.set(scene.id, { name: scene.name, items: [] });
  for (const entry of discovered) {
    if (!grouped.has(entry.sceneId)) {
      grouped.set(entry.sceneId, { name: entry.sceneName ?? entry.sceneId, items: [] });
    }
    grouped.get(entry.sceneId).items.push(entry);
  }
  for (const group of grouped.values()) {
    if (!group.items.length) continue;
    const section = document.createElement('section');
    section.className = 'journal-group';
    const locationHeading = document.createElement('h3');
    locationHeading.className = 'journal-group-title';
    locationHeading.textContent = group.name;
    section.append(locationHeading);
    group.items.forEach((entry, index) => {
      const article = document.createElement('article');
      article.style.setProperty('--tilt', `${index % 2 ? 0.6 : -0.5}deg`);
      const view = document.createElement('div');
      view.className = 'postcard-view';
      view.setAttribute('aria-hidden', 'true');
      const framing = postcardFraming(entry);
      if (framing) {
        view.style.backgroundImage = `url("assets/${framing.plate}")`;
        view.style.backgroundPosition = `${framing.x}% 68%`;
      }
      const heading = document.createElement('h3');
      const body = document.createElement('p');
      heading.textContent = entry.title;
      body.textContent = entry.body;
      article.append(view, heading, body);
      section.append(article);
    });
    entries.append(section);
  }
}

function showLocations() {
  const list = byId('location-list');
  list.replaceChildren();
  let currentButton = null;
  for (const scene of SCENE_LIST) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'location-option';
    button.dataset.sceneId = scene.id;
    const isCurrent = scene.id === game.location;
    if (isCurrent) {
      button.setAttribute('aria-current', 'true');
      currentButton = button;
    }
    const copy = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = scene.name;
    copy.append(name);
    if (scene.subtitle) {
      const subtitle = document.createElement('small');
      subtitle.textContent = scene.subtitle;
      copy.append(subtitle);
    }
    button.append(copy);
    if (isCurrent) {
      const badge = document.createElement('span');
      badge.className = 'location-badge';
      badge.textContent = 'Current';
      button.append(badge);
    }
    list.append(button);
  }
  return currentButton ?? list.firstElementChild;
}

async function applySceneChange(sceneId) {
  const reqId = ++sceneRequestId;
  const scene = getScene(sceneId);
  const result = await world.setScene(scene);
  if (reqId !== sceneRequestId) return;
  audio.setScene(scene);
  syncAssetWarning(result?.assetsMissing ?? world.metrics().assetsMissing);
  syncSceneLabels();
  audio.update(game.traveler.x);
}

async function completeTrailSceneChange(sceneId, direction = 1) {
  if (switchingScene) return;
  switchingScene = true;
  sceneFade = 1;
  syncUI();
  try {
    settings.preset = stepPreset(settings.preset, direction);
    timeFlowClock = 0;
    slowLightUntil = -Infinity;
    syncSettings();
    await applySceneChange(sceneId);
    persist();
    render();
  } finally {
    switchingScene = false;
    sceneFade = 0;
    syncUI();
  }
}

async function selectLocation(sceneId) {
  if (switchingScene) return;
  if (sceneId === game.location) {
    dialog.close();
    if (started) canvas.focus({ preventScroll: true });
    return;
  }
  switchingScene = true;
  held.clear(); touchWalks.clear();
  pressed.clear();
  focusReturn = null;
  dialog.close();
  const fadeMs = settings.reducedMotion ? 0 : LOCATION_FADE_MS;
  trailCurtain.classList.toggle('scene-transition', !settings.reducedMotion);
  sceneFade = 1;
  syncUI();
  await waitMs(fadeMs);
  try {
    changeScene(game, sceneId);
    await applySceneChange(game.location);
    persist();
    render();
  } finally {
    sceneFade = 0;
    syncUI();
    await waitMs(fadeMs);
    switchingScene = false;
    trailCurtain.classList.remove('scene-transition');
    syncUI();
    if (started) canvas.focus({ preventScroll: true });
  }
}

function openPanel(name) {
  if (!Object.hasOwn(panelNames, name)) return;
  if (!dialog.open) focusReturn = document.activeElement;
  for (const key of Object.keys(panelNames)) byId(key + '-panel').hidden = key !== name;
  byId('panel-title').textContent = panelNames[name];
  let initialFocus = byId('close-panel');
  if (name === 'pause') initialFocus = byId('resume');
  else if (name === 'locations') initialFocus = showLocations() ?? byId('close-panel');
  else if (name === 'journal') {
    memoryNoticeUntil = 0;
    showJournal();
    syncUI();
  }
  else if (name === 'settings') {
    for (const field of settingsFields) {
      const control = byId(field);
      if (control.type === 'checkbox') control.checked = settings[field];
      else control.value = settings[field];
    }
  }
  held.clear(); touchWalks.clear();
  pressed.clear();
  if (!dialog.open) dialog.showModal();
  initialFocus.focus();
  syncAudio();
}

async function start(continuing) {
  if (switchingScene) return;
  // Start sound while still inside the tap; after an await, phones treat it as unprompted.
  void audio.unlock();
  const previousLocation = game.location;
  if (!continuing) game = createGame();
  if (game.location !== previousLocation) {
    await applySceneChange(game.location);
  }
  // Ease from wherever the title pan drifted back to the traveler.
  game.cameraX = titleCameraX();
  started = true;
  wakeHud();
  syncSceneLabels();
  syncAudio();
  syncUI();
  persist();
  render();
  canvas.focus({ preventScroll: true });
}
function beginAction(action) {
  if (started && !dialog.open && !switchingScene) pressed.add(action);
}
function simulate(dt) {
  if (document.hidden || dialog.open || switchingScene) return;
  time += dt;
  if (!started) return;
  const right = held.has('KeyD') || held.has('ArrowRight') || held.has('TouchRight');
  const left = held.has('KeyA') || held.has('ArrowLeft') || held.has('TouchLeft');
  const input = {
    direction: Number(right) - Number(left),
    slow: held.has('ShiftLeft') || held.has('ShiftRight'),
  };
  for (const action of pressed) input[action] = true;
  pressed.clear();
  const event = updateGame(game, input, dt);
  if (settings.timeFlow) {
    timeFlowClock += dt;
    if (timeFlowClock >= TIME_FLOW_PHASE_SECONDS) {
      timeFlowClock = 0;
      slowLightUntil = time + TIME_FLOW_BLEND_SECONDS;
      settings.preset = stepPreset(settings.preset, 1);
      updateSettings();
    }
  } else {
    timeFlowClock = 0;
  }
  if (event.memory) {
    audio.chime();
    memoryNoticeUntil = time + 3.2;
  }
  if (event.sceneChanged) {
    void completeTrailSceneChange(event.sceneChanged, event.sceneDirection ?? 1);
    return;
  }
  if (event.memory || event.looped) persist();
  if (time - savedAt > 4 && Math.abs(game.traveler.x - lastSaveX) > 0.5) persist();
  audio.update(game.traveler.x);
}
function titleCameraX() {
  if (settings.reducedMotion) return game.cameraX;
  const limit = getScene(game.location).cameraLimit;
  const panned = game.cameraX + Math.sin(time * TITLE_PAN_SPEED) * TITLE_PAN_RANGE;
  return Math.min(limit, Math.max(-limit, panned));
}
function wakeHud() {
  lastInputAt = time;
}
function render() {
  const cameraX = started ? game.cameraX : titleCameraX();
  const lightBlendRate = time < slowLightUntil ? TIME_FLOW_BLEND_RATE : undefined;
  world.render({ ...game, cameraX, activityTime: game.activityTime, time, reducedMotion: settings.reducedMotion, preset: settings.preset, lightBlendRate });
  syncUI();
}
function frame(now) {
  if (!manualTime) {
    simulate(previous ? Math.min((now - previous) / 1000, 0.05) : 0);
    if (!document.hidden) render();
  }
  previous = now;
  animationFrame = requestAnimationFrame(frame);
}

// After the first walk through a world this session, walking no longer brings the HUD back;
// only other keys, the mouse or a tap do. Familiar places stay uncluttered.
const walkedScenes = new Set();
function wakeHudForWalk() {
  if (walkedScenes.has(game.location)) return;
  walkedScenes.add(game.location);
  wakeHud();
}

listen(window, 'keydown', (event) => {
  if (movementKeys.has(event.code)) wakeHudForWalk();
  else wakeHud();
  if (dialog.open || !started || switchingScene || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.code === 'Space' && document.activeElement instanceof HTMLButtonElement) return;
  if (movementKeys.has(event.code)) {
    event.preventDefault();
    held.add(event.code);
    return;
  }
  if (event.repeat) return;
  const action = actions[event.code];
  if (action) {
    event.preventDefault();
    beginAction(action);
  } else if (event.code === 'KeyT') cycleLight();
  else if (event.code === 'KeyM') toggleMute();
  else if (event.code === 'KeyJ') openPanel('journal');
  else if (event.code === 'Escape') {
    event.preventDefault();
    if (game.activity || game.mode !== 'play') beginAction('cancelPressed');
    else openPanel('pause');
  }
});
listen(window, 'keyup', (event) => held.delete(event.code));

// Touch: hold anywhere on the left or right of the scene to walk that way.
// The on-screen arrows show where to press; buttons keep their own taps.
const touchWalks = new Map();
function syncTouchHeld() {
  held.delete('TouchLeft');
  held.delete('TouchRight');
  let direction = 0;
  for (const value of touchWalks.values()) direction = value;
  if (direction < 0) held.add('TouchLeft');
  if (direction > 0) held.add('TouchRight');
}
function endTouchWalk(event) {
  if (!touchWalks.delete(event.pointerId)) return;
  syncTouchHeld();
}
listen(gameRoot, 'pointerdown', (event) => {
  if (event.pointerType === 'mouse') return;
  document.body.classList.add('touch');
  if (!started || dialog.open || switchingScene) return;
  const arrow = event.target.closest('.touch-walk');
  if (!arrow && event.target.closest('button, a, input, dialog, label, summary')) return;
  const direction = arrow ? Number(arrow.dataset.direction) : (event.clientX < window.innerWidth / 2 ? -1 : 1);
  event.preventDefault();
  touchWalks.set(event.pointerId, direction);
  syncTouchHeld();
  try {
    gameRoot.setPointerCapture(event.pointerId);
  } catch {
    // A pointer that has already lifted cannot be captured; pointerup still ends the walk.
  }
  wakeHudForWalk();
});
listen(gameRoot, 'pointerup', endTouchWalk);
listen(gameRoot, 'pointercancel', endTouchWalk);
listen(gameRoot, 'lostpointercapture', endTouchWalk);
listen(gameRoot, 'contextmenu', (event) => { if (document.body.classList.contains('touch')) event.preventDefault(); });
listen(window, 'pointermove', (event) => { if (event.pointerType === 'mouse') wakeHud(); });
listen(window, 'pointerdown', (event) => {
  if (event.pointerType === 'mouse' || event.target.closest?.('button, dialog')) wakeHud();
});
listen(window, 'blur', () => { held.clear(); pressed.clear(); touchWalks.clear(); });
listen(document, 'visibilitychange', () => {
  held.clear(); touchWalks.clear();
  pressed.clear();
  previous = 0;
  if (document.hidden) persist();
  syncAudio();
});
listen(window, 'pagehide', (event) => {
  persist();
  if (!event.persisted) {
    lifetime.abort();
    cancelAnimationFrame(animationFrame);
    world.dispose();
    audio.dispose();
  }
});
listen(dialog, 'close', () => {
  held.clear(); touchWalks.clear();
  pressed.clear();
  syncAudio();
  if (switchingScene) return;
  if (focusReturn?.checkVisibility()) focusReturn.focus();
  else if (started) canvas.focus();
});
for (const button of document.querySelectorAll('[data-panel]')) {
  listen(button, 'click', () => openPanel(button.dataset.panel));
}
listen(byId('location-list'), 'click', (event) => {
  const button = event.target.closest('button[data-scene-id]');
  if (button) void selectLocation(button.dataset.sceneId);
});
for (const name of settingsFields) {
  listen(byId(name), 'input', (event) => {
    const control = event.currentTarget;
    settings[name] = control.type === 'checkbox' ? control.checked : Number(control.value);
    updateSettings();
  });
}
listen(byId('start'), 'click', () => void start(false));
// Phones can pause sound (a call, the lock screen, switching apps). The next touch or key brings it back.
for (const type of ['pointerdown', 'touchend', 'keydown']) {
  document.addEventListener(type, () => { if (started && !audio.running) void audio.unlock(); }, { passive: true, capture: true, signal: lifetime.signal });
}
listen(byId('continue'), 'click', () => void start(true));
listen(byId('close-panel'), 'click', () => dialog.close());
listen(byId('resume'), 'click', () => dialog.close());
listen(byId('main-menu'), 'click', async () => {
  persist();
  const previousLocation = game.location;
  started = false;
  game = createGame(loadSave() ?? game);
  if (game.location !== previousLocation) {
    await applySceneChange(game.location);
  }
  dialog.close();
  syncSceneLabels();
  syncUI();
  render();
  byId('continue').focus();
});
listen(byId('rest'), 'click', () => beginAction('restPressed'));
listen(byId('scenic'), 'click', () => beginAction('scenicPressed'));
listen(byId('lighting'), 'click', cycleLight);
listen(byId('mute'), 'click', toggleMute);
listen(prompt, 'click', () => beginAction('interactPressed'));

window.render_game_to_text = () => JSON.stringify({
  coordinates: 'x right, y up. Ground at y=0.',
  started,
  paused: dialog.open,
  switchingScene,
  location: game.location,
  locationName: getScene(game.location).name,
  preset: settings.preset,
  settings,
  prompt: getPrompt(game),
  time,
  cameraX: game.cameraX,
  trailFade: game.trailFade,
  traveler: game.traveler,
  dog: game.dog,
  mode: game.mode,
  activity: game.activity,
  petResponse: game.petResponse,
  memories: game.memories,
  rendering: world.metrics(),
});
window.advanceTime = (ms) => {
  manualTime = true;
  let remaining = Math.min(60000, Number(ms) || 0) / 1000;
  while (remaining > 0.000001) {
    const dt = Math.min(remaining, 1 / 60);
    simulate(dt);
    remaining -= dt;
  }
  render();
};

canvas.tabIndex = -1;
syncAssetWarning(world.metrics().assetsMissing);
syncSceneLabels();
byId('loading').hidden = true;
syncSettings();
render();
byId(hasSave ? 'continue' : 'start').focus({ preventScroll: true });
animationFrame = requestAnimationFrame(frame);
