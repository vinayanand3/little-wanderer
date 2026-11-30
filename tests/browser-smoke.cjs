const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = path.resolve(process.env.SCREENSHOT_DIR || 'output/playwright');
const url = process.env.GAME_URL || 'http://localhost:8000';
// Walking between worlds fades out over 1.1 s and reveals over 1.6 s (src/gameplay.mjs).
const TRAIL_CROSS_MS = 1300;
const TRAIL_REVEAL_MS = 1800;

async function check() {
  await fs.mkdir(output, { recursive: true });
  const useSoftware = process.env.PLAYWRIGHT_GL !== 'default';
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
    args: useSoftware ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
  });
  const checks = [];
  const errors = [];
  const states = {};
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      // Arrivals roll weather and rare visitors; a fixed roll keeps every run clear, with rare finds about.
      Math.random = () => 0.01;
      const NativeAudioContext = window.AudioContext;
      window.testAudioContexts = [];
      window.AudioContext = class extends NativeAudioContext {
        constructor(...args) {
          super(...args);
          window.testAudioContexts.push(this);
        }
      };
    });
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', (request) => errors.push(request.url() + ': ' + request.failure()?.errorText));
    page.on('response', (response) => { if (!response.ok() && response.status() !== 304) errors.push(response.status() + ' ' + response.url()); });

    const state = () => page.evaluate(() => JSON.parse(window.render_game_to_text()));
    const step = (ms) => page.evaluate((duration) => window.advanceTime(duration), ms);
    const key = async (code, duration = 50) => {
      await page.keyboard.down(code);
      await step(duration);
      await page.keyboard.up(code);
    };
    const walkTo = async (targetX) => {
      const currentX = (await state()).traveler.x;
      const delta = targetX - currentX;
      if (Math.abs(delta) < 0.08) return;
      const code = delta > 0 ? 'ArrowRight' : 'ArrowLeft';
      await page.keyboard.down(code);
      try {
        for (let i = 0; i < 400; i++) {
          await step(50);
          const x = (await state()).traveler.x;
          if ((delta > 0 && x >= targetX) || (delta < 0 && x <= targetX)) break;
        }
      } finally {
        await page.keyboard.up(code);
      }
      await step(300);
    };
    const reachEnd = async (direction) => {
      const edge = direction * 10;
      const code = direction > 0 ? 'ArrowRight' : 'ArrowLeft';
      const distance = Math.abs((await state()).traveler.x - edge);
      await page.keyboard.down(code);
      try {
        // Walking pace from src/gameplay.mjs (WALK_SPEED).
        await step(Math.max(0, distance / 1.1 * 1000 - 200));
        for (let i = 0; i < 16 && (await state()).traveler.x !== edge; i++) await step(50);
        assert.equal((await state()).traveler.x, edge);
      } finally {
        await page.keyboard.up(code);
      }
      await step(1800);
      assert.equal((await state()).trailFade, 0);
      assert.equal(await page.locator('#trail-hint').isVisible(), true);
    };
    const capture = async (name) => {
      states[name] = await state();
      await page.screenshot({ path: path.join(output, name + '.png') });
    };
    const switchLocation = async (sceneName, expectedId) => {
      await page.keyboard.press('Escape');
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('heading', { name: 'Journey paused' }).waitFor();
      await dialog.getByRole('button', { name: 'Visit Another Location' }).click();
      await dialog.getByRole('heading', { name: 'Visit Another Location' }).waitFor();
      await dialog.locator(`button[data-scene-id="${expectedId}"]`).click();
      await page.waitForFunction((id) => {
        const s = JSON.parse(window.render_game_to_text());
        return s.location === id && !s.switchingScene && !s.paused;
      }, expectedId);
      await step(120);
      const s = await state();
      assert.equal(s.location, expectedId);
      assert.equal(s.locationName, sceneName);
      assert.deepEqual(s.rendering.assetsMissing, []);
      assert.equal(await page.locator('#location-name').textContent(), sceneName);
    };

    await page.goto(url);
    await page.waitForFunction(() => typeof window.render_game_to_text === 'function');
    await capture('title');
    assert.equal(await page.evaluate(() => window.testAudioContexts.length), 0);
    await page.getByRole('button', { name: 'Start Journey' }).click();
    await page.waitForFunction(() => window.testAudioContexts[0]?.state === 'running');

    const gpu = await page.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2');
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });
    const frameTimes = await page.evaluate(async () => {
      const frames = [];
      for (let i = 0; i < 65; i++) frames.push(await new Promise(requestAnimationFrame));
      return frames.slice(1).map((value, index) => value - frames[index]).sort((a, b) => a - b);
    });
    assert.deepEqual((await state()).rendering.assetsMissing, []);
    assert.equal((await state()).rendering.layers.length, 7);
    assert.equal((await state()).location, 'woods');
    await step(50);
    await capture('woods-daylight');

    // Starlight & Sunset at the cottage so warm cottage window glow + starry sky are visible
    await key('t');
    await step(1200);
    assert.equal((await state()).preset, 'sunset');
    await capture('woods-sunset');
    await key('t');
    await step(1200);
    assert.equal((await state()).preset, 'starlight');
    await capture('woods-starlight');
    await key('t');
    await step(1200);
    assert.equal((await state()).preset, 'dawn');
    assert.equal(await page.locator('#preset-label').textContent(), 'Dawn');
    await capture('woods-dawn');
    await key('t');
    await step(400);
    assert.equal((await state()).preset, 'daylight');

    // Weather: rain, then snow, then clear again, named beside the light.
    await key('w');
    await step(6000);
    assert.equal((await state()).weather, 'rain');
    assert.equal(await page.locator('#preset-label').textContent(), 'Daylight · Soft rain');
    await capture('woods-rain');
    await key('w');
    await step(6000);
    assert.equal((await state()).weather, 'snow');
    await capture('woods-snow');
    await key('w');
    await step(6000);
    assert.equal((await state()).weather, 'clear');
    checks.push('Dawn light, and rain and snow cycling with the Weather key');

    // Pet companion
    await key('e');
    assert.equal((await state()).activity, 'pet');
    // The dog first walks over to stand under her hand.
    await step(1200);
    await capture('pet');
    assert.equal((await state()).dog.animation, 'wag');
    await step(2000);
    assert.deepEqual((await state()).memories, ['pet']);
    assert.equal((await state()).activity, null);
    assert.equal((await state()).dog.animation, 'happy');
    assert.equal(await page.locator('#mode-note').textContent(), 'Your companion settles beside you');
    await step(180);
    checks.push('Title, start, pinned CDN, local art, audio gesture, cottage presets, pet pose, companion response and memory');

    // Collections: sketch the asters by the cottage, then the sketch is only watched next time.
    await walkTo(-8.5);
    assert.equal((await state()).prompt?.label, 'Sketch the wild asters');
    await key('e');
    assert.equal((await state()).activity, 'woods-asters');
    assert.deepEqual((await state()).collection, ['woods-asters']);
    await step(1200);
    await capture('sketch-asters');
    await step(2600);
    assert.equal((await state()).activity, null);
    assert.equal((await state()).prompt?.label, 'Watch the wild asters');
    await walkTo(-7);
    checks.push('Sketching a find records it once in the collection');

    // Capture 3 distinct phases of the traveler's live walk cycle (after 130ms pose crossfade)
    await page.keyboard.down('ArrowRight');
    try {
      await step(220);
      assert.equal((await state()).traveler.animation, 'walk');
      await step(160);
      await capture('woods-walk-1');
      await step(120);
      await capture('woods-walk-2');
      await step(120);
      await capture('woods-walk-3');
    } finally {
      await page.keyboard.up('ArrowRight');
    }

    // Butterflies & dedicated hop pose
    await walkTo(-3);
    assert.equal((await state()).petResponse, 0);
    assert.equal((await state()).prompt?.id, 'butterflies');
    await key('e');
    assert.equal((await state()).activity, 'butterflies');
    await key('Escape');
    assert.equal((await state()).activity, null);

    await key('Space', 40);
    await step(150);
    const midHop = await state();
    assert.ok(midHop.traveler.y > 0.15);
    assert.equal(midHop.traveler.animation, 'hop');
    await capture('woods-hop');
    await step(500);
    assert.equal((await state()).traveler.y, 0);
    checks.push('Walking, butterfly observation, activity cancellation, and dedicated hop pose');

    // Moment interactions in Whispering Woods (bird & leaf)
    await walkTo(0.8);
    assert.equal((await state()).prompt?.id, 'bird');
    await key('e');
    await step(750);
    assert.equal((await state()).activity, 'bird');
    assert.equal((await state()).traveler.animation, 'pet');
    assert.equal((await state()).dog.animation, 'wag');
    assert.ok((await state()).memories.includes('bird'));
    await capture('woods-bird-moment');
    await step(2200);
    assert.equal((await state()).activity, null);

    await walkTo(3.4);
    assert.equal((await state()).prompt?.id, 'leaf');
    await key('e');
    await step(750);
    assert.equal((await state()).activity, 'leaf');
    assert.equal((await state()).traveler.animation, 'pet');
    assert.equal((await state()).dog.animation, 'wag');
    assert.ok((await state()).memories.includes('leaf'));
    await capture('woods-leaf-moment');
    await step(2200);
    assert.equal((await state()).activity, null);

    // Waterfall, sustained rest, scenic mode, right path edge
    await walkTo(6);
    assert.equal((await state()).prompt?.id, 'waterfall');
    await key('e');
    await step(1050);
    assert.equal((await state()).activity, 'waterfall');
    assert.equal((await state()).mode, 'rest');
    assert.equal((await state()).traveler.animation, 'sit');
    assert.equal((await state()).dog.animation, 'sit');
    const resting = await state();
    await step(60000);
    assert.equal((await state()).mode, 'rest');
    assert.equal((await state()).traveler.x, resting.traveler.x);
    await capture('woods-waterfall');

    await key('r');
    assert.equal((await state()).mode, 'play');
    await key('r');
    assert.equal((await state()).mode, 'rest');
    await key('ArrowRight', 500);
    assert.equal((await state()).mode, 'play');
    // Rest Mode settles the frame slightly tighter; let it ease back before measuring.
    await step(4000);
    const normalWidth = (await state()).rendering.viewWidth;
    await key('c');
    const scenic = await state();
    await step(2000);
    const wide = await state();
    assert.equal(wide.cameraX, scenic.cameraX);
    assert.ok(wide.rendering.viewWidth > normalWidth * 1.32);
    assert.ok(wide.rendering.viewWidth < normalWidth * 1.38);
    await capture('woods-scenic-panoramic');
    await key('c');
    await step(3500);
    assert.ok(Math.abs((await state()).rendering.viewWidth - normalWidth) < 0.05);
    await reachEnd(1);
    assert.equal(await page.locator('#trail-hint').textContent(), 'Keep walking to enter Water City');

    // Seamless cross-world trail crossing (Woods Daylight -> Water City Golden Sunset)
    await key('ArrowRight', TRAIL_CROSS_MS);
    await page.waitForFunction(() => {
      const s = JSON.parse(window.render_game_to_text());
      return s.location === 'water-city' && !s.switchingScene;
    });
    await step(500);
    const crossedEast = await state();
    assert.equal(crossedEast.location, 'water-city');
    assert.equal(crossedEast.preset, 'sunset');
    assert.equal(await page.locator('#preset-label').textContent(), 'Golden sunset');
    assert.deepEqual(crossedEast.rendering.assetsMissing, []);
    assert.ok(crossedEast.traveler.x < -7);
    assert.ok(crossedEast.dog.x < crossedEast.traveler.x);
    await capture('trail-to-water-city-sunset');
    // Reset to daylight for remaining world captures
    await key('t');
    await key('t');
    await key('t');
    await step(120);
    assert.equal((await state()).preset, 'daylight');
    checks.push('Moment poses/effects (bird, leaf), waterfall rest, scenic view, and seamless cross-world trail crossing with automatic Sunset preset');

    // Already in Water City after seamless trail crossing; verify ALL 3 Water City interactions
    await walkTo(-2.5);
    assert.equal((await state()).prompt?.id, 'boat');
    await key('e');
    await step(1800);
    assert.equal((await state()).activity, 'boat');
    assert.ok((await state()).memories.includes('boat'));
    await capture('water-city-boat');
    await key('Escape');

    await walkTo(2);
    assert.equal((await state()).prompt?.id, 'birds');
    await key('e');
    await step(900);
    assert.equal((await state()).activity, 'birds');
    assert.equal((await state()).traveler.animation, 'pet');
    assert.ok((await state()).memories.includes('birds'));
    await capture('water-city-birds');
    await step(2000);
    // Capture panoramic Scenic View in Water City
    await key('c');
    await step(2000);
    await capture('water-city-scenic');
    await key('c');
    await step(1800);

    await walkTo(6);
    assert.equal((await state()).prompt?.id, 'musician');
    await key('e');
    await step(1600);
    assert.equal((await state()).activity, 'musician');
    assert.ok((await state()).memories.includes('musician'));
    await capture('water-city-musician');
    await key('Escape');

    // Starfall Dunes: verify ALL 3 interactions
    await switchLocation('Starfall Dunes', 'starfall-dunes');
    await walkTo(-2.5);
    assert.equal((await state()).prompt?.id, 'caravan');
    await key('e');
    await step(1600);
    assert.equal((await state()).activity, 'caravan');
    assert.ok((await state()).memories.includes('caravan'));
    await capture('starfall-dunes-caravan');
    await key('Escape');

    await walkTo(2);
    assert.equal((await state()).prompt?.id, 'constellations');
    const knownConstellations = new Set(['Orion', 'Ursa Major', 'Cassiopeia', 'Cygnus', 'Leo', 'Scorpius', 'Lyra']);
    await key('e');
    await step(1400);
    const const1 = (await state()).rendering.activeConstellation;
    assert.equal((await state()).activity, 'constellations');
    assert.ok((await state()).memories.includes('constellations'));
    assert.ok(knownConstellations.has(const1), `Unexpected constellation: ${const1}`);
    await capture('starfall-constellation-1');
    await key('Escape');
    await step(200);
    await key('e');
    await step(1400);
    const const2 = (await state()).rendering.activeConstellation;
    assert.ok(knownConstellations.has(const2), `Unexpected constellation: ${const2}`);
    assert.notEqual(const2, const1, 'Repeated E press should pick a different real constellation');
    await capture('starfall-constellation-2');
    await key('Escape');

    await walkTo(6);
    assert.equal((await state()).prompt?.id, 'campfire');
    await key('e');
    await step(1600);
    assert.equal((await state()).activity, 'campfire');
    assert.ok((await state()).memories.includes('campfire'));
    await capture('starfall-dunes-campfire');
    await key('Escape');

    // Bamboo Sanctuary: verify ALL 3 interactions
    await switchLocation('Bamboo Sanctuary', 'bamboo-sanctuary');
    await walkTo(-2.5);
    assert.equal((await state()).prompt?.id, 'koi');
    await key('e');
    await step(1600);
    assert.equal((await state()).activity, 'koi');
    assert.ok((await state()).memories.includes('koi'));
    await capture('bamboo-sanctuary-koi');
    await key('Escape');

    await walkTo(2);
    assert.equal((await state()).prompt?.id, 'bamboo');
    await key('e');
    await step(1400);
    assert.equal((await state()).activity, 'bamboo');
    assert.ok((await state()).memories.includes('bamboo'));
    await capture('bamboo-sanctuary-bamboo');
    await key('Escape');

    await walkTo(6);
    assert.equal((await state()).prompt?.id, 'stream');
    await key('e');
    await step(1600);
    assert.equal((await state()).activity, 'stream');
    assert.ok((await state()).memories.includes('stream'));
    await capture('bamboo-sanctuary-stream');
    await key('Escape');

    // Sunset Village: verify ALL 3 interactions
    await switchLocation('Sunset Village', 'sunset-village');
    await walkTo(-2.5);
    assert.equal((await state()).prompt?.id, 'lantern');
    await key('e');
    await step(900);
    assert.equal((await state()).activity, 'lantern');
    assert.equal((await state()).traveler.animation, 'pet');
    assert.ok((await state()).memories.includes('lantern'));
    await capture('sunset-lantern-moment');
    await step(2000);

    await walkTo(2);
    assert.equal((await state()).prompt?.id, 'blossoms');
    await key('e');
    await step(1400);
    assert.equal((await state()).activity, 'blossoms');
    assert.ok((await state()).memories.includes('blossoms'));
    await capture('sunset-village-blossoms');
    await key('Escape');

    await walkTo(6);
    assert.equal((await state()).prompt?.id, 'tree');
    await key('e');
    await step(1600);
    assert.equal((await state()).activity, 'tree');
    assert.ok((await state()).memories.includes('tree'));
    await capture('sunset-village-tree');
    await key('Escape');
    checks.push('All 17 interactions across all 5 worlds verified with live visual effects and unique memories');

    // Journal check across all 5 worlds (all 17 unique memories!)
    await page.keyboard.press('j');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('heading', { name: 'Memory Journal' }).waitFor();
    // One page per world, opening on the world you are in (Sunset Village: 3 memories and 3 moments).
    assert.equal(await dialog.locator('.journal-tab').count(), 5);
    assert.equal(await dialog.locator('.journal-page').count(), 1);
    assert.equal(await dialog.locator('.journal-page').getAttribute('data-scene'), 'sunset-village');
    assert.equal(await dialog.locator('article').count(), 6);
    assert.equal(await dialog.locator('article:not(.postcard-blank)').count(), 3);
    await dialog.locator('[data-journal-scene="woods"]').click();
    assert.equal(await dialog.locator('.journal-page').getAttribute('data-scene'), 'woods');
    assert.equal(await dialog.locator('.sketch:not(.sketch-missing)').count(), 1);
    assert.equal(await dialog.locator('article:not(.postcard-blank)').count(), 5);
    await capture('journal');
    const beforeMenu = await state();
    await key('ArrowLeft', 2000);
    assert.equal((await state()).traveler.x, beforeMenu.traveler.x);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });

    // Settings, Reduced Motion, Mute, 1280x720 viewport, reload persistence in Sunset Village
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await dialog.getByRole('button', { name: 'Settings' }).click();
    await dialog.getByRole('checkbox', { name: 'Reduce motion' }).check();
    await dialog.getByRole('checkbox', { name: 'Mute audio' }).check();
    const ambience = dialog.getByRole('slider', { name: 'Ambience' });
    await ambience.focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await step(250);
    await capture('smaller-desktop');
    const reducedWidth = (await state()).rendering.viewWidth;
    await key('c');
    const reducedInstant = (await state()).rendering.viewWidth;
    await step(2000);
    assert.equal((await state()).mode, 'scenic');
    assert.equal((await state()).rendering.viewWidth, reducedInstant);
    assert.ok(reducedInstant >= reducedWidth);
    await key('c');

    await page.reload();
    await page.getByRole('button', { name: 'Continue Journey' }).click();
    assert.equal((await state()).location, 'sunset-village');
    assert.deepEqual((await state()).rendering.assetsMissing, []);
    assert.equal((await state()).settings.muted, true);
    assert.equal((await state()).settings.reducedMotion, true);
    assert.equal((await state()).settings.ambience, 0.3);
    assert.equal((await state()).memories.length, 17);

    // Return to Whispering Woods and verify Main Menu re-entry + bidirectional cross-world trail traversal
    await switchLocation('Whispering Woods', 'woods');
    await page.keyboard.press('Escape');
    await dialog.getByRole('heading', { name: 'Journey paused' }).waitFor();
    await dialog.getByRole('button', { name: 'Main Menu' }).click();
    await page.getByRole('button', { name: 'Continue Journey' }).click();
    assert.equal((await state()).location, 'woods');
    assert.equal(await page.evaluate(() => window.testAudioContexts.length), 1);
    await reachEnd(-1);
    assert.equal(await page.locator('#trail-hint').textContent(), 'Keep walking to enter Sunset Village');
    await key('ArrowLeft', TRAIL_CROSS_MS);
    await page.waitForFunction(() => {
      const s = JSON.parse(window.render_game_to_text());
      return s.location === 'sunset-village' && !s.switchingScene;
    });
    await step(TRAIL_REVEAL_MS);
    const westbound = await state();
    assert.equal(westbound.location, 'sunset-village');
    assert.equal(westbound.preset, 'dawn');
    assert.equal(westbound.trailFade, 0);
    assert.ok(westbound.traveler.x > 7 && westbound.traveler.x < 9.2);
    assert.ok(westbound.dog.x > westbound.traveler.x);
    await reachEnd(1);
    assert.equal(await page.locator('#trail-hint').textContent(), 'Keep walking to enter Whispering Woods');
    await key('ArrowRight', TRAIL_CROSS_MS);
    await page.waitForFunction(() => {
      const s = JSON.parse(window.render_game_to_text());
      return s.location === 'woods' && !s.switchingScene;
    });
    await step(TRAIL_REVEAL_MS);
    const eastbound = await state();
    assert.equal(eastbound.location, 'woods');
    assert.equal(eastbound.preset, 'daylight');
    assert.equal(eastbound.trailFade, 0);
    assert.ok(eastbound.traveler.x < -7 && eastbound.traveler.x > -9.2);
    assert.ok(eastbound.dog.x < eastbound.traveler.x);
    assert.equal(eastbound.memories.length, 17);
    checks.push('Journal across 5 worlds, modal keyboard isolation, reduced motion, settings, reload persistence, 1280x720 viewport, and bidirectional cross-world trail traversal with automatic day/night progression');

    // Phone in landscape and portrait: touch arrows and holding a side of the screen walk the traveler.
    for (const phoneViewport of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
      const phoneContext = await browser.newContext({ viewport: phoneViewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
      const page = await phoneContext.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', (error) => errors.push(`phone ${phoneViewport.width}: ${error.message}`));
      await page.goto(url);
      await page.waitForFunction(() => typeof window.advanceTime === 'function');
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await page.waitForFunction(() => typeof window.advanceTime === 'function');
      assert.ok(await page.evaluate(() => document.body.classList.contains('touch')));
      await page.tap('#start');
      await page.evaluate(() => window.advanceTime(600));
      const phoneState = async () => JSON.parse(await page.evaluate(() => window.render_game_to_text()));
      await page.waitForSelector('#touch-right:visible');
      assert.ok(await page.locator('.key-bar kbd').first().isHidden());
      const startX = (await phoneState()).traveler.x;
      await page.dispatchEvent('#touch-right', 'pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: phoneViewport.width - 30, clientY: phoneViewport.height - 30 });
      await page.evaluate(() => window.advanceTime(1200));
      await page.dispatchEvent('#touch-right', 'pointerup', { pointerId: 7, pointerType: 'touch', isPrimary: true });
      await page.evaluate(() => window.advanceTime(400));
      const walkedRight = (await phoneState()).traveler.x;
      assert.ok(walkedRight > startX + 0.8, `touch walk right moved ${walkedRight - startX}`);
      await page.dispatchEvent('#game', 'pointerdown', { pointerId: 8, pointerType: 'touch', isPrimary: true, clientX: 20, clientY: phoneViewport.height / 2 });
      await page.evaluate(() => window.advanceTime(800));
      await page.dispatchEvent('#game', 'pointerup', { pointerId: 8, pointerType: 'touch', isPrimary: true });
      await page.evaluate(() => window.advanceTime(400));
      assert.ok((await phoneState()).traveler.x < walkedRight - 0.4, 'holding the left side walks left');
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(pageWidth <= phoneViewport.width, `no horizontal scroll at ${phoneViewport.width}px`);
      await page.screenshot({ path: path.join(output, `phone-${phoneViewport.width}x${phoneViewport.height}.png`) });
      await phoneContext.close();
    }
    checks.push('Phone landscape and portrait: touch layout, arrow and screen-side walking, no horizontal scroll');

    assert.deepEqual(errors, []);
    const report = {
      chromium: browser.version(),
      viewport: '1920 × 1080, 1280 × 720, and phones at 844 × 390 and 390 × 844',
      renderer: gpu,
      startFrameIntervalMs: { median: frameTimes[32], p95: frameTimes[60] },
      checks,
      errors,
      states,
    };
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ ...report, states: undefined }, null, 2));
  } finally {
    await browser.close();
  }
}

check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
