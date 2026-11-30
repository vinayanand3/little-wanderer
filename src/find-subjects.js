import * as THREE from 'three';
import { FIND_SUBJECTS } from './finds.mjs';
import { paintSubject } from './sketches.js';

// The collection's sketch subjects in the world: each one fades in on the path when its light,
// weather and luck allow, idles gently, and wears a faint sparkle until it has been sketched.

const TEXTURE_HEIGHT = 160;

function subjectTexture(find) {
  const surface = document.createElement('canvas');
  surface.height = TEXTURE_HEIGHT;
  surface.width = Math.round(TEXTURE_HEIGHT * find.sprite.aspect);
  paintSubject(surface.getContext('2d'), find.id, surface.width, surface.height);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

// A small four-pointed golden star with a warm glow, painted once.
function goldStarTexture() {
  const size = 64;
  const surface = document.createElement('canvas');
  surface.width = size;
  surface.height = size;
  const ctx = surface.getContext('2d');
  const c = size / 2;
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, 'rgba(255, 236, 170, 0.9)');
  glow.addColorStop(0.3, 'rgba(255, 196, 80, 0.45)');
  glow.addColorStop(1, 'rgba(255, 170, 40, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#fff6d2';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 4 : 26;
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd25a';
  ctx.beginPath();
  ctx.arc(c, c, 5, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createFindSubjects(groups, quad, sparkleTexture) {
  const resources = new Set();
  let entries = [];

  // A burst of golden sparkles when something new goes into the journal: they spring out of the
  // subject (or around the traveler for a rested moment), drift upward and fade over ~2 s.
  const BURST_SECONDS = 2.8;
  const starTexture = goldStarTexture();
  const burstMaterial = new THREE.MeshBasicMaterial({
    map: starTexture, transparent: true, depthTest: false, depthWrite: false, opacity: 0,
  });
  const sparks = Array.from({ length: 28 }, (_, i) => {
    const material = burstMaterial.clone();
    const mesh = new THREE.Mesh(quad, material);
    mesh.visible = false;
    mesh.renderOrder = 60;
    const angle = (i / 28) * Math.PI * 2 + (i % 3) * 0.4;
    const speed = 0.55 + ((i * 37) % 11) / 11 * 0.75;
    return { mesh, material, group: null, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed * 0.8 + 0.45, size: 0.24 + (i % 4) * 0.08, twinkle: i * 1.3 };
  });
  let burst = null;
  let lastCollectedSize = -1;

  function startBurst(group, x, y, reducedMotion) {
    burst = { age: 0, x, y, reducedMotion };
    for (const spark of sparks) {
      if (spark.group !== group) {
        spark.group?.remove(spark.mesh);
        group.add(spark.mesh);
        spark.group = group;
      }
      spark.mesh.renderOrder = group === groups.background ? 20 : 60;
    }
  }

  function animateBurst(dt, grade) {
    if (!burst) return;
    burst.age += dt;
    const p = burst.age / BURST_SECONDS;
    if (p >= 1) {
      for (const spark of sparks) spark.mesh.visible = false;
      burst = null;
      return;
    }
    // Ease out: a quick bloom outward, then a slow float upward.
    const spread = 1 - (1 - Math.min(1, p * 1.6)) ** 3;
    const fade = Math.min(1, p * 8) * (1 - p) ** 0.7;
    for (const spark of sparks) {
      const move = burst.reducedMotion ? 0.25 : 1;
      spark.mesh.visible = true;
      spark.mesh.position.set(
        burst.x + spark.vx * spread * 1.1 * move,
        burst.y + (spark.vy * spread * 1.0 + p * 0.6) * move,
        0,
      );
      const flicker = burst.reducedMotion ? 1 : 0.6 + 0.4 * Math.sin(burst.age * 14 + spark.twinkle);
      const size = spark.size * (1.25 - p * 0.55);
      spark.mesh.scale.set(size, size, 1);
      spark.material.opacity = fade * flicker;
      // Kept near full brightness so the gold reads at night too.
      spark.material.color.setRGB(1, 1, 1).lerp(grade, 0.12);
    }
  }

  function clear() {
    for (const entry of entries) {
      entry.group.remove(entry.mesh, entry.glint);
      if (entry.mirror) entry.group.remove(entry.mirror);
    }
    for (const resource of resources) resource.dispose();
    resources.clear();
    entries = [];
  }

  // backgroundFactor: the background layer's parallax, so a swimmer lines up with its prompt
  // when the camera is centred on it.
  let backgroundFactor = 0.82;
  function configure(sceneId, parallax = {}) {
    backgroundFactor = parallax.background ?? 0.82;
    clear();
    for (const find of FIND_SUBJECTS) {
      if (find.sceneId !== sceneId) continue;
      const texture = subjectTexture(find);
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, opacity: 0 });
      resources.add(texture);
      resources.add(material);
      const { h, aspect, y } = find.sprite;
      const water = Boolean(find.sprite.water);
      const group = water ? groups.background : groups.gameplay;
      const mesh = new THREE.Mesh(quad, material);
      mesh.scale.set(h * aspect, h, 1);
      mesh.position.set(find.x, y + h / 2, 0);
      // Behind the traveler and dog, so they can stand in front of what they are sketching.
      mesh.renderOrder = water ? 18 : 44;
      let mirror = null;
      if (water) {
        mirror = new THREE.Mesh(quad, material.clone());
        resources.add(mirror.material);
        mirror.renderOrder = 17;
        mirror.visible = false;
        group.add(mirror);
      }
      mesh.visible = false;
      const glintMaterial = new THREE.MeshBasicMaterial({
        map: sparkleTexture, transparent: true, depthTest: false, depthWrite: false, opacity: 0,
        blending: THREE.AdditiveBlending, color: 0xfff1c8,
      });
      resources.add(glintMaterial);
      const glint = new THREE.Mesh(quad, glintMaterial);
      glint.scale.set(0.16, 0.16, 1);
      glint.renderOrder = water ? 19 : 45;
      glint.visible = false;
      group.add(mesh, glint);
      entries.push({ find, group, mesh, mirror, material, glint, glintMaterial, shown: 0, phase: find.x * 1.7 });
    }
  }

  // visible: ids on the path now. collected: ids already in the journal.
  function animate({ visible, collected, time, dt, reducedMotion, grade, activity, activityTime = 0, travelerX = 0 }) {
    // Something new in the journal: burst from the subject being sketched, or around the traveler.
    if (lastCollectedSize >= 0 && collected.size > lastCollectedSize) {
      const sketched = entries.find((entry) => entry.find.id === activity && entry.shown > 0);
      if (sketched) {
        const { h, aspect, y } = sketched.find.sprite;
        const x = sketched.find.sprite.water ? sketched.find.x * backgroundFactor + 1.1 : sketched.find.x;
        startBurst(sketched.group, x + h * aspect * 0.05, y + h * 0.55, reducedMotion);
      } else {
        startBurst(groups.gameplay, travelerX, 0.6, reducedMotion);
      }
    }
    lastCollectedSize = collected.size;
    animateBurst(dt, grade);
    for (const entry of entries) {
      const { find, mesh, material, glint, glintMaterial } = entry;
      const wanted = visible.has(find.id) ? 1 : 0;
      entry.shown = reducedMotion ? wanted : THREE.MathUtils.damp(entry.shown, wanted, 1.6, dt);
      if (entry.shown < 0.01 && !wanted) entry.shown = 0;
      mesh.visible = entry.shown > 0;
      glint.visible = mesh.visible && !collected.has(find.id);
      if (entry.mirror) entry.mirror.visible = mesh.visible;
      if (!mesh.visible) continue;
      const { h, aspect, y, motion } = find.sprite;
      const t = reducedMotion ? 0 : time + entry.phase;
      const w = h * aspect;
      let dx = 0;
      let dy = 0;
      let sx = 1;
      let sy = 1;
      let rot = 0;
      if (motion === 'breathe') {
        sy = 1 + Math.sin(t * 1.6) * 0.012;
      } else if (motion === 'sway') {
        rot = Math.sin(t * 0.9) * 0.025;
      } else if (motion === 'bob' || motion === 'swim') {
        dy = Math.sin(t * 1.2) * 0.012;
        dx = motion === 'swim' ? Math.sin(t * 0.18) * 0.35 : 0;
      } else if (motion === 'hop') {
        const cycle = t % 3.2;
        dy = cycle > 2.7 ? Math.sin(((cycle - 2.7) / 0.5) * Math.PI) * 0.05 : 0;
      } else if (motion === 'flutter') {
        sx = 1 + Math.sin(t * 7) * 0.01;
      }
      // While being sketched the subject holds still and looks a touch brighter.
      if (activity === find.id) {
        dy *= 0.3;
        dx *= 0.3;
      }
      // Swimmers sit a little ahead of the spot where you stop, so the traveler never hides them.
      const baseX = find.sprite.water ? find.x * backgroundFactor + 1.1 : find.x;
      mesh.position.set(baseX + dx, y + h * (0.5 * sy) + dy, 0);
      mesh.scale.set(w * sx, h * sy, 1);
      mesh.rotation.z = rot;
      material.opacity = entry.shown;
      material.color.copy(grade);
      if (activity === find.id) material.color.multiplyScalar(1 + Math.min(1, activityTime) * 0.08);
      if (entry.mirror) {
        // A faint, upside-down copy on the water, wobbling a little.
        entry.mirror.position.set(baseX + dx, y - h * 0.42 + dy, 0);
        entry.mirror.scale.set(w * sx * (1 + (reducedMotion ? 0 : Math.sin(time * 2.1) * 0.015)), -h * 0.85, 1);
        entry.mirror.material.color.copy(grade);
        entry.mirror.material.opacity = entry.shown * 0.22;
      }
      if (glint.visible) {
        const pulse = reducedMotion ? 0.5 : 0.35 + 0.65 * Math.max(0, Math.sin(time * 1.4 + entry.phase));
        glint.position.set(baseX + w * 0.32, y + h * 1.02 + (reducedMotion ? 0 : Math.sin(time * 0.8) * 0.03), 0);
        glintMaterial.opacity = entry.shown * pulse * 0.7;
      }
    }
  }

  function dispose() {
    clear();
    for (const spark of sparks) {
      spark.group?.remove(spark.mesh);
      spark.material.dispose();
    }
    burstMaterial.dispose();
    starTexture.dispose();
  }

  return { configure, animate, dispose };
}
