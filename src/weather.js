import * as THREE from 'three';

// Rain, snow and dawn mist over any world. Bounded instanced pools (one draw call per layer),
// drawn around the camera so they cover the view wherever the traveler walks.

function canvasTexture(width, height, paint) {
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  paint(surface.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

function drawStreak(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.7, 'rgba(235,242,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0.95)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w * 0.32, h * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawFlake(ctx, w) {
  const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(250,252,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, w);
}

function drawMist(ctx, w, h) {
  // Drawn in a square space squashed to the canvas, so the centre is (w/2, w/2) there; centring at
  // h/2 left the bank opaque along the canvas's top edge and drew a hard line across dawn scenes.
  const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.4)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.scale(1, h / w);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, w);
  ctx.restore();
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const SPAN_X = 30;
const SPAN_Y = 14;

function createLayer(group, quad, texture, count, order, seed, trackResource) {
  const material = trackResource(new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthTest: false, depthWrite: false, opacity: 0,
  }));
  const mesh = new THREE.InstancedMesh(quad, material, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.visible = false;
  group.add(mesh);
  const rng = seeded(seed);
  const drops = Array.from({ length: count }, () => ({
    x: rng() * SPAN_X,
    y: rng() * SPAN_Y,
    speed: 0.8 + rng() * 0.4,
    size: 0.7 + rng() * 0.6,
    phase: rng() * Math.PI * 2,
  }));
  return { mesh, material, drops, group };
}

export function createWeather(groups, quad, trackResource) {
  const streak = trackResource(canvasTexture(8, 64, drawStreak));
  const flake = trackResource(canvasTexture(32, 32, drawFlake));
  const mistTexture = trackResource(canvasTexture(256, 64, drawMist));

  const rainFar = createLayer(groups.midground, quad, streak, 110, 20, 911, trackResource);
  const rainNear = createLayer(groups.foreground, quad, streak, 46, 58, 377, trackResource);
  const snowFar = createLayer(groups.midground, quad, flake, 90, 20, 523, trackResource);
  const snowNear = createLayer(groups.foreground, quad, flake, 34, 58, 199, trackResource);

  // Low mist banks for dawn, resting in the meadows and on the water.
  const mists = [-12, -6, 0, 6, 12].map((x, i) => {
    const material = trackResource(new THREE.MeshBasicMaterial({
      map: mistTexture, transparent: true, depthTest: false, depthWrite: false, opacity: 0,
    }));
    const mesh = new THREE.Mesh(quad, material);
    mesh.position.set(x, 0.9 + (i % 2) * 0.35, 0);
    mesh.scale.set(9 + (i % 3) * 1.5, 1.6, 1);
    mesh.renderOrder = 17;
    groups.background.add(mesh);
    return { mesh, material, x, phase: i * 1.7 };
  });

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 0, 1);
  const tint = new THREE.Color();
  const rainTint = new THREE.Color(0xd4deea);
  const snowTint = new THREE.Color(0xffffff);
  const mistTint = new THREE.Color(0xfbe7ea);
  let rain = 0;
  let snow = 0;
  let dawn = 0;

  function placeLayer(layer, view, time, kind, amount, grade, baseOpacity, sizeScale) {
    const active = amount > 0.01;
    layer.mesh.visible = active;
    if (!active) return;
    const local = view.x - layer.group.position.x;
    const bottom = view.bottom;
    const height = view.top - view.bottom + 1.5;
    const width = Math.max(SPAN_X, view.width + 2);
    for (let i = 0; i < layer.drops.length; i++) {
      const d = layer.drops[i];
      let x;
      let y;
      if (kind === 'rain') {
        const fall = time * 9.5 * d.speed;
        y = bottom + THREE.MathUtils.euclideanModulo(d.y * height / SPAN_Y - fall, height);
        x = local - width / 2 + THREE.MathUtils.euclideanModulo(d.x * width / SPAN_X + fall * 0.16 - local, width);
        rotation.setFromAxisAngle(axis, 0.16);
        scale.set(0.034 * sizeScale * d.size, 0.46 * sizeScale * d.size, 1);
      } else {
        const fall = time * 0.55 * d.speed;
        y = bottom + THREE.MathUtils.euclideanModulo(d.y * height / SPAN_Y - fall, height);
        const sway = Math.sin(time * 0.7 + d.phase) * 0.35 + time * 0.12;
        x = local - width / 2 + THREE.MathUtils.euclideanModulo(d.x * width / SPAN_X + sway - local, width);
        rotation.identity();
        const s = 0.1 * sizeScale * d.size;
        scale.set(s, s, 1);
      }
      position.set(x, y, 0);
      matrix.compose(position, rotation, scale);
      layer.mesh.setMatrixAt(i, matrix);
    }
    layer.mesh.instanceMatrix.needsUpdate = true;
    tint.copy(kind === 'rain' ? rainTint : snowTint).multiply(grade);
    layer.material.color.copy(tint);
    layer.material.opacity = baseOpacity * amount;
  }

  // weather: 'clear' | 'rain' | 'snow'. view: the camera's world rectangle.
  function animate({ weather, dawnWeight = 0, time, dt, reducedMotion, grade, view }) {
    // Weather arrives and clears over several seconds, like a shower drifting in.
    const rate = reducedMotion ? 60 : 0.45;
    rain = THREE.MathUtils.damp(rain, weather === 'rain' ? 1 : 0, rate, dt);
    snow = THREE.MathUtils.damp(snow, weather === 'snow' ? 1 : 0, rate, dt);
    dawn = dawnWeight;
    // With reduced motion the sky still turns grey or white, but nothing falls.
    const fallingRain = reducedMotion ? 0 : rain;
    const fallingSnow = reducedMotion ? 0 : snow;
    const t = reducedMotion ? 0 : time;
    placeLayer(rainFar, view, t, 'rain', fallingRain, grade, 0.4, 0.8);
    placeLayer(rainNear, view, t + 3.1, 'rain', fallingRain, grade, 0.5, 1.25);
    placeLayer(snowFar, view, t, 'snow', fallingSnow, grade, 0.7, 0.8);
    placeLayer(snowNear, view, t + 5.3, 'snow', fallingSnow, grade, 0.85, 1.5);
    for (const m of mists) {
      const drift = reducedMotion ? 0 : Math.sin(time * 0.05 + m.phase) * 1.2;
      m.mesh.position.x = m.x + drift;
      m.material.color.copy(mistTint).multiply(grade);
      // Mist also lingers lightly in the rain.
      m.material.opacity = Math.min(0.5, dawn * 0.42 + rain * 0.12);
      m.mesh.visible = m.material.opacity > 0.005;
    }
    return { rain, snow };
  }

  return { animate, get rain() { return rain; }, get snow() { return snow; } };
}
