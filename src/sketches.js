// Code-painted subjects for the collection: the same drawing is used on the path and,
// toned like pencil and watercolour, on the journal page. Each one is drawn in a design space
// 128 units tall and 128 * aspect wide, with the ground along the bottom edge. Facing right.
import { ALL_FINDS } from './finds.mjs';

function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
  ctx.fill();
}

function shadow(ctx, x, w, y = 124) {
  ctx.fillStyle = 'rgba(36, 26, 20, 0.22)';
  ellipse(ctx, x, y, w, 3.5);
}

function vertical(ctx, top, bottom, a, b) {
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}

function stem(ctx, color, width, points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 4) ctx.quadraticCurveTo(points[i], points[i + 1], points[i + 2], points[i + 3]);
  ctx.stroke();
}

function leaf(ctx, x, y, length, width, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(length * 0.5, -width, length, 0);
  ctx.quadraticCurveTo(length * 0.5, width, 0, 0);
  ctx.fill();
  ctx.restore();
}

function flower(ctx, x, y, petals, radius, petalColor, centerColor, petalWidth = 0.42, rot = 0) {
  ctx.fillStyle = petalColor;
  for (let i = 0; i < petals; i++) {
    const a = rot + (i / petals) * Math.PI * 2;
    ellipse(ctx, x + Math.cos(a) * radius * 0.55, y + Math.sin(a) * radius * 0.55, radius * 0.55, radius * petalWidth * 0.55, a);
  }
  ctx.fillStyle = centerColor;
  ellipse(ctx, x, y, radius * 0.28, radius * 0.28);
}

function eye(ctx, x, y, r = 2.2, shine = true) {
  ctx.fillStyle = '#1d1712';
  ellipse(ctx, x, y, r, r);
  if (shine) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ellipse(ctx, x + r * 0.35, y - r * 0.35, r * 0.3, r * 0.3);
  }
}

const PAINTERS = {
  // Whispering Woods
  'woods-asters'(ctx) {
    shadow(ctx, 90, 70);
    const tufts = [[30, 1.0], [62, 1.2], [96, 0.95], [128, 1.1], [152, 0.85]];
    for (const [x, s] of tufts) {
      stem(ctx, '#5d7a3e', 2.4, [x, 124, x - 4, 100 * s, x - 2 + s * 4, 128 - 70 * s]);
      leaf(ctx, x - 2, 108, 18, 4, -2.4, '#6f8c46');
      leaf(ctx, x, 100, 16, 4, -0.6, '#7d9a50');
    }
    const heads = [[26, 58], [40, 70], [58, 44], [70, 62], [92, 56], [104, 76], [124, 48], [138, 66], [154, 80], [84, 82]];
    heads.forEach(([x, y], i) => flower(ctx, x, y, 12, 14, i % 3 ? '#a685d6' : '#c3a6ea', '#f0c24a', 0.32, i));
  },
  'woods-mushrooms'(ctx) {
    shadow(ctx, 96, 80);
    ctx.fillStyle = '#5f7a3c';
    ellipse(ctx, 96, 122, 84, 8);
    const caps = [[40, 0.8], [78, 1.15], [116, 0.95], [152, 0.7]];
    for (const [x, s] of caps) {
      ctx.fillStyle = vertical(ctx, 70, 124, '#f3e8d4', '#d6c4a8');
      ctx.beginPath();
      ctx.moveTo(x - 7 * s, 124);
      ctx.quadraticCurveTo(x - 9 * s, 100, x - 6 * s, 128 - 52 * s);
      ctx.lineTo(x + 6 * s, 128 - 52 * s);
      ctx.quadraticCurveTo(x + 9 * s, 100, x + 7 * s, 124);
      ctx.fill();
      ctx.fillStyle = vertical(ctx, 128 - 82 * s, 128 - 48 * s, '#d9503a', '#9e2f22');
      ctx.beginPath();
      ctx.moveTo(x - 30 * s, 128 - 48 * s);
      ctx.quadraticCurveTo(x - 28 * s, 128 - 86 * s, x, 128 - 86 * s);
      ctx.quadraticCurveTo(x + 28 * s, 128 - 86 * s, x + 30 * s, 128 - 48 * s);
      ctx.quadraticCurveTo(x, 128 - 54 * s, x - 30 * s, 128 - 48 * s);
      ctx.fill();
      ctx.fillStyle = '#fbf3e2';
      for (const [dx, dy, r] of [[-14, -66, 4], [4, -76, 3.4], [16, -62, 3.6], [-2, -60, 2.6]]) ellipse(ctx, x + dx * s, 128 + dy * s, r * s, r * s * 0.8);
    }
  },
  'woods-owl'(ctx) {
    // Mossy stump.
    shadow(ctx, 52, 44);
    ctx.fillStyle = vertical(ctx, 78, 126, '#7a5638', '#4d3424');
    ctx.beginPath();
    ctx.moveTo(18, 126);
    ctx.lineTo(24, 80);
    ctx.lineTo(80, 80);
    ctx.lineTo(88, 126);
    ctx.fill();
    ctx.fillStyle = '#a07a52';
    ellipse(ctx, 52, 80, 28, 6);
    ctx.fillStyle = '#6f8a43';
    ellipse(ctx, 30, 96, 8, 12);
    // Owl body.
    ctx.fillStyle = vertical(ctx, 16, 80, '#9b6b44', '#6e4a30');
    ellipse(ctx, 52, 50, 26, 32);
    ctx.fillStyle = '#c9a272';
    ellipse(ctx, 52, 58, 16, 20);
    ctx.fillStyle = '#7a5134';
    for (let i = 0; i < 9; i++) ellipse(ctx, 42 + (i % 3) * 10, 48 + Math.floor(i / 3) * 10, 2.2, 3.2);
    ctx.fillStyle = '#86593a';
    ellipse(ctx, 52, 26, 22, 18);
    ctx.fillStyle = '#d8b88e';
    ellipse(ctx, 44, 26, 9, 9);
    ellipse(ctx, 60, 26, 9, 9);
    eye(ctx, 44, 26, 4.2);
    eye(ctx, 60, 26, 4.2);
    ctx.fillStyle = '#e2b13c';
    ctx.beginPath();
    ctx.moveTo(49, 32);
    ctx.lineTo(55, 32);
    ctx.lineTo(52, 39);
    ctx.fill();
    ctx.fillStyle = '#5a3c26';
    ellipse(ctx, 30, 54, 7, 18, 0.2);
    ellipse(ctx, 74, 54, 7, 18, -0.2);
    ctx.fillStyle = '#d9a640';
    ellipse(ctx, 46, 80, 4, 2);
    ellipse(ctx, 58, 80, 4, 2);
  },
  'woods-fox'(ctx) {
    shadow(ctx, 100, 68);
    // Tail.
    ctx.fillStyle = vertical(ctx, 60, 110, '#d96f2e', '#b4541f');
    ctx.beginPath();
    ctx.moveTo(56, 84);
    ctx.quadraticCurveTo(20, 70, 10, 96);
    ctx.quadraticCurveTo(30, 112, 62, 98);
    ctx.fill();
    ctx.fillStyle = '#f6eadb';
    ellipse(ctx, 14, 96, 8, 6, -0.5);
    // Legs.
    ctx.fillStyle = '#3a2418';
    for (const x of [66, 80, 128, 142]) {
      ctx.fillRect(x - 3, 92, 6, 30);
    }
    // Body.
    ctx.fillStyle = vertical(ctx, 62, 104, '#e07a35', '#b85a24');
    ellipse(ctx, 104, 84, 46, 20);
    ctx.fillStyle = '#f3e4d0';
    ellipse(ctx, 140, 92, 14, 12);
    // Head.
    ctx.fillStyle = '#de7632';
    ellipse(ctx, 158, 62, 18, 15);
    ctx.beginPath();
    ctx.moveTo(146, 54);
    ctx.lineTo(148, 30);
    ctx.lineTo(160, 48);
    ctx.moveTo(160, 48);
    ctx.lineTo(170, 30);
    ctx.lineTo(172, 54);
    ctx.fill();
    ctx.fillStyle = '#d86e2c';
    ctx.beginPath();
    ctx.moveTo(160, 54);
    ctx.quadraticCurveTo(184, 60, 194, 68);
    ctx.quadraticCurveTo(178, 74, 158, 72);
    ctx.fill();
    ctx.fillStyle = '#f5e8d6';
    ctx.beginPath();
    ctx.moveTo(150, 68);
    ctx.quadraticCurveTo(170, 70, 190, 72);
    ctx.quadraticCurveTo(170, 82, 148, 76);
    ctx.fill();
    ctx.fillStyle = '#1d1712';
    ellipse(ctx, 193, 68, 3.2, 2.8);
    eye(ctx, 166, 58, 2.4);
  },
  // Water City
  'water-geraniums'(ctx) {
    shadow(ctx, 96, 70);
    ctx.fillStyle = vertical(ctx, 86, 124, '#c67d4f', '#93522f');
    ctx.beginPath();
    ctx.moveTo(30, 88);
    ctx.lineTo(162, 88);
    ctx.lineTo(154, 124);
    ctx.lineTo(38, 124);
    ctx.fill();
    ctx.fillStyle = '#a96440';
    ctx.fillRect(26, 84, 140, 8);
    const greens = ['#4f7a3a', '#5f8c44', '#3f6830'];
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = greens[i % 3];
      ellipse(ctx, 40 + i * 14, 78 - (i % 2) * 6, 13, 9);
    }
    const clusters = [[48, 50], [80, 40], [112, 48], [144, 42], [64, 62], [128, 60]];
    for (const [x, y] of clusters) {
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        ctx.fillStyle = k % 2 ? '#e2453c' : '#c8302c';
        ellipse(ctx, x + Math.cos(a) * 8, y + Math.sin(a) * 7, 5.5, 5);
      }
      ctx.fillStyle = '#f6a093';
      ellipse(ctx, x, y, 3, 3);
      stem(ctx, '#4f7a3a', 2, [x, y + 8, x, y + 18, x + 2, 80]);
    }
  },
  'water-moths'(ctx, W) {
    // A street lamp by the bridge, with moths around the glass.
    const cx = W / 2;
    shadow(ctx, cx, 16);
    ctx.fillStyle = '#2c2a2e';
    ctx.fillRect(cx - 2.5, 30, 5, 94);
    ctx.fillRect(cx - 8, 116, 16, 8);
    ctx.fillRect(cx - 9, 26, 18, 4);
    ctx.fillStyle = 'rgba(255, 214, 140, 0.95)';
    ctx.beginPath();
    ctx.moveTo(cx - 8, 26);
    ctx.lineTo(cx + 8, 26);
    ctx.lineTo(cx + 6, 10);
    ctx.lineTo(cx - 6, 10);
    ctx.fill();
    ctx.fillStyle = '#2c2a2e';
    ctx.beginPath();
    ctx.moveTo(cx - 10, 10);
    ctx.lineTo(cx + 10, 10);
    ctx.lineTo(cx, 3);
    ctx.fill();
    const moths = [[-14, 14, 0.4], [13, 22, -0.5], [-10, 36, 0.2], [16, 4, -0.2]];
    for (const [dx, y, r] of moths) {
      ctx.save();
      ctx.translate(cx + dx, y);
      ctx.rotate(r);
      ctx.fillStyle = '#e8d6b4';
      ellipse(ctx, -3, 0, 4, 2.6, -0.4);
      ellipse(ctx, 3, 0, 4, 2.6, 0.4);
      ctx.fillStyle = '#8b7558';
      ellipse(ctx, 0, 0.5, 1, 3);
      ctx.restore();
    }
  },
  'water-kingfisher'(ctx, W) {
    const cx = W / 2;
    // Mooring post.
    shadow(ctx, cx, 14);
    ctx.fillStyle = vertical(ctx, 64, 126, '#6b4a33', '#3d2a1e');
    ctx.fillRect(cx - 9, 64, 18, 62);
    ctx.fillStyle = '#2f5a8a';
    ctx.fillRect(cx - 9, 86, 18, 5);
    ctx.fillRect(cx - 9, 100, 18, 5);
    ctx.fillStyle = '#8a6646';
    ellipse(ctx, cx, 64, 9, 3);
    // Bird.
    ctx.fillStyle = '#1f6fa8';
    ellipse(ctx, cx - 14, 52, 12, 4, 0.5);
    ctx.fillStyle = vertical(ctx, 26, 62, '#2a8fd0', '#1c6aa4');
    ellipse(ctx, cx - 2, 46, 14, 16, 0.25);
    ctx.fillStyle = '#e8873a';
    ellipse(ctx, cx + 4, 52, 9, 11, 0.2);
    ctx.fillStyle = '#2a8fd0';
    ellipse(ctx, cx + 4, 26, 11, 10);
    ctx.fillStyle = '#e8873a';
    ellipse(ctx, cx + 2, 30, 5, 3);
    ctx.fillStyle = '#f6efe2';
    ellipse(ctx, cx + 8, 33, 4, 2.6);
    ctx.fillStyle = '#26221e';
    ctx.beginPath();
    ctx.moveTo(cx + 12, 23);
    ctx.lineTo(cx + 34, 28);
    ctx.lineTo(cx + 12, 30);
    ctx.fill();
    eye(ctx, cx + 8, 24, 1.9);
    ctx.fillStyle = '#d8573a';
    ellipse(ctx, cx - 2, 63, 3, 2);
    ellipse(ctx, cx + 4, 63, 3, 2);
  },
  'water-ducklings'(ctx) {
    const water = 'rgba(120, 170, 190, 0.35)';
    const swim = (x, s, drake) => {
      ctx.fillStyle = water;
      ellipse(ctx, x, 118, 26 * s, 4 * s);
      ctx.fillStyle = drake ? vertical(ctx, 90, 120, '#a37e58', '#7a5c40') : vertical(ctx, 100, 120, '#e8c766', '#b99440');
      ctx.beginPath();
      ctx.moveTo(x - 22 * s, 112);
      ctx.quadraticCurveTo(x - 16 * s, 116 - 22 * s, x + 8 * s, 116 - 20 * s);
      ctx.quadraticCurveTo(x + 20 * s, 116 - 14 * s, x + 18 * s, 114);
      ctx.quadraticCurveTo(x, 120, x - 22 * s, 112);
      ctx.fill();
      ctx.fillStyle = drake ? '#8c6a48' : '#d6b354';
      ellipse(ctx, x + 14 * s, 116 - 28 * s, 9 * s, 8.5 * s);
      ctx.fillStyle = drake ? '#d99a3c' : '#4d3a22';
      ellipse(ctx, x + 24 * s, 116 - 26 * s, 5 * s, 2.4 * s);
      eye(ctx, x + 16 * s, 116 - 30 * s, 1.6 * s + 0.4, false);
    };
    swim(48, 1.45, true);
    swim(122, 0.62, false);
    swim(158, 0.6, false);
    swim(194, 0.58, false);
    swim(230, 0.6, false);
  },
  'water-swan'(ctx) {
    ctx.fillStyle = 'rgba(120, 170, 190, 0.35)';
    ellipse(ctx, 70, 120, 66, 6);
    ctx.fillStyle = vertical(ctx, 70, 120, '#ffffff', '#dfe3e6');
    ctx.beginPath();
    ctx.moveTo(14, 104);
    ctx.quadraticCurveTo(10, 78, 36, 80);
    ctx.quadraticCurveTo(70, 70, 104, 92);
    ctx.quadraticCurveTo(116, 108, 100, 118);
    ctx.quadraticCurveTo(50, 124, 14, 104);
    ctx.fill();
    ctx.fillStyle = '#eef1f2';
    ellipse(ctx, 56, 92, 34, 12, -0.15);
    // Neck.
    ctx.strokeStyle = '#f8f8f6';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(98, 98);
    ctx.quadraticCurveTo(112, 70, 104, 46);
    ctx.quadraticCurveTo(98, 28, 112, 24);
    ctx.stroke();
    ctx.fillStyle = '#fbfbf9';
    ellipse(ctx, 116, 25, 10, 8);
    ctx.fillStyle = '#e2793a';
    ctx.beginPath();
    ctx.moveTo(122, 22);
    ctx.lineTo(146, 32);
    ctx.lineTo(122, 31);
    ctx.fill();
    ctx.fillStyle = '#26221e';
    ellipse(ctx, 124, 26, 3.5, 4);
    eye(ctx, 116, 23, 1.6, false);
  },
  // Starfall Dunes
  'dunes-primrose'(ctx) {
    shadow(ctx, 90, 66);
    ctx.fillStyle = '#7c8c58';
    for (let i = 0; i < 7; i++) leaf(ctx, 40 + i * 18, 122, 26, 5, -1.2 - (i % 3) * 0.6, i % 2 ? '#6f7f4c' : '#8a9a62');
    const blooms = [[44, 78, 18], [86, 64, 22], [130, 76, 19], [108, 96, 14], [62, 100, 13]];
    for (const [x, y, r] of blooms) {
      stem(ctx, '#7c8c58', 2.2, [x, y + r * 0.5, x - 2, (y + 124) / 2, x, 124]);
      ctx.fillStyle = 'rgba(255, 246, 200, 0.35)';
      ellipse(ctx, x, y, r * 1.25, r * 1.25);
      flower(ctx, x, y, 5, r * 1.2, '#f6eebc', '#d8b240', 0.8, 0.3);
      ctx.fillStyle = 'rgba(214, 190, 120, 0.55)';
      ellipse(ctx, x, y, r * 0.42, r * 0.42);
      ctx.fillStyle = '#e8c44a';
      ellipse(ctx, x, y, r * 0.2, r * 0.2);
    }
  },
  'dunes-rainblooms'(ctx) {
    shadow(ctx, 128, 110);
    ctx.fillStyle = '#86925c';
    for (let i = 0; i < 16; i++) leaf(ctx, 20 + i * 14, 124, 16, 3.5, -1.0 - (i % 4) * 0.5, i % 2 ? '#7c8c58' : '#97a468');
    const colors = ['#f08aa6', '#f4c64e', '#e86f8a', '#f8de7a', '#f2a0c0'];
    for (let i = 0; i < 22; i++) {
      const x = 18 + i * 10.4 + (i % 3) * 3;
      const y = 92 + ((i * 37) % 24);
      stem(ctx, '#7c8c58', 1.6, [x, y, x - 1, (y + 124) / 2, x, 124]);
      flower(ctx, x, y, 8, 11 + (i % 3) * 2, colors[i % colors.length], '#7a4a2a', 0.38, i);
    }
  },
  'dunes-jerboa'(ctx) {
    shadow(ctx, 96, 40);
    // Long tufted tail.
    stem(ctx, '#c49a68', 2.4, [86, 104, 50, 120, 14, 98]);
    ctx.fillStyle = '#2f2620';
    ellipse(ctx, 14, 96, 6, 4, -0.4);
    ctx.fillStyle = '#f5ecde';
    ellipse(ctx, 10, 94, 3, 2.4);
    // Big hind feet.
    ctx.fillStyle = '#e8d6b8';
    ellipse(ctx, 98, 122, 14, 3.2);
    ctx.fillStyle = vertical(ctx, 70, 116, '#dcb07a', '#b98a58');
    ellipse(ctx, 100, 100, 22, 20);
    ctx.fillStyle = '#f6ecdc';
    ellipse(ctx, 110, 106, 12, 12);
    ctx.fillStyle = '#d8ab74';
    ellipse(ctx, 126, 80, 15, 13);
    ctx.fillStyle = '#c99c66';
    ellipse(ctx, 118, 54, 6, 16, -0.25);
    ellipse(ctx, 128, 54, 6, 16, 0.2);
    ctx.fillStyle = '#ecc7a6';
    ellipse(ctx, 118, 56, 3, 11, -0.25);
    ellipse(ctx, 128, 56, 3, 11, 0.2);
    eye(ctx, 132, 78, 3.4);
    ctx.fillStyle = '#8a5a46';
    ellipse(ctx, 141, 84, 2, 1.6);
  },
  'dunes-beetle'(ctx) {
    shadow(ctx, 90, 56);
    ctx.strokeStyle = '#1e1a18';
    ctx.lineWidth = 3;
    for (const [x, d] of [[60, -1], [86, 0], [112, 1]]) {
      ctx.beginPath();
      ctx.moveTo(x, 96);
      ctx.lineTo(x + d * 10 - 8, 122);
      ctx.moveTo(x + 4, 96);
      ctx.lineTo(x + d * 10 + 10, 122);
      ctx.stroke();
    }
    ctx.fillStyle = vertical(ctx, 50, 110, '#3f6d62', '#1c3430');
    ellipse(ctx, 84, 88, 46, 26);
    ctx.fillStyle = 'rgba(190, 255, 220, 0.35)';
    ellipse(ctx, 74, 76, 22, 7, -0.2);
    ctx.strokeStyle = '#132522';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(84, 64);
    ctx.lineTo(84, 112);
    ctx.stroke();
    ctx.fillStyle = '#20302c';
    ellipse(ctx, 136, 92, 14, 12);
    ctx.strokeStyle = '#20302c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(146, 86);
    ctx.quadraticCurveTo(160, 74, 168, 78);
    ctx.stroke();
  },
  'dunes-sandcat'(ctx) {
    shadow(ctx, 74, 52);
    stem(ctx, '#c9a675', 9, [40, 118, 14, 120, 18, 100]);
    ctx.fillStyle = '#3a2c22';
    ellipse(ctx, 18, 98, 5, 5);
    ctx.fillStyle = vertical(ctx, 50, 124, '#ddbd8c', '#b8935f');
    ellipse(ctx, 70, 96, 34, 28);
    ctx.fillStyle = '#f3e7d2';
    ellipse(ctx, 92, 100, 12, 16);
    ctx.fillStyle = '#d8b682';
    ellipse(ctx, 96, 58, 24, 20);
    ctx.beginPath();
    ctx.moveTo(74, 52);
    ctx.lineTo(70, 22);
    ctx.lineTo(92, 42);
    ctx.moveTo(100, 42);
    ctx.lineTo(124, 24);
    ctx.lineTo(118, 54);
    ctx.fill();
    ctx.fillStyle = '#efcfb0';
    ellipse(ctx, 80, 40, 4, 9, -0.5);
    ellipse(ctx, 114, 40, 4, 9, 0.6);
    ctx.fillStyle = '#f5ead8';
    ellipse(ctx, 98, 68, 12, 8);
    eye(ctx, 88, 56, 3.2);
    eye(ctx, 106, 56, 3.2);
    ctx.fillStyle = '#b97b6a';
    ellipse(ctx, 98, 65, 2.4, 1.8);
    ctx.strokeStyle = '#9b7a52';
    ctx.lineWidth = 2;
    for (const y of [86, 96]) {
      ctx.beginPath();
      ctx.moveTo(48, y);
      ctx.quadraticCurveTo(56, y - 4, 62, y + 2);
      ctx.stroke();
    }
  },
  // Bamboo Sanctuary
  'bamboo-camellia'(ctx) {
    shadow(ctx, 80, 64);
    const greens = ['#2f5a36', '#3e6c42', '#25492c'];
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = greens[i % 3];
      ellipse(ctx, 26 + (i * 23) % 112, 40 + ((i * 41) % 80), 13, 8, (i % 5) * 0.7);
    }
    const blooms = [[46, 48], [92, 36], [118, 70], [60, 86], [102, 102]];
    for (const [x, y] of blooms) {
      ctx.fillStyle = '#c42a3c';
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3;
        ellipse(ctx, x + Math.cos(a) * 7, y + Math.sin(a) * 7, 8, 7);
      }
      ctx.fillStyle = '#e0465a';
      ellipse(ctx, x, y, 7, 7);
      ctx.fillStyle = '#f6d24a';
      ellipse(ctx, x, y, 3.6, 3.6);
    }
    ctx.fillStyle = '#c42a3c';
    ellipse(ctx, 140, 120, 8, 4);
  },
  'bamboo-tanuki'(ctx) {
    shadow(ctx, 90, 62);
    ctx.fillStyle = '#5c4632';
    ellipse(ctx, 34, 96, 18, 12, 0.5);
    ctx.fillStyle = '#2c241c';
    ellipse(ctx, 22, 92, 8, 7, 0.5);
    ctx.fillStyle = '#2a2420';
    for (const x of [66, 84, 116, 132]) ctx.fillRect(x - 4, 100, 8, 22);
    ctx.fillStyle = vertical(ctx, 60, 112, '#8a6a4a', '#5e4630');
    ellipse(ctx, 98, 92, 44, 24);
    ctx.fillStyle = '#9a7a56';
    ellipse(ctx, 148, 76, 22, 18);
    ctx.fillStyle = '#6a5038';
    ellipse(ctx, 138, 58, 6, 7);
    ellipse(ctx, 156, 58, 6, 7);
    ctx.fillStyle = '#efe4d0';
    ellipse(ctx, 156, 82, 14, 9);
    ctx.fillStyle = '#2c241c';
    ellipse(ctx, 146, 76, 8, 6, -0.3);
    ellipse(ctx, 162, 76, 7, 6, 0.3);
    eye(ctx, 147, 75, 2.2);
    eye(ctx, 161, 75, 2.2);
    ellipse(ctx, 168, 84, 3, 2.4);
  },
  'bamboo-frog'(ctx) {
    shadow(ctx, 82, 60);
    ctx.fillStyle = vertical(ctx, 92, 128, '#8e9690', '#5e6662');
    ellipse(ctx, 82, 112, 62, 16);
    ctx.fillStyle = vertical(ctx, 44, 104, '#7ed05a', '#3f9a3a');
    ellipse(ctx, 80, 82, 32, 20);
    ctx.fillStyle = '#5ab848';
    ellipse(ctx, 52, 96, 14, 8, 0.3);
    ellipse(ctx, 110, 96, 12, 7, -0.3);
    ctx.fillStyle = '#f4f0c8';
    ellipse(ctx, 96, 92, 12, 8);
    ctx.fillStyle = '#6ac64e';
    ellipse(ctx, 86, 62, 10, 10);
    ellipse(ctx, 106, 64, 10, 10);
    ctx.fillStyle = '#e8a22c';
    ellipse(ctx, 86, 60, 6, 6);
    ellipse(ctx, 106, 62, 6, 6);
    eye(ctx, 87, 60, 3);
    eye(ctx, 107, 62, 3);
    ctx.fillStyle = '#e46a3a';
    for (const x of [60, 72, 106, 118]) ellipse(ctx, x, 104, 3.2, 2.2);
  },
  'bamboo-redpanda'(ctx) {
    shadow(ctx, 86, 60);
    // Striped tail curled in front.
    ctx.lineCap = 'round';
    ctx.lineWidth = 16;
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = i % 2 ? '#e6b07a' : '#b84e22';
      ctx.beginPath();
      ctx.arc(80, 102, 46, Math.PI * (0.1 + i * 0.1), Math.PI * (0.2 + i * 0.1));
      ctx.stroke();
    }
    ctx.fillStyle = vertical(ctx, 50, 120, '#c85a28', '#7a2e14');
    ellipse(ctx, 86, 86, 32, 30);
    ctx.fillStyle = '#3a1a10';
    ellipse(ctx, 70, 110, 9, 10);
    ellipse(ctx, 102, 110, 9, 10);
    ctx.fillStyle = '#d0622c';
    ellipse(ctx, 98, 46, 26, 22);
    ctx.fillStyle = '#f6efe4';
    ellipse(ctx, 80, 30, 8, 8);
    ellipse(ctx, 116, 30, 8, 8);
    ellipse(ctx, 98, 56, 13, 9);
    ellipse(ctx, 86, 42, 6, 5);
    ellipse(ctx, 110, 42, 6, 5);
    ctx.fillStyle = '#7a2e14';
    ellipse(ctx, 86, 50, 3, 6);
    ellipse(ctx, 110, 50, 3, 6);
    eye(ctx, 88, 44, 2.6);
    eye(ctx, 108, 44, 2.6);
    ctx.fillStyle = '#2a1a14';
    ellipse(ctx, 98, 54, 3, 2.2);
    // A bamboo leaf held in its paws.
    leaf(ctx, 90, 72, 34, 6, -0.4, '#6fae46');
  },
  'bamboo-warbler'(ctx, W) {
    const cx = W / 2;
    ctx.fillStyle = vertical(ctx, 0, 128, '#8fb85a', '#5f8a3a');
    ctx.fillRect(cx - 4, 0, 8, 128);
    ctx.fillStyle = '#4f7a30';
    ctx.fillRect(cx - 5, 40, 10, 3);
    ctx.fillRect(cx - 5, 90, 10, 3);
    leaf(ctx, cx + 3, 42, 30, 5, -0.5, '#6fae46');
    leaf(ctx, cx - 3, 92, 26, 5, -2.7, '#7cba52');
    // Bird gripping the stem, beak up mid-song.
    ctx.save();
    ctx.translate(cx, 66);
    ctx.scale(1.6, 1.6);
    ctx.translate(-cx, -66);
    ctx.fillStyle = '#7a7a42';
    ellipse(ctx, cx - 16, 70, 12, 4, 0.7);
    ctx.fillStyle = vertical(ctx, 46, 78, '#a4a05a', '#7e7c44');
    ellipse(ctx, cx - 4, 62, 13, 11, -0.3);
    ctx.fillStyle = '#e6dfb8';
    ellipse(ctx, cx, 66, 8, 6);
    ctx.fillStyle = '#9c9852';
    ellipse(ctx, cx + 6, 50, 8, 7);
    ctx.fillStyle = '#4a3a26';
    ctx.beginPath();
    ctx.moveTo(cx + 11, 46);
    ctx.lineTo(cx + 22, 38);
    ctx.lineTo(cx + 13, 50);
    ctx.fill();
    eye(ctx, cx + 8, 49, 1.6);
    ctx.fillStyle = '#c9a26a';
    ellipse(ctx, cx - 1, 73, 3, 1.6);
    ctx.restore();
  },
  // Sunset Village
  'village-morningglory'(ctx, W) {
    shadow(ctx, W / 2, 34);
    ctx.strokeStyle = '#b89a62';
    ctx.lineWidth = 3;
    for (const x of [W * 0.28, W * 0.72]) {
      ctx.beginPath();
      ctx.moveTo(x, 124);
      ctx.lineTo(x, 6);
      ctx.stroke();
    }
    for (const y of [36, 76]) {
      ctx.beginPath();
      ctx.moveTo(W * 0.2, y);
      ctx.lineTo(W * 0.8, y);
      ctx.stroke();
    }
    stem(ctx, '#4e7a3a', 2, [W * 0.3, 124, W * 0.1, 90, W * 0.4, 64, W * 0.7, 40, W * 0.6, 12]);
    stem(ctx, '#4e7a3a', 2, [W * 0.7, 124, W * 0.9, 96, W * 0.5, 80]);
    const hearts = [[0.2, 104], [0.5, 66], [0.8, 92], [0.35, 30], [0.62, 22]];
    for (const [u, y] of hearts) leaf(ctx, W * u, y, 14, 6, 1.2, '#5a8a42');
    const blooms = [[0.22, 84], [0.58, 52], [0.78, 70], [0.4, 18], [0.7, 106]];
    for (const [u, y] of blooms) {
      ctx.fillStyle = '#5a7fd8';
      ellipse(ctx, W * u, y, 11, 11);
      ctx.fillStyle = '#9fb6f0';
      ellipse(ctx, W * u, y, 6, 6);
      ctx.fillStyle = '#f6f0d0';
      ellipse(ctx, W * u, y, 2.4, 2.4);
    }
  },
  'village-hedgehog'(ctx) {
    shadow(ctx, 96, 64);
    ctx.fillStyle = '#5a4434';
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (1.05 + (i / 25) * 0.95);
      const x = 92 + Math.cos(a) * 60;
      const y = 110 + Math.sin(a) * 50;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(92 + Math.cos(a) * 44 + Math.cos(a + 0.2) * 4, 110 + Math.sin(a) * 36);
      ctx.lineTo(92 + Math.cos(a + 0.12) * 46, 110 + Math.sin(a + 0.12) * 38);
      ctx.fill();
    }
    ctx.fillStyle = vertical(ctx, 66, 120, '#8a6c52', '#5c4636');
    ellipse(ctx, 92, 104, 54, 22);
    ctx.fillStyle = '#d8b892';
    ctx.beginPath();
    ctx.moveTo(140, 92);
    ctx.quadraticCurveTo(168, 96, 186, 112);
    ctx.quadraticCurveTo(160, 124, 136, 118);
    ctx.fill();
    ctx.fillStyle = '#1d1712';
    ellipse(ctx, 187, 112, 3.6, 3);
    eye(ctx, 158, 102, 2.6);
    ctx.fillStyle = '#3a2a1e';
    ellipse(ctx, 120, 122, 6, 3);
    ellipse(ctx, 150, 122, 6, 3);
  },
  'village-snail'(ctx) {
    ctx.fillStyle = 'rgba(220, 230, 240, 0.5)';
    ellipse(ctx, 50, 124, 46, 2.4);
    ctx.fillStyle = vertical(ctx, 90, 126, '#d8c0a4', '#b0967a');
    ctx.beginPath();
    ctx.moveTo(30, 124);
    ctx.quadraticCurveTo(100, 118, 150, 124);
    ctx.quadraticCurveTo(170, 110, 166, 92);
    ctx.quadraticCurveTo(156, 96, 150, 110);
    ctx.quadraticCurveTo(90, 110, 30, 124);
    ctx.fill();
    stem(ctx, '#b0967a', 2.4, [160, 96, 162, 80, 168, 70]);
    stem(ctx, '#b0967a', 2.4, [164, 98, 172, 84, 180, 78]);
    ctx.fillStyle = '#3a2a1e';
    ellipse(ctx, 168, 70, 2.4, 2.4);
    ellipse(ctx, 180, 78, 2.4, 2.4);
    ctx.fillStyle = vertical(ctx, 50, 120, '#c98a4a', '#8a5226');
    ellipse(ctx, 92, 86, 34, 32);
    ctx.strokeStyle = '#f0c88a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 5; a += 0.2) {
      const r = 28 - a * 1.7;
      const x = 92 + Math.cos(a) * r;
      const y = 86 + Math.sin(a) * r;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  },
  'village-robin'(ctx) {
    shadow(ctx, 70, 36);
    ctx.fillStyle = '#6a5444';
    ellipse(ctx, 34, 82, 18, 6, -0.4);
    ctx.fillStyle = vertical(ctx, 46, 116, '#8a7058', '#6a5444');
    ellipse(ctx, 70, 82, 36, 32);
    ctx.fillStyle = '#e06a36';
    ellipse(ctx, 88, 80, 22, 24);
    ctx.fillStyle = '#efe6da';
    ellipse(ctx, 80, 104, 20, 10);
    ctx.fillStyle = '#7a6250';
    ellipse(ctx, 96, 48, 20, 18);
    ctx.fillStyle = '#e06a36';
    ellipse(ctx, 104, 56, 12, 10);
    ctx.fillStyle = '#3a2c22';
    ctx.beginPath();
    ctx.moveTo(114, 46);
    ctx.lineTo(128, 50);
    ctx.lineTo(114, 53);
    ctx.fill();
    eye(ctx, 106, 44, 2.6);
    ctx.strokeStyle = '#5a4434';
    ctx.lineWidth = 2;
    for (const x of [66, 80]) {
      ctx.beginPath();
      ctx.moveTo(x, 112);
      ctx.lineTo(x, 124);
      ctx.stroke();
    }
  },
  'village-pheasant'(ctx) {
    shadow(ctx, 150, 50);
    // Long barred tail.
    ctx.fillStyle = '#a8782e';
    ctx.beginPath();
    ctx.moveTo(110, 78);
    ctx.quadraticCurveTo(50, 64, 4, 80);
    ctx.quadraticCurveTo(50, 80, 112, 92);
    ctx.fill();
    ctx.strokeStyle = '#4a3218';
    ctx.lineWidth = 2;
    for (let x = 20; x < 108; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, 74 - (x < 60 ? 0 : 2));
      ctx.lineTo(x + 4, 84);
      ctx.stroke();
    }
    ctx.strokeStyle = '#d8a640';
    ctx.lineWidth = 3;
    for (const x of [140, 160]) {
      ctx.beginPath();
      ctx.moveTo(x, 104);
      ctx.lineTo(x, 124);
      ctx.stroke();
    }
    ctx.fillStyle = vertical(ctx, 62, 112, '#e2402c', '#a8261a');
    ellipse(ctx, 150, 88, 34, 22);
    ctx.fillStyle = '#2a5a8a';
    ellipse(ctx, 138, 78, 18, 8, -0.2);
    ctx.fillStyle = '#e88a2a';
    ellipse(ctx, 172, 64, 14, 12, -0.4);
    ctx.fillStyle = '#f2c43a';
    ellipse(ctx, 186, 44, 10, 10);
    ctx.beginPath();
    ctx.moveTo(180, 40);
    ctx.quadraticCurveTo(160, 30, 150, 44);
    ctx.quadraticCurveTo(170, 46, 182, 50);
    ctx.fill();
    ctx.fillStyle = '#e8c890';
    ctx.beginPath();
    ctx.moveTo(194, 42);
    ctx.lineTo(206, 46);
    ctx.lineTo(194, 49);
    ctx.fill();
    eye(ctx, 189, 42, 2.2);
  },
};

export function hasSketch(id) {
  return Object.hasOwn(PAINTERS, id);
}

// Paints a subject at any canvas size, keeping the design-space proportions.
export function paintSubject(ctx, id, width, height) {
  const painter = PAINTERS[id];
  if (!painter) return false;
  const aspect = ALL_FINDS[id]?.sprite?.aspect ?? width / height;
  const designW = 128 * aspect;
  ctx.save();
  ctx.scale(width / designW, height / 128);
  painter(ctx, designW, 128);
  ctx.restore();
  return true;
}

// A canvas for the journal, sized for crisp display on high-density screens.
export function sketchCanvas(id, cssHeight = 92) {
  const find = ALL_FINDS[id];
  if (!find?.sprite || !hasSketch(id)) return null;
  const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.height = Math.round(cssHeight * ratio);
  canvas.width = Math.round(cssHeight * find.sprite.aspect * ratio);
  canvas.style.aspectRatio = `${find.sprite.aspect}`;
  paintSubject(canvas.getContext('2d'), id, canvas.width, canvas.height);
  return canvas;
}
