// Walking caravan rig. The painted caravan (assets/effects/caravan.webp, 960x360) is cut into
// pieces at load: camel bodies with cargo, heads and necks, the lanterns, and the handler. The
// painted legs are replaced by legs drawn in the same palette and moved with a pacing gait
// (both legs on one side step together, as camels walk), solved with two-bone IK so the feet
// plant without sliding. Everything is redrawn into one small canvas that the scene shows.

const SRC_W = 960;
const SRC_H = 360;
const GROUND = 344;
const STANCE = 0.62;
// Image pixels the caravan moves per full stride cycle.
export const CARAVAN_CYCLE_PX = 150;

const CAMELS = [
  {
    // Keep everything above this outline as the body; the painted legs below it are replaced.
    belly: [[0, 0], [330, 0], [330, 168], [300, 168], [272, 180], [242, 188], [205, 190], [165, 186], [130, 190], [104, 197], [76, 204], [50, 208], [38, 228], [12, 228], [0, 228]],
    // Neck and head, rotated about the base of the neck.
    head: { cut: [[286, 0], [424, 0], [424, 200], [318, 200], [312, 176], [296, 120]], pivot: [302, 158], overlap: 10 },
    legs: [
      { hip: [104, 192], len: [76, 70], bend: 1, phase: 0.5, near: false, width: [34, 12] },
      { hip: [252, 182], len: [74, 84], bend: -1, phase: 0.58, near: false, width: [27, 11] },
      { hip: [62, 196], len: [76, 70], bend: 1, phase: 0.0, near: true, width: [38, 13] },
      { hip: [220, 184], len: [74, 84], bend: -1, phase: 0.08, near: true, width: [30, 12] },
    ],
    lantern: { box: [195, 68, 229, 124], pivot: [206, 70] },
    rope: true,
    phase: 0,
  },
  {
    belly: [[372, 0], [700, 0], [700, 172], [668, 172], [640, 182], [612, 190], [572, 192], [532, 188], [496, 192], [470, 198], [442, 204], [416, 208], [404, 228], [378, 228], [372, 228]],
    head: { cut: [[652, 0], [790, 0], [790, 210], [684, 210], [678, 180], [662, 124]], pivot: [668, 162], overlap: 10 },
    legs: [
      { hip: [470, 194], len: [76, 70], bend: 1, phase: 0.5, near: false, width: [34, 12] },
      { hip: [620, 184], len: [74, 84], bend: -1, phase: 0.58, near: false, width: [27, 11] },
      { hip: [428, 198], len: [76, 70], bend: 1, phase: 0.0, near: true, width: [38, 13] },
      { hip: [588, 186], len: [74, 84], bend: -1, phase: 0.08, near: true, width: [30, 12] },
    ],
    lantern: { box: [457, 78, 487, 139], pivot: [472, 80] },
    phase: 0.31,
  },
];
const HANDLER = {
  box: [740, 40, 960, 360],
  lantern: { box: [912, 54, 950, 132], pivot: [931, 56] },
  // The painted front boot (with a little of the shin) is cut out and reused for both feet,
  // which step out from under the robe. The ankle sits at boot pixel (19, 0) and the sole on the ground.
  boot: { box: [828, 321, 878, 347], ankle: [13, 0] },
  // Everything below this line, which follows the robe's hem, is cleared so the redrawn feet can walk.
  clear: [[745, 303], [768, 303], [780, 314], [800, 321], [830, 321], [858, 318], [866, 318], [866, 334], [885, 334], [885, 360], [745, 360]],
  // The robe hangs over the hips here; feet step around this point.
  hip: [808, 300],
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function polygon(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

// Fill a cut-out rectangle by blending, row by row, the pixels just outside its left and right edges.
function inpaint(data, w, [x0, y0, x1, y1]) {
  for (let y = y0; y < y1; y++) {
    const l = (y * w + Math.max(0, x0 - 2)) * 4;
    const r = (y * w + Math.min(w - 1, x1 + 2)) * 4;
    const la = data[l + 3];
    const ra = data[r + 3];
    for (let x = x0; x < x1; x++) {
      const t = (x - x0) / Math.max(1, x1 - x0);
      const i = (y * w + x) * 4;
      if (la < 40 && ra < 40) {
        data[i + 3] = 0;
        continue;
      }
      const wl = la < 40 ? 0 : ra < 40 ? 1 : 1 - t;
      for (let k = 0; k < 4; k++) data[i + k] = data[l + k] * wl + data[r + k] * (1 - wl);
    }
  }
}

function cutPiece(src, box) {
  const [x0, y0, x1, y1] = box;
  const c = makeCanvas(x1 - x0, y1 - y0);
  c.getContext('2d').drawImage(src, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
  return c;
}

function footAt(leg, p, stride, lift) {
  const [hx] = leg.hip;
  if (p < STANCE) {
    const t = p / STANCE;
    return [hx + stride * (0.5 - t), GROUND, 0];
  }
  const t = (p - STANCE) / (1 - STANCE);
  const e = t * t * (3 - 2 * t);
  return [hx + stride * (e - 0.5), GROUND - lift * Math.sin(Math.PI * t), Math.sin(Math.PI * t)];
}

const HANDLER_STANCE = 0.6;

// Ankle position of one of the handler's feet at phase p (0..1): planted and sliding back, then lifted forward.
function handlerFoot(p, stride) {
  const hx = HANDLER.hip[0] + 6;
  if (p < HANDLER_STANCE) {
    const t = p / HANDLER_STANCE;
    return [hx + stride * (0.5 - t), GROUND + 1, 0];
  }
  const t = (p - HANDLER_STANCE) / (1 - HANDLER_STANCE);
  const e = t * t * (3 - 2 * t);
  return [hx + stride * (e - 0.5), GROUND + 1 - 9 * Math.sin(Math.PI * t), Math.sin(Math.PI * t)];
}

function solveKnee([hx, hy], [fx, fy], [l1, l2], bend) {
  const dx = fx - hx;
  const dy = fy - hy;
  const d = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.5), l1 + l2 - 0.5);
  const base = Math.atan2(dy, dx);
  const a = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
  const ang = base + bend * a;
  return [hx + Math.cos(ang) * l1, hy + Math.sin(ang) * l1, base, d];
}

function taper(ctx, [ax, ay], [bx, by], wa, wb) {
  const ang = Math.atan2(by - ay, bx - ax);
  const nx = -Math.sin(ang);
  const ny = Math.cos(ang);
  ctx.beginPath();
  ctx.moveTo(ax + nx * wa / 2, ay + ny * wa / 2);
  ctx.lineTo(bx + nx * wb / 2, by + ny * wb / 2);
  ctx.arc(bx, by, wb / 2, ang + Math.PI / 2, ang - Math.PI / 2, true);
  ctx.lineTo(ax - nx * wa / 2, ay - ny * wa / 2);
  ctx.arc(ax, ay, wa / 2, ang - Math.PI / 2, ang + Math.PI / 2, true);
  ctx.closePath();
}

function legShapes(ctx, leg, hip, knee, fet, foot, swing, grow) {
  const [w0, w1] = leg.width;
  taper(ctx, hip, knee, w0 + grow, w1 + 3 + grow);
  ctx.fill();
  taper(ctx, knee, fet, w1 + 1 + grow, w1 - 2 + grow);
  ctx.fill();
  // Muscle at the top of the leg, blending up into the painted body.
  ctx.beginPath();
  ctx.ellipse(hip[0], hip[1] + 8, w0 * 0.52 + grow / 2, 26 + grow / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  // The knobbly knee and the broad, soft foot pad.
  ctx.beginPath();
  ctx.ellipse(knee[0], knee[1], w1 * 0.62 + grow / 2, w1 * 0.72 + grow / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(fet[0], foot[1] - 4);
  ctx.rotate(-0.35 * swing);
  ctx.beginPath();
  ctx.ellipse(5, 0, 14 + grow / 2, 5.5 + grow / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLeg(ctx, leg, hip, foot, swing) {
  const [kx, ky] = solveKnee(hip, foot, leg.len, leg.bend);
  // The lower bone ends at the fetlock just above the pad.
  const fet = [foot[0] - 2 * leg.bend, foot[1] - 9];
  const knee = [kx, ky];
  // Colours sampled from the painted legs they replace, so the new legs match the bodies.
  const shade = leg.near ? ['#433a50', '#2e2a3e', '#62525f'] : ['#342e42', '#24212f', '#4a3f4d'];
  // One dark silhouette pass, then the colour on top, so the outline wraps the whole leg.
  ctx.fillStyle = '#1a1622';
  legShapes(ctx, leg, hip, knee, fet, foot, swing, 4);
  const g = ctx.createLinearGradient(hip[0] - 16, 0, hip[0] + 16, 0);
  g.addColorStop(0, shade[1]);
  g.addColorStop(0.55, shade[0]);
  g.addColorStop(1, shade[2]);
  ctx.fillStyle = g;
  legShapes(ctx, leg, hip, knee, fet, foot, swing, 0);
  // A soft light edge down the front of near legs, like the painted ones.
  if (leg.near) {
    ctx.strokeStyle = 'rgba(150, 126, 140, 0.32)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hip[0] + leg.width[0] * 0.3, hip[1] + 10);
    ctx.quadraticCurveTo(kx + leg.width[1] * 0.45, ky, fet[0] + 2.5, fet[1] - 4);
    ctx.stroke();
  }
}

export function createCaravanRig(image, scale = 2 / 3) {
  const base = makeCanvas(SRC_W, SRC_H);
  const bctx = base.getContext('2d', { willReadFrequently: true });
  bctx.drawImage(image, 0, 0, SRC_W, SRC_H);

  // Lift the lanterns off, then patch the holes they leave in the camels.
  const lanterns = [...CAMELS.map((c) => c.lantern), HANDLER.lantern].map((l) => ({ ...l, sprite: cutPiece(base, l.box) }));
  const pixels = bctx.getImageData(0, 0, SRC_W, SRC_H);
  for (const camel of CAMELS) {
    const [x0, y0, x1, y1] = camel.lantern.box;
    inpaint(pixels.data, SRC_W, [x0, y0, x1, y1]);
  }
  bctx.putImageData(pixels, 0, 0);
  bctx.clearRect(...HANDLER.lantern.box.slice(0, 2), HANDLER.lantern.box[2] - HANDLER.lantern.box[0], HANDLER.lantern.box[3] - HANDLER.lantern.box[1]);

  // Boots: cut the front one (minus the tip of the staff that crosses it), then clear both painted
  // boots so the redrawn feet can walk.
  const boot = cutPiece(base, HANDLER.boot.box);
  {
    const b = boot.getContext('2d');
    const [bx0, by0] = HANDLER.boot.box;
    b.clearRect(864 - bx0, 0, boot.width, 334 - by0);
  }
  const farBoot = makeCanvas(boot.width, boot.height);
  {
    const f = farBoot.getContext('2d');
    f.drawImage(boot, 0, 0);
    f.globalCompositeOperation = 'source-atop';
    f.fillStyle = 'rgba(12, 8, 20, 0.38)';
    f.fillRect(0, 0, boot.width, boot.height);
  }
  bctx.save();
  bctx.globalCompositeOperation = 'destination-out';
  bctx.beginPath();
  HANDLER.clear.forEach(([x, y], i) => (i ? bctx.lineTo(x, y) : bctx.moveTo(x, y)));
  bctx.fill();
  bctx.restore();
  const handler = cutPiece(base, HANDLER.box);
  const camels = CAMELS.map((camel) => {
    const xs = camel.belly.map(([x]) => x);
    const box = [Math.min(...xs), 0, Math.max(...camel.head.cut.map(([x]) => x)), SRC_H];
    // Body: inside the belly outline and outside the head cut.
    const body = makeCanvas(SRC_W, SRC_H);
    const bc = body.getContext('2d');
    bc.save();
    polygon(bc, camel.belly);
    bc.clip();
    bc.drawImage(base, 0, 0);
    bc.restore();
    bc.globalCompositeOperation = 'destination-out';
    polygon(bc, camel.head.cut);
    bc.fill();
    // Head: inside the head cut, grown a little toward the body so no seam opens as it turns.
    const head = makeCanvas(SRC_W, SRC_H);
    const hc = head.getContext('2d');
    hc.save();
    polygon(hc, camel.head.cut.map(([x, y], i) => (i === 0 || i >= 4 ? [x - camel.head.overlap, y] : [x, y])));
    hc.clip();
    hc.drawImage(base, 0, 0);
    hc.restore();
    hc.globalCompositeOperation = 'destination-out';
    hc.fillRect(0, 205, SRC_W, SRC_H);
    return { ...camel, body, headSprite: head, box };
  });

  const out = makeCanvas(Math.round(SRC_W * scale), Math.round(SRC_H * scale));
  const ctx = out.getContext('2d');
  const lanternPos = lanterns.map((l) => ({ u: l.pivot[0] / SRC_W, v: 1 - l.pivot[1] / SRC_H }));

  // distance: image pixels walked so far. Returns the lantern pivots (UV) for halos.
  function draw(distance, still = false) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, out.width, out.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const cycle = distance / CARAVAN_CYCLE_PX;
    const stride = CARAVAN_CYCLE_PX * STANCE;
    camels.forEach((camel, ci) => {
      const p0 = still ? 0.15 : cycle + camel.phase;
      const tau = Math.PI * 2;
      const bob = still ? 0 : 2.2 * Math.cos(tau * p0 * 2);
      const pitch = still ? 0 : 0.006 * Math.sin(tau * p0);
      const cx = (camel.box[0] + camel.box[2]) / 2;
      // Legs first, all tucked under the body.
      const legs = [...camel.legs].sort((a, b) => Number(a.near) - Number(b.near));
      for (const leg of legs) {
        const p = ((p0 + leg.phase) % 1 + 1) % 1;
        const [fx, fy, swing] = footAt(leg, p, stride, 20);
        const hip = [leg.hip[0], leg.hip[1] + bob];
        drawLeg(ctx, leg, hip, [fx, fy], swing);
      }
      ctx.save();
      ctx.translate(cx, 200 + bob);
      ctx.rotate(pitch);
      ctx.translate(-cx, -200);
      ctx.drawImage(camel.body, 0, 0);
      const [px, py] = camel.head.pivot;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(still ? 0 : 0.04 * Math.sin(tau * p0 * 2 + 1.1));
      ctx.translate(-px, -py);
      ctx.drawImage(camel.headSprite, 0, 0);
      ctx.restore();
      // Lantern swinging a beat behind the stride.
      const l = lanterns[ci];
      const swingA = still ? 0 : 0.11 * Math.sin(tau * p0 * 2 - 1.3);
      ctx.save();
      ctx.translate(l.pivot[0], l.pivot[1]);
      ctx.rotate(swingA);
      ctx.drawImage(l.sprite, l.box[0] - l.pivot[0], l.box[1] - l.pivot[1]);
      ctx.restore();
      ctx.restore();
      lanternPos[ci].u = (l.pivot[0] + Math.sin(swingA) * -24) / SRC_W;
      lanternPos[ci].v = 1 - (l.pivot[1] + 26 + bob) / SRC_H;
    });
    // The handler: a gentle two-beat walking bob, with the staff lantern swinging.
    const hp = still ? 0 : cycle * 1.35 + 0.2;
    const hb = still ? 0 : -2.4 * Math.abs(Math.sin(Math.PI * hp * 2));
    const tilt = still ? 0 : 0.012 * Math.sin(Math.PI * 2 * hp);
    // His feet step out from under the robe: each plants and slides back while the other swings
    // forward, half a cycle apart. The far foot is drawn first, a shade darker.
    const handlerStride = (CARAVAN_CYCLE_PX / 1.35) * HANDLER_STANCE;
    for (const [side, offset] of [['far', 0.5], ['near', 0]]) {
      const p = still ? (side === 'far' ? 0.2 : 0.7) : (((hp + offset) % 1) + 1) % 1;
      const [fx, fy, swing] = handlerFoot(p, handlerStride);
      const [ax, ay] = HANDLER.boot.ankle;
      // A dark trouser leg from under the robe down to the boot.
      ctx.fillStyle = side === 'far' ? '#1c1726' : '#272033';
      taper(ctx, [HANDLER.hip[0] + (fx - HANDLER.hip[0]) * 0.35, HANDLER.hip[1] + hb], [fx, fy - 26], 16, 11);
      ctx.fill();
      ctx.save();
      ctx.translate(fx, fy - 26);
      ctx.rotate(-0.22 * swing);
      ctx.drawImage(side === 'far' ? farBoot : boot, -ax, -ay);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(870, GROUND + hb);
    ctx.rotate(tilt);
    ctx.translate(-870, -GROUND);
    ctx.drawImage(handler, HANDLER.box[0], HANDLER.box[1]);
    const hl = lanterns[2];
    const hs = still ? 0 : 0.14 * Math.sin(Math.PI * 2 * hp - 1.1);
    ctx.translate(hl.pivot[0], hl.pivot[1]);
    ctx.rotate(hs);
    ctx.drawImage(hl.sprite, hl.box[0] - hl.pivot[0], hl.box[1] - hl.pivot[1]);
    ctx.restore();
    lanternPos[2].u = (hl.pivot[0] - Math.sin(hs) * 40) / SRC_W;
    lanternPos[2].v = 1 - (hl.pivot[1] + 40 + hb) / SRC_H;
    return lanternPos;
  }

  draw(0, true);
  return { canvas: out, draw };
}
