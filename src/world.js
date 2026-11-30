import * as THREE from 'three';
import { createActors } from './animation.js';
import { createCaravanRig } from './caravan.js';
import { DEFAULT_SCENE_ID, getScene } from './scenes/index.mjs';
import { createWeather } from './weather.js';
import { createFindSubjects } from './find-subjects.js';

const LAYER_NAMES = ['sky', 'far', 'background', 'midground', 'gameplay', 'foreground', 'near'];
const DEFAULT_PARALLAX = {
  sky: 0.80,
  far: 0.84,
  background: 0.90,
  midground: 0.95,
  gameplay: 1.0,
  foreground: 1.24,
  near: 1.36,
};

const DEFAULT_TONES = {
  daylight: 0xffffff,
  sunset: 0xffd7b0,
  starlight: 0x809bc0,
  // Dawn: a cool, rosy morning light.
  dawn: 0xf0d6dc,
};
// How far each light leans toward the sunset and starlight looks: dawn borrows a little of both.
const LIGHT_WEIGHTS = {
  daylight: [0, 0, 0],
  sunset: [1, 0, 0],
  starlight: [0, 1, 0],
  dawn: [0.32, 0.16, 1],
};
// Rain greys the light; snow cools and brightens it.
const RAIN_TINT = 0xbfc7d2;
const SNOW_TINT = 0xe2e9f4;

const MAX_GLOW_SPOTS = 4;
const MAX_WINDOWS = 16;
const normalCameraHeight = 9;
const scenicWidening = 0.35;
// Rest Mode slowly settles the frame a little tighter, like sinking into a seat.
const restSettle = -0.035;
const restSettleRate = 0.11;
const restReturnRate = 1.4;
const plateHeightSpan = normalCameraHeight * 1.045;

// Where the Water City street musician sits on the Water City plate: under the arcade across the canal.
const MUSICIAN_UV = Object.freeze({ u: 0.745, v: 0.452 });

function uvToWorld(u, v, plateWidth = 28.8, pathPosition = 0.19) {
  const groundV = THREE.MathUtils.clamp(pathPosition * 0.8, 0.08, 0.30);
  const x = (u - 0.5) * plateWidth;
  const y = v >= groundV
    ? (v - groundV) * plateHeightSpan * (1 - pathPosition) / (1 - groundV)
    : (v - groundV) * plateHeightSpan * pathPosition / groundV;
  return { x, y };
}

const plateVertex = `
  varying vec2 sceneryPosition;
  void main() {
    sceneryPosition = (modelMatrix * vec4(position, 1.0)).xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const plateFragment = `
  uniform sampler2D painting;
  uniform vec3 tint;
  uniform float sunsetWeight;
  uniform float starlightWeight;
  uniform float cameraShift;
  uniform float elapsed;
  uniform float plateWidth;
  uniform float viewSpanHeight;
  uniform float pathPosition;
  uniform vec4 parallaxUpper;
  uniform vec4 parallaxLower;
  uniform vec4 waterBand;
  uniform vec4 fallsBandX;
  uniform vec4 fallsBandY;
  uniform vec4 glowSpots[${MAX_GLOW_SPOTS}];
  uniform float glowCount;
  uniform vec2 actorReflections;
  uniform vec4 sunSpot;
  uniform vec3 sunColor;
  uniform vec3 hazeColor;
  uniform vec4 atmosphere;
  uniform vec4 tone;
  uniform float framing;
  uniform vec4 windowRects[${MAX_WINDOWS}];
  uniform float windowCount;
  uniform float depthBlur;
  uniform vec4 weatherMix;
  varying vec2 sceneryPosition;

  float band(float v, float a, float b, float softness) {
    return smoothstep(a, a + softness, v) * (1.0 - smoothstep(b - softness, b, v));
  }

  vec2 reflected(vec2 st) {
    return vec2(1.0 - abs(mod(st.x, 2.0) - 1.0), clamp(st.y, 0.001, 0.999));
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 w = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
  }

  float starLayer(vec2 uv, float scale, float threshold, float timeVal) {
    vec2 gv = uv * scale;
    vec2 id = floor(gv);
    vec2 f = fract(gv) - 0.5;
    float h = hash21(id);
    if (h < threshold) return 0.0;
    vec2 offset = vec2(hash21(id + 17.3) - 0.5, hash21(id + 41.7) - 0.5) * 0.62;
    float d = length(f - offset);
    float core = smoothstep(0.095, 0.0, d);
    float halo = smoothstep(0.24, 0.0, d) * 0.25;
    float twinkle = timeVal > 0.0
      ? 0.72 + 0.28 * sin(timeVal * (1.1 + fract(h * 19.7) * 2.0) + h * 62.8318)
      : 0.88;
    return (core + halo) * twinkle * smoothstep(threshold, 1.0, h);
  }

  // Painted window glass inside the listed rectangles: x is the glass, y a soft spill on the wall.
  vec2 windowGlass(vec2 p, vec3 base) {
    float glass = 0.0;
    float spill = 0.0;
    float baseLum = dot(base, vec3(0.299, 0.587, 0.114));
    float darkGlass = smoothstep(0.60, 0.36, baseLum);
    for (int i = 0; i < ${MAX_WINDOWS}; i++) {
      if (float(i) < windowCount) {
        vec4 r = windowRects[i];
        vec2 d = abs(p - r.xy) / max(r.zw, vec2(0.001));
        float inside = (1.0 - smoothstep(0.80, 1.0, d.x)) * (1.0 - smoothstep(0.84, 1.0, d.y));
        float power = 0.62 + 0.38 * hash21(vec2(float(i) * 3.1, 7.7));
        glass = max(glass, inside * darkGlass * power);
        spill += exp(-dot(d, d) * 0.55) * power;
      }
    }
    return vec2(glass, min(spill, 1.0));
  }

  void main() {
    float y = sceneryPosition.y;
    float height = max(viewSpanHeight, 1.0);
    float groundV = clamp(pathPosition * 0.8, 0.08, 0.30);
    float v = groundV + y / height * (y < 0.0 ? groundV / pathPosition : (1.0 - groundV) / (1.0 - pathPosition));

    float skyP = parallaxUpper.x;
    float farP = parallaxUpper.y;
    float bgP = parallaxUpper.z;
    float midP = parallaxUpper.w;
    float fgP = parallaxLower.x;
    float nearP = parallaxLower.y;

    float depth = 1.0;
    depth += (fgP - 1.0) * (1.0 - smoothstep(0.02, 0.10, v));
    depth += (nearP - fgP) * (1.0 - smoothstep(0.0, 0.055, v));
    depth += (midP - 1.0) * smoothstep(0.17, 0.22, v);
    depth += (bgP - midP) * smoothstep(0.20, 0.245, v);
    depth += (farP - bgP) * smoothstep(0.62, 0.76, v);
    depth += (skyP - farP) * smoothstep(0.70, 0.89, v);

    float cloudDrift = 0.009 * sin(elapsed * 0.035) * smoothstep(0.80, 0.91, v);
    float u = 0.5 + (sceneryPosition.x - (1.0 - depth) * cameraShift) / max(plateWidth, 1.0);
    vec2 rawSt = vec2(u + cloudDrift, v);
    vec2 st = reflected(rawSt);
    // Sample the painting with gradients taken here, once, for the whole pixel. Samples inside
    // the water, waterfall and blur branches would otherwise pick their mip level from
    // derivatives that phone GPUs leave undefined at a branch edge, which shows as thin
    // straight seam lines along the edges of those regions.
    vec2 texels = vec2(textureSize(painting, 0));
    vec2 gradX = dFdx(rawSt) * texels;
    vec2 gradY = dFdy(rawSt) * texels;
    float plateLod = max(0.0, 0.5 * log2(max(dot(gradX, gradX), dot(gradY, gradY))));
    #define paintAt(p) textureLod(painting, p, plateLod)
    vec3 baseColor = texture2D(painting, st).rgb;
    // Depth of field: the far distance and the ground nearest the viewer soften,
    // like a miniature shot with a shallow focus on the path.
    float dof = depthBlur * (smoothstep(0.58, 0.90, v) + 0.7 * (1.0 - smoothstep(0.015, 0.075, v)));
    if (dof > 0.02) {
      vec2 r = vec2(0.0006, 0.0019) * dof;
      vec3 acc = baseColor * 2.0;
      acc += paintAt(reflected(st + vec2(r.x, 0.0))).rgb;
      acc += paintAt(reflected(st - vec2(r.x, 0.0))).rgb;
      acc += paintAt(reflected(st + vec2(0.0, r.y))).rgb;
      acc += paintAt(reflected(st - vec2(0.0, r.y))).rgb;
      acc += paintAt(reflected(st + r * 0.7)).rgb;
      acc += paintAt(reflected(st - r * 0.7)).rgb;
      acc += paintAt(reflected(st + vec2(r.x, -r.y) * 0.7)).rgb;
      acc += paintAt(reflected(st + vec2(-r.x, r.y) * 0.7)).rgb;
      baseColor = acc / 10.0;
    }
    vec3 color = baseColor;

    float river = waterBand.w > 0.5 ? band(st.y, waterBand.x, waterBand.y, waterBand.z) : 0.0;
    float falls = fallsBandX.w > 0.5
      ? band(st.x, fallsBandX.x, fallsBandX.y, fallsBandX.z) * band(st.y, fallsBandY.x, fallsBandY.y, fallsBandY.z)
      : 0.0;
    // Detect painted water hues (cool blue/teal OR warm sunset-reflected water in the water band).
    float coolWater = smoothstep(-0.025, 0.095, baseColor.b - baseColor.r);
    float brightWater = smoothstep(0.42, 0.72, (baseColor.r + baseColor.g + baseColor.b) / 3.0) * 0.55;
    float waterMask = river * clamp(max(coolWater, brightWater), 0.0, 1.0);

    if (elapsed > 0.0 && river + falls > 0.0) {
      float water = clamp(max(coolWater, brightWater), 0.0, 1.0);
      float whitewater = smoothstep(0.20, 0.53, min(color.r, min(color.g, color.b))) * coolWater;
      float sheet = falls * whitewater;
      float stream = river * water * sin(st.y * 315.0 + st.x * 22.0 + elapsed * 1.05);
      // Falling water: long thin streaks that slide down the painted cascades. Two layers at
      // different speeds keep it from reading as one sliding texture.
      float flowY = st.y * 64.0 + elapsed * 11.0;
      float streakA = valueNoise(vec2(st.x * 1150.0, flowY));
      float streakB = valueNoise(vec2(st.x * 2300.0 + 7.3, flowY * 1.7 + elapsed * 4.0));
      float streak = streakA * 0.6 + streakB * 0.4;
      float pull = sheet * (streak - 0.5);
      color = paintAt(reflected(st + vec2(0.0006 * stream, 0.0035 * pull))).rgb;
      color *= 1.0 + 0.009 * stream;
      color = mix(color, color * (0.74 + 0.55 * streak), sheet * 0.9);
      color += vec3(0.15, 0.16, 0.17) * smoothstep(0.6, 0.85, streak) * sheet;
      // Churning foam where the water lands: a slow boil of bright flecks over the white water.
      float boil = valueNoise(vec2(st.x * 420.0 + sin(elapsed * 0.7) * 0.8, st.y * 260.0 + elapsed * 2.2));
      color += vec3(0.07, 0.075, 0.08) * smoothstep(0.58, 0.9, boil) * sheet * smoothstep(0.35, 0.75, streak);
      // Foam spreading out across the pool from the foot of the falls.
      float fromFalls = waterBand.y - st.y;
      float foamZone = river * fallsBandX.w * band(st.x, fallsBandX.x, fallsBandX.y, fallsBandX.z)
        * (1.0 - smoothstep(0.0, 0.04, fromFalls));
      float foam = valueNoise(vec2(st.x * 380.0 + sin(elapsed * 0.5 + st.y * 90.0) * 1.5, fromFalls * 700.0 - elapsed * 1.6));
      color += vec3(0.075, 0.08, 0.085) * smoothstep(0.6, 0.9, foam) * foamZone;
    }

    float lum = dot(color, vec3(0.299, 0.587, 0.114));
    float skyOpen = smoothstep(0.36, 0.72, st.y) * smoothstep(0.26, 0.68, baseColor.b + 0.08 * lum);
    float upperSky = smoothstep(0.50, 0.94, st.y);
    float horizonGlow = exp(-pow((st.y - 0.52) / 0.24, 2.0));

    vec3 lit = color * tint;
    float dayAmount = 1.0 - starlightWeight;

    // Mirror the scenery above the water into it, softly rippled and fading with depth.
    if (atmosphere.z > 0.01 && waterMask > 0.01) {
      float waterTop = waterBand.y;
      float below = max(waterTop - st.y, 0.0);
      float ripple = elapsed > 0.0
        ? sin(st.y * 380.0 + elapsed * 0.9) * 0.0014 + sin(st.x * 70.0 + elapsed * 0.45) * 0.0007
        : 0.0;
      vec2 mirrorSt = reflected(vec2(st.x + ripple, waterTop + below * 1.2 + 0.006));
      vec3 mirrored = paintAt(mirrorSt).rgb * vec3(0.84, 0.92, 0.95);
      float nearSurface = 1.0 - smoothstep(0.0, max(waterBand.y - waterBand.x, 0.02) * 1.1, below);
      lit = mix(lit, mirrored * tint, waterMask * clamp(atmosphere.z, 0.0, 0.95) * (0.4 + 0.6 * nearSurface));
    }

    // Seasonal repaint: turn foliage greens toward autumn amber in patches,
    // keeping the painted texture by building the new colour from the green channel.
    if (tone.z > 0.0) {
      float greenDom = (lit.g - max(lit.r, lit.b)) / max(lit.g, 0.05);
      float leafGreen = smoothstep(0.0, 0.10, greenDom);
      float patches = valueNoise(st * vec2(22.0, 11.0)) * 0.65 + valueNoise(st * vec2(61.0, 29.0)) * 0.35;
      float canopy = smoothstep(0.17, 0.26, st.y) * (1.0 - skyOpen);
      float turn = tone.z * leafGreen * canopy * mix(0.55, 1.0, smoothstep(0.25, 0.7, patches));
      vec3 gold = vec3(lit.g * 1.10, lit.g * 0.86 + lit.r * 0.04, lit.b * 0.55);
      vec3 rust = vec3(lit.g * 1.16, lit.g * 0.62, lit.b * 0.42);
      vec3 autumnLeaf = mix(gold, rust, smoothstep(0.55, 0.85, patches));
      lit = mix(lit, autumnLeaf, turn);
    }

    // Late-afternoon grade: soften acid greens, warm the light, lift deep shadows toward brown.
    float gradeLum = dot(lit, vec3(0.299, 0.587, 0.114));
    float greenness = clamp((lit.g - max(lit.r, lit.b)) * 5.0, 0.0, 1.0);
    lit = mix(lit, vec3(gradeLum) * vec3(1.04, 1.0, 0.9), greenness * 0.22 * dayAmount);
    lit *= mix(vec3(1.0), vec3(1.075, 1.0, 0.86), atmosphere.y * dayAmount);
    lit += vec3(0.006, 0.0035, 0.0) * (1.0 - smoothstep(0.02, 0.18, gradeLum)) * atmosphere.y * dayAmount;

    // Per-world tone: a touch more contrast and colour where a plate reads washed out.
    float toneLum = dot(lit, vec3(0.299, 0.587, 0.114));
    lit = mix(vec3(toneLum), lit, tone.y);
    lit = max((lit - vec3(0.42)) * tone.x + vec3(0.42), vec3(0.0));

    // Dusk repaint: a peach-to-lavender sky, sunlit faces warmed and shaded faces cooled,
    // and water that takes the colours of the evening sky.
    if (tone.w > 0.0) {
      float duskLum = dot(lit, vec3(0.299, 0.587, 0.114));
      vec3 duskSky = mix(vec3(1.0, 0.70, 0.46), vec3(0.96, 0.60, 0.62), smoothstep(0.52, 0.74, st.y));
      duskSky = mix(duskSky, vec3(0.52, 0.52, 0.78), smoothstep(0.74, 0.99, st.y));
      float skyK = clamp(skyOpen * 1.2, 0.0, 1.0);
      lit = mix(lit, duskSky * (0.52 + 0.50 * duskLum), skyK * tone.w);
      float faceLit = smoothstep(0.40, 0.84, duskLum);
      vec3 duskShade = mix(vec3(0.64, 0.60, 0.80), vec3(1.0, 0.80, 0.64), faceLit);
      lit = mix(lit, lit * duskShade, (1.0 - skyK) * tone.w);
      lit = mix(lit, lit * vec3(1.04, 0.80, 0.88) + vec3(0.04, 0.015, 0.05), waterMask * tone.w * 0.65);
    }

    // Slow cloud shade drifting over the land on clear days.
    if (atmosphere.w > 0.5 && elapsed > 0.0) {
      vec2 shadeUv = vec2(st.x * 7.0 - elapsed * 0.035, st.y * 2.4 + elapsed * 0.004);
      float shade = smoothstep(0.52, 0.82, valueNoise(shadeUv) * 0.7 + valueNoise(shadeUv * 2.3 + 5.1) * 0.3);
      float land = (1.0 - skyOpen) * smoothstep(0.16, 0.24, st.y);
      lit *= 1.0 - shade * land * 0.13 * dayAmount * (1.0 - sunsetWeight * 0.6);
    }

    // Aerial haze: farther bands drift toward the sky color.
    float distant = smoothstep(0.24, 0.68, st.y) * (1.0 - skyOpen * 0.85);
    lit = mix(lit, hazeColor * tint, distant * atmosphere.x * (1.0 - starlightWeight * 0.6));

    // Gentle sunlit water glints in daylight/sunset.
    if (waterMask > 0.01) {
      float waveA = sin(st.x * 185.0 + st.y * 240.0 + elapsed * 1.35);
      float waveB = sin(st.x * 112.0 - st.y * 190.0 - elapsed * 0.95);
      float glint = smoothstep(0.76, 0.99, waveA * waveB) * waterMask;
      lit += vec3(0.22, 0.24, 0.22) * glint * (1.0 - starlightWeight * 0.75);

      // Subtle soft reflection shimmer behind traveler and dog on the water surface.
      float waterDepth = clamp((st.y - waterBand.x) / max(waterBand.y - waterBand.x, 0.02), 0.0, 1.0);
      float reflRipple = elapsed > 0.0 ? sin(st.y * 210.0 + elapsed * 1.8) * 0.06 : 0.0;
      float dxTrav = (sceneryPosition.x - actorReflections.x) + reflRipple;
      float dxDog = (sceneryPosition.x - actorReflections.y) + reflRipple * 0.7;
      float travRefl = exp(-dxTrav * dxTrav * 3.8) * smoothstep(0.95, 0.15, waterDepth) * waterMask;
      float dogRefl = exp(-dxDog * dxDog * 9.5) * smoothstep(0.65, 0.05, waterDepth) * waterMask;
      vec3 travTone = mix(vec3(0.78, 0.58, 0.26), vec3(0.34, 0.44, 0.62), starlightWeight);
      vec3 dogTone = mix(vec3(0.62, 0.48, 0.34), vec3(0.28, 0.36, 0.52), starlightWeight);
      lit = mix(lit, mix(lit, travTone, 0.45), travRefl * 0.32);
      lit = mix(lit, mix(lit, dogTone, 0.40), dogRefl * 0.24);
    }

    // Richer Sunset: golden-amber horizon warming into soft rose-apricot upper sky.
    if (sunsetWeight > 0.001) {
      vec3 horizonTint = vec3(1.00, 0.67, 0.36);
      vec3 zenithTint = vec3(0.86, 0.52, 0.56);
      vec3 skyGradient = mix(horizonTint, zenithTint, smoothstep(0.50, 0.95, st.y));
      vec3 sunsetColor = lit;
      sunsetColor = mix(sunsetColor, sunsetColor * skyGradient * 1.12, sunsetWeight * (0.34 * skyOpen + 0.22 * upperSky));
      sunsetColor += vec3(0.24, 0.12, 0.03) * horizonGlow * (0.35 + 0.65 * skyOpen) * sunsetWeight;
      sunsetColor += vec3(0.18, 0.10, 0.03) * waterMask * sunsetWeight;
      lit = sunsetColor;
    }

    // Richer Starlight: deep nocturnal sky gradient, twinkling stars, cool moonlight on water.
    if (starlightWeight > 0.001) {
      vec3 nightZenith = vec3(0.05, 0.09, 0.22);
      vec3 nightHorizon = vec3(0.14, 0.22, 0.38);
      vec3 nightSky = mix(nightHorizon, nightZenith, smoothstep(0.46, 0.96, st.y));
      vec3 moonlit = color * mix(vec3(0.38, 0.49, 0.70), vec3(0.54, 0.65, 0.86), smoothstep(0.15, 0.75, lum));
      float skyBlend = clamp(skyOpen * 0.78 + upperSky * 0.42, 0.0, 0.88);
      vec3 nocturnal = mix(moonlit, mix(moonlit * 0.55, nightSky, 0.72), skyBlend);

      float starMask = smoothstep(0.50, 0.76, st.y) * smoothstep(0.24, 0.62, baseColor.b + 0.14);
      if (starMask > 0.01) {
        vec2 starUv = vec2(st.x * 3.0, st.y);
        float slowTime = elapsed * 0.4;
        float s1 = starLayer(starUv, 22.0, 0.92, slowTime);
        float s2 = starLayer(starUv + vec2(3.7, 1.9), 44.0, 0.945, slowTime);
        vec3 starColor = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 0.95, 0.82), hash21(floor(starUv * 22.0)));
        nocturnal += starColor * (s1 * 0.85 + s2 * 0.55) * starMask;

        // A faint milky way band crossing the sky, dense with tiny stars.
        float bandCenter = 0.80 + (st.x - 0.5) * 0.24;
        float band = exp(-pow((st.y - bandCenter) / 0.07, 2.0));
        float dust = valueNoise(vec2(st.x * 26.0, st.y * 14.0)) * 0.6 + valueNoise(vec2(st.x * 63.0, st.y * 31.0)) * 0.4;
        nocturnal += vec3(0.50, 0.56, 0.76) * band * smoothstep(0.30, 0.86, dust) * 0.2 * starMask;
        nocturnal += starColor * starLayer(starUv + vec2(7.1, 2.3), 96.0, 0.88, slowTime) * band * 0.45 * starMask;
      }

      if (waterMask > 0.01) {
        float shimmer = elapsed > 0.0
          ? 0.78 + 0.22 * sin(st.x * 95.0 + elapsed * 0.9 + st.y * 140.0)
          : 0.86;
        // Pale painted water would glare under moonlight; keep it a calm deep blue.
        nocturnal = mix(nocturnal, nocturnal * vec3(0.66, 0.72, 0.82), waterMask);
        nocturnal += vec3(0.08, 0.13, 0.22) * waterMask * shimmer;
      }

      lit = mix(lit, nocturnal, starlightWeight);
    }

    // Lamplit windows, and their warm reflections broken up by the canal ripples.
    if (windowCount > 0.5) {
      float lampsOn = clamp(tone.w * 0.85 + sunsetWeight * 0.25 + starlightWeight * 0.95, 0.0, 1.0);
      vec3 lamp = vec3(1.0, 0.70, 0.36);
      vec2 win = windowGlass(st, baseColor);
      float winLum = dot(baseColor, vec3(0.299, 0.587, 0.114));
      lit = mix(lit, lamp * (0.62 + 0.55 * winLum), win.x * lampsOn);
      lit += lamp * win.y * 0.05 * lampsOn * (1.0 - skyOpen);
      if (waterMask > 0.01) {
        float below = max(waterBand.y - st.y, 0.0);
        float wobble = elapsed > 0.0 ? sin(st.y * 300.0 + elapsed * 1.2) * 0.0022 : 0.0;
        vec2 mirrorSt = reflected(vec2(st.x + wobble, waterBand.y + below * 1.2 + 0.006));
        vec2 winR = windowGlass(mirrorSt, paintAt(mirrorSt).rgb);
        float breakUp = elapsed > 0.0 ? 0.6 + 0.4 * sin(st.y * 520.0 + elapsed * 1.6) : 0.8;
        lit += lamp * (winR.x * 0.42 + winR.y * 0.06) * waterMask * lampsOn * breakUp;
      }
    }

    // Soft warm golden window / lantern glow spots + vertical water reflections beneath them.
    float glowStrength = starlightWeight + sunsetWeight * 0.34;
    if (glowStrength > 0.005 && glowCount > 0.5) {
      vec3 warmGlow = vec3(0.0);
      for (int i = 0; i < ${MAX_GLOW_SPOTS}; i++) {
        if (float(i) < glowCount) {
          vec4 spot = glowSpots[i];
          vec2 delta = vec2((st.x - spot.x) * 3.0, st.y - spot.y);
          float dist = length(delta) / max(spot.z, 0.005);
          float core = exp(-dist * dist * 2.3);
          float halo = exp(-dist * dist * 0.42) * 0.36;
          float pulse = elapsed > 0.0 ? (0.94 + 0.06 * sin(elapsed * 0.7 + float(i) * 2.3)) : 1.0;
          warmGlow += vec3(1.0, 0.74, 0.34) * (core * 0.78 + halo) * spot.w * pulse;

          // Warm rippled reflection column on water directly beneath elevated glow spots.
          if (waterMask > 0.01 && spot.y > waterBand.x) {
            float ripple = elapsed > 0.0 ? 0.72 + 0.28 * sin(st.y * 235.0 + elapsed * 1.5 + float(i) * 1.7) : 0.85;
            float rx = (st.x - spot.x) * 3.0 / max(spot.z * 1.35, 0.025);
            float col = exp(-rx * rx * 1.6) * waterMask * ripple;
            warmGlow += vec3(1.0, 0.72, 0.30) * col * spot.w * 0.34 * pulse;
          }
        }
      }
      lit += warmGlow * glowStrength;
    }

    // A visible light source: sun by day (warmer and lower-feeling at sunset), a cool moon by starlight.
    if (sunSpot.w > 0.0) {
      vec2 sunDelta = vec2((st.x - sunSpot.x) * 3.0, st.y - sunSpot.y);
      float sunDist = length(sunDelta);
      float r = max(sunSpot.z, 0.005);
      float disc = smoothstep(r, r * 0.35, sunDist) * skyOpen;
      float halo = exp(-sunDist * sunDist / (r * r * 16.0));
      float veil = exp(-sunDist * sunDist / (r * r * 110.0));
      float breathe = elapsed > 0.0 ? 0.94 + 0.06 * sin(elapsed * 0.7) : 1.0;
      vec3 sunTone = mix(sunColor, vec3(1.0, 0.62, 0.32), sunsetWeight * 0.7);
      float sunAmount = sunSpot.w * dayAmount * breathe * max(0.0, 1.0 - weatherMix.x * 0.85 - weatherMix.y * 0.6);
      lit += sunTone * (disc * 0.22 + halo * (0.08 + 0.22 * sunsetWeight) * (0.35 + 0.65 * skyOpen) + veil * (0.03 + 0.05 * sunsetWeight)) * sunAmount;

      vec2 moonDelta = vec2((st.x - (1.0 - sunSpot.x)) * 3.0, st.y - 0.79);
      float moonDist = length(moonDelta);
      float moonDisc = smoothstep(0.022, 0.016, moonDist) * skyOpen;
      float moonHalo = exp(-moonDist * moonDist / 0.006);
      lit += vec3(0.78, 0.85, 1.0) * (moonDisc * 0.55 + moonHalo * 0.10) * starlightWeight * (1.0 - weatherMix.x * 0.8);
    }

    // Weather and dawn. Rain: a soft grey sky, a hidden sun and darker, wetter ground with a
    // faint sheen. Snow: cooler, paler light with snow settling in patches on the land.
    // Dawn: a rosy lift in the sky and a mist resting low over the land.
    if (weatherMix.x > 0.001 || weatherMix.y > 0.001 || weatherMix.z > 0.001) {
      float weatherLum = dot(lit, vec3(0.299, 0.587, 0.114));
      float land = (1.0 - skyOpen) * smoothstep(0.12, 0.22, st.y);
      float rainW = weatherMix.x;
      lit = mix(lit, vec3(weatherLum) * vec3(0.93, 0.97, 1.04), rainW * 0.42);
      lit = mix(lit, vec3(0.62, 0.66, 0.72) * (0.55 + 0.6 * weatherLum), rainW * skyOpen * 0.45);
      lit *= 1.0 - rainW * land * 0.12;
      float snowW = weatherMix.y;
      lit = mix(lit, vec3(weatherLum) * vec3(0.96, 0.99, 1.06) + 0.05, snowW * 0.38);
      // A soft, broad brightening of the land, as if dusted over; no hard patches.
      float dusting = valueNoise(vec2(st.x * 9.0, st.y * 5.0)) * 0.5 + 0.5;
      lit = mix(lit, vec3(0.90, 0.93, 0.98) * tint * (0.75 + 0.25 * weatherLum), snowW * land * dusting * 0.24);
      float dawnW = weatherMix.z;
      float lowMist = exp(-pow((st.y - 0.33) / 0.09, 2.0)) * (1.0 - skyOpen * 0.5);
      lit = mix(lit, lit * vec3(1.03, 0.95, 1.02) + vec3(0.03, 0.015, 0.04), dawnW * skyOpen * 0.8);
      lit += vec3(0.12, 0.11, 0.13) * lowMist * dawnW;
    }

    // Darker, warmer framing below the path, like foliage between the viewer and the trail.
    float groundLine = clamp(pathPosition * 0.8, 0.08, 0.30);
    float frameAmount = (1.0 - smoothstep(groundLine * 0.05, groundLine * 0.78, v)) * framing;
    lit = mix(lit, lit * vec3(0.30, 0.25, 0.22), frameAmount);

    gl_FragColor = vec4(lit, 1.0);
    #include <colorspace_fragment>
  }
`;

const windSwayVertex = `
  uniform float elapsed;
  uniform float swayAmp;
  uniform float swayFreq;
  uniform float swayPhase;
  uniform float swayAnchor;
  uniform vec2 pushers;
  uniform float pushStrength;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 pos = position;
    float flex = swayAnchor > 0.5 ? (1.0 - uv.y) : uv.y;
    float bend = flex * flex;
    float swayActive = step(0.0001, elapsed);
    float wave = sin(elapsed * swayFreq + swayPhase) * 0.65
               + sin(elapsed * swayFreq * 1.65 + swayPhase * 1.8) * 0.35;
    pos.x += bend * swayAmp * wave * swayActive;
    // Foliage leans gently aside where the traveler and dog are walking.
    float worldX = (modelMatrix * vec4(position, 1.0)).x;
    float dt = worldX - pushers.x;
    float dd = worldX - pushers.y;
    float lean = dt * exp(-dt * dt * 0.9) + 0.6 * dd * exp(-dd * dd * 1.6);
    pos.x += bend * lean * pushStrength * swayActive / max(abs(modelMatrix[0][0]), 0.05);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const windSwayFragment = `
  uniform sampler2D map;
  uniform vec3 tint;
  uniform float opacity;
  uniform float blurSoftness;
  varying vec2 vUv;
  void main() {
    vec4 tex = texture2D(map, vUv);
    if (blurSoftness > 0.01) {
      vec2 off = vec2(0.008, 0.008) * blurSoftness;
      vec4 s1 = texture2D(map, clamp(vUv + vec2(off.x, 0.0), 0.002, 0.998));
      vec4 s2 = texture2D(map, clamp(vUv - vec2(off.x, 0.0), 0.002, 0.998));
      vec4 s3 = texture2D(map, clamp(vUv + vec2(0.0, off.y), 0.002, 0.998));
      vec4 s4 = texture2D(map, clamp(vUv - vec2(0.0, off.y), 0.002, 0.998));
      tex = tex * 0.40 + (s1 + s2 + s3 + s4) * 0.15;
    }
    if (tex.a < 0.02) discard;
    gl_FragColor = vec4(tex.rgb * tint, tex.a * opacity);
    #include <colorspace_fragment>
  }
`;

const postVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const brightPassFragment = `
  uniform sampler2D sourceTex;
  uniform float threshold;
  varying vec2 vUv;
  void main() {
    vec3 col = texture2D(sourceTex, vUv).rgb;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float peak = max(col.r, max(col.g, col.b));
    float energy = max(lum, peak * 0.88);
    float contrib = smoothstep(threshold - 0.08, threshold + 0.22, energy);
    gl_FragColor = vec4(col * contrib, 1.0);
  }
`;

const blurFragment = `
  uniform sampler2D sourceTex;
  uniform vec2 texelDir;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(sourceTex, vUv).rgb * 0.227027;
    sum += texture2D(sourceTex, clamp(vUv + texelDir * 1.384615, 0.002, 0.998)).rgb * 0.316216;
    sum += texture2D(sourceTex, clamp(vUv - texelDir * 1.384615, 0.002, 0.998)).rgb * 0.316216;
    sum += texture2D(sourceTex, clamp(vUv + texelDir * 3.230769, 0.002, 0.998)).rgb * 0.070270;
    sum += texture2D(sourceTex, clamp(vUv - texelDir * 3.230769, 0.002, 0.998)).rgb * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const compositeFragment = `
  uniform sampler2D sceneTex;
  uniform sampler2D bloomTex;
  uniform sampler2D glowTex;
  uniform vec2 resolution;
  uniform float bloomStrength;
  uniform float glowStrength;
  uniform float sunsetWeight;
  uniform float starlightWeight;
  uniform float dawnWeight;
  varying vec2 vUv;

  float paperHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float paperFiber(vec2 px) {
    vec2 cell = floor(px * 0.5);
    vec2 f = fract(px * 0.5);
    float a = paperHash(cell);
    float b = paperHash(cell + vec2(1.0, 0.0));
    float c = paperHash(cell + vec2(0.0, 1.0));
    float d = paperHash(cell + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // Highlights roll off softly instead of clipping, like paint that never reaches pure white.
  vec3 softShoulder(vec3 c) {
    vec3 knee = vec3(0.78);
    vec3 over = max(c - knee, vec3(0.0));
    return min(c, knee) + over / (1.0 + over * 1.6);
  }

  void main() {
    vec3 baseCol = texture2D(sceneTex, vUv).rgb;
    vec3 bloomCol = texture2D(bloomTex, vUv).rgb;
    vec3 glowCol = texture2D(glowTex, vUv).rgb;

    // Two glows: a tight one around bright points and a wide, dreamy halation that warms the air around them.
    vec3 halation = glowCol * mix(vec3(1.0), vec3(1.12, 0.92, 0.74), max(sunsetWeight, dawnWeight * 0.7));
    vec3 col = baseCol + bloomCol * bloomStrength * (1.0 - min(baseCol, vec3(0.85)) * 0.45)
      + halation * glowStrength * (1.0 - min(baseCol, vec3(0.9)) * 0.5);

    // Painterly split-tone: shadows lean violet at golden hour and dawn, teal under the stars;
    // highlights lean warm. The light colours the shade instead of only darkening it.
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 shadowGrade = vec3(0.99, 0.995, 1.01);
    shadowGrade = mix(shadowGrade, vec3(0.965, 0.95, 1.05), sunsetWeight);
    shadowGrade = mix(shadowGrade, vec3(0.985, 0.955, 1.04), dawnWeight);
    shadowGrade = mix(shadowGrade, vec3(0.94, 0.99, 1.06), starlightWeight);
    vec3 highGrade = mix(vec3(1.012, 1.004, 0.992), vec3(1.035, 1.0, 0.955), sunsetWeight);
    highGrade = mix(highGrade, vec3(1.02, 1.0, 0.985), dawnWeight);
    col *= mix(shadowGrade, highGrade, smoothstep(0.08, 0.6, lum));
    col = softShoulder(col);

    // Soft framing vignette, a little deeper at night (CSS #grade adds a light one too).
    vec2 centered = (vUv - 0.5) * vec2(1.16, 1.0);
    float vig = 1.0 - smoothstep(0.62, 1.28, length(centered)) * (0.07 + starlightWeight * 0.05 + sunsetWeight * 0.03);
    col *= vig;

    // Encode linear offscreen sceneTarget -> sRGB ONCE on final output to screen
    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    #include <colorspace_fragment>

    // Ultra-gentle static cold-press watercolor paper grain in display space (~0.012 amplitude)
    vec2 screenPx = vUv * resolution;
    float tooth = (paperFiber(screenPx) * 0.65 + paperFiber(screenPx * 2.1 + 19.3) * 0.35) - 0.5;
    gl_FragColor.rgb = clamp(gl_FragColor.rgb + tooth * 0.012, 0.0, 1.0);
  }
`;

function seededRandom(initial = 6839) {
  let seed = initial;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Small grazing deer, painted in code for the far Woods meadow. Faces right.
function drawDeer(ctx, width, height, headDown) {
  ctx.save();
  ctx.scale(width / 256, height / 192);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const shadow = ctx.createRadialGradient(124, 178, 4, 124, 178, 70);
  shadow.addColorStop(0, 'rgba(46, 34, 18, 0.32)');
  shadow.addColorStop(1, 'rgba(46, 34, 18, 0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(124, 178, 72, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  const legs = [[84, 4], [98, -3], [148, 3], [160, -4]];
  for (const [x, lean] of legs) {
    ctx.strokeStyle = '#4b301d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x, 104);
    ctx.quadraticCurveTo(x + lean * 0.5, 140, x + lean, 178);
    ctx.stroke();
  }
  const body = ctx.createLinearGradient(0, 70, 0, 122);
  body.addColorStop(0, '#9a6a3e');
  body.addColorStop(1, '#6e4728');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(122, 96, 56, 25, -0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(222, 196, 158, 0.3)';
  ctx.beginPath();
  ctx.ellipse(120, 112, 38, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#efe4d2';
  ctx.beginPath();
  ctx.ellipse(68, 88, 9, 12, 0.3, 0, Math.PI * 2);
  ctx.fill();
  const neckTo = headDown ? [190, 150] : [192, 46];
  const headAt = headDown ? [198, 162] : [204, 40];
  const headTilt = headDown ? 1.15 : 0.32;
  ctx.strokeStyle = '#86593a';
  ctx.lineWidth = 19;
  ctx.beginPath();
  ctx.moveTo(158, 90);
  ctx.quadraticCurveTo(headDown ? 186 : 170, headDown ? 112 : 68, neckTo[0], neckTo[1]);
  ctx.stroke();
  ctx.save();
  ctx.translate(headAt[0], headAt[1]);
  ctx.rotate(headTilt);
  ctx.fillStyle = '#8c5e3b';
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2516';
  ctx.beginPath();
  ctx.arc(15, 2, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a4f31';
  ctx.beginPath();
  ctx.ellipse(-10, -11, 4, 9, -0.5, 0, Math.PI * 2);
  ctx.ellipse(-4, -12, 4, 9, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

// --- Code-drawn wildlife and oasis pieces (no image assets; drawn on canvas at load) ---

function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}

// A fennec fox for the oasis edge, facing right. headDown drinks from the pool.
function drawFennec(ctx, width, height, headDown) {
  ctx.save();
  ctx.scale(width / 192, height / 144);
  ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(16, 20, 40, 0.35)';
  ellipse(ctx, 96, 134, 58, 6);
  // Bushy tail with a dark tip, curling behind.
  ctx.fillStyle = '#b89874';
  ctx.beginPath();
  ctx.moveTo(62, 100);
  ctx.quadraticCurveTo(18, 112, 14, 128);
  ctx.quadraticCurveTo(36, 126, 66, 112);
  ctx.fill();
  ctx.fillStyle = '#3b2c22';
  ellipse(ctx, 18, 125, 8, 5, -0.4);
  // Legs.
  ctx.strokeStyle = '#a88a68';
  ctx.lineWidth = 6;
  for (const x of [74, 84, 116, 126]) {
    ctx.beginPath();
    ctx.moveTo(x, 104);
    ctx.lineTo(x + 1, 132);
    ctx.stroke();
  }
  const body = ctx.createLinearGradient(0, 80, 0, 116);
  body.addColorStop(0, '#d2b48e');
  body.addColorStop(1, '#a98a66');
  ctx.fillStyle = body;
  ellipse(ctx, 100, 98, 36, 17);
  ctx.fillStyle = 'rgba(244, 232, 210, 0.45)';
  ellipse(ctx, 104, 108, 22, 6);
  // Head with the oversized ears.
  const head = headDown ? [146, 118] : [140, 72];
  ctx.strokeStyle = '#c4a47e';
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.moveTo(122, 92);
  ctx.lineTo(head[0] - 6, head[1] + (headDown ? -4 : 6));
  ctx.stroke();
  ctx.save();
  ctx.translate(head[0], head[1]);
  ctx.rotate(headDown ? 0.7 : 0);
  ctx.fillStyle = '#c9a982';
  for (const [x, rot] of [[-8, -0.32], [6, 0.22]]) {
    ctx.beginPath();
    ctx.moveTo(x - 9, -4);
    ctx.quadraticCurveTo(x + Math.sin(rot) * 30 - 6, -40, x + Math.sin(rot) * 32, -44);
    ctx.quadraticCurveTo(x + 12, -20, x + 9, -3);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(236, 196, 184, 0.65)';
  ellipse(ctx, 6 + 5, -18, 3.5, 11, 0.22);
  ctx.fillStyle = '#d4b58e';
  ellipse(ctx, 0, 0, 13, 10);
  ctx.beginPath();
  ctx.moveTo(8, -4);
  ctx.lineTo(24, 4);
  ctx.lineTo(8, 8);
  ctx.fill();
  ctx.fillStyle = '#2a1f1a';
  ellipse(ctx, 24, 4, 2.6, 2.2);
  ellipse(ctx, 6, -2, 2, 2.4);
  ctx.restore();
  ctx.restore();
}

// A red-crowned crane for the bamboo stream, facing left. headDown is fishing.
function drawCrane(ctx, width, height, headDown) {
  ctx.save();
  ctx.scale(width / 160, height / 256);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#3e3a36';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(88, 150);
  ctx.lineTo(86, 200);
  ctx.lineTo(90, 250);
  ctx.moveTo(98, 150);
  ctx.lineTo(104, 198);
  ctx.lineTo(100, 250);
  ctx.stroke();
  // Black secondary plumes over the tail, white body.
  ctx.fillStyle = '#2b2a2c';
  ctx.beginPath();
  ctx.moveTo(112, 118);
  ctx.quadraticCurveTo(142, 132, 140, 160);
  ctx.quadraticCurveTo(124, 150, 108, 146);
  ctx.fill();
  const body = ctx.createLinearGradient(0, 104, 0, 156);
  body.addColorStop(0, '#f6f3ec');
  body.addColorStop(1, '#d9d6d0');
  ctx.fillStyle = body;
  ellipse(ctx, 96, 130, 38, 17, -0.22);
  ctx.strokeStyle = 'rgba(150, 146, 140, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(80, 128);
  ctx.quadraticCurveTo(102, 140, 126, 128);
  ctx.stroke();
  // Neck: black, a long S curve up, or bowed down to the water.
  ctx.strokeStyle = '#272629';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(72, 120);
  const head = headDown ? [44, 196] : [52, 34];
  if (headDown) ctx.bezierCurveTo(54, 118, 36, 150, head[0], head[1] - 10);
  else ctx.bezierCurveTo(60, 98, 70, 62, head[0] + 2, head[1] + 10);
  ctx.stroke();
  ctx.save();
  ctx.translate(head[0], head[1]);
  ctx.rotate(headDown ? -1.25 : -0.12);
  ctx.fillStyle = '#f1eee8';
  ellipse(ctx, 2, -2, 9, 7);
  ctx.fillStyle = '#c8322e';
  ellipse(ctx, 4, -7, 5, 3);
  ctx.fillStyle = '#2a2a2c';
  ellipse(ctx, -3, 1, 4, 4);
  ctx.fillStyle = '#8f8a6a';
  ctx.beginPath();
  ctx.moveTo(-6, -3);
  ctx.lineTo(-28, 2);
  ctx.lineTo(-6, 3);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

// A small mallard pair unit: one duck, facing left. dabbling tips the head under, tail up.
function drawDuck(ctx, width, height, dabbling, drake = true) {
  ctx.save();
  ctx.scale(width / 128, height / 80);
  if (dabbling) {
    ctx.translate(64, 62);
    ctx.rotate(-0.75);
    ctx.translate(-64, -62);
  }
  const body = ctx.createLinearGradient(0, 36, 0, 66);
  body.addColorStop(0, drake ? '#b9aea0' : '#a37e58');
  body.addColorStop(1, drake ? '#8e8478' : '#7a5c40');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(30, 52);
  ctx.quadraticCurveTo(40, 34, 72, 38);
  ctx.quadraticCurveTo(104, 38, 112, 30);
  ctx.quadraticCurveTo(110, 52, 96, 62);
  ctx.quadraticCurveTo(60, 70, 30, 52);
  ctx.fill();
  ctx.fillStyle = drake ? '#5b4636' : '#6a4c32';
  ellipse(ctx, 74, 46, 22, 8, -0.08);
  if (!dabbling) {
    ctx.fillStyle = drake ? '#2f5a46' : '#8c6a48';
    ellipse(ctx, 34, 28, 13, 12);
    ctx.fillStyle = drake ? '#e0b848' : '#c98a3a';
    ctx.beginPath();
    ctx.moveTo(24, 28);
    ctx.quadraticCurveTo(10, 30, 12, 34);
    ctx.lineTo(25, 34);
    ctx.fill();
    ctx.fillStyle = '#1e1a16';
    ellipse(ctx, 31, 25, 1.8, 1.8);
    if (drake) {
      ctx.fillStyle = '#f2efe6';
      ctx.fillRect(34, 38, 10, 2.5);
    }
  }
  ctx.restore();
}

// A ginger cat for the village wall, facing right. curled is asleep, otherwise sitting up.
function drawCat(ctx, width, height, curled) {
  ctx.save();
  ctx.scale(width / 160, height / 128);
  ctx.fillStyle = 'rgba(40, 24, 24, 0.28)';
  ellipse(ctx, 80, 122, 56, 5);
  const fur = ctx.createLinearGradient(0, 40, 0, 124);
  fur.addColorStop(0, '#d79258');
  fur.addColorStop(1, '#a8673a');
  ctx.fillStyle = fur;
  if (curled) {
    ellipse(ctx, 80, 100, 50, 22);
    ctx.strokeStyle = '#c07a45';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(36, 108);
    ctx.quadraticCurveTo(70, 128, 118, 114);
    ctx.stroke();
    ctx.fillStyle = '#cf8a52';
    ellipse(ctx, 116, 100, 19, 15, 0.2);
    ctx.beginPath();
    ctx.moveTo(108, 88);
    ctx.lineTo(112, 74);
    ctx.lineTo(120, 86);
    ctx.moveTo(122, 88);
    ctx.lineTo(132, 78);
    ctx.lineTo(134, 92);
    ctx.fill();
    ctx.strokeStyle = '#5a3420';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(116, 100);
    ctx.quadraticCurveTo(120, 103, 124, 100);
    ctx.stroke();
  } else {
    ellipse(ctx, 74, 96, 32, 28);
    ctx.strokeStyle = '#c07a45';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(48, 116);
    ctx.quadraticCurveTo(30, 118, 34, 100);
    ctx.stroke();
    ctx.fillStyle = '#f3e2cc';
    ellipse(ctx, 90, 98, 12, 16);
    ctx.fillStyle = '#cf8a52';
    ellipse(ctx, 92, 58, 20, 17);
    ctx.beginPath();
    ctx.moveTo(76, 50);
    ctx.lineTo(78, 30);
    ctx.lineTo(92, 44);
    ctx.moveTo(96, 44);
    ctx.lineTo(110, 30);
    ctx.lineTo(110, 52);
    ctx.fill();
    ctx.fillStyle = '#3c2a1c';
    ellipse(ctx, 92, 56, 2.2, 3);
    ellipse(ctx, 104, 56, 2.2, 3);
  }
  ctx.restore();
}

// A gondolier for the Water City gondola: striped shirt, straw boater, hands forward on the oar.
// Faces right, feet at the bottom centre.
function drawGondolier(ctx, width, height) {
  ctx.save();
  ctx.scale(width / 96, height / 192);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Legs.
  ctx.fillStyle = '#26252c';
  ctx.beginPath();
  ctx.moveTo(38, 112);
  ctx.lineTo(34, 186);
  ctx.lineTo(44, 186);
  ctx.lineTo(50, 128);
  ctx.lineTo(56, 186);
  ctx.lineTo(66, 186);
  ctx.lineTo(60, 112);
  ctx.fill();
  ctx.fillStyle = '#1a191e';
  ellipse(ctx, 40, 187, 8, 3.5);
  ellipse(ctx, 62, 187, 8, 3.5);
  // Striped shirt.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(34, 60);
  ctx.quadraticCurveTo(48, 52, 62, 60);
  ctx.lineTo(64, 116);
  ctx.lineTo(34, 116);
  ctx.closePath();
  ctx.fillStyle = '#f1ece2';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#2f3f6a';
  for (let y = 62; y < 118; y += 9) ctx.fillRect(28, y, 42, 4);
  ctx.restore();
  ctx.fillStyle = '#7a2c2c';
  ctx.fillRect(34, 108, 30, 6);
  // Arms reaching forward to the oar.
  ctx.strokeStyle = '#ece6da';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(58, 66);
  ctx.quadraticCurveTo(70, 80, 80, 78);
  ctx.moveTo(40, 68);
  ctx.quadraticCurveTo(56, 92, 78, 90);
  ctx.stroke();
  ctx.fillStyle = '#d9a782';
  ellipse(ctx, 81, 78, 4.5, 4.5);
  ellipse(ctx, 79, 90, 4.5, 4.5);
  // Head and boater with a red ribbon.
  ctx.fillStyle = '#dba886';
  ellipse(ctx, 50, 44, 11, 12);
  ctx.fillStyle = '#3a2a20';
  ellipse(ctx, 46, 50, 7, 5);
  ctx.fillStyle = '#e3c27a';
  ellipse(ctx, 50, 33, 19, 4.5);
  ctx.fillRect(40, 22, 20, 11);
  ctx.fillStyle = '#9b2f2f';
  ctx.fillRect(40, 28, 20, 4);
  ctx.restore();
}

// The long gondola oar, pivot at the top (the gondolier's hands), blade at the bottom.
function drawOar(ctx, width, height) {
  ctx.save();
  ctx.scale(width / 24, height / 256);
  ctx.fillStyle = '#6e4a2c';
  ctx.fillRect(10, 0, 4, 214);
  ctx.fillStyle = '#5a3a22';
  ctx.beginPath();
  ctx.moveTo(8, 200);
  ctx.quadraticCurveTo(4, 236, 12, 254);
  ctx.quadraticCurveTo(20, 236, 16, 200);
  ctx.fill();
  ctx.restore();
}

// Two neighbours on the bridge: a grandmother and a child. wave lifts the child's arm.
function drawTownsfolk(ctx, width, height, wave) {
  ctx.save();
  ctx.scale(width / 128, height / 160);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Grandmother: long green skirt, rose shawl, grey bun.
  ctx.fillStyle = '#4f6a5c';
  ctx.beginPath();
  ctx.moveTo(30, 86);
  ctx.lineTo(20, 156);
  ctx.lineTo(62, 156);
  ctx.lineTo(54, 86);
  ctx.fill();
  ctx.fillStyle = '#b8656a';
  ctx.beginPath();
  ctx.moveTo(26, 56);
  ctx.quadraticCurveTo(42, 48, 58, 56);
  ctx.lineTo(60, 96);
  ctx.quadraticCurveTo(42, 104, 24, 96);
  ctx.fill();
  ctx.fillStyle = '#e2b796';
  ellipse(ctx, 42, 38, 10, 11);
  ctx.fillStyle = '#c9c4bc';
  ellipse(ctx, 40, 29, 11, 7);
  ellipse(ctx, 36, 24, 5, 5);
  ctx.fillStyle = '#e2b796';
  ellipse(ctx, 60, 92, 4, 4);
  // Child: blue coat, red cap, holding grandmother's hand.
  ctx.fillStyle = '#2d3550';
  ctx.fillRect(78, 128, 6, 28);
  ctx.fillRect(88, 128, 6, 28);
  ctx.fillStyle = '#4f78b0';
  ctx.beginPath();
  ctx.moveTo(76, 96);
  ctx.quadraticCurveTo(86, 90, 96, 96);
  ctx.lineTo(98, 132);
  ctx.lineTo(74, 132);
  ctx.fill();
  ctx.strokeStyle = '#4f78b0';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(78, 102);
  ctx.lineTo(64, 94);
  if (wave) {
    ctx.moveTo(94, 100);
    ctx.lineTo(104, 76);
  } else {
    ctx.moveTo(94, 100);
    ctx.lineTo(100, 120);
  }
  ctx.stroke();
  ctx.fillStyle = '#e8bc98';
  ellipse(ctx, wave ? 105 : 100, wave ? 72 : 123, 3.5, 3.5);
  ellipse(ctx, 86, 82, 9, 10);
  ctx.fillStyle = '#b8342e';
  ellipse(ctx, 86, 74, 9.5, 5.5);
  ctx.restore();
}

// A plump quay pigeon, facing right. pecking dips the head to the stones.
function drawPigeon(ctx, width, height, pecking) {
  ctx.save();
  ctx.scale(width / 128, height / 96);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Legs.
  ctx.strokeStyle = '#b8574c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(60, 74); ctx.lineTo(58, 90); ctx.moveTo(70, 74); ctx.lineTo(72, 90);
  ctx.moveTo(52, 90); ctx.lineTo(64, 90); ctx.moveTo(66, 90); ctx.lineTo(78, 90);
  ctx.stroke();
  // Tail.
  ctx.fillStyle = '#4c535d';
  ctx.beginPath();
  ctx.moveTo(34, 56); ctx.lineTo(6, 66); ctx.lineTo(10, 74); ctx.lineTo(40, 68);
  ctx.fill();
  // Body.
  const body = ctx.createLinearGradient(0, 40, 0, 80);
  body.addColorStop(0, '#a6aeb8');
  body.addColorStop(1, '#727a86');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(30, 60);
  ctx.quadraticCurveTo(40, 38, 72, 40);
  ctx.quadraticCurveTo(96, 44, 94, 62);
  ctx.quadraticCurveTo(86, 80, 60, 78);
  ctx.quadraticCurveTo(38, 76, 30, 60);
  ctx.fill();
  // Folded wing with two dark bars.
  ctx.fillStyle = '#8b939e';
  ellipse(ctx, 56, 56, 22, 11, -0.12);
  ctx.strokeStyle = '#3d434b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(44, 54); ctx.lineTo(60, 52);
  ctx.moveTo(46, 61); ctx.lineTo(62, 59);
  ctx.stroke();
  // Neck and head: up and alert, or dipped to the ground.
  const hx = pecking ? 104 : 92;
  const hy = pecking ? 74 : 26;
  const neck = ctx.createLinearGradient(80, 40, hx, hy);
  neck.addColorStop(0, '#6e8f7a');
  neck.addColorStop(0.5, '#8a6f96');
  neck.addColorStop(1, '#8e96a2');
  ctx.fillStyle = neck;
  ctx.beginPath();
  ctx.moveTo(78, 44);
  ctx.quadraticCurveTo(pecking ? 100 : 82, pecking ? 50 : 30, hx - 6, hy);
  ctx.lineTo(hx + 6, hy + 4);
  ctx.quadraticCurveTo(pecking ? 104 : 96, pecking ? 58 : 44, 94, 58);
  ctx.fill();
  ctx.fillStyle = '#8e96a2';
  ellipse(ctx, hx, hy, 9, 8);
  // Beak with its pale cere, and the orange eye.
  ctx.fillStyle = '#33302e';
  ctx.beginPath();
  ctx.moveTo(hx + 7, hy - 1); ctx.lineTo(hx + 16, hy + (pecking ? 5 : 2)); ctx.lineTo(hx + 7, hy + 3);
  ctx.fill();
  ctx.fillStyle = '#e8e4dc';
  ellipse(ctx, hx + 8, hy - 1, 2.5, 1.6);
  ctx.fillStyle = '#e07a2c';
  ellipse(ctx, hx + 2, hy - 2, 2.6, 2.6);
  ctx.fillStyle = '#1b1714';
  ellipse(ctx, hx + 2.4, hy - 2, 1.2, 1.2);
  ctx.restore();
}

// A fluffy fledgling sitting on the path, facing right. hop raises it with wings half open.
function drawFledgling(ctx, width, height, hop) {
  ctx.save();
  ctx.scale(width / 96, height / 80);
  ctx.lineCap = 'round';
  const lift = hop ? -8 : 0;
  if (!hop) {
    ctx.strokeStyle = '#8a6a52';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(44, 66); ctx.lineTo(42, 76); ctx.moveTo(54, 66); ctx.lineTo(56, 76);
    ctx.stroke();
  }
  // Stubby tail.
  ctx.fillStyle = '#6b4a32';
  ctx.beginPath();
  ctx.moveTo(26, 52 + lift); ctx.lineTo(10, 58 + lift); ctx.lineTo(14, 64 + lift); ctx.lineTo(30, 60 + lift);
  ctx.fill();
  // Round downy body with a speckled buff breast.
  const body = ctx.createRadialGradient(46, 46 + lift, 4, 46, 50 + lift, 26);
  body.addColorStop(0, '#9a7250');
  body.addColorStop(1, '#6f4d34');
  ctx.fillStyle = body;
  ellipse(ctx, 46, 52 + lift, 22, 17);
  ctx.fillStyle = '#e8c89a';
  ellipse(ctx, 58, 56 + lift, 11, 11);
  ctx.fillStyle = '#9c6f48';
  for (const [sx, sy] of [[55, 52], [60, 56], [56, 60], [62, 61], [52, 57]]) ellipse(ctx, sx, sy + lift, 1.4, 1.8);
  // Wing: folded, or half open for the hop.
  ctx.fillStyle = '#5a3d29';
  if (hop) {
    ctx.beginPath();
    ctx.moveTo(38, 46 + lift); ctx.quadraticCurveTo(24, 26 + lift, 14, 32 + lift); ctx.quadraticCurveTo(26, 46 + lift, 40, 54 + lift);
    ctx.fill();
  } else {
    ellipse(ctx, 40, 52, 13, 8, -0.2);
  }
  // Big head with downy tufts, a yellow gape and a bright eye.
  ctx.fillStyle = '#7d5a3e';
  ellipse(ctx, 64, 32 + lift, 13, 12);
  ctx.strokeStyle = '#a07a58';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(60, 21 + lift); ctx.lineTo(57, 15 + lift); ctx.moveTo(65, 20 + lift); ctx.lineTo(66, 13 + lift);
  ctx.stroke();
  ctx.fillStyle = '#f2c84a';
  ctx.beginPath();
  ctx.moveTo(74, 31 + lift); ctx.lineTo(84, 34 + lift); ctx.lineTo(74, 37 + lift);
  ctx.fill();
  ctx.fillStyle = '#1b1612';
  ellipse(ctx, 69, 29 + lift, 2.4, 2.6);
  ctx.fillStyle = '#ffffff';
  ellipse(ctx, 69.8, 28 + lift, 0.8, 0.8);
  ctx.restore();
}

// A street musician seated on a crate with a guitar, facing right, his open case before him.
// strumDown moves the strumming hand down across the strings.
function drawStreetMusician(ctx, width, height, strumDown) {
  ctx.save();
  ctx.scale(width / 192, height / 256);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const outline = '#2a1a12';
  // Open guitar case on the stones, with a few coins.
  ctx.fillStyle = '#3b2418';
  ctx.beginPath();
  ctx.roundRect(112, 236, 74, 14, 6);
  ctx.fill();
  ctx.fillStyle = '#7a2f3a';
  ctx.beginPath();
  ctx.roundRect(116, 238, 66, 9, 4);
  ctx.fill();
  ctx.fillStyle = '#f0c75a';
  for (const [cx, cy] of [[132, 242], [146, 241], [160, 243], [151, 244]]) ellipse(ctx, cx, cy, 3, 2);
  // Wooden crate seat.
  const crate = ctx.createLinearGradient(0, 176, 0, 252);
  crate.addColorStop(0, '#a5784a');
  crate.addColorStop(1, '#6e4a2c');
  ctx.fillStyle = crate;
  ctx.fillRect(30, 178, 64, 74);
  ctx.strokeStyle = '#4c3220';
  ctx.lineWidth = 2;
  for (const y of [196, 214, 232]) { ctx.beginPath(); ctx.moveTo(30, y); ctx.lineTo(94, y); ctx.stroke(); }
  ctx.strokeRect(30, 178, 64, 74);
  // Trousers: thigh forward along the crate top, shin down to a boot.
  ctx.fillStyle = '#4a3a30';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(52, 160); ctx.lineTo(108, 164); ctx.lineTo(112, 186); ctx.lineTo(58, 186);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(96, 170); ctx.lineTo(114, 168); ctx.lineTo(116, 238); ctx.lineTo(100, 238);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#2e1c14';
  ctx.beginPath();
  ctx.moveTo(98, 234); ctx.lineTo(118, 234); ctx.quadraticCurveTo(132, 238, 130, 250); ctx.lineTo(98, 250);
  ctx.closePath(); ctx.fill();
  // Coat: deep teal, a little hunched over the guitar.
  const coat = ctx.createLinearGradient(40, 80, 100, 180);
  coat.addColorStop(0, '#3f6e6a');
  coat.addColorStop(1, '#264a48');
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(56, 84);
  ctx.quadraticCurveTo(84, 80, 92, 96);
  ctx.lineTo(98, 172);
  ctx.lineTo(44, 178);
  ctx.quadraticCurveTo(38, 120, 56, 84);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // Scarf.
  ctx.fillStyle = '#c4823a';
  ctx.beginPath();
  ctx.moveTo(58, 82); ctx.quadraticCurveTo(76, 90, 90, 84); ctx.lineTo(88, 94); ctx.quadraticCurveTo(74, 98, 60, 92);
  ctx.closePath(); ctx.fill();
  // Head: warm skin, short beard, rust flat cap with its brim to the front.
  ctx.fillStyle = '#d9a37e';
  ellipse(ctx, 80, 62, 15, 17);
  ctx.fillStyle = '#5a3a28';
  ctx.beginPath();
  ctx.moveTo(68, 66); ctx.quadraticCurveTo(78, 86, 94, 68); ctx.quadraticCurveTo(84, 76, 68, 66);
  ctx.fill();
  ctx.fillStyle = '#1e1510';
  ellipse(ctx, 88, 58, 1.8, 2.2);
  ctx.fillStyle = '#8f4a2c';
  ctx.beginPath();
  ctx.moveTo(62, 52); ctx.quadraticCurveTo(76, 36, 96, 46); ctx.lineTo(104, 50); ctx.quadraticCurveTo(84, 54, 64, 56);
  ctx.closePath(); ctx.fill();
  // Guitar on his lap: body, sound hole, neck reaching forward and up.
  ctx.save();
  ctx.translate(96, 150);
  ctx.rotate(-0.42);
  ctx.fillStyle = '#5a3420';
  ctx.fillRect(18, -5, 64, 10);
  ctx.fillStyle = '#3a2216';
  ctx.fillRect(80, -7, 14, 14);
  const wood = ctx.createRadialGradient(-6, 0, 4, -6, 0, 40);
  wood.addColorStop(0, '#f0b765');
  wood.addColorStop(1, '#b8692e');
  ctx.fillStyle = wood;
  ctx.strokeStyle = outline;
  ctx.beginPath();
  ctx.ellipse(-22, 0, 24, 22, 0, 0, Math.PI * 2);
  ctx.ellipse(8, 0, 17, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a170e';
  ellipse(ctx, 0, 0, 6, 6);
  ctx.strokeStyle = '#f6e6c4';
  ctx.lineWidth = 0.8;
  for (const dy of [-3, -1, 1, 3]) { ctx.beginPath(); ctx.moveTo(-30, dy * 0.8); ctx.lineTo(90, dy * 0.8); ctx.stroke(); }
  ctx.restore();
  // Fretting arm reaching along the neck.
  ctx.strokeStyle = '#34605c';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(84, 100); ctx.quadraticCurveTo(116, 118, 150, 112);
  ctx.stroke();
  ctx.fillStyle = '#d9a37e';
  ellipse(ctx, 154, 110, 6, 5);
  // Strumming arm over the sound hole.
  ctx.strokeStyle = '#2f5754';
  ctx.beginPath();
  ctx.moveTo(62, 108);
  ctx.quadraticCurveTo(70, 140, strumDown ? 96 : 92, strumDown ? 160 : 140);
  ctx.stroke();
  ctx.fillStyle = '#d9a37e';
  ellipse(ctx, strumDown ? 98 : 94, strumDown ? 163 : 142, 6, 6);
  ctx.restore();
}

function effectTextureFromCanvas(surface) {
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

function effectTexture(paint, width = 96, height = width) {
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  paint(surface.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

function createFallbackTexture(clearColorHex = 0x352619) {
  const surface = document.createElement('canvas');
  surface.width = 128;
  surface.height = 64;
  const ctx = surface.getContext('2d');
  const base = new THREE.Color(clearColorHex);
  const sky = base.clone().lerp(new THREE.Color(0x9ab3c9), 0.38);
  const grad = ctx.createLinearGradient(0, 0, 0, surface.height);
  grad.addColorStop(0, '#' + sky.getHexString());
  grad.addColorStop(0.75, '#' + base.getHexString());
  grad.addColorStop(1, '#' + base.clone().multiplyScalar(0.7).getHexString());
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, surface.width, surface.height);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// --- Procedural painterly particle & atmospheric textures ---

function drawPollen(ctx, size) {
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,241,183,.92)');
  g.addColorStop(0.28, 'rgba(246,195,113,.62)');
  g.addColorStop(1, 'rgba(251,208,145,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

function drawSparkle(ctx, size) {
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, 'rgba(255,252,235,0.95)');
  g.addColorStop(0.25, 'rgba(255,232,170,0.68)');
  g.addColorStop(0.6, 'rgba(220,240,255,0.18)');
  g.addColorStop(1, 'rgba(220,240,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

// An out-of-focus light: a soft disc with a slightly brighter rim, like lens bokeh.
function drawBokeh(ctx, size) {
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, 'rgba(255,246,224,0.5)');
  g.addColorStop(0.55, 'rgba(255,240,210,0.46)');
  g.addColorStop(0.78, 'rgba(255,236,200,0.5)');
  g.addColorStop(0.92, 'rgba(255,232,196,0.16)');
  g.addColorStop(1, 'rgba(255,232,196,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

function drawSoftHalo(ctx, size) {
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, 'rgba(255,236,184,0.85)');
  g.addColorStop(0.32, 'rgba(255,190,96,0.42)');
  g.addColorStop(0.68, 'rgba(240,140,60,0.12)');
  g.addColorStop(1, 'rgba(240,140,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

function drawCloudWisp(ctx, w, h) {
  const puffs = [
    [0.24, 0.58, 0.20, 0.24, 0.45],
    [0.42, 0.46, 0.24, 0.30, 0.65],
    [0.58, 0.50, 0.22, 0.27, 0.58],
    [0.74, 0.60, 0.19, 0.21, 0.42],
    [0.50, 0.62, 0.32, 0.18, 0.50],
  ];
  for (const [cx, cy, rx, ry, alpha] of puffs) {
    ctx.save();
    ctx.translate(w * cx, h * cy);
    ctx.scale(1, ry / rx);
    const r = w * rx;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, `rgba(255,251,244,${alpha})`);
    g.addColorStop(0.55, `rgba(250,244,234,${alpha * 0.55})`);
    g.addColorStop(1, 'rgba(250,244,234,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawLightShaft(ctx, w, h) {
  const horiz = ctx.createLinearGradient(0, 0, w, 0);
  horiz.addColorStop(0, 'rgba(255,244,210,0)');
  horiz.addColorStop(0.32, 'rgba(255,244,210,0.42)');
  horiz.addColorStop(0.5, 'rgba(255,248,224,0.85)');
  horiz.addColorStop(0.68, 'rgba(255,244,210,0.42)');
  horiz.addColorStop(1, 'rgba(255,244,210,0)');
  ctx.fillStyle = horiz;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'destination-in';
  const vert = ctx.createLinearGradient(0, 0, 0, h);
  vert.addColorStop(0, 'rgba(0,0,0,0)');
  vert.addColorStop(0.18, 'rgba(0,0,0,0.95)');
  vert.addColorStop(0.68, 'rgba(0,0,0,0.55)');
  vert.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
}

function drawMistPuff(ctx, size) {
  const half = size / 2;
  const blobs = [
    [0.5, 0.54, 0.44, 0.55],
    [0.36, 0.58, 0.30, 0.40],
    [0.64, 0.56, 0.30, 0.40],
  ];
  for (const [cx, cy, r, a] of blobs) {
    const g = ctx.createRadialGradient(size * cx, size * cy, 0, size * cx, size * cy, size * r);
    g.addColorStop(0, `rgba(244,250,252,${a})`);
    g.addColorStop(0.55, `rgba(225,240,246,${a * 0.45})`);
    g.addColorStop(1, 'rgba(225,240,246,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
}

function drawShootingStar(ctx, w, h) {
  const cy = h * 0.5;
  const grad = ctx.createLinearGradient(w * 0.04, cy, w * 0.94, cy);
  grad.addColorStop(0, 'rgba(200,224,255,0)');
  grad.addColorStop(0.55, 'rgba(218,236,255,0.38)');
  grad.addColorStop(0.88, 'rgba(255,250,235,0.92)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.04, cy);
  ctx.quadraticCurveTo(w * 0.72, cy - h * 0.14, w * 0.93, cy);
  ctx.quadraticCurveTo(w * 0.72, cy + h * 0.14, w * 0.04, cy);
  ctx.fill();
  const head = ctx.createRadialGradient(w * 0.90, cy, 0, w * 0.90, cy, h * 0.42);
  head.addColorStop(0, 'rgba(255,255,248,1)');
  head.addColorStop(0.4, 'rgba(220,238,255,0.5)');
  head.addColorStop(1, 'rgba(220,238,255,0)');
  ctx.fillStyle = head;
  ctx.fillRect(w * 0.75, 0, w * 0.25, h);
}

function drawDistantBird(ctx, w, h) {
  ctx.strokeStyle = 'rgba(42,48,58,0.82)';
  ctx.lineWidth = Math.max(2, h * 0.085);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.10, h * 0.56);
  ctx.quadraticCurveTo(w * 0.30, h * 0.26, w * 0.50, h * 0.52);
  ctx.quadraticCurveTo(w * 0.70, h * 0.26, w * 0.90, h * 0.56);
  ctx.stroke();
}

function drawKoi(ctx, w, h) {
  // Painterly top-down koi silhouette facing +X
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  const bodyGrad = ctx.createLinearGradient(-w * 0.35, 0, w * 0.36, 0);
  bodyGrad.addColorStop(0, 'rgba(232,126,64,0.85)');
  bodyGrad.addColorStop(0.45, 'rgba(250,242,232,0.92)');
  bodyGrad.addColorStop(0.75, 'rgba(238,108,52,0.92)');
  bodyGrad.addColorStop(1, 'rgba(250,185,96,0.92)');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.36, 0);
  ctx.bezierCurveTo(w * 0.28, -h * 0.26, -w * 0.05, -h * 0.24, -w * 0.26, -h * 0.05);
  ctx.lineTo(-w * 0.42, -h * 0.22);
  ctx.quadraticCurveTo(-w * 0.34, 0, -w * 0.42, h * 0.22);
  ctx.lineTo(-w * 0.26, h * 0.05);
  ctx.bezierCurveTo(-w * 0.05, h * 0.24, w * 0.28, h * 0.26, w * 0.36, 0);
  ctx.fill();
  // Soft pectoral fins
  ctx.fillStyle = 'rgba(255,245,230,0.45)';
  ctx.beginPath();
  ctx.ellipse(w * 0.10, -h * 0.23, w * 0.09, h * 0.07, -0.45, 0, Math.PI * 2);
  ctx.ellipse(w * 0.10, h * 0.23, w * 0.09, h * 0.07, 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLeaf(ctx, size) {
  const g = ctx.createLinearGradient(size * 0.15, size * 0.8, size * 0.88, size * 0.25);
  g.addColorStop(0, '#a74c25');
  g.addColorStop(0.65, '#cc7035');
  g.addColorStop(1, '#f5b66a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(size * 0.10, size * 0.91);
  ctx.bezierCurveTo(size * 0.17, size * 0.43, size * 0.29, size * 0.23, size * 0.54, size * 0.32);
  ctx.bezierCurveTo(size * 0.70, size * 0.29, size * 0.84, size * 0.14, size * 0.93, size * 0.10);
  ctx.bezierCurveTo(size * 0.79, size * 0.53, size * 0.53, size * 0.91, size * 0.10, size * 0.91);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,212,152,.52)';
  ctx.lineWidth = size * 0.027;
  ctx.beginPath();
  ctx.moveTo(size * 0.10, size * 0.92);
  ctx.quadraticCurveTo(size * 0.61, size * 0.63, size * 0.83, size * 0.24);
  ctx.stroke();
}

function drawBambooLeaf(ctx, size) {
  const g = ctx.createLinearGradient(size * 0.1, size * 0.85, size * 0.9, size * 0.15);
  g.addColorStop(0, '#3e6e48');
  g.addColorStop(0.55, '#6aa068');
  g.addColorStop(1, '#a9d18e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(size * 0.08, size * 0.88);
  ctx.quadraticCurveTo(size * 0.34, size * 0.30, size * 0.92, size * 0.12);
  ctx.quadraticCurveTo(size * 0.66, size * 0.68, size * 0.08, size * 0.88);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220,245,205,0.45)';
  ctx.lineWidth = size * 0.022;
  ctx.beginPath();
  ctx.moveTo(size * 0.12, size * 0.84);
  ctx.quadraticCurveTo(size * 0.50, size * 0.48, size * 0.86, size * 0.18);
  ctx.stroke();
}

function drawBlossomPetal(ctx, size) {
  const g = ctx.createRadialGradient(size * 0.42, size * 0.42, size * 0.05, size * 0.5, size * 0.5, size * 0.46);
  g.addColorStop(0, '#fff2f5');
  g.addColorStop(0.55, '#f9c7d5');
  g.addColorStop(1, '#e896ae');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(size * 0.50, size * 0.86);
  ctx.bezierCurveTo(size * 0.16, size * 0.68, size * 0.16, size * 0.24, size * 0.44, size * 0.14);
  ctx.quadraticCurveTo(size * 0.50, size * 0.24, size * 0.56, size * 0.14);
  ctx.bezierCurveTo(size * 0.84, size * 0.24, size * 0.84, size * 0.68, size * 0.50, size * 0.86);
  ctx.fill();
}

function drawWing(ctx, size) {
  ctx.scale(size, size);
  const g = ctx.createLinearGradient(0.2, 0.8, 0.83, 0.18);
  g.addColorStop(0, '#905327');
  g.addColorStop(0.42, '#dc983f');
  g.addColorStop(0.82, '#ffcf78');
  g.addColorStop(1, '#9a5b28');
  ctx.fillStyle = g;
  ctx.strokeStyle = '#76401e';
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  ctx.moveTo(0.08, 0.82);
  ctx.bezierCurveTo(0.04, 0.31, 0.31, 0.08, 0.8, 0.07);
  ctx.bezierCurveTo(1.07, 0.19, 0.81, 0.61, 0.43, 0.65);
  ctx.bezierCurveTo(0.64, 0.84, 0.18, 0.96, 0.08, 0.82);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(126,65,33,.65)';
  ctx.lineWidth = 0.012;
  ctx.beginPath();
  ctx.moveTo(0.08, 0.82);
  ctx.quadraticCurveTo(0.25, 0.49, 0.74, 0.16);
  ctx.stroke();
}

// --- Procedural painterly foreground silhouette textures ---

function drawGrassCluster(ctx, w, h, palette, seed = 101, addPetals = false, addStones = false) {
  const rng = seededRandom(seed);
  if (addStones) {
    for (let s = 0; s < 2; s++) {
      const sx = w * (0.28 + s * 0.36 + rng() * 0.12);
      const sy = h * (0.88 + rng() * 0.04);
      ctx.fillStyle = palette.stone || '#263042';
      ctx.beginPath();
      ctx.ellipse(sx, sy, w * (0.12 + rng() * 0.06), h * (0.09 + rng() * 0.04), (rng() - 0.5) * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const blades = 15;
  for (let i = 0; i < blades; i++) {
    const t = i / (blades - 1);
    const bx = w * (0.14 + t * 0.72 + (rng() - 0.5) * 0.06);
    const lean = (t - 0.5) * w * 0.52 + (rng() - 0.5) * w * 0.18;
    const bh = h * (0.42 + rng() * 0.48);
    const bw = w * (0.022 + rng() * 0.024);
    const g = ctx.createLinearGradient(bx, h, bx + lean, h - bh);
    g.addColorStop(0, palette.base);
    g.addColorStop(0.55, i % 3 === 0 ? palette.midAlt : palette.mid);
    g.addColorStop(1, palette.tip);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bx - bw, h);
    ctx.quadraticCurveTo(bx + lean * 0.35 - bw * 0.5, h - bh * 0.55, bx + lean, h - bh);
    ctx.quadraticCurveTo(bx + lean * 0.45 + bw * 0.5, h - bh * 0.52, bx + bw, h);
    ctx.closePath();
    ctx.fill();
  }
  if (addPetals) {
    for (let p = 0; p < 5; p++) {
      ctx.fillStyle = p % 2 === 0 ? 'rgba(248,198,214,0.88)' : 'rgba(255,228,236,0.82)';
      ctx.beginPath();
      ctx.ellipse(w * (0.20 + rng() * 0.60), h * (0.76 + rng() * 0.18), w * 0.032, h * 0.022, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawMossFern(ctx, w, h) {
  const fronds = [
    [-0.28, 0.84, -0.52],
    [0.02, 0.92, 0.05],
    [0.30, 0.80, 0.48],
  ];
  for (const [dx, len, curl] of fronds) {
    const bx = w * 0.5;
    const by = h * 0.98;
    const tx = bx + w * dx;
    const ty = by - h * len;
    ctx.strokeStyle = '#25432c';
    ctx.lineWidth = w * 0.022;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + w * curl * 0.3, by - h * len * 0.55, tx, ty);
    ctx.stroke();

    const leaflets = 9;
    for (let i = 1; i < leaflets; i++) {
      const f = i / leaflets;
      const px = (1 - f) * (1 - f) * bx + 2 * (1 - f) * f * (bx + w * curl * 0.3) + f * f * tx;
      const py = (1 - f) * (1 - f) * by + 2 * (1 - f) * f * (by - h * len * 0.55) + f * f * ty;
      const size = (1 - f * 0.65) * w * 0.13;
      ctx.fillStyle = i % 2 === 0 ? '#2f5936' : '#427345';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(px + side * size * 0.55, py, size * 0.62, size * 0.22, side * 0.35 + curl * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawBambooStalk(ctx, w, h) {
  const sx = w * 0.5;
  const sw = w * 0.15;
  const g = ctx.createLinearGradient(sx - sw, 0, sx + sw, 0);
  g.addColorStop(0, '#1e3a25');
  g.addColorStop(0.38, '#3d6b42');
  g.addColorStop(0.75, '#598a55');
  g.addColorStop(1, '#26472c');
  ctx.fillStyle = g;
  ctx.fillRect(sx - sw * 0.5, 0, sw, h);

  // Bamboo culm nodes
  for (let y = h * 0.14; y < h; y += h * 0.21) {
    ctx.fillStyle = '#1b3320';
    ctx.fillRect(sx - sw * 0.58, y, sw * 1.16, h * 0.016);
    ctx.fillStyle = 'rgba(176,216,148,0.42)';
    ctx.fillRect(sx - sw * 0.52, y - h * 0.01, sw * 1.04, h * 0.008);
  }

  // Slender side leaf sprays
  const sprays = [
    [0.24, -1, -0.45],
    [0.24, -1, -0.18],
    [0.45, 1, 0.35],
    [0.45, 1, 0.65],
    [0.66, -1, -0.35],
  ];
  for (const [ry, dir, ang] of sprays) {
    ctx.save();
    ctx.translate(sx + dir * sw * 0.4, h * ry);
    ctx.rotate(ang);
    ctx.fillStyle = dir < 0 ? '#2f5734' : '#3d6e41';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(dir * w * 0.22, -h * 0.03, dir * w * 0.42, h * 0.02);
    ctx.quadraticCurveTo(dir * w * 0.20, h * 0.05, 0, 0);
    ctx.fill();
    ctx.restore();
  }
}

function drawCherryBough(ctx, w, h) {
  // Painterly overhanging cherry blossom bough anchored near top-left
  ctx.strokeStyle = '#3f282a';
  ctx.lineWidth = h * 0.055;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.14);
  ctx.quadraticCurveTo(w * 0.42, h * 0.24, w * 0.86, h * 0.54);
  ctx.stroke();

  ctx.lineWidth = h * 0.03;
  ctx.beginPath();
  ctx.moveTo(w * 0.34, h * 0.22);
  ctx.quadraticCurveTo(w * 0.56, h * 0.46, w * 0.66, h * 0.68);
  ctx.stroke();

  const clusters = [
    [0.18, 0.20, 0.14], [0.34, 0.26, 0.16], [0.48, 0.32, 0.15],
    [0.64, 0.42, 0.16], [0.78, 0.52, 0.14], [0.56, 0.52, 0.14],
    [0.66, 0.64, 0.12], [0.86, 0.56, 0.11],
  ];
  for (const [cx, cy, r] of clusters) {
    const g = ctx.createRadialGradient(w * cx, h * cy, 0, w * cx, h * cy, h * r);
    g.addColorStop(0, 'rgba(255,235,241,0.94)');
    g.addColorStop(0.55, 'rgba(244,185,204,0.88)');
    g.addColorStop(1, 'rgba(218,136,164,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(w * cx, h * cy, h * r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSongbird(ctx, w, h) {
  // Painterly warm-breasted robin/fledgling gliding right
  ctx.save();
  ctx.translate(w * 0.5, h * 0.56);
  // Tail
  ctx.fillStyle = '#5c4334';
  ctx.beginPath();
  ctx.moveTo(-w * 0.16, 0);
  ctx.lineTo(-w * 0.42, -h * 0.10);
  ctx.lineTo(-w * 0.38, h * 0.08);
  ctx.closePath();
  ctx.fill();
  // Upper wing
  ctx.fillStyle = '#73533e';
  ctx.beginPath();
  ctx.moveTo(-w * 0.08, -h * 0.06);
  ctx.quadraticCurveTo(-w * 0.20, -h * 0.44, w * 0.08, -h * 0.36);
  ctx.quadraticCurveTo(w * 0.14, -h * 0.18, w * 0.06, -h * 0.04);
  ctx.closePath();
  ctx.fill();
  // Body & warm rust breast
  const body = ctx.createLinearGradient(-w * 0.18, -h * 0.14, w * 0.22, h * 0.18);
  body.addColorStop(0, '#6e4e3a');
  body.addColorStop(0.5, '#c96f3c');
  body.addColorStop(1, '#e89658');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.22, h * 0.15, -0.1, 0, Math.PI * 2);
  ctx.fill();
  // Head
  ctx.fillStyle = '#684836';
  ctx.beginPath();
  ctx.arc(w * 0.20, -h * 0.07, h * 0.12, 0, Math.PI * 2);
  ctx.fill();
  // Tiny beak & eye
  ctx.fillStyle = '#e5b254';
  ctx.beginPath();
  ctx.moveTo(w * 0.29, -h * 0.09);
  ctx.lineTo(w * 0.40, -h * 0.05);
  ctx.lineTo(w * 0.29, -h * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1f1612';
  ctx.beginPath();
  ctx.arc(w * 0.23, -h * 0.09, h * 0.025, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCanalBird(ctx, w, h) {
  // Graceful cream-white canal bird gliding right
  ctx.save();
  ctx.translate(w * 0.5, h * 0.56);
  ctx.fillStyle = 'rgba(220,228,236,0.90)';
  ctx.beginPath();
  ctx.moveTo(-w * 0.06, -h * 0.05);
  ctx.quadraticCurveTo(-w * 0.22, -h * 0.46, w * 0.10, -h * 0.34);
  ctx.quadraticCurveTo(w * 0.12, -h * 0.14, w * 0.05, -h * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fbfaf6';
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.24, h * 0.12, -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d4dce4';
  ctx.beginPath();
  ctx.moveTo(-w * 0.18, 0);
  ctx.lineTo(-w * 0.40, -h * 0.06);
  ctx.lineTo(-w * 0.36, h * 0.07);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e3a64f';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, -h * 0.03);
  ctx.lineTo(w * 0.34, 0);
  ctx.lineTo(w * 0.22, h * 0.03);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPaperLantern(ctx, w, h) {
  // Warm glowing golden paper lantern with wood rims & subtle ribs
  const g = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.04, w * 0.5, h * 0.5, w * 0.42);
  g.addColorStop(0, '#fff7d4');
  g.addColorStop(0.5, '#ffca6b');
  g.addColorStop(1, '#e08636');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(w * 0.20, h * 0.16, w * 0.60, h * 0.66, w * 0.18);
  ctx.fill();
  // Subtle horizontal ribs
  ctx.strokeStyle = 'rgba(155,78,28,0.28)';
  ctx.lineWidth = Math.max(1, h * 0.02);
  for (const ry of [0.34, 0.50, 0.66]) {
    ctx.beginPath();
    ctx.moveTo(w * 0.21, h * ry);
    ctx.lineTo(w * 0.79, h * ry);
    ctx.stroke();
  }
  // Wooden top & bottom rims
  ctx.fillStyle = '#4f2c1c';
  ctx.fillRect(w * 0.29, h * 0.12, w * 0.42, h * 0.07);
  ctx.fillRect(w * 0.32, h * 0.80, w * 0.36, h * 0.06);
}

function drawMusicNote(ctx, size) {
  ctx.save();
  ctx.shadowColor = 'rgba(72,42,14,0.55)';
  ctx.shadowBlur = size * 0.12;
  ctx.fillStyle = '#fff0b3';
  ctx.strokeStyle = '#ffdf78';
  ctx.lineWidth = size * 0.105;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(size * 0.35, size * 0.72, size * 0.19, size * 0.145, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(size * 0.50, size * 0.68);
  ctx.lineTo(size * 0.50, size * 0.17);
  ctx.quadraticCurveTo(size * 0.78, size * 0.24, size * 0.74, size * 0.46);
  ctx.stroke();
  ctx.restore();
}

function drawShimmerStreak(ctx, w, h) {
  const cy = h * 0.5;
  const g = ctx.createLinearGradient(0, cy, w, cy);
  g.addColorStop(0, 'rgba(255,248,225,0)');
  g.addColorStop(0.25, 'rgba(255,248,225,0.45)');
  g.addColorStop(0.5, 'rgba(255,252,238,0.88)');
  g.addColorStop(0.75, 'rgba(255,248,225,0.45)');
  g.addColorStop(1, 'rgba(255,248,225,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, cy, w * 0.48, h * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawGondola(ctx, w, h) {
  // Painterly Venetian gondola facing right (+X): curved dark-wood hull, graceful ferro prow, warm lantern
  // Soft water reflection beneath keel
  ctx.fillStyle = 'rgba(24,42,48,0.28)';
  ctx.beginPath();
  ctx.ellipse(w * 0.50, h * 0.86, w * 0.36, h * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle cushioned seat
  ctx.fillStyle = '#8b3d35';
  ctx.beginPath();
  ctx.roundRect(w * 0.40, h * 0.54, w * 0.18, h * 0.14, 4);
  ctx.fill();
  ctx.fillStyle = '#cfa052';
  ctx.fillRect(w * 0.41, h * 0.53, w * 0.16, h * 0.03);

  // Curved mahogany hull
  const hull = ctx.createLinearGradient(0, h * 0.45, 0, h * 0.84);
  hull.addColorStop(0, '#5a3a29');
  hull.addColorStop(0.55, '#3b2419');
  hull.addColorStop(1, '#241610');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(w * 0.08, h * 0.46);
  ctx.quadraticCurveTo(w * 0.16, h * 0.68, w * 0.30, h * 0.66);
  ctx.lineTo(w * 0.72, h * 0.65);
  ctx.quadraticCurveTo(w * 0.84, h * 0.64, w * 0.90, h * 0.36);
  ctx.quadraticCurveTo(w * 0.91, h * 0.68, w * 0.78, h * 0.80);
  ctx.quadraticCurveTo(w * 0.50, h * 0.86, w * 0.22, h * 0.79);
  ctx.quadraticCurveTo(w * 0.10, h * 0.70, w * 0.08, h * 0.46);
  ctx.closePath();
  ctx.fill();

  // Warm wood rim highlight
  ctx.strokeStyle = 'rgba(214,166,112,0.55)';
  ctx.lineWidth = Math.max(1.5, h * 0.02);
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h * 0.58);
  ctx.quadraticCurveTo(w * 0.50, h * 0.70, w * 0.85, h * 0.56);
  ctx.stroke();

  // Ferro metal prow crest on right bow
  ctx.strokeStyle = '#c8c4bc';
  ctx.lineWidth = Math.max(2, h * 0.025);
  ctx.beginPath();
  ctx.moveTo(w * 0.88, h * 0.44);
  ctx.quadraticCurveTo(w * 0.94, h * 0.32, w * 0.90, h * 0.24);
  ctx.stroke();

  // Small warm glowing bow lantern
  const lx = w * 0.82;
  const ly = h * 0.48;
  const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, h * 0.15);
  lg.addColorStop(0, 'rgba(255,244,196,0.98)');
  lg.addColorStop(0.4, 'rgba(255,196,94,0.72)');
  lg.addColorStop(1, 'rgba(255,170,64,0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.arc(lx, ly, h * 0.15, 0, Math.PI * 2);
  ctx.fill();
}

const REAL_CONSTELLATIONS = Object.freeze([
  {
    name: 'Orion',
    stars: [
      [0.44, 0.24, 1.00, '#ffcf9e'], // Betelgeuse (left shoulder, warm)
      [0.56, 0.27, 0.86, '#dcebff'], // Bellatrix (right shoulder)
      [0.50, 0.16, 0.56, '#e8f0ff'], // Meissa (head)
      [0.47, 0.49, 0.85, '#e2eeff'], // Alnitak (belt left)
      [0.50, 0.47, 0.90, '#e8f2ff'], // Alnilam (belt center)
      [0.53, 0.45, 0.82, '#e2eeff'], // Mintaka (belt right)
      [0.45, 0.72, 0.76, '#e2eeff'], // Saiph (left foot)
      [0.57, 0.70, 1.00, '#d2e8ff'], // Rigel (right foot, bright blue-white)
    ],
    edges: [[2, 0], [2, 1], [0, 1], [0, 3], [1, 5], [3, 4], [4, 5], [3, 6], [5, 7], [6, 7]],
  },
  {
    name: 'Ursa Major',
    stars: [
      [0.34, 0.34, 0.94, '#ffe6be'], // Dubhe
      [0.36, 0.54, 0.85, '#e4f0ff'], // Merak
      [0.48, 0.56, 0.80, '#e6f0ff'], // Phecda
      [0.49, 0.39, 0.66, '#e6f0ff'], // Megrez
      [0.57, 0.35, 0.95, '#eef5ff'], // Alioth
      [0.64, 0.30, 0.88, '#e8f2ff'], // Mizar
      [0.72, 0.37, 0.92, '#dcebff'], // Alkaid
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]],
  },
  {
    name: 'Cassiopeia',
    stars: [
      [0.34, 0.34, 0.86, '#fff0d2'], // Caph
      [0.42, 0.58, 0.96, '#ffd8a0'], // Schedar (warm gold)
      [0.51, 0.40, 0.92, '#dcebff'], // Gamma Cas
      [0.59, 0.60, 0.82, '#e6f0ff'], // Ruchbah
      [0.67, 0.32, 0.72, '#e0ecff'], // Segin
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4]],
  },
  {
    name: 'Cygnus',
    stars: [
      [0.50, 0.18, 1.00, '#eef6ff'], // Deneb (top/tail)
      [0.50, 0.44, 0.90, '#fff2d6'], // Sadr (center)
      [0.50, 0.74, 0.80, '#ffdfa8'], // Albireo (head/bottom)
      [0.38, 0.40, 0.82, '#ffe8c2'], // Gienah (left wing)
      [0.29, 0.48, 0.64, '#e6f0ff'], // Left wingtip
      [0.62, 0.40, 0.80, '#e2eeff'], // Delta Cyg (right wing)
      [0.71, 0.47, 0.64, '#e6f0ff'], // Right wingtip
    ],
    edges: [[0, 1], [1, 2], [4, 3], [3, 1], [1, 5], [5, 6]],
  },
  {
    name: 'Leo',
    stars: [
      [0.37, 0.60, 1.00, '#d8ebff'], // Regulus (bright blue-white)
      [0.38, 0.45, 0.68, '#e8f0ff'], // Eta Leonis
      [0.42, 0.35, 0.92, '#ffdba0'], // Algieba (warm gold)
      [0.40, 0.24, 0.72, '#e8f0ff'], // Adhafera
      [0.33, 0.21, 0.70, '#ffe8c2'], // Rasalas
      [0.31, 0.30, 0.74, '#ffe0b0'], // Algenubi
      [0.57, 0.39, 0.82, '#e8f2ff'], // Zosma
      [0.55, 0.56, 0.74, '#e6f0ff'], // Chertan
      [0.70, 0.50, 0.92, '#e2eeff'], // Denebola
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 8], [8, 7], [7, 0], [6, 7]],
  },
  {
    name: 'Scorpius',
    stars: [
      [0.32, 0.26, 0.80, '#e2eeff'], // Graffias
      [0.34, 0.37, 0.82, '#dcebff'], // Dschubba
      [0.37, 0.47, 0.72, '#e2eeff'], // Pi Sco
      [0.45, 0.42, 1.00, '#ffae7a'], // Antares (brilliant amber-red heart)
      [0.52, 0.54, 0.78, '#ffe2b8'], // Epsilon Sco
      [0.55, 0.68, 0.74, '#e6f0ff'], // Zeta Sco
      [0.62, 0.72, 0.86, '#fff0cc'], // Sargas
      [0.68, 0.62, 0.95, '#dcebff'], // Shaula (stinger)
      [0.65, 0.56, 0.76, '#e2eeff'], // Lesath
    ],
    edges: [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8]],
  },
  {
    name: 'Lyra',
    stars: [
      [0.43, 0.26, 1.00, '#d8ecff'], // Vega (brilliant blue-white)
      [0.52, 0.22, 0.70, '#e6f0ff'], // Epsilon Lyrae
      [0.48, 0.39, 0.74, '#e6f0ff'], // Zeta Lyrae
      [0.58, 0.43, 0.70, '#ffe4b8'], // Delta Lyrae
      [0.45, 0.62, 0.82, '#e2eeff'], // Sheliak
      [0.55, 0.66, 0.84, '#e4f0ff'], // Sulafat
    ],
    edges: [[0, 1], [0, 2], [1, 2], [2, 3], [3, 5], [5, 4], [4, 2]],
  },
]);

function paintConstellation(ctx, w, h, def) {
  ctx.clearRect(0, 0, w, h);
  if (!def) return;
  const stars = def.stars;

  // Delicate hair-thin translucent silver-gold connecting lines
  ctx.strokeStyle = 'rgba(226,236,252,0.34)';
  ctx.lineWidth = 1.0;
  ctx.lineCap = 'round';
  for (const [a, b] of def.edges) {
    const sa = stars[a];
    const sb = stars[b];
    ctx.beginPath();
    ctx.moveTo(w * sa[0], h * sa[1]);
    ctx.lineTo(w * sb[0], h * sb[1]);
    ctx.stroke();
  }

  // Tiny crisp pinpoint stars with realistic relative brightness & color
  for (const [nx, ny, mag, tint] of stars) {
    const x = w * nx;
    const y = h * ny;
    const haloR = 3.2 + mag * 4.2;
    const coreR = 1.0 + mag * 1.25;
    const g = ctx.createRadialGradient(x, y, 0, x, y, haloR);
    g.addColorStop(0, 'rgba(255,253,245,0.98)');
    g.addColorStop(0.35, tint + '88');
    g.addColorStop(1, 'rgba(210,226,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle delicate 4-point cross-glint for brightest stars (Vega, Rigel, Betelgeuse, Antares, Deneb, Regulus)
    if (mag >= 0.94) {
      ctx.strokeStyle = 'rgba(255,252,240,0.48)';
      ctx.lineWidth = 0.8;
      const arm = 4.5 + mag * 3.5;
      ctx.beginPath();
      ctx.moveTo(x - arm, y);
      ctx.lineTo(x + arm, y);
      ctx.moveTo(x, y - arm);
      ctx.lineTo(x, y + arm);
      ctx.stroke();
    }

    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.arc(x, y, coreR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle translucent serif constellation name label softly below the formation
  ctx.font = 'italic 15px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(228,238,254,0.52)';
  ctx.fillText(def.name, w * 0.50, h * 0.88);
}

function drawRippleRing(ctx, w, h) {
  ctx.strokeStyle = 'rgba(220,248,242,0.72)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.5, w * 0.42, h * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(220,248,242,0.34)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.5, w * 0.26, h * 0.20, 0, 0, Math.PI * 2);
  ctx.stroke();
}

// --- Ambient particles (midground + foreground depth) ---

// A gust of wind drawn as a soft, curling ribbon that sweeps across and dissolves.
const windRibbonFragment = `
  uniform float progress;
  uniform float opacity;
  uniform float seed;
  uniform vec3 color;
  varying vec2 vUv;
  float strand(float x, float y, float offset, float width) {
    float curve = 0.5 + 0.26 * sin(x * 5.2 + seed) * sin(x * 2.1 + seed * 1.7) + 0.1 * sin(x * 11.0 + seed * 3.1) + offset;
    float thick = width * (0.35 + 0.65 * sin(x * 3.14159));
    return 1.0 - smoothstep(thick * 0.35, thick, abs(y - curve));
  }
  void main() {
    float x = vUv.x;
    float head = progress * 1.5;
    float tail = head - 0.6;
    float sweep = smoothstep(tail, tail + 0.28, x) * (1.0 - smoothstep(head - 0.08, head, x));
    float line = strand(x, vUv.y, 0.0, 0.05) + strand(x, vUv.y, 0.07, 0.028) * 0.55;
    gl_FragColor = vec4(color, min(1.0, line) * sweep * opacity);
  }
`;

function createEffects(groups, plane, sharedTextures, trackResource = (value) => value) {
  const rng = seededRandom();

  const makeDriftPool = (group, count, order, speedScale) =>
    Array.from({ length: count }, (_, index) => {
      const item = plane(group, sharedTextures.pollen, 0, 0, 0.06, 0.06, order);
      const phase = rng() * Math.PI * 2;
      return {
        item,
        index,
        phase,
        x: rng() * 34 - 17,
        y: rng() * 6,
        speed: (0.047 + rng() * 0.08) * speedScale,
        kind: 'pollen',
        baseOpacity: 0.24,
        tint: new THREE.Color(0xffffff),
      };
    });

  const midDrift = makeDriftPool(groups.midground, 12, 18, 1.0);
  const fgDrift = makeDriftPool(groups.foreground, 7, 55, 1.35);

  // Wing size is set for play size: the butterflies must read clearly beside the traveler.
  const WING = 0.2;
  const butterflies = Array.from({ length: 3 }, (_, index) => {
    const butterfly = new THREE.Group();
    const right = plane(butterfly, sharedTextures.wing, WING * 0.43, 0.03, WING, WING, 41);
    const left = plane(butterfly, sharedTextures.wing, -WING * 0.43, 0.03, -WING, WING, 42);
    groups.gameplay.add(butterfly);
    return { butterfly, right, left, phase: index * 1.7 };
  });

  // Fireflies that wake up as the light fades (bounded pool, reused across worlds).
  const duskFireflies = Array.from({ length: 10 }, (_, index) => {
    const item = plane(groups.midground, sharedTextures.sparkle, 0, 0, 0.13, 0.13, 19);
    item.material.blending = THREE.AdditiveBlending;
    item.visible = false;
    return {
      item,
      x: rng() * 28 - 14,
      y: 0.25 + rng() * 1.9,
      phase: rng() * Math.PI * 2,
      drift: 0.10 + rng() * 0.12,
      blink: 0.45 + rng() * 0.5,
    };
  });
  const fireflyWarm = new THREE.Color(0xffd98a);
  let firefliesEnabled = false;

  // Out-of-focus motes very close to the lens: they drift slowly across the frame and catch
  // low light, so golden hour, dawn and lantern-lit nights feel like they have air in them.
  const bokehWarm = new THREE.Color(0xffd7a0);
  const bokehDawn = new THREE.Color(0xffd6dc);
  const bokehNight = new THREE.Color(0xbcd4ff);
  const bokehMix = new THREE.Color();
  const bokeh = Array.from({ length: 9 }, (_, index) => {
    const item = plane(groups.near, sharedTextures.bokeh, 0, 0, 1, 1, 96);
    item.material.blending = THREE.AdditiveBlending;
    item.material.depthWrite = false;
    item.visible = false;
    const upper = index % 3 !== 0;
    return {
      item,
      x: rng() * 36 - 18,
      y: upper ? 3.2 + rng() * 3.6 : -1.5 + rng() * 1.4,
      size: 0.35 + rng() * 0.75,
      phase: rng() * Math.PI * 2,
      drift: 0.05 + rng() * 0.07,
      breathe: 0.18 + rng() * 0.22,
    };
  });
  let bokehAmount = 0;
  let bokehScene = 1;

  // Wind ribbons: one gust at a time sweeps through the middle distance every several seconds.
  const ribbons = Array.from({ length: 2 }, (_, index) => {
    const item = plane(groups.midground, sharedTextures.pollen, 0, 0, 1, 1, 20);
    item.material = trackResource(new THREE.ShaderMaterial({
      uniforms: {
        progress: { value: 0 },
        opacity: { value: 0 },
        seed: { value: index * 2.3 },
        color: { value: new THREE.Color(0xfffaf0) },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: windRibbonFragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }));
    item.visible = false;
    return { item, age: 0, life: 0, active: false };
  });
  let nextGust = 4;
  let windScene = 1;
  let windCameraX = 0;
  let duskAmount = 0;

  let ambientMode = 'woods';
  let butterfliesX = -3;
  let observation = 0;

  function configurePool(pool, mode, isFg) {
    for (const particle of pool) {
      const i = particle.index;
      let tex = sharedTextures.pollen;
      let size = isFg ? 0.08 : 0.055;
      let opacity = isFg ? 0.34 : 0.24;
      let kind = 'pollen';
      let tintHex = 0xffffff;
      let active = true;

      if (mode === 'woods') {
        const isLeaf = isFg ? i < 4 : i < 4;
        tex = isLeaf ? sharedTextures.autumnLeaf : sharedTextures.pollen;
        size = isLeaf ? (isFg ? 0.135 : 0.10) : (isFg ? 0.065 : 0.052);
        opacity = isLeaf ? (isFg ? 0.42 : 0.28) : 0.24;
        kind = isLeaf ? 'leaf' : 'pollen';
      } else if (mode === 'water-city') {
        const isSparkle = !isFg && i < 6;
        tex = isSparkle ? sharedTextures.sparkle : sharedTextures.blossomPetal;
        size = isSparkle ? 0.068 : (isFg ? 0.095 : 0.072);
        opacity = isSparkle ? 0.42 : (isFg ? 0.34 : 0.28);
        kind = isSparkle ? 'waterSparkle' : 'petal';
        tintHex = isSparkle ? 0xfff5dc : 0xffdfcf;
        active = !isFg || i < 4;
      } else if (mode === 'starfall-dunes') {
        tex = sharedTextures.sparkle;
        size = isFg ? 0.105 : (i < 4 ? 0.095 : 0.062);
        opacity = isFg ? 0.58 : (i < 4 ? 0.65 : 0.45);
        kind = 'firefly';
        tintHex = i % 3 === 0 ? 0xcfe2ff : 0xffcf7a;
        active = !isFg || i < 5;
      } else if (mode === 'bamboo-sanctuary') {
        const isBamboo = isFg || i < 6;
        tex = isBamboo ? sharedTextures.bambooLeaf : sharedTextures.pollen;
        size = isBamboo ? (isFg ? 0.145 : 0.115) : 0.048;
        opacity = isBamboo ? (isFg ? 0.42 : 0.34) : 0.20;
        kind = isBamboo ? 'glideLeaf' : 'pollen';
        tintHex = isBamboo ? 0xffffff : 0xdff5c8;
        active = !isFg || i < 5;
      } else if (mode === 'sunset-village') {
        const isPetal = isFg || i < 10;
        tex = isPetal ? sharedTextures.blossomPetal : sharedTextures.pollen;
        size = isPetal ? (isFg ? 0.125 : 0.092) : 0.052;
        opacity = isPetal ? (isFg ? 0.56 : 0.44) : 0.24;
        kind = isPetal ? 'petal' : 'pollen';
        tintHex = isPetal ? 0xffe4ec : 0xffe1b8;
      }

      particle.active = active;
      particle.kind = kind;
      particle.baseOpacity = opacity;
      particle.tint.setHex(tintHex);
      particle.item.material.map = tex;
      particle.item.material.needsUpdate = true;
      particle.item.scale.set(size, size, 1);
      particle.item.visible = active;
    }
  }

  function configure(sceneDef) {
    ambientMode = sceneDef?.effects?.ambient || sceneDef?.id || 'woods';
    butterfliesX = typeof sceneDef?.effects?.butterfliesX === 'number' ? sceneDef.effects.butterfliesX : -3;
    firefliesEnabled = Boolean(sceneDef?.atmosphere?.fireflies);
    bokehScene = Number.isFinite(sceneDef?.atmosphere?.bokeh) ? sceneDef.atmosphere.bokeh : 1;
    windScene = Number.isFinite(sceneDef?.atmosphere?.wind) ? sceneDef.atmosphere.wind : 1;
    for (const r of ribbons) { r.active = false; r.item.visible = false; }
    nextGust = 3;
    const showButterflies = ambientMode === 'woods';
    for (const entry of butterflies) entry.butterfly.visible = showButterflies;
    configurePool(midDrift, ambientMode, false);
    configurePool(fgDrift, ambientMode, true);
  }

  function animatePool(pool, time, reducedMotion, grade) {
    for (const p of pool) {
      if (!p.active || reducedMotion) {
        p.item.visible = false;
        continue;
      }
      p.item.visible = true;

      if (p.kind === 'firefly') {
        const altitude = THREE.MathUtils.euclideanModulo(p.y + time * p.speed * 0.65, 5.4);
        const fade = THREE.MathUtils.smoothstep(altitude, 0, 0.7) * (1 - THREE.MathUtils.smoothstep(altitude, 4.6, 5.4));
        const pulse = 0.55 + 0.45 * Math.sin(time * (1.5 + (p.index % 3) * 0.45) + p.phase);
        p.item.material.opacity = fade * p.baseOpacity * pulse;
        p.item.material.color.copy(p.tint);
        p.item.position.x = p.x + Math.sin(time * 0.24 + p.phase) * 0.85;
        p.item.position.y = altitude + 0.35;
        p.item.rotation.z = 0;
      } else if (p.kind === 'waterSparkle') {
        const pulse = Math.max(0, Math.sin(time * (1.2 + (p.index % 3) * 0.35) + p.phase));
        p.item.material.opacity = pulse * pulse * p.baseOpacity;
        p.item.material.color.copy(grade).multiply(p.tint);
        p.item.position.x = p.x + Math.sin(time * 0.14 + p.phase) * 0.4;
        p.item.position.y = 0.45 + (p.index % 3) * 0.32 + Math.sin(time * 0.6 + p.phase) * 0.05;
        p.item.rotation.z = 0;
      } else {
        const windDrift = p.kind === 'petal' || p.kind === 'glideLeaf' ? time * (0.28 + observation * 0.16) : 0;
        const altitude = THREE.MathUtils.euclideanModulo(p.y - time * p.speed * (p.kind === 'petal' ? 1.25 : 1), 6.4);
        const fade = THREE.MathUtils.smoothstep(altitude, 0, 0.8) * (1 - THREE.MathUtils.smoothstep(altitude, 5.5, 6.4));
        p.item.material.opacity = fade * p.baseOpacity;
        p.item.material.color.copy(grade).multiply(p.tint);
        const rawX = p.x + windDrift + Math.sin(time * 0.22 + p.phase) * 0.65;
        p.item.position.x = THREE.MathUtils.euclideanModulo(rawX + 17, 34) - 17;
        p.item.position.y = altitude + 0.15;
        p.item.rotation.z = p.phase + Math.sin(time * 0.65 + p.phase) * 0.48;
      }
    }
  }

  function animateFireflies(time, reducedMotion, dt, sunsetWeight, starlightWeight) {
    const target = firefliesEnabled && !reducedMotion ? Math.max(starlightWeight, sunsetWeight * 0.45) : 0;
    duskAmount = THREE.MathUtils.damp(duskAmount, target, 0.8, dt);
    for (const f of duskFireflies) {
      f.item.visible = duskAmount > 0.01;
      if (!f.item.visible) continue;
      const wander = time * f.drift + f.phase;
      f.item.position.x = f.x + Math.sin(wander) * 1.1 + Math.sin(wander * 0.37) * 0.6;
      f.item.position.y = f.y + Math.sin(wander * 0.8 + 1.3) * 0.35;
      const glow = Math.max(0, Math.sin(time * f.blink + f.phase));
      f.item.material.opacity = duskAmount * 0.75 * glow * glow;
      f.item.material.color.copy(fireflyWarm);
    }
  }

  function animateBokeh(time, reducedMotion, dt, sunsetWeight, starlightWeight, dawnWeight, overcast) {
    // Motes catch slanting gold and pink light; at night only a few faint ones remain.
    const lowLight = Math.min(1, sunsetWeight + dawnWeight * 0.85) * (1 - starlightWeight * 0.7);
    const target = reducedMotion ? 0 : bokehScene * (0.25 + lowLight * 0.75) * (1 - overcast * 0.8);
    bokehAmount = THREE.MathUtils.damp(bokehAmount, target, 0.7, dt);
    bokehMix.copy(bokehWarm).lerp(bokehDawn, dawnWeight).lerp(bokehNight, starlightWeight * 0.75);
    for (const b of bokeh) {
      b.item.visible = bokehAmount > 0.01;
      if (!b.item.visible) continue;
      const wander = time * b.drift + b.phase;
      b.item.position.x = THREE.MathUtils.euclideanModulo(b.x + time * b.drift * 0.9 + 18, 36) - 18;
      b.item.position.y = b.y + Math.sin(wander * 1.3) * 0.3;
      const swell = 1 + Math.sin(time * b.breathe + b.phase) * 0.08;
      b.item.scale.set(b.size * swell, b.size * swell, 1);
      const twinkle = 0.55 + 0.45 * Math.sin(time * b.breathe * 1.7 + b.phase * 2.0);
      b.item.material.opacity = bokehAmount * 0.2 * twinkle;
      b.item.material.color.copy(bokehMix);
    }
  }

  function animateWind(reducedMotion, dt, starlightWeight, overcast) {
    const strength = reducedMotion ? 0 : windScene * (1 - starlightWeight * 0.85) * (1 - overcast * 0.6);
    nextGust -= dt;
    if (nextGust <= 0 && strength > 0.05) {
      const idle = ribbons.find((r) => !r.active);
      if (idle) {
        idle.active = true;
        idle.age = 0;
        idle.life = 3.6 + rng() * 1.6;
        const width = 5 + rng() * 3;
        idle.item.scale.set(width, 0.9 + rng() * 0.6, 1);
        idle.item.position.set(windCameraX - 4 + rng() * 6, 0.9 + rng() * 2.4, 0);
        idle.item.material.uniforms.seed.value = rng() * 20;
      }
      nextGust = 7 + rng() * 8;
    }
    for (const r of ribbons) {
      if (!r.active) continue;
      r.age += dt;
      const t = r.age / r.life;
      if (t >= 1 || strength <= 0.05) {
        r.active = false;
        r.item.visible = false;
        continue;
      }
      r.item.visible = true;
      r.item.position.x += dt * 0.6;
      r.item.material.uniforms.progress.value = t;
      r.item.material.uniforms.opacity.value = 0.42 * strength * Math.sin(Math.PI * Math.min(1, t * 1.15));
    }
  }

  function animate(time, reducedMotion, activity, dt, grade, sunsetWeight = 0, starlightWeight = 0, dawnWeight = 0, overcast = 0, cameraX = 0) {
    windCameraX = cameraX;
    animateWind(reducedMotion, dt, starlightWeight, overcast);
    animateFireflies(time, reducedMotion, dt, sunsetWeight, starlightWeight);
    animateBokeh(time, reducedMotion, dt, sunsetWeight, starlightWeight, dawnWeight, overcast);
    const observing = activity === 'butterflies' || activity === 'blossoms' || activity === 'constellations';
    observation = THREE.MathUtils.damp(observation, observing && !reducedMotion ? 1 : 0, 2.8, dt);

    animatePool(midDrift, time, reducedMotion, grade);
    animatePool(fgDrift, time, reducedMotion, grade);

    if (ambientMode === 'woods') {
      const butterflyObs = activity === 'butterflies' ? observation : 0;
      for (const { butterfly, right, left, phase } of butterflies) {
        const progress = reducedMotion ? phase : time * 0.44 + phase;
        const flap = reducedMotion ? 0.8 : 0.52 + Math.abs(Math.cos(time * 6.5 + phase)) * 0.48;
        butterfly.position.set(
          butterfliesX + Math.sin(progress) * (0.56 + butterflyObs * 0.28),
          0.65 + butterflyObs * 0.42 + Math.sin(progress * 1.7) * 0.22,
          0,
        );
        right.scale.x = flap * WING;
        left.scale.x = -flap * WING;
        right.position.x = flap * WING * 0.43;
        left.position.x = -flap * WING * 0.43;
        right.material.color.copy(grade);
        left.material.color.copy(grade);
      }
    }
  }

  return { configure, animate };
}

// --- Living 2.5D Diorama Layers (Clouds, Sunbeams, Foreground Wind-Sway, World-Specific Extras) ---

function createLivingDiorama(groups, quad, sharedTextures, trackResource) {
  // 1. Drifting sky clouds (far sky layer, parallax ~0.68)
  const cloudColor = new THREE.Color(0xfff9ee);
  const clouds = [
    { x: -11.5, y: 5.55, w: 6.4, h: 2.0, speed: 0.10, baseOpacity: 0.30 },
    { x: -1.5, y: 6.10, w: 7.2, h: 2.2, speed: 0.075, baseOpacity: 0.26 },
    { x: 8.5, y: 5.40, w: 5.8, h: 1.85, speed: 0.115, baseOpacity: 0.28 },
    { x: 16.0, y: 5.95, w: 6.6, h: 2.05, speed: 0.085, baseOpacity: 0.24 },
  ].map((cfg) => {
    const material = trackResource(new THREE.MeshBasicMaterial({
      map: sharedTextures.cloudWisp,
      transparent: true,
      opacity: cfg.baseOpacity,
      depthTest: false,
      depthWrite: false,
    }));
    const mesh = new THREE.Mesh(quad, material);
    mesh.position.set(cfg.x, cfg.y, 0);
    mesh.scale.set(cfg.w, cfg.h, 1);
    mesh.renderOrder = 4;
    groups.sky.add(mesh);
    return { ...cfg, mesh, material };
  });

  // 2. Subtle atmospheric light shafts / god-rays (AdditiveBlending, behind actors)
  const shafts = [
    { x: -7.5, y: 3.4, w: 2.6, h: 7.4, rot: -0.28, phase: 0.0, baseOpacity: 0.08 },
    { x: -1.2, y: 3.6, w: 3.1, h: 7.8, rot: -0.25, phase: 1.9, baseOpacity: 0.095 },
    { x: 5.2, y: 3.5, w: 2.7, h: 7.4, rot: -0.30, phase: 3.7, baseOpacity: 0.08 },
  ].map((cfg) => {
    const material = trackResource(new THREE.MeshBasicMaterial({
      map: sharedTextures.lightShaft,
      transparent: true,
      opacity: cfg.baseOpacity,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    }));
    const mesh = new THREE.Mesh(quad, material);
    mesh.position.set(cfg.x, cfg.y, 0);
    mesh.scale.set(cfg.w, cfg.h, 1);
    mesh.rotation.z = cfg.rot;
    mesh.renderOrder = 9;
    groups.background.add(mesh);
    return { ...cfg, mesh, material };
  });

  // 3. Per-scene living extras & foreground wind-sway silhouettes (cleanly swapped & disposed)
  const sceneResources = new Set();
  const sceneMeshes = [];
  let swayMaterials = [];
  let updaters = [];
  let activeSceneId = 'woods';
  let lastConstellationIndex = -1;
  let activeConstellationName = null;
  let caravanWorldX = null;
  let caravanRigCache = null;
  const shaftTint = new THREE.Color(0xfff1cf);
  const cloudDay = new THREE.Color(0xfffaf0);
  const cloudSunset = new THREE.Color(0xffcca0);
  const cloudNight = new THREE.Color(0x4a618a);
  const cloudOvercast = new THREE.Color(0xa9b2bd);

  function addSceneMesh(group, material, x, y, w, h, order) {
    sceneResources.add(material);
    const mesh = new THREE.Mesh(quad, material);
    mesh.position.set(x, y, 0);
    mesh.scale.set(w, h, 1);
    mesh.renderOrder = order;
    group.add(mesh);
    sceneMeshes.push({ group, mesh });
    return mesh;
  }

  function addSwayFoliage(group, texture, { x, y, w, h, order, amp = 0.09, freq = 1.15, phase = 0, anchor = 0, opacity = 0.94, flipX = false }) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: texture },
        tint: { value: new THREE.Color(0xffffff) },
        opacity: { value: opacity },
        elapsed: { value: 0 },
        swayAmp: { value: amp },
        // Slowed toward a calm breathing pace (a 6 to 9 s cycle).
        swayFreq: { value: freq * 0.72 },
        swayPhase: { value: phase },
        swayAnchor: { value: anchor },
        pushers: { value: new THREE.Vector2(-99, -99) },
        pushStrength: { value: group === groups.foreground || group === groups.near ? 0.5 : 0 },
        blurSoftness: { value: group === groups.near ? 1.0 : 0.45 },
      },
      vertexShader: windSwayVertex,
      fragmentShader: windSwayFragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    // Foliage between the viewer and the path reads darker, framing the scene.
    material.userData.framing = group === groups.foreground || group === groups.near;
    swayMaterials.push(material);
    return addSceneMesh(group, material, x, y, flipX ? -w : w, h, order);
  }

  // A background animal that eases between two poses on a calm cycle: pose A (resting, grazing,
  // dabbling) most of the time, then a slow lift into pose B to look around, and back again.
  // `path` may move it; `reflect` adds a faint mirrored copy for animals standing in water.
  function addPosedCritter({
    group = groups.background, poseA, poseB, x, y, h, aspect, order = 13,
    cycle = 16, holdA = 10, rise = 1.2, offset = 0, haze = 0xc9d8e4, hazeMix = 0.15,
    flip = false, path = null, reflect = 0, breathe = 0.004,
  }) {
    const w = h * aspect;
    const make = (map, opacity = 1) => addSceneMesh(group, new THREE.MeshBasicMaterial({
      map, transparent: true, opacity, depthTest: false, depthWrite: false,
    }), x, y + h * 0.5, flip ? -w : w, h, order);
    const a = make(poseA);
    const b = make(poseB, 0);
    const mirrors = reflect > 0 ? [make(poseA, 0), make(poseB, 0)] : [];
    for (const m of mirrors) {
      m.renderOrder = order - 1;
      m.scale.y = -h;
    }
    const tint = new THREE.Color();
    const hazeColor = new THREE.Color(haze);
    const hazed = new THREE.Color();
    const place = { x, y, flip };
    const lookUntil = cycle - rise;
    updaters.push((time, reducedMotion, grade) => {
      const phase = reducedMotion ? 0 : (time + offset) % cycle;
      const up = phase < holdA ? 0
        : phase < holdA + rise ? (phase - holdA) / rise
          : phase < lookUntil ? 1
            : 1 - (phase - lookUntil) / rise;
      const eased = up * up * (3 - 2 * up);
      if (path) path(time, reducedMotion, place);
      // A slight rise through the change of pose, so it reads as a movement rather than a dissolve.
      const shift = Math.sin(Math.PI * up) * 0.012;
      const lift = (reducedMotion ? 0 : Math.sin(time * 0.9 + offset) * breathe) + shift;
      const sx = place.flip ? -w : w;
      for (const mesh of [a, b]) {
        mesh.position.set(place.x, place.y + h * (0.5 + lift), 0);
        mesh.scale.x = sx;
      }
      for (const mesh of mirrors) {
        mesh.position.set(place.x, place.y - h * 0.5, 0);
        mesh.scale.x = sx;
      }
      hazed.copy(hazeColor).multiply(grade);
      tint.copy(grade).lerp(hazed, hazeMix);
      a.material.color.copy(tint);
      b.material.color.copy(tint);
      a.material.opacity = 1 - eased;
      b.material.opacity = eased;
      if (mirrors.length) {
        mirrors[0].material.color.copy(tint);
        mirrors[1].material.color.copy(tint);
        mirrors[0].material.opacity = (1 - eased) * reflect;
        mirrors[1].material.opacity = eased * reflect;
      }
    });
    return place;
  }

  // A small sprite that swaps between drawn poses, for the path-side creatures and people.
  function addFlipbook({ group = groups.gameplay, frames, x, y, h, aspect, order = 48, flip = false }) {
    const w = h * aspect;
    const material = new THREE.MeshBasicMaterial({
      map: frames[0], transparent: true, depthTest: false, depthWrite: false,
    });
    const mesh = addSceneMesh(group, material, x, y + h * 0.5, flip ? -w : w, h, order);
    return {
      mesh,
      material,
      show(index) {
        if (material.map !== frames[index]) {
          material.map = frames[index];
          material.needsUpdate = true;
        }
      },
      place(px, py, flipped) {
        mesh.position.set(px, py + h * 0.5, 0);
        mesh.scale.x = flipped ? -w : w;
      },
    };
  }

  function clearSceneExtras() {
    for (const { group, mesh } of sceneMeshes) group.remove(mesh);
    sceneMeshes.length = 0;
    for (const res of sceneResources) res.dispose();
    sceneResources.clear();
    swayMaterials = [];
    updaters = [];
    activeConstellationName = null;
    caravanWorldX = null;
  }

  function buildForegroundBottom(texture, seed, count, heightRange, opacity = 0.92, amp = 0.10) {
    const rng = seededRandom(seed);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const x = -15.5 + t * 31.0 + (rng() - 0.5) * 1.4;
      const h = heightRange[0] + rng() * (heightRange[1] - heightRange[0]);
      const w = h * (1.25 + rng() * 0.35);
      // Base anchored below bottom edge (-1.88) so tips sit softly at y = -0.75..-0.35 (never blocking traveler or HUD)
      const y = -1.88 + h * 0.5;
      addSwayFoliage(groups.foreground, texture, {
        x, y, w, h,
        order: 58,
        amp: amp * (0.75 + rng() * 0.5),
        freq: 0.95 + rng() * 0.45,
        phase: rng() * Math.PI * 2,
        opacity,
        flipX: rng() > 0.5,
      });
    }
  }

  function addDistantBirds(count, seed, tintHex, speedBase) {
    const rng = seededRandom(seed);
    const birdEntries = Array.from({ length: count }, (_, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        map: sharedTextures.distantBird,
        color: tintHex,
        transparent: true,
        opacity: 0.52,
        depthTest: false,
        depthWrite: false,
      });
      const baseX = -12 + idx * 8.5 + rng() * 3;
      const baseY = 5.05 + rng() * 1.1;
      const scale = 0.34 + rng() * 0.14;
      const mesh = addSceneMesh(groups.sky, mat, baseX, baseY, scale * 1.6, scale, 6);
      return { mesh, mat, baseX, baseY, scale, speed: speedBase + rng() * 0.25, phase: rng() * Math.PI * 2 };
    });
    updaters.push((time, reducedMotion, grade, starlightWeight) => {
      for (const b of birdEntries) {
        const t = reducedMotion ? 0 : time;
        const x = THREE.MathUtils.euclideanModulo(b.baseX + t * b.speed + 18, 36) - 18;
        let y = b.baseY + Math.sin(t * 0.55 + b.phase) * 0.18;
        // Flap a few beats, then glide on held wings, the way small birds cross a sky.
        const flapping = reducedMotion ? 0 : THREE.MathUtils.smoothstep(Math.sin(t * 0.7 + b.phase * 2.3), -0.1, 0.35);
        const flap = 1 - flapping * 0.3 * (0.5 - 0.5 * Math.cos(t * 5.6 + b.phase));
        const glideDip = (1 - flapping) * 0.06;
        y -= glideDip;
        b.mesh.position.set(x, y, 0);
        b.mesh.scale.set(b.scale * 1.6, b.scale * flap, 1);
        b.mat.opacity = 0.52 * (1 - starlightWeight * 0.55);
        b.mat.color.setHex(tintHex).multiply(grade);
      }
    });
  }

  function addPulsingHalos(spots, plateWidth, pathPosition, baseScale = 1.35, alwaysOn = false) {
    const halos = spots.map((spot, idx) => {
      const pos = uvToWorld(spot.u, spot.v, plateWidth, pathPosition);
      const mat = new THREE.MeshBasicMaterial({
        map: sharedTextures.softHalo,
        color: 0xffc86e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      });
      const size = baseScale * (0.85 + (spot.radius || 0.04) * 8.0);
      const mesh = addSceneMesh(groups.background, mat, pos.x, pos.y, size, size, 16);
      return { mesh, mat, size, intensity: spot.intensity ?? 0.85, phase: idx * 2.1 };
    });
    updaters.push((time, reducedMotion, _grade, starlightWeight, sunsetWeight) => {
      const visibility = alwaysOn
        ? 0.55 + 0.45 * Math.max(starlightWeight, sunsetWeight * 0.6)
        : starlightWeight * 0.85 + sunsetWeight * 0.42;
      for (const h of halos) {
        const pulse = reducedMotion ? 1.0 : 0.90 + 0.10 * Math.sin(time * 0.8 + h.phase);
        h.mat.opacity = h.intensity * visibility * 0.42 * pulse;
        const s = h.size * (0.96 + 0.04 * pulse);
        h.mesh.scale.set(s, s, 1);
      }
    });
  }

  function configure(sceneDef) {
    clearSceneExtras();
    activeSceneId = sceneDef?.id || 'woods';
    const plateWidth = sceneDef?.plateWidth ?? 28.8;
    const pathPosition = sceneDef?.pathPosition ?? 0.19;
    const glowSpots = Array.isArray(sceneDef?.effects?.glowSpots) ? sceneDef.effects.glowSpots : [];

    // Light shaft tint per world
    if (activeSceneId === 'bamboo-sanctuary') shaftTint.setHex(0xe8ffd4);
    else if (activeSceneId === 'sunset-village') shaftTint.setHex(0xffc99e);
    else if (activeSceneId === 'water-city') shaftTint.setHex(0xfff0d4);
    else shaftTint.setHex(0xfff2cc);

    if (activeSceneId === 'woods') {
      buildForegroundBottom(sharedTextures.ferns || sharedTextures.meadowTuft, 411, 9, [1.02, 1.44], 0.94, 0.08);
      addDistantBirds(3, 712, 0x3f4742, 0.34);

      // Soft curling cottage chimney smoke (chimney top at u=0.188, v=0.770)
      const chimney = uvToWorld(0.188, 0.770, plateWidth, pathPosition);
      const smokePuffs = Array.from({ length: 6 }, (_, i) => {
        const mat = new THREE.MeshBasicMaterial({
          map: sharedTextures.mistPuff,
          color: 0xf4efe8,
          transparent: true,
          opacity: 0.24,
          depthTest: false,
          depthWrite: false,
        });
        const mesh = addSceneMesh(groups.background, mat, chimney.x, chimney.y, 0.45, 0.45, 11);
        return { mesh, mat, offset: i / 6 };
      });
      updaters.push((time, reducedMotion, grade) => {
        for (const puff of smokePuffs) {
          const cycle = reducedMotion ? puff.offset : (time * 0.11 + puff.offset) % 1;
          const rise = cycle * 2.1;
          const drift = cycle * 0.85 + Math.sin(cycle * Math.PI * 2.2 + puff.offset * 6) * 0.16;
          const size = 0.28 + cycle * 0.95;
          const fade = Math.sin(cycle * Math.PI);
          puff.mesh.position.set(chimney.x + drift, chimney.y + rise, 0);
          puff.mesh.scale.set(size, size * 0.82, 1);
          puff.mat.opacity = fade * 0.24;
          puff.mat.color.setHex(0xf2ece4).multiply(grade);
        }
      });

      // A deer grazing far off in the meadow: head down for a while, then a slow look around.
      if (sharedTextures.deerUp && sharedTextures.deerDown) {
        const meadow = uvToWorld(0.445, 0.405, plateWidth, pathPosition);
        const deerH = 0.48;
        const deerW = deerH * (256 / 192);
        const makeDeer = (map) => addSceneMesh(groups.background, new THREE.MeshBasicMaterial({
          map, transparent: true, depthTest: false, depthWrite: false,
        }), meadow.x, meadow.y + deerH * 0.5, deerW, deerH, 13);
        const grazing = makeDeer(sharedTextures.deerDown);
        const looking = makeDeer(sharedTextures.deerUp);
        const deerTint = new THREE.Color();
        const deerHaze = new THREE.Color(0xc9d8e4);
        const deerHazed = new THREE.Color();
        const CYCLE = 16;
        let wander = 0;
        updaters.push((time, reducedMotion, grade) => {
          const phase = reducedMotion ? 0 : time % CYCLE;
          // 0 to 10 s grazing, a short lift of the head, about 5 s looking, then back down.
          const up = phase < 10 ? 0
            : phase < 10.6 ? (phase - 10) / 0.6
              : phase < 15.4 ? 1
                : 1 - (phase - 15.4) / 0.6;
          const eased = up * up * (3 - 2 * up);
          if (!reducedMotion) wander = Math.sin(time * 0.012) * 0.6;
          const breathe = reducedMotion ? 0 : Math.sin(time * 0.9) * 0.004;
          for (const mesh of [grazing, looking]) {
            mesh.position.set(meadow.x + wander, meadow.y + deerH * (0.5 + breathe), 0);
          }
          deerHazed.copy(deerHaze).multiply(grade);
          deerTint.copy(grade).lerp(deerHazed, 0.18);
          grazing.material.color.copy(deerTint);
          looking.material.color.copy(deerTint);
          grazing.material.opacity = 1 - eased;
          looking.material.opacity = eased;
        });
      }

      // Waterfall base mist & spray clouds (falls base at u=0.72..0.88, v=0.31)
      const fallsBase = uvToWorld(0.80, 0.312, plateWidth, pathPosition);
      const mistPuffs = Array.from({ length: 5 }, (_, i) => {
        const mat = new THREE.MeshBasicMaterial({
          map: sharedTextures.mistPuff,
          color: 0xeaf6fa,
          transparent: true,
          opacity: 0.28,
          depthTest: false,
          depthWrite: false,
        });
        const mesh = addSceneMesh(groups.background, mat, fallsBase.x, fallsBase.y, 1.4, 0.7, 12);
        return { mesh, mat, offset: i / 5, spread: (i - 2) * 0.46 };
      });
      updaters.push((time, reducedMotion, grade) => {
        for (const m of mistPuffs) {
          const cycle = reducedMotion ? m.offset : (time * 0.18 + m.offset) % 1;
          const fade = Math.sin(cycle * Math.PI);
          const w = 1.15 + cycle * 1.1;
          const h = 0.55 + cycle * 0.55;
          m.mesh.position.set(fallsBase.x + m.spread + Math.sin(cycle * 4.5 + m.offset * 6) * 0.18, fallsBase.y + cycle * 0.62, 0);
          m.mesh.scale.set(w, h, 1);
          m.mat.opacity = fade * 0.30;
          m.mat.color.setHex(0xeef8fc).multiply(grade);
        }
      });

      // The fledgling waiting on the path for a helping hand. It hops now and then, and once
      // helped it has flown, so it stays away for the rest of this visit.
      if (sharedTextures.fledgling && sharedTextures.fledglingHop) {
        const nestX = (sceneDef?.landmarks?.bird ?? 0.8) + 0.62;
        const chick = addFlipbook({
          frames: [sharedTextures.fledgling, sharedTextures.fledglingHop],
          x: nestX, y: 0.02, h: 0.26, aspect: 96 / 80, order: 48, flip: true,
        });
        let flown = false;
        updaters.push((time, reducedMotion, grade, _starlight, _sunset, activity) => {
          if (activity === 'bird') flown = true;
          chick.mesh.visible = !flown;
          if (flown) return;
          const cycle = reducedMotion ? 0 : (time + 1.3) % 5.5;
          const hopping = cycle > 4.6;
          const lift = hopping ? Math.sin(((cycle - 4.6) / 0.9) * Math.PI) * 0.06 : 0;
          chick.show(hopping ? 1 : 0);
          chick.place(nestX, 0.02 + lift, true);
          chick.material.color.copy(grade);
        });
      }

      // A few fallen leaves on the path by the leaf-collecting spot; one is picked up.
      {
        const leafX = sceneDef?.landmarks?.leaf ?? 3.4;
        const fallen = [
          { dx: 0.5, dy: 0.0, size: 0.17, rot: 0.6, tint: 0xf2a65a },
          { dx: 0.78, dy: -0.05, size: 0.14, rot: -0.9, tint: 0xd8743c },
          { dx: 0.98, dy: 0.02, size: 0.15, rot: 2.1, tint: 0xf4c46a },
          { dx: -0.55, dy: -0.04, size: 0.13, rot: 1.3, tint: 0xc9622f },
        ].map((leaf) => {
          const material = new THREE.MeshBasicMaterial({
            map: sharedTextures.autumnLeaf, transparent: true, depthTest: false, depthWrite: false,
          });
          const mesh = addSceneMesh(groups.gameplay, material, leafX + leaf.dx, 0.03 + leaf.dy, leaf.size, leaf.size * 0.55, 46);
          mesh.rotation.z = leaf.rot;
          return { ...leaf, mesh, material };
        });
        let picked = false;
        updaters.push((time, reducedMotion, grade, _starlight, _sunset, activity) => {
          if (activity === 'leaf') picked = true;
          fallen[0].mesh.visible = !picked;
          for (const leaf of fallen) leaf.material.color.setHex(leaf.tint).multiply(grade);
        });
      }
    } else if (activeSceneId === 'water-city') {
      buildForegroundBottom(sharedTextures.quayReeds, 523, 9, [0.85, 1.25], 0.90, 0.08);
      addDistantBirds(3, 824, 0xd8e2ea, 0.42);
      addPulsingHalos(glowSpots, plateWidth, pathPosition, 1.15, false);

      // Shimmering canal light caustics / soft horizontal watercolor reflection streaks
      const rng = seededRandom(599);
      const caustics = Array.from({ length: 10 }, () => {
        const mat = new THREE.MeshBasicMaterial({
          map: sharedTextures.shimmerStreak,
          color: 0xfff6dc,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
        });
        const x = -11.5 + rng() * 23;
        const y = 0.58 + rng() * 1.18;
        const w = 1.05 + rng() * 1.25;
        const h = 0.11 + rng() * 0.08;
        const mesh = addSceneMesh(groups.background, mat, x, y, w, h, 14);
        return { mesh, mat, x, y, w, h, phase: rng() * Math.PI * 2, speed: 0.8 + rng() * 0.7 };
      });
      updaters.push((time, reducedMotion, grade, starlightWeight) => {
        for (const c of caustics) {
          const pulse = reducedMotion ? 0.55 : 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(time * c.speed + c.phase), 2);
          c.mesh.position.x = c.x + (reducedMotion ? 0 : Math.sin(time * 0.35 + c.phase) * 0.28);
          c.mat.opacity = pulse * (0.30 - starlightWeight * 0.08);
          c.mat.color.setHex(starlightWeight > 0.5 ? 0xb8d8ff : 0xfff6dc).multiply(grade);
        }
      });

      // Illustrated Venetian gondola (assets/effects/gondola.webp, 512x192, bow lantern UV 0.911, 0.510)
      const gondolaH = 1.08;
      const gondolaW = gondolaH * (512 / 192);
      const bowOx = (0.911 - 0.5) * gondolaW;
      const bowOy = (0.510 - 0.5) * gondolaH;
      const gondolaMat = new THREE.MeshBasicMaterial({
        map: sharedTextures.gondola,
        transparent: true,
        opacity: 0.98,
        depthTest: false,
        depthWrite: false,
      });
      const gondolaMesh = addSceneMesh(groups.background, gondolaMat, -3.5, 1.18, gondolaW, gondolaH, 15);
      // A short, dim mirror of the hull on the still canal.
      const gondolaWaterline = 0.72;
      const reflectH = 0.2;
      const gondolaReflMat = new THREE.MeshBasicMaterial({
        map: sharedTextures.gondola, transparent: true, opacity: 0.26, depthTest: false, depthWrite: false,
      });
      const gondolaRefl = addSceneMesh(groups.background, gondolaReflMat, -3.5, gondolaWaterline - reflectH * 0.5, gondolaW, -reflectH, 14);
      gondolaRefl.geometry = gondolaRefl.geometry.clone();
      sceneResources.add(gondolaRefl.geometry);
      // Only the hull (the lower 35% of the texture) is mirrored.
      {
        const uv = gondolaRefl.geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? 0.42 : 0.1);
        uv.needsUpdate = true;
      }
      // The gondolier standing at the stern, rowing with a slow, even stroke.
      const sternOx = (0.08 - 0.5) * gondolaW;
      const deckOy = (0.40 - 0.5) * gondolaH;
      const rowerH = 0.86;
      const rowerW = rowerH * 0.5;
      const rowerMat = new THREE.MeshBasicMaterial({
        map: sharedTextures.gondolier, transparent: true, depthTest: false, depthWrite: false,
      });
      const rower = addSceneMesh(groups.background, rowerMat, -3.5, 1.18, rowerW, rowerH, 16);
      const oarL = 1.15;
      const oarMat = new THREE.MeshBasicMaterial({
        map: sharedTextures.oar, transparent: true, depthTest: false, depthWrite: false,
      });
      const oar = addSceneMesh(groups.background, oarMat, -3.5, 1.18, 0.09, oarL, 15);
      const handLocal = [(80 / 96 - 0.5) * rowerW, (1 - 84 / 192) * rowerH];
      const wakeMat = new THREE.MeshBasicMaterial({
        map: sharedTextures.shimmerStreak,
        color: 0xdff5f0,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      });
      const wakeMesh = addSceneMesh(groups.background, wakeMat, -4.8, 0.86, 2.2, 0.16, 14);
      const bowHaloMat = new THREE.MeshBasicMaterial({
        map: sharedTextures.softHalo,
        color: 0xffc86a,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      });
      const bowHaloMesh = addSceneMesh(groups.background, bowHaloMat, -3.5 + bowOx, 1.18 + bowOy, 0.82, 0.82, 16);
      let gondolaX = -4.2;
      let wasWatchingBoat = false;
      updaters.push((time, reducedMotion, grade, starlightWeight, sunsetWeight, activity, travelerX, dt) => {
        const watching = activity === 'boat';
        if (watching && !wasWatchingBoat) {
          // Bring the gondola gracefully into view just upstream when the player pauses to watch
          if (Math.abs(gondolaX - (travelerX ?? -2.5)) > 4.2) {
            gondolaX = (travelerX ?? -2.5) - 2.6;
          }
        }
        wasWatchingBoat = watching;
        if (!reducedMotion) {
          gondolaX += (watching ? 0.52 : 0.36) * (dt || 0.016);
          if (gondolaX > 13.5) gondolaX = -13.5;
        }
        const bob = reducedMotion ? 0 : Math.sin(time * 1.45) * 0.032;
        const rock = reducedMotion ? 0 : Math.sin(time * 1.05 + 0.6) * 0.022;
        gondolaMesh.position.set(gondolaX, 1.18 + bob, 0);
        gondolaMesh.rotation.z = rock;
        gondolaMat.color.copy(grade);
        gondolaRefl.position.set(gondolaX, gondolaWaterline - reflectH * 0.5 - bob * 0.5, 0);
        gondolaRefl.rotation.z = -rock;
        gondolaReflMat.color.copy(grade).multiplyScalar(0.8);
        // Rowing: lean into the stroke while the blade sweeps back through the water.
        const stroke = reducedMotion ? 0 : Math.sin(time * (Math.PI * 2 / 3.4));
        const lean = -0.05 * stroke + rock;
        const feetX = gondolaX + sternOx * Math.cos(rock);
        const feetY = 1.18 + bob + deckOy + sternOx * Math.sin(rock);
        const c = Math.cos(lean);
        const sn = Math.sin(lean);
        rower.position.set(feetX - sn * rowerH * 0.5, feetY + c * rowerH * 0.5, 0);
        rower.rotation.z = lean;
        const handX = feetX + handLocal[0] * c - handLocal[1] * sn;
        const handY = feetY + handLocal[0] * sn + handLocal[1] * c;
        const oarA = -0.5 - 0.16 * stroke;
        oar.position.set(handX + Math.sin(oarA) * oarL * 0.5, handY - Math.cos(oarA) * oarL * 0.5, 0);
        oar.rotation.z = oarA;
        rowerMat.color.copy(grade);
        oarMat.color.copy(grade);

        wakeMesh.position.set(gondolaX - 1.35, 0.86 + bob * 0.4, 0);
        wakeMat.opacity = (reducedMotion ? 0.22 : 0.24 + 0.12 * Math.sin(time * 2.2)) * (1 - starlightWeight * 0.35);

        bowHaloMesh.position.set(gondolaX + bowOx, 1.18 + bowOy + bob, 0);
        const lanternGlow = 0.22 + sunsetWeight * 0.28 + starlightWeight * 0.48;
        bowHaloMat.opacity = lanternGlow * (reducedMotion ? 1 : 0.90 + 0.10 * Math.sin(time * 2.8));
      });

      // Neighbours stopping on the bridge to watch the canal; the child waves now and then.
      if (sharedTextures.townsfolk && sharedTextures.townsfolkWave) {
        const crest = uvToWorld(0.245, 0.622, plateWidth, pathPosition);
        addPosedCritter({
          poseA: sharedTextures.townsfolk, poseB: sharedTextures.townsfolkWave,
          x: crest.x, y: crest.y, h: 0.66, aspect: 128 / 160, order: 13,
          cycle: 13, holdA: 8, rise: 0.35, offset: 3, haze: 0xe9cbc6, hazeMix: 0.16, breathe: 0.003,
        });
      }

      // A pair of ducks paddling slowly upstream along the near canal, now and then tipping up to feed.
      [
        { up: sharedTextures.drakeUp, down: sharedTextures.drakeDown, lag: 0, dy: 0, offset: 0 },
        { up: sharedTextures.henUp, down: sharedTextures.henDown, lag: 0.62, dy: 0.05, offset: 5.5 },
      ].forEach((duck) => {
        if (!duck.up || !duck.down) return;
        addPosedCritter({
          poseA: duck.up, poseB: duck.down, x: 0, y: 0.6, h: 0.34, aspect: 128 / 80, order: 15,
          cycle: 19, holdA: 13, rise: 0.6, offset: duck.offset, haze: 0xe9cbc6, hazeMix: 0.12, reflect: 0.22,
          path: (time, reducedMotion, place) => {
            const t = reducedMotion ? 0 : time;
            place.x = 12.5 - THREE.MathUtils.euclideanModulo(t * 0.16 + duck.lag + 4, 27);
            place.y = 0.6 + duck.dy + (reducedMotion ? 0 : Math.sin(time * 1.3 + duck.offset) * 0.012);
          },
        });
      });

      // Pigeons pecking along the quay by the feeding spot. When crumbs are shared they hurry
      // over to the traveler's feet and peck eagerly, then wander back.
      if (sharedTextures.pigeonUp && sharedTextures.pigeonPeck) {
        const birdsX = sceneDef?.landmarks?.birds ?? 2;
        const pigeons = [0.7, 1.15, 1.55].map((dx, i) => ({
          book: addFlipbook({
            frames: [sharedTextures.pigeonUp, sharedTextures.pigeonPeck],
            x: birdsX + dx, y: 0.03 + i * 0.012, h: 0.27, aspect: 128 / 96, order: 48, flip: i === 1,
          }),
          home: birdsX + dx, x: birdsX + dx, y: 0.03 + i * 0.012, flip: i === 1, phase: i * 2.3,
        }));
        updaters.push((time, reducedMotion, grade, _starlight, _sunset, activity, travelerX, dt) => {
          const feeding = activity === 'birds';
          pigeons.forEach((bird, i) => {
            const target = feeding ? travelerX + 0.42 + i * 0.2 : bird.home;
            const gap = target - bird.x;
            bird.x += reducedMotion ? gap : THREE.MathUtils.clamp(gap, -0.85 * dt, 0.85 * dt);
            const walking = Math.abs(gap) > 0.03 && !reducedMotion;
            if (walking) bird.flip = gap < 0;
            else if (feeding) bird.flip = travelerX < bird.x;
            const rate = feeding ? 3.4 : 0.8;
            const pecking = !walking && !reducedMotion && Math.sin(time * rate + bird.phase) > (feeding ? 0 : 0.6);
            const hop = walking ? Math.abs(Math.sin(time * 13 + bird.phase)) * 0.018 : 0;
            bird.book.show(pecking ? 1 : 0);
            bird.book.place(bird.x, bird.y + hop, bird.flip);
            bird.book.material.color.copy(grade);
          });
        });
      }

      // The street musician on his crate under the arcade across the canal, strumming a slow tune;
      // his notes drift over the water to the traveler.
      if (sharedTextures.musician && sharedTextures.musicianStrum) {
        const spot = uvToWorld(MUSICIAN_UV.u, MUSICIAN_UV.v, plateWidth, pathPosition);
        const player = addFlipbook({
          group: groups.background,
          frames: [sharedTextures.musician, sharedTextures.musicianStrum],
          x: spot.x, y: spot.y, h: 0.62, aspect: 192 / 256, order: 13, flip: true,
        });
        const haze = new THREE.Color(0xe9cbc6);
        updaters.push((time, reducedMotion, grade) => {
          // Strum on the beat of the lo-fi tune (about 70 bpm).
          const beat = reducedMotion ? 0 : time * (70 / 60);
          player.show(!reducedMotion && beat % 1 < 0.28 ? 1 : 0);
          player.material.color.copy(grade).lerp(haze.clone().multiply(grade), 0.14);
        });
      }
    } else if (activeSceneId === 'starfall-dunes') {
      buildForegroundBottom(sharedTextures.desertTuft, 631, 8, [0.78, 1.18], 0.92, 0.07);
      addPulsingHalos(glowSpots, plateWidth, pathPosition, 1.45, true);

      // Illustrated desert lantern caravan (assets/effects/caravan.webp, 960x360, feet baseline v=0.033)
      if (sharedTextures.caravan) {
        const caravanH = 1.62;
        const caravanW = caravanH * (960 / 360);
        const groundY = 0.24;
        const baseCenterY = groundY + caravanH * (0.5 - 0.033);
        const shadowMat = new THREE.MeshBasicMaterial({
          map: sharedTextures.shimmerStreak,
          color: 0x0b1020,
          transparent: true,
          opacity: 0.36,
          depthTest: false,
          depthWrite: false,
        });
        const shadowMesh = addSceneMesh(groups.midground, shadowMat, -4.5, groundY, caravanW * 0.92, 0.22, 21);
        // The painted caravan, cut apart and redrawn each frame so the camels really walk.
        let rig = null;
        try {
          if (sharedTextures.caravan.image?.complete !== false) {
            if (!caravanRigCache || caravanRigCache.image !== sharedTextures.caravan.image) {
              caravanRigCache?.texture.dispose();
              const built = createCaravanRig(sharedTextures.caravan.image);
              const texture = trackResource(effectTextureFromCanvas(built.canvas));
              caravanRigCache = { image: sharedTextures.caravan.image, rig: built, texture };
            }
            rig = caravanRigCache;
          }
        } catch (error) {
          console.warn('Caravan rig unavailable, showing the still caravan.', error);
          rig = null;
        }
        const caravanMat = new THREE.MeshBasicMaterial({
          map: rig ? rig.texture : sharedTextures.caravan,
          transparent: true,
          opacity: 0.96,
          depthTest: false,
          depthWrite: false,
        });
        const caravanMesh = addSceneMesh(groups.midground, caravanMat, -4.5, baseCenterY, caravanW, caravanH, 22);
        const lanternUvs = [
          [0.220, 0.723],
          [0.495, 0.677],
          [0.970, 0.707],
        ];
        const caravanHalos = lanternUvs.map(([u, v], idx) => {
          const mat = new THREE.MeshBasicMaterial({
            map: sharedTextures.softHalo,
            color: 0xffc666,
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthTest: false,
            depthWrite: false,
          });
          const ox = (u - 0.5) * caravanW;
          const oy = (v - 0.5) * caravanH;
          const mesh = addSceneMesh(groups.midground, mat, -4.5 + ox, baseCenterY + oy, 0.88, 0.88, 23);
          return { mesh, mat, ox, oy, phase: idx * 1.9 };
        });

        let caravanX = -4.2;
        let wasWatchingCaravan = false;
        let walked = 0;
        let sinceDraw = 1;
        const pxPerUnit = 960 / caravanW;
        updaters.push((time, reducedMotion, grade, starlightWeight, sunsetWeight, activity, travelerX, dt) => {
          const watching = activity === 'caravan';
          if (watching && !wasWatchingCaravan && Math.abs(caravanX - (travelerX ?? -2.5)) > 4.2) {
            caravanX = (travelerX ?? -2.5) - 2.6;
          }
          wasWatchingCaravan = watching;
          if (!reducedMotion) {
            const step = (watching ? 0.52 : 0.34) * (dt || 0.016);
            caravanX += step;
            walked += step * pxPerUnit;
            if (caravanX > 15.5) caravanX = -15.5;
          }
          let lanternUvNow = null;
          if (rig) {
            // Redraw at about 30 frames a second; the stride is slow enough that this reads smoothly.
            sinceDraw += dt || 0.016;
            if (sinceDraw >= 1 / 30 || reducedMotion) {
              sinceDraw = 0;
              lanternUvNow = rig.rig.draw(walked, reducedMotion);
              rig.texture.needsUpdate = true;
            }
          }
          if (lanternUvNow) {
            lanternUvNow.forEach((uv, i) => {
              if (!caravanHalos[i]) return;
              caravanHalos[i].ox = (uv.u - 0.5) * caravanW;
              caravanHalos[i].oy = (uv.v - 0.5) * caravanH;
            });
          }
          const bob = reducedMotion || rig ? 0 : Math.abs(Math.sin(time * 2.4)) * 0.022;
          const cy = baseCenterY + bob;
          caravanWorldX = caravanX;
          caravanMesh.position.set(caravanX, cy, 0);
          caravanMat.color.copy(grade);
          shadowMesh.position.set(caravanX, groundY, 0);
          const glowBoost = (watching ? 0.54 : 0.38) + starlightWeight * 0.14 + sunsetWeight * 0.08;
          for (const h of caravanHalos) {
            const pulse = reducedMotion ? 1 : 0.90 + 0.10 * Math.sin(time * 2.6 + h.phase);
            h.mesh.position.set(caravanX + h.ox, cy + h.oy, 0);
            const s = 0.88 * pulse;
            h.mesh.scale.set(s, s, 1);
            h.mat.opacity = glowBoost * pulse;
          }
        });
      }

      // Warm drifting amber lantern motes gliding peacefully near the desert lanterns & dune ridge
      const lanternMotes = Array.from({ length: 8 }, (_, i) => {
        const mat = new THREE.MeshBasicMaterial({
          map: sharedTextures.sparkle,
          color: i % 2 === 0 ? 0xffcf78 : 0xffb34e,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
        });
        const mesh = addSceneMesh(groups.background, mat, -5 + i * 1.1, 2.8, 0.16, 0.16, 13);
        return { mesh, mat, offset: i / 8, phase: i * 1.7, baseY: 2.35 + (i % 3) * 0.55 };
      });
      updaters.push((time, reducedMotion, _grade, _starlight, _sunset, activity) => {
        const watching = activity === 'caravan';
        for (const m of lanternMotes) {
          const cycle = reducedMotion ? m.offset : (time * (watching ? 0.14 : 0.08) + m.offset) % 1;
          const fade = Math.sin(cycle * Math.PI);
          const x = -8.2 + cycle * 11.4;
          const y = m.baseY + Math.sin(cycle * 5.0 + m.phase) * 0.28;
          const pulse = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(time * 2.4 + m.phase);
          const size = (watching ? 0.22 : 0.14) * pulse;
          m.mesh.position.set(x, y, 0);
          m.mesh.scale.set(size, size, 1);
          m.mat.opacity = fade * (watching ? 0.84 : 0.44) * pulse;
        }
      });

      // The oasis: starlight glinting on the painted pool, and a fennec fox come to drink.
      {
        // The painting holds the pool and its palms; the game adds glints on the water and the fox.
        const pool = uvToWorld(0.595, 0.293, plateWidth, pathPosition);
        const glints = Array.from({ length: 4 }, (_, i) => {
          const mat = new THREE.MeshBasicMaterial({
            map: sharedTextures.shimmerStreak, color: 0xc8d6ff, transparent: true, opacity: 0,
            blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
          });
          const mesh = addSceneMesh(groups.background, mat, pool.x - 1.6 + i * 1.0, pool.y - 0.05 + (i % 2) * 0.1, 0.7, 0.05, 14);
          return { mesh, mat, phase: i * 1.6, x: mesh.position.x };
        });
        updaters.push((time, reducedMotion) => {
          for (const g of glints) {
            const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(time * 0.6 + g.phase);
            g.mesh.position.x = g.x + (reducedMotion ? 0 : Math.sin(time * 0.2 + g.phase) * 0.15);
            g.mat.opacity = 0.18 * pulse;
          }
        });
        if (sharedTextures.fennecUp && sharedTextures.fennecDown) {
          addPosedCritter({
            poseA: sharedTextures.fennecDown, poseB: sharedTextures.fennecUp,
            x: pool.x - 2.75, y: pool.y - 0.05, h: 0.52, aspect: 192 / 144, order: 15,
            cycle: 15, holdA: 8, rise: 0.6, offset: 2, haze: 0x7d8cb6, hazeMix: 0.1,
          });
        }
      }

      // Real astronomical constellations cycling randomly on every `E` press
      const constSurface = sharedTextures.constellations.image;
      const constCtx = constSurface.getContext('2d');
      const constMat = new THREE.MeshBasicMaterial({
        map: sharedTextures.constellations,
        color: 0xf2f7ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      });
      const constMesh = addSceneMesh(groups.sky, constMat, 0.2, 5.55, 13.5, 4.5, 7);
      let constFade = 0;
      let wasConstellations = false;
      updaters.push((time, reducedMotion, _grade, _starlight, _sunset, activity, _tx, dt) => {
        const observing = activity === 'constellations';
        if (observing && !wasConstellations) {
          const count = REAL_CONSTELLATIONS.length;
          const nextIdx = lastConstellationIndex < 0
            ? Math.floor(Math.random() * count)
            : (lastConstellationIndex + 1 + Math.floor(Math.random() * (count - 1))) % count;
          lastConstellationIndex = nextIdx;
          const chosen = REAL_CONSTELLATIONS[nextIdx];
          activeConstellationName = chosen.name;
          paintConstellation(constCtx, constSurface.width, constSurface.height, chosen);
          sharedTextures.constellations.needsUpdate = true;
        }
        wasConstellations = observing;
        const target = observing ? 1 : 0;
        constFade = reducedMotion ? target : THREE.MathUtils.damp(constFade, target, 2.4, dt || 0.016);
        constMesh.visible = constFade > 0.005;
        if (constMesh.visible) {
          const twinkle = reducedMotion ? 1 : 0.88 + 0.12 * Math.sin(time * 1.8);
          constMat.opacity = constFade * 0.88 * twinkle;
        }
      });

      // Campfire rising embers + extra warm glow when resting by the campfire
      const fireSpot = glowSpots[2] || { u: 0.762, v: 0.291 };
      const fire = uvToWorld(fireSpot.u, fireSpot.v, plateWidth, pathPosition);
      const fireBoostMat = new THREE.MeshBasicMaterial({
        map: sharedTextures.softHalo,
        color: 0xffa642,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      });
      const fireBoostHalo = addSceneMesh(groups.background, fireBoostMat, fire.x, fire.y + 0.12, 2.3, 1.9, 16);
      const embers = Array.from({ length: 10 }, (_, i) => {
        const mat = new THREE.MeshBasicMaterial({
          map: sharedTextures.sparkle,
          color: i % 2 === 0 ? 0xffb347 : 0xff7832,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
        });
        const mesh = addSceneMesh(groups.background, mat, fire.x, fire.y, 0.12, 0.12, 17);
        return { mesh, mat, offset: i / 10, spread: (i - 4.5) * 0.12 };
      });
      updaters.push((time, reducedMotion, _grade, _starlight, _sunset, activity) => {
        const restingFire = activity === 'campfire';
        const flicker = reducedMotion ? 1 : 0.86 + 0.14 * Math.sin(time * 6.5) * Math.cos(time * 2.7);
        fireBoostMat.opacity = (restingFire ? 0.56 : 0.28) * flicker;
        const hScale = restingFire ? 2.65 : 2.1;
        fireBoostHalo.scale.set(hScale * flicker, hScale * 0.82 * flicker, 1);
        for (const e of embers) {
          const cycle = reducedMotion ? e.offset : (time * (restingFire ? 0.30 : 0.24) + e.offset) % 1;
          const fade = Math.sin(cycle * Math.PI);
          const sway = Math.sin(cycle * 7.5 + e.offset * 10) * 0.24;
          const size = (0.09 + (1 - cycle) * 0.065) * (restingFire ? 1.18 : 1.0);
          e.mesh.position.set(fire.x + e.spread * (0.4 + cycle) + sway, fire.y + 0.1 + cycle * (restingFire ? 2.6 : 2.15), 0);
          e.mesh.scale.set(size, size, 1);
          e.mat.opacity = fade * (restingFire ? 0.95 : 0.82);
        }
      });

      // Periodic gentle shooting stars across upper indigo sky
      const meteors = [
        { startX: -7.5, startY: 6.3, dx: 4.8, dy: -1.45, period: 7.4, offset: 1.2 },
        { startX: 3.2, startY: 6.5, dx: 4.2, dy: -1.30, period: 10.2, offset: 5.5 },
      ].map((cfg) => {
        const mat = new THREE.MeshBasicMaterial({
          map: sharedTextures.shootingStar,
          color: 0xeef6ff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
        });
        const mesh = addSceneMesh(groups.sky, mat, cfg.startX, cfg.startY, 2.2, 0.16, 7);
        mesh.rotation.z = Math.atan2(cfg.dy, cfg.dx);
        return { ...cfg, mesh, mat };
      });
      updaters.push((time, reducedMotion) => {
        for (const m of meteors) {
          if (reducedMotion) {
            m.mat.opacity = 0;
            continue;
          }
          const local = (time + m.offset) % m.period;
          const dur = 1.25;
          if (local > dur) {
            m.mat.opacity = 0;
            continue;
          }
          const p = local / dur;
          const eased = 1 - Math.pow(1 - p, 2);
          m.mesh.position.set(m.startX + m.dx * eased, m.startY + m.dy * eased, 0);
          m.mat.opacity = Math.sin(p * Math.PI) * 0.78;
        }
      });
    } else if (activeSceneId === 'bamboo-sanctuary') {
      buildForegroundBottom(sharedTextures.ferns || sharedTextures.mossFern, 743, 9, [1.02, 1.44], 0.92, 0.08);
      addPulsingHalos(glowSpots, plateWidth, pathPosition, 1.2, false);

      // Foreground framing swaying bamboo stalks at outer left & right edges (boost sway during `bamboo` activity)
      const stalkConfigs = [
        { x: -13.2, w: 1.45, h: 9.8, amp: 0.18, phase: 0.2, flipX: false },
        { x: -11.9, w: 1.15, h: 9.5, amp: 0.14, phase: 1.4, flipX: true },
        { x: 11.8, w: 1.18, h: 9.5, amp: 0.15, phase: 2.6, flipX: false },
        { x: 13.1, w: 1.48, h: 9.8, amp: 0.19, phase: 3.9, flipX: true },
      ];
      const bambooStalkMats = [];
      for (const sc of stalkConfigs) {
        const stalkMesh = addSwayFoliage(groups.near, sharedTextures.bambooStalk, {
          x: sc.x,
          y: -1.9 + sc.h * 0.5,
          w: sc.w,
          h: sc.h,
          order: 60,
          amp: sc.amp,
          freq: 0.72,
          phase: sc.phase,
          opacity: 0.86,
          flipX: sc.flipX,
        });
        bambooStalkMats.push({ mat: stalkMesh.material, baseAmp: sc.amp });
      }
      let windBoost = 1;
      updaters.push((_time, reducedMotion, _grade, _sl, _su, activity, _tx, dt) => {
        const target = activity === 'bamboo' && !reducedMotion ? 2.25 : 1.0;
        windBoost = reducedMotion ? 1.0 : THREE.MathUtils.damp(windBoost, target, 2.4, dt || 0.016);
        for (const s of bambooStalkMats) s.mat.uniforms.swayAmp.value = s.baseAmp * windBoost;
      });

      // 4 painterly koi fish gliding smoothly along curved paths + concentric water ripples when observing koi
      const koiPaths = [
        { cx: -3.2, cy: 0.84, rx: 1.9, ry: 0.24, speed: 0.24, phase: 0.2, scale: 0.44, tint: 0xffd2a8 },
        { cx: 0.8, cy: 0.96, rx: 2.2, ry: 0.28, speed: -0.20, phase: 2.1, scale: 0.48, tint: 0xffe4c4 },
        { cx: 3.6, cy: 0.74, rx: 1.6, ry: 0.20, speed: 0.27, phase: 4.0, scale: 0.38, tint: 0xffb884 },
        { cx: -0.6, cy: 0.68, rx: 1.5, ry: 0.18, speed: 0.22, phase: 5.1, scale: 0.36, tint: 0xfff0dc },
      ].map((cfg) => {
        const mat = new THREE.MeshBasicMaterial({
          map: sharedTextures.koi,
          color: cfg.tint,
          transparent: true,
          opacity: 0.82,
          depthTest: false,
          depthWrite: false,
        });
        const mesh = addSceneMesh(groups.background, mat, cfg.cx, cfg.cy, cfg.scale * 2.286, cfg.scale, 14);
        return { ...cfg, currentCx: cfg.cx, mesh, mat };
      });
      const koiRipples = Array.from({ length: 4 }, (_, i) => {
        const mat = new THREE.MeshBasicMaterial({
          map: sharedTextures.rippleRing,
          color: 0xdff8f0,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
        });
        const mesh = addSceneMesh(groups.background, mat, -2.5, 0.82, 0.6, 0.24, 15);
        return { mesh, mat, offset: i / 4 };
      });
      updaters.push((time, reducedMotion, grade, _starlight, _sunset, activity, travelerX, dt) => {
        const gathering = activity === 'koi';
        const targetBias = THREE.MathUtils.clamp(travelerX ?? 0, -4.5, 4.5);
        for (let i = 0; i < koiPaths.length; i++) {
          const k = koiPaths[i];
          const desiredCx = gathering ? THREE.MathUtils.lerp(k.cx, targetBias + (i - 1.5) * 0.65, 0.72) : k.cx;
          k.currentCx = reducedMotion ? desiredCx : THREE.MathUtils.damp(k.currentCx, desiredCx, 1.4, dt || 0.016);
          const angle = (reducedMotion ? 0 : time * k.speed) + k.phase;
          const rx = gathering ? k.rx * 0.62 : k.rx;
          const x = k.currentCx + Math.cos(angle) * rx;
          const y = k.cy + Math.sin(angle * 2) * k.ry * 0.65;
          const vx = -Math.sin(angle) * rx * k.speed;
          const vy = Math.cos(angle * 2) * 2 * k.ry * 0.65 * k.speed;
          k.mesh.position.set(x, y, 0);
          k.mesh.rotation.z = Math.atan2(vy, vx);
          const swim = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(time * 5.2 + k.phase);
          k.mesh.scale.set(k.scale * 2.286, k.scale * swim, 1);
          k.mat.color.setHex(k.tint).multiply(grade);
        }
        for (let i = 0; i < koiRipples.length; i++) {
          const r = koiRipples[i];
          r.mesh.visible = gathering;
          if (!gathering) continue;
          const cycle = reducedMotion ? 0.45 : (time * 0.42 + r.offset) % 1;
          const k = koiPaths[i % koiPaths.length];
          r.mesh.position.set(k.mesh.position.x, k.mesh.position.y, 0);
          const w = 0.32 + cycle * 0.95;
          r.mesh.scale.set(w, w * 0.36, 1);
          r.mat.opacity = Math.sin(cycle * Math.PI) * 0.52;
        }
      });

      // A crane standing in the shallows by the lily pads, fishing with slow patience.
      if (sharedTextures.craneUp && sharedTextures.craneDown) {
        const shallows = uvToWorld(0.515, 0.255, plateWidth, pathPosition);
        addPosedCritter({
          poseA: sharedTextures.craneUp, poseB: sharedTextures.craneDown,
          x: shallows.x, y: shallows.y, h: 1.35, aspect: 160 / 256, order: 15,
          cycle: 22, holdA: 12, rise: 0.9, offset: 4, haze: 0xd6e4d4, hazeMix: 0.28, reflect: 0.2, breathe: 0.002,
        });
      }
    } else if (activeSceneId === 'sunset-village') {
      buildForegroundBottom(sharedTextures.blossomGrass, 857, 10, [0.90, 1.32], 0.92, 0.09);
      addPulsingHalos(glowSpots, plateWidth, pathPosition, 1.35, true);

      // A paper lantern resting on the path, waiting to be lit. Once lit it floats away for this visit.
      if (sharedTextures.paperLantern) {
        const lanternX = (sceneDef?.landmarks?.lantern ?? -2.5) + 0.6;
        const material = new THREE.MeshBasicMaterial({
          map: sharedTextures.paperLantern, transparent: true, depthTest: false, depthWrite: false,
        });
        const mesh = addSceneMesh(groups.gameplay, material, lanternX, 0.02 + 0.15, 0.24, 0.32, 47);
        let released = false;
        updaters.push((time, reducedMotion, grade, _starlight, _sunset, activity) => {
          if (activity === 'lantern') released = true;
          mesh.visible = !released;
          // Unlit: a muted paper tone rather than the warm glow it has once lit.
          material.color.setHex(0xb9a690).multiply(grade);
        });
      }

      // A ginger cat on the garden wall, dozing, then sitting up to watch the evening.
      if (sharedTextures.catUp && sharedTextures.catDown) {
        const wall = uvToWorld(0.215, 0.432, plateWidth, pathPosition);
        addPosedCritter({
          poseA: sharedTextures.catDown, poseB: sharedTextures.catUp,
          x: wall.x, y: wall.y, h: 0.5, aspect: 160 / 128, order: 14,
          cycle: 26, holdA: 16, rise: 0.8, offset: 6, haze: 0xe2c7be, hazeMix: 0.14,
        });
      }
    }
  }

  function animate(time, reducedMotion, grade, sunsetWeight, starlightWeight, activity, travelerX, dt, dogX = -99, overcast = 0) {
    const elapsedVal = reducedMotion ? 0 : time;

    // 1. Drifting sky clouds
    cloudColor.copy(cloudDay).lerp(cloudSunset, sunsetWeight).lerp(cloudNight, starlightWeight);
    // The Starfall painting has its own soft clouds and Milky Way, so its drifting wisps stay faint.
    const dunesDim = activeSceneId === 'starfall-dunes' ? 0.18 : 1.0;
    for (const c of clouds) {
      if (!reducedMotion) {
        c.mesh.position.x = THREE.MathUtils.euclideanModulo(c.x + time * c.speed + 18, 36) - 18;
      } else {
        c.mesh.position.x = c.x;
      }
      c.material.color.copy(cloudColor);
      // Under rain or snow the wisps thicken into a soft grey cover.
      c.material.color.lerp(cloudOvercast, overcast * 0.6);
      c.material.opacity = c.baseOpacity * dunesDim * (1 - starlightWeight * 0.42) * (1 + overcast * 0.9);
    }

    // 2. Atmospheric light shafts (fade out in Starlight and in Starfall Dunes)
    const shaftVisible = activeSceneId !== 'starfall-dunes' && starlightWeight < 0.98;
    const shaftFactor = (1 - starlightWeight) * (1 + sunsetWeight * 0.25) * (1 - overcast * 0.85);
    for (const s of shafts) {
      s.mesh.visible = shaftVisible;
      if (!shaftVisible) continue;
      const sway = reducedMotion ? 0 : Math.sin(time * 0.18 + s.phase) * 0.35;
      const breath = reducedMotion ? 0.88 : 0.78 + 0.22 * Math.sin(time * 0.32 + s.phase);
      s.mesh.position.x = s.x + sway;
      s.material.color.copy(shaftTint).lerp(cloudSunset, sunsetWeight * 0.45);
      s.material.opacity = s.baseOpacity * shaftFactor * breath;
    }

    // 3. Foreground wind-sway foliage
    for (const mat of swayMaterials) {
      mat.uniforms.elapsed.value = elapsedVal;
      mat.uniforms.pushers.value.set(travelerX ?? -99, dogX);
      mat.uniforms.tint.value.copy(grade);
      if (mat.userData.framing) mat.uniforms.tint.value.multiplyScalar(0.7);
    }

    // 4. World-specific living updaters
    for (const update of updaters) update(time, reducedMotion, grade, starlightWeight, sunsetWeight, activity, travelerX, dt);
  }

  return {
    configure,
    animate,
    getActiveConstellation: () => activeConstellationName,
    getCaravanX: () => caravanWorldX,
    dispose: clearSceneExtras,
  };
}

// --- Interactive Moment & Activity Visual Feedback (bounded, leak-free pools) ---

function createMomentEffects(groups, quad, sharedTextures, trackResource) {
  const MOMENT_DURATION = 2.6;

  function makeSprite(group, texture, order, additive = false) {
    const material = trackResource(new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(quad, material);
    mesh.visible = false;
    mesh.renderOrder = order;
    group.add(mesh);
    return { mesh, material };
  }

  // Shared 8-item swirl/mote pool for leaf, blossoms, musician, boat, caravan, bamboo, campfire
  const swirlPool = Array.from({ length: 8 }, (_, idx) => ({
    ...makeSprite(groups.gameplay, sharedTextures.autumnLeaf, 47, false),
    idx,
    phase: idx * 0.83,
  }));

  // Warm-breasted songbird for `bird`
  const songbird = makeSprite(groups.gameplay, sharedTextures.songbird, 48, false);

  // 3 graceful white canal birds for `birds`
  const canalBirds = Array.from({ length: 3 }, (_, idx) => ({
    ...makeSprite(groups.gameplay, sharedTextures.canalBird, 48, false),
    idx,
  }));

  // Rising glowing paper lantern + additive warm halo for `lantern`
  const lanternHalo = makeSprite(groups.gameplay, sharedTextures.softHalo, 47, true);
  const lanternBody = makeSprite(groups.gameplay, sharedTextures.paperLantern, 48, false);

  // Extra shooting star in sky for `constellations`
  const constellationStar = makeSprite(groups.sky, sharedTextures.shootingStar, 8, true);

  let lastActivity = null;
  let anchorX = 0;
  let anchorFacing = 1;

  function hideAll() {
    for (const s of swirlPool) s.mesh.visible = false;
    songbird.mesh.visible = false;
    for (const b of canalBirds) b.mesh.visible = false;
    lanternHalo.mesh.visible = false;
    lanternBody.mesh.visible = false;
    constellationStar.mesh.visible = false;
  }

  function reset() {
    lastActivity = null;
    hideAll();
  }

  function animate({ activity, activityTime = 0, traveler, time, reducedMotion, grade }) {
    if (!activity) {
      if (lastActivity !== null) reset();
      return;
    }
    if (activity !== lastActivity) {
      lastActivity = activity;
      anchorX = traveler.x;
      anchorFacing = traveler.facing || 1;
    }

    hideAll();
    const t = Math.max(0, Number.isFinite(activityTime) ? activityTime : 0);
    const p = THREE.MathUtils.clamp(t / MOMENT_DURATION, 0, 1);

    if (activity === 'leaf') {
      // 6 warm golden/copper autumn leaves lifting and swirling upward beside the traveler
      for (let i = 0; i < 6; i++) {
        const s = swirlPool[i];
        s.mesh.visible = true;
        if (s.material.map !== sharedTextures.autumnLeaf) {
          s.material.map = sharedTextures.autumnLeaf;
          s.material.blending = THREE.NormalBlending;
          s.material.needsUpdate = true;
        }
        const localP = reducedMotion ? 0.45 : THREE.MathUtils.clamp((p - i * 0.055) / 0.72, 0, 1);
        const fade = Math.sin(localP * Math.PI);
        const angle = i * 1.05 + localP * 4.4;
        const radius = 0.24 + localP * 0.62;
        const x = anchorX + anchorFacing * 0.32 + Math.cos(angle) * radius;
        const y = 0.12 + localP * 2.25 + (i % 3) * 0.12;
        const size = 0.14 + (i % 2) * 0.04;
        s.mesh.position.set(x, y, 0);
        s.mesh.scale.set(size, size, 1);
        s.mesh.rotation.z = angle * 1.25;
        s.material.color.setHex(i % 2 === 0 ? 0xffd27a : 0xf29f58).multiply(grade);
        s.material.opacity = fade * 0.92;
      }
    } else if (activity === 'bird') {
      // Painterly warm-breasted songbird lifting off from traveler's hands/feet in a happy rising arc
      songbird.mesh.visible = true;
      const prog = reducedMotion ? 0.42 : p;
      const fade = THREE.MathUtils.smoothstep(prog, 0, 0.12) * (1 - THREE.MathUtils.smoothstep(prog, 0.80, 1.0));
      const dir = anchorFacing;
      const x = anchorX + dir * (0.42 + prog * 3.8);
      const y = 0.42 + Math.pow(prog, 0.85) * 3.1 + Math.sin(prog * Math.PI * 3.5) * 0.14;
      const flap = reducedMotion ? 1.0 : 0.78 + 0.22 * Math.sin(time * 16.0);
      songbird.mesh.position.set(x, y, 0);
      songbird.mesh.scale.set(dir * 0.42, 0.30 * flap, 1);
      songbird.mesh.rotation.z = dir * (0.18 + (1 - prog) * 0.15);
      songbird.material.color.copy(grade);
      songbird.material.opacity = fade * 0.96;
    } else if (activity === 'birds') {
      // 3 gentle white canal birds swooping right down near the traveler's hand and fluttering off
      for (let i = 0; i < 3; i++) {
        const b = canalBirds[i];
        b.mesh.visible = true;
        const prog = reducedMotion ? 0.45 : THREE.MathUtils.clamp((p - i * 0.07) / 0.86, 0, 1);
        const fade = Math.sin(prog * Math.PI);
        const dir = i === 1 ? -anchorFacing : anchorFacing;
        const handX = anchorX + anchorFacing * 0.55;
        const x = handX + dir * (-1.35 + prog * 3.85) + (i - 1) * 0.42;
        const swoop = Math.pow(prog * 2 - 0.88, 2);
        const y = 0.52 + swoop * 1.85 + i * 0.16;
        const flap = reducedMotion ? 1.0 : 0.68 + 0.32 * Math.sin(time * 13.5 + i * 1.9);
        b.mesh.position.set(x, y, 0);
        b.mesh.scale.set(dir * 0.50, 0.35 * flap, 1);
        b.mesh.rotation.z = dir * (prog > 0.44 ? 0.18 : -0.16);
        b.material.color.copy(grade);
        b.material.opacity = fade * 0.96;
      }
    } else if (activity === 'lantern') {
      // Warm glowing golden paper lantern rising smoothly from the traveler's hands with a soft halo
      lanternBody.mesh.visible = true;
      lanternHalo.mesh.visible = true;
      const prog = reducedMotion ? 0.38 : p;
      const fade = THREE.MathUtils.smoothstep(prog, 0, 0.14) * (1 - THREE.MathUtils.smoothstep(prog, 0.84, 1.0));
      const x = anchorX + anchorFacing * 0.38 + (reducedMotion ? 0 : Math.sin(prog * Math.PI * 2.2) * 0.26 + prog * 0.35);
      const y = 0.72 + prog * 3.25;
      const pulse = reducedMotion ? 1.0 : 0.92 + 0.08 * Math.sin(time * 4.5);
      lanternBody.mesh.position.set(x, y, 0);
      lanternBody.mesh.scale.set(0.28, 0.38, 1);
      lanternBody.mesh.rotation.z = reducedMotion ? 0 : Math.sin(time * 2.2) * 0.06;
      lanternBody.material.color.setHex(0xfff4d6);
      lanternBody.material.opacity = fade * 0.96;

      lanternHalo.mesh.position.set(x, y, 0);
      const haloSize = 1.45 * pulse;
      lanternHalo.mesh.scale.set(haloSize, haloSize, 1);
      lanternHalo.material.color.setHex(0xffc966);
      lanternHalo.material.opacity = fade * 0.62 * pulse;
    } else if (activity === 'blossoms' || activity === 'tree') {
      // Rich swirling flurry of pink cherry blossom petals (blossoms) or gentle canopy snowfall (tree)
      const isSwirl = activity === 'blossoms';
      const fadeIn = reducedMotion ? 1 : THREE.MathUtils.smoothstep(t, 0, 0.45);
      for (let i = 0; i < 8; i++) {
        const s = swirlPool[i];
        s.mesh.visible = true;
        if (s.material.map !== sharedTextures.blossomPetal) {
          s.material.map = sharedTextures.blossomPetal;
          s.material.blending = THREE.NormalBlending;
          s.material.needsUpdate = true;
        }
        const cycle = reducedMotion ? (0.15 + i * 0.10) : ((t * (isSwirl ? 0.32 : 0.22) + i / 8) % 1);
        const fade = Math.sin(cycle * Math.PI) * fadeIn;
        const x = traveler.x + Math.sin(cycle * (isSwirl ? 5.2 : 3.0) + s.phase) * (isSwirl ? 2.1 : 1.7) + (i - 3.5) * 0.36;
        const y = (isSwirl ? 3.2 : 3.5) - cycle * (isSwirl ? 2.85 : 3.15);
        const size = (isSwirl ? 0.18 : 0.165) + (i % 3) * 0.03;
        s.mesh.position.set(x, y, 0);
        s.mesh.scale.set(size, size, 1);
        s.mesh.rotation.z = s.phase + (reducedMotion ? 0 : time * (isSwirl ? 1.7 : 1.1) + i);
        s.material.color.setHex(0xffe0ea).multiply(grade);
        s.material.opacity = fade * (isSwirl ? 0.95 : 0.92);
      }
    } else if (activity === 'bamboo') {
      // Lush diagonal stream of 8 drifting jade bamboo leaves sweeping gently across the grove
      const fadeIn = reducedMotion ? 1 : THREE.MathUtils.smoothstep(t, 0, 0.45);
      for (let i = 0; i < 8; i++) {
        const s = swirlPool[i];
        s.mesh.visible = true;
        if (s.material.map !== sharedTextures.bambooLeaf) {
          s.material.map = sharedTextures.bambooLeaf;
          s.material.blending = THREE.NormalBlending;
          s.material.needsUpdate = true;
        }
        const cycle = reducedMotion ? (0.15 + i * 0.10) : ((t * 0.30 + i / 8) % 1);
        const fade = Math.sin(cycle * Math.PI) * fadeIn;
        const x = traveler.x - 2.6 + cycle * 5.6 + Math.sin(cycle * 4.0 + s.phase) * 0.35;
        const y = 3.2 - cycle * 2.5 + (i % 3) * 0.32;
        const size = 0.16 + (i % 3) * 0.03;
        s.mesh.position.set(x, y, 0);
        s.mesh.scale.set(size, size, 1);
        s.mesh.rotation.z = -0.35 + Math.sin(cycle * 5.0 + s.phase) * 0.45;
        s.material.color.setHex(0xe8ffd8).multiply(grade);
        s.material.opacity = fade * 0.86;
      }
    } else if (activity === 'stream') {
      // 3 painterly floating jade leaves drifting lazily along the stream surface with soft sparkles
      const fadeIn = reducedMotion ? 1 : THREE.MathUtils.smoothstep(t, 0, 0.45);
      for (let i = 0; i < 6; i++) {
        const s = swirlPool[i];
        s.mesh.visible = true;
        const isLeaf = i < 3;
        const tex = isLeaf ? sharedTextures.bambooLeaf : sharedTextures.sparkle;
        const additive = !isLeaf;
        if (s.material.map !== tex || s.material.blending !== (additive ? THREE.AdditiveBlending : THREE.NormalBlending)) {
          s.material.map = tex;
          s.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
          s.material.needsUpdate = true;
        }
        const cycle = reducedMotion ? (0.25 + (i % 3) * 0.25) : ((t * (isLeaf ? 0.18 : 0.32) + (i % 3) / 3) % 1);
        const fade = Math.sin(cycle * Math.PI) * fadeIn;
        const x = traveler.x - 2.4 + cycle * 4.8 + (i % 2) * 0.35;
        const y = (isLeaf ? 0.62 : 0.72) + (i % 3) * 0.12 + Math.sin(cycle * 6 + s.phase) * 0.04;
        const size = isLeaf ? 0.15 : 0.12;
        s.mesh.position.set(x, y, 0);
        s.mesh.scale.set(size, size * (isLeaf ? 0.65 : 1), 1);
        s.mesh.rotation.z = isLeaf ? Math.sin(cycle * 4 + s.phase) * 0.25 : 0;
        s.material.color.setHex(isLeaf ? 0xd9f5c8 : 0xe4fff8);
        if (!additive) s.material.color.multiply(grade);
        s.material.opacity = fade * (isLeaf ? 0.85 : 0.62);
      }
    } else if (activity === 'constellations') {
      // Extra gentle shooting star arcing across the upper indigo sky
      constellationStar.mesh.visible = true;
      if (reducedMotion) {
        constellationStar.mesh.position.set(0.4, 5.75, 0);
        constellationStar.mesh.scale.set(2.2, 0.16, 1);
        constellationStar.mesh.rotation.z = -0.28;
        constellationStar.material.color.setHex(0xf2f7ff);
        constellationStar.material.opacity = 0.55;
      } else {
        const period = 4.4;
        const dur = 1.45;
        const local = t % period;
        if (local <= dur) {
          const mp = local / dur;
          const eased = 1 - Math.pow(1 - mp, 2);
          const dx = 5.4;
          const dy = -1.55;
          constellationStar.mesh.position.set(-2.8 + dx * eased, 6.25 + dy * eased, 0);
          constellationStar.mesh.scale.set(2.6, 0.18, 1);
          constellationStar.mesh.rotation.z = Math.atan2(dy, dx);
          constellationStar.material.color.setHex(0xf4f9ff);
          constellationStar.material.opacity = Math.sin(mp * Math.PI) * 0.88;
        } else {
          constellationStar.mesh.visible = false;
        }
      }
    } else if (activity === 'musician') {
      // 6 clearly visible warm golden musical notes drifting across the canal above the seated traveler
      const fadeIn = reducedMotion ? 1 : THREE.MathUtils.smoothstep(t, 0, 0.45);
      for (let i = 0; i < 6; i++) {
        const s = swirlPool[i];
        s.mesh.visible = true;
        if (s.material.map !== sharedTextures.musicNote || s.material.blending !== THREE.NormalBlending) {
          s.material.map = sharedTextures.musicNote;
          s.material.blending = THREE.NormalBlending;
          s.material.needsUpdate = true;
        }
        const cycle = reducedMotion ? (0.16 + i * 0.14) : ((t * 0.24 + i / 6) % 1);
        const fade = Math.sin(cycle * Math.PI) * fadeIn;
        // Notes rise from the musician across the canal and drift over the water toward the traveler.
        const origin = uvToWorld(MUSICIAN_UV.u, MUSICIAN_UV.v);
        const startX = origin.x + 0.1;
        const towardTraveler = traveler.x - startX;
        const x = startX + cycle * towardTraveler * 0.8 + Math.sin(cycle * 4.2 + s.phase) * 0.22;
        const y = origin.y + 0.45 + cycle * 1.4 + (i % 2) * 0.18;
        const size = 0.34 + (i % 2) * 0.07;
        s.mesh.position.set(x, y, 0);
        s.mesh.scale.set(size, size, 1);
        s.mesh.rotation.z = Math.sin(cycle * 3.2 + s.phase) * 0.20;
        s.material.color.setHex(0xffe896);
        s.material.opacity = fade * 0.92;
      }
    } else if (
      activity === 'boat' ||
      activity === 'caravan' ||
      activity === 'campfire' ||
      activity === 'waterfall'
    ) {
      // Subtle warm drifting lantern motes / campfire embers / waterfall mist sparkles near the traveler
      const isFire = activity === 'campfire';
      const isFalls = activity === 'waterfall';
      const fadeIn = reducedMotion ? 1 : THREE.MathUtils.smoothstep(t, 0, 0.5);
      for (let i = 0; i < 6; i++) {
        const s = swirlPool[i];
        s.mesh.visible = true;
        if (s.material.map !== sharedTextures.sparkle || s.material.blending !== THREE.AdditiveBlending) {
          s.material.map = sharedTextures.sparkle;
          s.material.blending = THREE.AdditiveBlending;
          s.material.needsUpdate = true;
        }
        const cycle = reducedMotion ? (0.2 + i * 0.14) : ((t * (isFire ? 0.34 : 0.24) + i / 6) % 1);
        const fade = Math.sin(cycle * Math.PI) * fadeIn;
        const spreadX = (i - 2.5) * (isFire ? 0.30 : 0.48);
        const x = traveler.x + spreadX + Math.sin(cycle * 4.5 + s.phase) * 0.26;
        const y = (isFire ? 0.25 : 0.55) + cycle * 1.95;
        const size = isFire ? 0.15 : 0.14;
        s.mesh.position.set(x, y, 0);
        s.mesh.scale.set(size, size, 1);
        s.mesh.rotation.z = 0;
        const hex = isFire ? (i % 2 === 0 ? 0xffb24a : 0xff7a34)
          : isFalls ? 0xdcf4ff
            : 0xffe4a8;
        s.material.color.setHex(hex);
        s.material.opacity = fade * (isFire ? 0.82 : 0.66);
      }
    }
  }

  function syncTextures() {
    if (songbird.material.map !== sharedTextures.songbird) {
      songbird.material.map = sharedTextures.songbird;
      songbird.material.needsUpdate = true;
    }
    for (const b of canalBirds) {
      if (b.material.map !== sharedTextures.canalBird) {
        b.material.map = sharedTextures.canalBird;
        b.material.needsUpdate = true;
      }
    }
  }

  return { animate, reset, syncTextures };
}

// --- Grounded Hop & Landing Dust Puffs (6-puff bounded pool, zero per-frame allocations) ---

// --- Shore ripples: rings spread across the water when the traveler stands still beside it ---
function createShoreRipples(groups, quad, sharedTextures, trackResource) {
  const rings = Array.from({ length: 3 }, () => {
    const material = trackResource(new THREE.MeshBasicMaterial({
      map: sharedTextures.rippleRing,
      color: 0xe9f6f2,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    }));
    const mesh = new THREE.Mesh(quad, material);
    mesh.renderOrder = 15;
    mesh.visible = false;
    groups.gameplay.add(mesh);
    return { mesh, material, age: Infinity, x: 0 };
  });
  const ringColor = new THREE.Color();
  const nightRing = new THREE.Color(0xb8c8ff);
  const rng = seededRandom(4242);
  const RING_SECONDS = 4.2;
  const SPAWN_SECONDS = 2.4;
  let waterY = null;
  let stillFor = 0;
  let sinceSpawn = 0;
  let lastX = null;
  let next = 0;

  function configure(sceneDef) {
    const band = sceneDef?.atmosphere?.reflections ? sceneDef.effects?.waterBand : null;
    waterY = band
      ? uvToWorld(0.5, band.maxY - (band.maxY - band.minY) * 0.62, sceneDef.plateWidth ?? 28.8, sceneDef.pathPosition ?? 0.19).y
      : null;
    for (const ring of rings) {
      ring.age = Infinity;
      ring.mesh.visible = false;
    }
    stillFor = 0;
    lastX = null;
  }

  function animate({ traveler, dt, reducedMotion, grade, starlightWeight = 0 }) {
    if (waterY === null || reducedMotion) {
      for (const ring of rings) ring.mesh.visible = false;
      return;
    }
    const moved = lastX === null ? 0 : Math.abs(traveler.x - lastX);
    lastX = traveler.x;
    stillFor = moved > 0.002 ? 0 : stillFor + dt;
    sinceSpawn += dt;
    if (stillFor > 1.2 && sinceSpawn > SPAWN_SECONDS) {
      const ring = rings[next];
      next = (next + 1) % rings.length;
      ring.age = 0;
      ring.x = traveler.x + (rng() - 0.5) * 0.5;
      sinceSpawn = 0;
    }
    ringColor.copy(grade).lerp(nightRing, starlightWeight * 0.5);
    for (const ring of rings) {
      ring.age += dt;
      const t = ring.age / RING_SECONDS;
      ring.mesh.visible = t < 1;
      if (!ring.mesh.visible) continue;
      const ease = 1 - (1 - t) * (1 - t);
      const width = 0.35 + ease * 1.9;
      ring.mesh.position.set(ring.x, waterY, 0);
      ring.mesh.scale.set(width, width * 0.22, 1);
      ring.material.opacity = 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - t);
      ring.material.color.copy(ringColor);
    }
  }

  return { configure, animate };
}

function createDustPuffs(groups, quad, sharedTextures, trackResource) {
  const puffs = Array.from({ length: 6 }, () => {
    const material = trackResource(new THREE.MeshBasicMaterial({
      map: sharedTextures.mistPuff,
      color: 0xd8c3a5,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
    }));
    const mesh = new THREE.Mesh(quad, material);
    mesh.visible = false;
    mesh.renderOrder = 33;
    groups.gameplay.add(mesh);
    return { mesh, material, life: 0, maxLife: 0.52, x: 0, y: 0, vx: 0, vy: 0, size: 0.22 };
  });

  let cursor = 0;
  let wasAirborne = false;
  let dustTint = 0xd8c3a5;

  function setSceneTint(sceneId) {
    if (sceneId === 'starfall-dunes') dustTint = 0x8ea0c4;
    else if (sceneId === 'water-city') dustTint = 0xe8dcc4;
    else if (sceneId === 'bamboo-sanctuary') dustTint = 0xc5d2b2;
    else if (sceneId === 'sunset-village') dustTint = 0xe2c7be;
    else dustTint = 0xdcc5a2;
    reset();
  }

  function reset() {
    wasAirborne = false;
    for (const p of puffs) {
      p.life = 0;
      p.mesh.visible = false;
    }
  }

  function spawn(x, vx, vy, size, maxLife) {
    const p = puffs[cursor];
    cursor = (cursor + 1) % puffs.length;
    p.x = x;
    p.y = 0.04;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.maxLife = maxLife;
    p.life = maxLife;
    p.mesh.visible = true;
  }

  function animate({ traveler, dt, reducedMotion, grade }) {
    if (reducedMotion) {
      if (wasAirborne) reset();
      for (const p of puffs) {
        if (p.mesh.visible) {
          p.life = 0;
          p.mesh.visible = false;
        }
      }
      return;
    }
    const y = traveler.y || 0;
    const airborne = y > 0.035;
    if (airborne && !wasAirborne) {
      const dir = -(traveler.facing || 1);
      spawn(traveler.x + dir * 0.08, dir * 0.52, 0.28, 0.24, 0.44);
      spawn(traveler.x - dir * 0.06, -dir * 0.30, 0.22, 0.19, 0.38);
    } else if (!airborne && wasAirborne) {
      spawn(traveler.x - 0.12, -0.68, 0.32, 0.28, 0.52);
      spawn(traveler.x + 0.12, 0.68, 0.30, 0.28, 0.52);
      spawn(traveler.x, 0.14, 0.40, 0.22, 0.46);
    }
    wasAirborne = airborne;

    const step = Math.min(dt || 0.016, 0.05);
    for (const p of puffs) {
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.life = Math.max(0, p.life - step);
      const prog = 1 - p.life / p.maxLife;
      p.x += p.vx * step * (1 - prog * 0.6);
      p.y += p.vy * step * (1 - prog * 0.7);
      const scale = p.size * (0.75 + prog * 1.45);
      p.mesh.position.set(p.x, p.y, 0);
      p.mesh.scale.set(scale, scale * 0.68, 1);
      p.material.color.setHex(dustTint).multiply(grade);
      p.material.opacity = Math.sin(prog * Math.PI) * 0.42;
      p.mesh.visible = p.life > 0;
    }
  }

  return { animate, setSceneTint, reset };
}

// --- Lightweight Post-Processing Pipeline (Selective Bloom + Split-Tone + Paper Grain) ---

function createPostPipeline(renderer, trackResource) {
  const opts = {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
  };
  const sceneTarget = trackResource(new THREE.WebGLRenderTarget(2, 2, opts));
  const bloomA = trackResource(new THREE.WebGLRenderTarget(1, 1, opts));
  const bloomB = trackResource(new THREE.WebGLRenderTarget(1, 1, opts));
  // A second, eighth-size level gives the wide halation glow without many taps.
  const glowA = trackResource(new THREE.WebGLRenderTarget(1, 1, opts));
  const glowB = trackResource(new THREE.WebGLRenderTarget(1, 1, opts));

  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postQuad = trackResource(new THREE.PlaneGeometry(2, 2));

  const brightMat = trackResource(new THREE.ShaderMaterial({
    uniforms: {
      sourceTex: { value: sceneTarget.texture },
      threshold: { value: 0.72 },
    },
    vertexShader: postVertex,
    fragmentShader: brightPassFragment,
    depthTest: false,
    depthWrite: false,
  }));

  const blurMat = trackResource(new THREE.ShaderMaterial({
    uniforms: {
      sourceTex: { value: bloomA.texture },
      texelDir: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: postVertex,
    fragmentShader: blurFragment,
    depthTest: false,
    depthWrite: false,
  }));

  const compositeMat = trackResource(new THREE.ShaderMaterial({
    uniforms: {
      sceneTex: { value: sceneTarget.texture },
      bloomTex: { value: bloomA.texture },
      glowTex: { value: glowA.texture },
      resolution: { value: new THREE.Vector2(1, 1) },
      bloomStrength: { value: 0.32 },
      glowStrength: { value: 0.2 },
      sunsetWeight: { value: 0 },
      starlightWeight: { value: 0 },
      dawnWeight: { value: 0 },
    },
    vertexShader: postVertex,
    fragmentShader: compositeFragment,
    depthTest: false,
    depthWrite: false,
  }));

  const postMesh = new THREE.Mesh(postQuad, compositeMat);
  postScene.add(postMesh);

  let bloomW = 1;
  let bloomH = 1;
  let glowW = 1;
  let glowH = 1;

  function resize(pixelWidth, pixelHeight) {
    const pw = Math.max(2, Math.round(pixelWidth));
    const ph = Math.max(2, Math.round(pixelHeight));
    bloomW = Math.max(1, pw >> 2);
    bloomH = Math.max(1, ph >> 2);
    sceneTarget.setSize(pw, ph);
    bloomA.setSize(bloomW, bloomH);
    bloomB.setSize(bloomW, bloomH);
    glowW = Math.max(1, pw >> 3);
    glowH = Math.max(1, ph >> 3);
    glowA.setSize(glowW, glowH);
    glowB.setSize(glowW, glowH);
    compositeMat.uniforms.resolution.value.set(pw, ph);
  }

  function blurInto(source, middle, target, w, h, spread) {
    blurMat.uniforms.sourceTex.value = source.texture;
    blurMat.uniforms.texelDir.value.set(spread / w, 0);
    renderer.setRenderTarget(middle);
    renderer.render(postScene, postCamera);
    blurMat.uniforms.sourceTex.value = middle.texture;
    blurMat.uniforms.texelDir.value.set(0, spread / h);
    renderer.setRenderTarget(target);
    renderer.render(postScene, postCamera);
  }

  function render(mainScene, mainCamera, sunsetWeight, starlightWeight, dawnWeight = 0) {
    // 1. Render main 2.5D scene into offscreen sceneTarget
    renderer.setRenderTarget(sceneTarget);
    renderer.render(mainScene, mainCamera);

    // 2. Selective bright-pass extraction into quarter-res bloomA (linear-space thresholds)
    brightMat.uniforms.sourceTex.value = sceneTarget.texture;
    brightMat.uniforms.threshold.value = 0.62 - starlightWeight * 0.18 - sunsetWeight * 0.06;
    postMesh.material = brightMat;
    renderer.setRenderTarget(bloomA);
    renderer.render(postScene, postCamera);

    // 3. Separable 9-tap Gaussian blur (H: bloomA -> bloomB, V: bloomB -> bloomA)
    postMesh.material = blurMat;
    blurInto(bloomA, bloomB, bloomA, bloomW, bloomH, 1);

    // 4. Wide halation: copy the soft bloom down to eighth size and blur it twice, widely.
    blurInto(bloomA, glowB, glowA, glowW, glowH, 1.6);
    blurInto(glowA, glowB, glowA, glowW, glowH, 2.6);

    // 5. Final composite to screen (two glows + painterly grade + soft highlights + sRGB encode)
    compositeMat.uniforms.bloomStrength.value = 0.20 + sunsetWeight * 0.10 + starlightWeight * 0.18;
    compositeMat.uniforms.glowStrength.value = 0.14 + sunsetWeight * 0.14 + dawnWeight * 0.10 + starlightWeight * 0.24;
    compositeMat.uniforms.sunsetWeight.value = sunsetWeight;
    compositeMat.uniforms.starlightWeight.value = starlightWeight;
    compositeMat.uniforms.dawnWeight.value = dawnWeight;
    postMesh.material = compositeMat;
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);
  }

  return { resize, render };
}

function resolveScene(sceneOrId) {
  if (sceneOrId && typeof sceneOrId === 'object' && sceneOrId.plateAsset) return sceneOrId;
  return getScene(typeof sceneOrId === 'string' ? sceneOrId : DEFAULT_SCENE_ID);
}

export async function createWorld(canvas, initialScene) {
  const loader = new THREE.TextureLoader();
  const resources = new Set();

  let renderer;
  let actors;
  let diorama;
  let disposed = false;
  let activePainting = null;
  let fallbackTexture = null;
  let currentScene = resolveScene(initialScene);
  let sceneRequestId = 0;
  let assetsMissing = [];
  let findSubjectsRef = null;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    diorama?.dispose();
    findSubjectsRef?.dispose();
    actors?.dispose();
    if (activePainting && activePainting !== fallbackTexture) {
      activePainting.dispose();
      resources.delete(activePainting);
      activePainting = null;
    }
    for (const resource of resources) resource.dispose();
    resources.clear();
    renderer?.dispose();
  };

  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: false, powerPreference: 'high-performance' });
    renderer.setClearColor(currentScene.clearColor ?? 0x352619);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 80);
    camera.position.z = 20;

    const groups = {
      sky: new THREE.Group(),
      background: new THREE.Group(),
      midground: new THREE.Group(),
      gameplay: new THREE.Group(),
      foreground: new THREE.Group(),
      near: new THREE.Group(),
    };
    scene.add(groups.sky, groups.background, groups.midground, groups.gameplay, groups.foreground, groups.near);

    const trackResource = (resource) => {
      resources.add(resource);
      return resource;
    };
    const quad = trackResource(new THREE.PlaneGeometry(1, 1));
    const plane = (group, texture, x, y, width, height, order, opacity = 1) => {
      const material = trackResource(new THREE.MeshBasicMaterial({
        map: texture, opacity, transparent: true, depthTest: false, depthWrite: false,
        side: THREE.DoubleSide,
      }));
      const mesh = new THREE.Mesh(quad, material);
      mesh.position.set(x, y, 0);
      mesh.scale.set(width, height, 1);
      mesh.renderOrder = order;
      group.add(mesh);
      return mesh;
    };

    const sharedTextures = {
      pollen: trackResource(effectTexture(drawPollen, 32)),
      sparkle: trackResource(effectTexture(drawSparkle, 32)),
      bokeh: trackResource(effectTexture(drawBokeh, 96)),
      softHalo: trackResource(effectTexture(drawSoftHalo, 96)),
      cloudWisp: trackResource(effectTexture(drawCloudWisp, 192, 96)),
      lightShaft: trackResource(effectTexture(drawLightShaft, 96, 192)),
      mistPuff: trackResource(effectTexture(drawMistPuff, 96)),
      deerUp: trackResource(effectTexture((ctx, w, h) => drawDeer(ctx, w, h, false), 128, 96)),
      deerDown: trackResource(effectTexture((ctx, w, h) => drawDeer(ctx, w, h, true), 128, 96)),
      fennecUp: trackResource(effectTexture((ctx, w, h) => drawFennec(ctx, w, h, false), 96, 72)),
      fennecDown: trackResource(effectTexture((ctx, w, h) => drawFennec(ctx, w, h, true), 96, 72)),
      craneUp: trackResource(effectTexture((ctx, w, h) => drawCrane(ctx, w, h, false), 80, 128)),
      craneDown: trackResource(effectTexture((ctx, w, h) => drawCrane(ctx, w, h, true), 80, 128)),
      drakeUp: trackResource(effectTexture((ctx, w, h) => drawDuck(ctx, w, h, false, true), 64, 40)),
      drakeDown: trackResource(effectTexture((ctx, w, h) => drawDuck(ctx, w, h, true, true), 64, 40)),
      henUp: trackResource(effectTexture((ctx, w, h) => drawDuck(ctx, w, h, false, false), 64, 40)),
      henDown: trackResource(effectTexture((ctx, w, h) => drawDuck(ctx, w, h, true, false), 64, 40)),
      catUp: trackResource(effectTexture((ctx, w, h) => drawCat(ctx, w, h, false), 80, 64)),
      catDown: trackResource(effectTexture((ctx, w, h) => drawCat(ctx, w, h, true), 80, 64)),
      gondolier: trackResource(effectTexture(drawGondolier, 64, 128)),
      oar: trackResource(effectTexture(drawOar, 16, 160)),
      townsfolk: trackResource(effectTexture((ctx, w, h) => drawTownsfolk(ctx, w, h, false), 96, 120)),
      townsfolkWave: trackResource(effectTexture((ctx, w, h) => drawTownsfolk(ctx, w, h, true), 96, 120)),
      pigeonUp: trackResource(effectTexture((ctx, w, h) => drawPigeon(ctx, w, h, false), 128, 96)),
      pigeonPeck: trackResource(effectTexture((ctx, w, h) => drawPigeon(ctx, w, h, true), 128, 96)),
      fledgling: trackResource(effectTexture((ctx, w, h) => drawFledgling(ctx, w, h, false), 96, 80)),
      fledglingHop: trackResource(effectTexture((ctx, w, h) => drawFledgling(ctx, w, h, true), 96, 80)),
      musician: trackResource(effectTexture((ctx, w, h) => drawStreetMusician(ctx, w, h, false), 288, 384)),
      musicianStrum: trackResource(effectTexture((ctx, w, h) => drawStreetMusician(ctx, w, h, true), 288, 384)),
      shootingStar: trackResource(effectTexture(drawShootingStar, 160, 24)),
      distantBird: trackResource(effectTexture(drawDistantBird, 64, 32)),
      koi: trackResource(effectTexture(drawKoi, 96, 48)),
      autumnLeaf: trackResource(effectTexture(drawLeaf, 48)),
      bambooLeaf: trackResource(effectTexture(drawBambooLeaf, 48)),
      blossomPetal: trackResource(effectTexture(drawBlossomPetal, 48)),
      wing: trackResource(effectTexture(drawWing, 64)),
      meadowTuft: trackResource(effectTexture((ctx, w, h) => drawGrassCluster(ctx, w, h, {
        base: '#232e1a', mid: '#3f5228', midAlt: '#685428', tip: '#8f7a3d',
      }, 101), 160, 128)),
      quayReeds: trackResource(effectTexture((ctx, w, h) => drawGrassCluster(ctx, w, h, {
        base: '#1f2b2e', mid: '#2f4544', midAlt: '#43584f', tip: '#64796c',
      }, 202), 160, 128)),
      desertTuft: trackResource(effectTexture((ctx, w, h) => drawGrassCluster(ctx, w, h, {
        base: '#13192b', mid: '#222d47', midAlt: '#333e59', tip: '#505d7a', stone: '#1b2236',
      }, 303, false, true), 160, 128)),
      mossFern: trackResource(effectTexture(drawMossFern, 160, 128)),
      bambooStalk: trackResource(effectTexture(drawBambooStalk, 96, 320)),
      blossomGrass: trackResource(effectTexture((ctx, w, h) => drawGrassCluster(ctx, w, h, {
        base: '#241e22', mid: '#3f3b31', midAlt: '#57463e', tip: '#7a6955',
      }, 505, true), 160, 128)),
      songbird: trackResource(effectTexture(drawSongbird, 64, 48)),
      canalBird: trackResource(effectTexture(drawCanalBird, 64, 48)),
      paperLantern: trackResource(effectTexture(drawPaperLantern, 48, 64)),
      musicNote: trackResource(effectTexture(drawMusicNote, 64)),
      shimmerStreak: trackResource(effectTexture(drawShimmerStreak, 128, 24)),
      gondola: trackResource(effectTexture(drawGondola, 220, 96)),
      constellations: trackResource(effectTexture((ctx, w, h) => paintConstellation(ctx, w, h, REAL_CONSTELLATIONS[0]), 768, 256)),
      rippleRing: trackResource(effectTexture(drawRippleRing, 96, 48)),
    };

    fallbackTexture = trackResource(createFallbackTexture(currentScene.clearColor ?? 0x352619));
    activePainting = fallbackTexture;

    const grade = new THREE.Color(0xffffff);
    const sceneTones = {
      daylight: new THREE.Color(DEFAULT_TONES.daylight),
      sunset: new THREE.Color(DEFAULT_TONES.sunset),
      starlight: new THREE.Color(DEFAULT_TONES.starlight),
      dawn: new THREE.Color(DEFAULT_TONES.dawn),
    };
    const rainTint = new THREE.Color(RAIN_TINT);
    const snowTint = new THREE.Color(SNOW_TINT);
    const toneTarget = new THREE.Color();
    const weatherTone = new THREE.Color();
    const whiteTone = new THREE.Color(0xffffff);
    let overcast = 0;
    let snowfall = 0;
    let dawnWeight = 0;
    let activeParallax = { ...DEFAULT_PARALLAX };
    let activePathPosition = currentScene.pathPosition ?? 0.19;

    const uniforms = {
      painting: { value: activePainting },
      tint: { value: grade },
      sunsetWeight: { value: 0 },
      starlightWeight: { value: 0 },
      cameraShift: { value: 0 },
      elapsed: { value: 0 },
      plateWidth: { value: currentScene.plateWidth ?? 28.8 },
      viewSpanHeight: { value: normalCameraHeight },
      pathPosition: { value: activePathPosition },
      parallaxUpper: { value: new THREE.Vector4(0.80, 0.84, 0.90, 0.95) },
      parallaxLower: { value: new THREE.Vector4(1.04, 1.08, 0, 0) },
      waterBand: { value: new THREE.Vector4(0, 0, 0.015, 0) },
      fallsBandX: { value: new THREE.Vector4(0, 0, 0.055, 0) },
      fallsBandY: { value: new THREE.Vector4(0, 0, 0.035, 0) },
      glowSpots: { value: Array.from({ length: MAX_GLOW_SPOTS }, () => new THREE.Vector4(0, 0, 0.04, 0)) },
      glowCount: { value: 0 },
      actorReflections: { value: new THREE.Vector2(-7, -8) },
      sunSpot: { value: new THREE.Vector4(0, 0, 0.04, 0) },
      sunColor: { value: new THREE.Color(0xfff0cf) },
      hazeColor: { value: new THREE.Color(0xc9d8e4) },
      atmosphere: { value: new THREE.Vector4(0, 0, 0, 0) },
      framing: { value: 0 },
      tone: { value: new THREE.Vector4(1, 1, 0, 0) },
      windowRects: { value: Array.from({ length: MAX_WINDOWS }, () => new THREE.Vector4(0, 0, 0.01, 0.01)) },
      windowCount: { value: 0 },
      depthBlur: { value: 1 },
      weatherMix: { value: new THREE.Vector4(0, 0, 0, 0) },
    };

    const paintingMaterial = trackResource(new THREE.ShaderMaterial({
      uniforms,
      vertexShader: plateVertex,
      fragmentShader: plateFragment,
      depthTest: false,
      depthWrite: false,
    }));
    const panorama = new THREE.Mesh(quad, paintingMaterial);
    panorama.position.y = 3.2;
    panorama.scale.set(56, 18, 1);
    panorama.renderOrder = 0;
    scene.add(panorama);

    const effects = createEffects(groups, plane, sharedTextures, trackResource);
    diorama = createLivingDiorama(groups, quad, sharedTextures, trackResource);
    const momentEffects = createMomentEffects(groups, quad, sharedTextures, trackResource);
    const dustPuffs = createDustPuffs(groups, quad, sharedTextures, trackResource);
    const shoreRipples = createShoreRipples(groups, quad, sharedTextures, trackResource);
    const postPipeline = createPostPipeline(renderer, trackResource);
    const weatherLayer = createWeather(groups, quad, trackResource);
    const findSubjects = createFindSubjects(groups, quad, sharedTextures.sparkle);
    const noFinds = new Set();
    findSubjectsRef = findSubjects;

    // Pre-allocated dynamic actor lighting objects (zero per-frame allocations)
    const whiteColor = new THREE.Color(0xffffff);
    const actorTint = new THREE.Color(0xffffff);
    const rimDayColor = new THREE.Color(0xfff4d8);
    const rimSunsetColor = new THREE.Color(0xffb866);
    const rimStarColor = new THREE.Color(0x9ec4ff);
    const rimColor = new THREE.Color(0xfff4d8);
    const warmAmberColor = new THREE.Color(0xffb454);
    const travelerLight = { color: warmAmberColor, intensity: 0, dirX: 0 };
    const dogLight = { color: warmAmberColor, intensity: 0, dirX: 0 };
    const sceneLightSources = [];

    function sampleActorWarmLight(actorX, outLight, sunsetW, starlightW, activity, activityTime, travelerX, travelerFacing) {
      let bestIntensity = 0;
      let bestDirX = 0;

      const consider = (lightX, strength, radius) => {
        if (strength <= 0.005) return;
        const dx = lightX - actorX;
        const dist = Math.abs(dx);
        const falloff = Math.exp(-(dist * dist) / (radius * radius));
        const val = Math.min(1, strength * falloff);
        if (val > bestIntensity) {
          bestIntensity = val;
          bestDirX = THREE.MathUtils.clamp(dx / Math.max(dist, 0.35), -1, 1);
        }
      };

      const isDunes = currentScene.id === 'starfall-dunes';
      const isVillage = currentScene.id === 'sunset-village';
      for (let i = 0; i < sceneLightSources.length; i++) {
        const src = sceneLightSources[i];
        let weight = 0.08 + sunsetW * 0.48 + starlightW * 0.94;
        if (isDunes) weight = i === 2 ? (activity === 'campfire' ? 1.15 : 0.96) : 0.82;
        else if (isVillage) weight = 0.52 + sunsetW * 0.42 + starlightW * 0.56;
        consider(src.x, weight * src.intensity, src.radius);
      }

      const caravanX = diorama.getCaravanX();
      if (isDunes && typeof caravanX === 'number') {
        consider(caravanX - 1.2, 0.72, 2.8);
        consider(caravanX + 0.0, 0.74, 2.8);
        consider(caravanX + 2.0, 0.78, 2.8);
      }

      if (activity === 'lantern') {
        const p = THREE.MathUtils.clamp((activityTime || 0) / 2.6, 0, 1);
        const fade = THREE.MathUtils.smoothstep(p, 0, 0.14) * (1 - THREE.MathUtils.smoothstep(p, 0.84, 1.0));
        consider(travelerX + (travelerFacing || 1) * 0.38, fade * 0.95, 2.6);
      }

      outLight.intensity = bestIntensity;
      outLight.dirX = bestDirX;
    }

    let frameWidth = 0;
    let frameHeight = 0;
    let pixelRatio = 0;
    let previousTime;
    let scenicWidth = 0;
    let restZoom = 0;
    let scenicAnchorX = 0;
    let wasScenic = false;
    let cameraDirty = true;

    function applySceneUniforms(sceneDef) {
      currentScene = sceneDef;
      renderer.setClearColor(sceneDef.clearColor ?? 0x352619);

      const tones = sceneDef.tones || DEFAULT_TONES;
      sceneTones.daylight.setHex(tones.daylight ?? DEFAULT_TONES.daylight);
      sceneTones.sunset.setHex(tones.sunset ?? DEFAULT_TONES.sunset);
      sceneTones.starlight.setHex(tones.starlight ?? DEFAULT_TONES.starlight);
      sceneTones.dawn.setHex(tones.dawn ?? DEFAULT_TONES.dawn);

      const sceneParallax = sceneDef.parallax || {};
      activeParallax = { ...DEFAULT_PARALLAX, ...sceneParallax };
      activePathPosition = sceneDef.pathPosition ?? 0.19;
      cameraDirty = true;

      uniforms.plateWidth.value = sceneDef.plateWidth ?? 28.8;
      uniforms.pathPosition.value = activePathPosition;
      uniforms.parallaxUpper.value.set(
        activeParallax.sky,
        activeParallax.far,
        activeParallax.background,
        activeParallax.midground,
      );
      uniforms.parallaxLower.value.set(
        sceneParallax.foreground ?? 1.04,
        sceneParallax.near ?? 1.08,
        0,
        0,
      );

      const wb = sceneDef.effects?.waterBand;
      if (wb) uniforms.waterBand.value.set(wb.minY, wb.maxY, wb.softness ?? 0.015, 1);
      else uniforms.waterBand.value.set(0, 0, 0.015, 0);

      const atmo = sceneDef.atmosphere;
      if (atmo?.sun) uniforms.sunSpot.value.set(atmo.sun.u, atmo.sun.v, atmo.sun.radius ?? 0.045, atmo.sun.strength ?? 0.8);
      else uniforms.sunSpot.value.set(0, 0, 0.04, 0);
      uniforms.sunColor.value.setHex(atmo?.sunColor ?? 0xfff0cf);
      uniforms.hazeColor.value.setHex(atmo?.haze ?? 0xc9d8e4);
      uniforms.atmosphere.value.set(
        atmo?.hazeStrength ?? 0,
        atmo?.warmth ?? 0,
        atmo?.reflections && wb ? (typeof atmo.reflections === 'number' ? atmo.reflections : 0.5) : 0,
        atmo?.cloudShadows ? 1 : 0,
      );
      uniforms.framing.value = atmo?.framing ?? 0;
      uniforms.depthBlur.value = atmo?.depthBlur ?? 1;
      uniforms.tone.value.set(atmo?.contrast ?? 1, atmo?.saturation ?? 1, atmo?.autumn ?? 0, atmo?.dusk ?? 0);
      const windows = Array.isArray(sceneDef.effects?.windows) ? sceneDef.effects.windows : [];
      uniforms.windowCount.value = Math.min(MAX_WINDOWS, windows.length);
      for (let i = 0; i < MAX_WINDOWS; i++) {
        const w = windows[i];
        if (w && i < MAX_WINDOWS) uniforms.windowRects.value[i].set(w.u, w.v, w.w, w.h);
        else uniforms.windowRects.value[i].set(0, 0, 0.01, 0.01);
      }

      const fb = sceneDef.effects?.fallsBand;
      if (fb) {
        uniforms.fallsBandX.value.set(fb.minX, fb.maxX, fb.softX ?? 0.055, 1);
        uniforms.fallsBandY.value.set(fb.minY, fb.maxY, fb.softY ?? 0.035, 0);
      } else {
        uniforms.fallsBandX.value.set(0, 0, 0.055, 0);
        uniforms.fallsBandY.value.set(0, 0, 0.035, 0);
      }

      const spots = Array.isArray(sceneDef.effects?.glowSpots) ? sceneDef.effects.glowSpots : [];
      const count = Math.min(MAX_GLOW_SPOTS, spots.length);
      uniforms.glowCount.value = count;
      for (let i = 0; i < MAX_GLOW_SPOTS; i++) {
        if (i < count) {
          const s = spots[i];
          uniforms.glowSpots.value[i].set(s.u ?? 0.5, s.v ?? 0.35, s.radius ?? 0.04, s.intensity ?? 0.75);
        } else {
          uniforms.glowSpots.value[i].set(0, 0, 0.04, 0);
        }
      }

      sceneLightSources.length = 0;
      const pw = sceneDef.plateWidth ?? 28.8;
      for (let i = 0; i < count; i++) {
        const s = spots[i];
        const worldPos = uvToWorld(s.u ?? 0.5, s.v ?? 0.35, pw, activePathPosition);
        sceneLightSources.push({
          x: worldPos.x,
          intensity: s.intensity ?? 0.8,
          radius: sceneDef.id === 'starfall-dunes' && i === 2 ? 3.8 : 3.2,
        });
      }

      effects.configure(sceneDef);
      diorama.configure(sceneDef);
      momentEffects.syncTextures();
      momentEffects.reset();
      dustPuffs.setSceneTint(sceneDef.id);
      shoreRipples.configure(sceneDef);
      findSubjects.configure(sceneDef.id, activeParallax);
    }

    const SCENE_EFFECT_ASSETS = {
      woods: [['ferns', 'effects/ferns.webp'], ['songbird', 'effects/songbird.webp']],
      'water-city': [['gondola', 'effects/gondola.webp'], ['canalBird', 'effects/canal-bird.webp']],
      'starfall-dunes': [['caravan', 'effects/caravan.webp']],
      'bamboo-sanctuary': [['ferns', 'effects/ferns.webp'], ['koi', 'effects/koi.webp']],
      'sunset-village': [],
    };
    const loadedEffectKeys = new Set();

    async function setScene(sceneOrId) {
      if (disposed) return { ok: false, assetsMissing: [] };
      const sceneDef = resolveScene(sceneOrId);
      const requestId = ++sceneRequestId;
      const plateAsset = sceneDef.plateAsset;

      const effectList = (SCENE_EFFECT_ASSETS[sceneDef.id] || []).filter(([key]) => !loadedEffectKeys.has(key));
      const missing = [];
      const [plateResult, ...effectResults] = await Promise.allSettled([
        loader.loadAsync(new URL('../assets/' + plateAsset, import.meta.url).href),
        ...effectList.map(([, relPath]) => loader.loadAsync(new URL('../assets/' + relPath, import.meta.url).href)),
      ]);

      let loadedTexture = null;
      if (plateResult.status === 'fulfilled' && plateResult.value) {
        loadedTexture = plateResult.value;
        loadedTexture.colorSpace = THREE.SRGBColorSpace;
        loadedTexture.anisotropy = 4;
      } else {
        missing.push(plateAsset);
      }

      const loadedEffects = [];
      for (let i = 0; i < effectList.length; i++) {
        const [key, relPath] = effectList[i];
        const res = effectResults[i];
        if (res.status === 'fulfilled' && res.value) {
          const tex = res.value;
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.generateMipmaps = false;
          tex.minFilter = THREE.LinearFilter;
          loadedEffects.push([key, tex]);
        } else {
          missing.push(relPath);
        }
      }

      if (disposed || requestId !== sceneRequestId) {
        loadedTexture?.dispose();
        for (const [, tex] of loadedEffects) tex.dispose();
        return { ok: false, assetsMissing: missing };
      }

      for (const [key, tex] of loadedEffects) {
        const prev = sharedTextures[key];
        if (prev && prev !== tex) {
          resources.delete(prev);
          prev.dispose();
        }
        sharedTextures[key] = trackResource(tex);
        loadedEffectKeys.add(key);
      }

      const previousPainting = activePainting;
      if (loadedTexture) {
        activePainting = loadedTexture;
        resources.add(loadedTexture);
      } else {
        const nextFallback = createFallbackTexture(sceneDef.clearColor ?? 0x352619);
        if (fallbackTexture) {
          resources.delete(fallbackTexture);
          fallbackTexture.dispose();
        }
        fallbackTexture = trackResource(nextFallback);
        activePainting = fallbackTexture;
      }

      uniforms.painting.value = activePainting;
      if (previousPainting && previousPainting !== activePainting && previousPainting !== fallbackTexture) {
        resources.delete(previousPainting);
        previousPainting.dispose();
      }

      assetsMissing = missing;
      applySceneUniforms(sceneDef);
      return { ok: missing.length === 0, assetsMissing: [...assetsMissing] };
    }

    const [, loadedActors] = await Promise.all([
      setScene(currentScene),
      createActors(groups.gameplay),
    ]);
    actors = loadedActors;

    function render({
      cameraX, time, reducedMotion, preset, traveler, dog, mode, activity, activityTime = 0, lightBlendRate = 3.8,
      weather = 'clear', finds = noFinds, collected = noFinds,
    }) {
      if (disposed) return;
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const resolution = Math.min(window.devicePixelRatio || 1, 1.5);
      const resized = frameWidth !== width || frameHeight !== height || pixelRatio !== resolution;
      if (resized) {
        frameWidth = width;
        frameHeight = height;
        pixelRatio = resolution;
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
        postPipeline.resize(width * pixelRatio, height * pixelRatio);
      }
      const interval = previousTime === undefined ? 0.05 : Math.max(0, time - previousTime);
      previousTime = time;
      const scenic = mode === 'scenic';
      if (scenic && !wasScenic) scenicAnchorX = traveler.x - cameraX;
      wasScenic = scenic;
      const targetWidth = scenic ? (reducedMotion ? scenicWidening * 0.72 : scenicWidening) : 0;
      let nextWidth = reducedMotion ? targetWidth : THREE.MathUtils.damp(scenicWidth, targetWidth, 2.4, interval);
      if (Math.abs(nextWidth - targetWidth) < 0.0002) nextWidth = targetWidth;
      const aspect = width / height;
      const baseViewWidth = Math.min(normalCameraHeight * aspect, 22);
      const baseViewHeight = baseViewWidth / aspect;
      const restTarget = mode === 'rest' && !reducedMotion ? restSettle : 0;
      let nextRestZoom = reducedMotion
        ? restTarget
        : THREE.MathUtils.damp(restZoom, restTarget, restTarget ? restSettleRate : restReturnRate, interval);
      if (Math.abs(nextRestZoom - restTarget) < 0.0002) nextRestZoom = restTarget;
      const spread = 1 + nextWidth + nextRestZoom;
      if (resized || cameraDirty || nextWidth !== scenicWidth || nextRestZoom !== restZoom) {
        scenicWidth = nextWidth;
        restZoom = nextRestZoom;
        cameraDirty = false;
        const scenicProgress = scenicWidening > 0 ? scenicWidth / scenicWidening : 0;
        const anchorOffset = scenicAnchorX * scenicWidth * (1 - scenicProgress * 0.65);
        camera.left = -baseViewWidth / 2 * spread - anchorOffset;
        camera.right = baseViewWidth / 2 * spread - anchorOffset;
        camera.top = baseViewHeight / 2 * spread;
        camera.bottom = -baseViewHeight / 2 * spread;
        camera.position.y = baseViewHeight * spread * (0.5 - activePathPosition);
        uniforms.viewSpanHeight.value = baseViewHeight * spread;
        camera.updateProjectionMatrix();
      }

      // Gently pull the panoramic scenic camera inside the panorama width so edges stay completely framed.
      const halfSpan = (camera.right - camera.left) * 0.5;
      const plateHalf = (currentScene.plateWidth ?? 28.8) * 0.5;
      const maxScenicX = Math.max(0, plateHalf - halfSpan - 0.15);
      const scenicProgress = scenicWidening > 0 ? THREE.MathUtils.clamp(scenicWidth / scenicWidening, 0, 1) : 0;
      const clampedX = THREE.MathUtils.clamp(cameraX, -maxScenicX, maxScenicX);
      const framedCameraX = THREE.MathUtils.lerp(cameraX, clampedX, scenicProgress);

      camera.position.x = framedCameraX;
      const motionFactor = reducedMotion ? 0.35 : 1;
      const shift = framedCameraX * motionFactor;
      uniforms.cameraShift.value = shift;
      uniforms.actorReflections.value.set(traveler.x, dog.x);

      // True multi-depth parallax across sky (0.68), background (0.90), midground (0.95), foreground (1.24), near (1.36).
      groups.sky.position.x = shift * (1 - 0.68);
      groups.background.position.x = shift * (1 - activeParallax.background);
      groups.midground.position.x = shift * (1 - activeParallax.midground);
      groups.foreground.position.x = shift * (1 - 1.24);
      groups.near.position.x = shift * (1 - 1.36);

      uniforms.elapsed.value = reducedMotion ? 0 : time;

      // A manual change of light settles in about a second; the optional slow day cycle takes about a minute.
      const lightRate = Number.isFinite(lightBlendRate) && lightBlendRate > 0 ? lightBlendRate : 3.8;
      const blend = reducedMotion ? 1 : 1 - Math.exp(-interval * lightRate);
      // Weather drifts in and out over several seconds, more slowly than a change of light.
      const weatherRate = reducedMotion ? 60 : 0.45;
      overcast = THREE.MathUtils.damp(overcast, weather === 'rain' ? 1 : 0, weatherRate, interval);
      snowfall = THREE.MathUtils.damp(snowfall, weather === 'snow' ? 1 : 0, weatherRate, interval);
      weatherTone.copy(whiteTone).lerp(rainTint, overcast).multiply(toneTarget.copy(whiteTone).lerp(snowTint, snowfall));
      toneTarget.copy(sceneTones[preset] || sceneTones.daylight).multiply(weatherTone);
      grade.lerp(toneTarget, blend);

      const [targetSunset, targetStarlight, targetDawn] = LIGHT_WEIGHTS[preset] || LIGHT_WEIGHTS.daylight;
      dawnWeight = reducedMotion ? targetDawn : THREE.MathUtils.damp(dawnWeight, targetDawn, lightRate, interval);
      uniforms.weatherMix.value.set(overcast, snowfall, dawnWeight, 0);
      uniforms.sunsetWeight.value = reducedMotion
        ? targetSunset
        : THREE.MathUtils.damp(uniforms.sunsetWeight.value, targetSunset, lightRate, interval);
      uniforms.starlightWeight.value = reducedMotion
        ? targetStarlight
        : THREE.MathUtils.damp(uniforms.starlightWeight.value, targetStarlight, lightRate, interval);

      const sunsetW = uniforms.sunsetWeight.value;
      const starlightW = uniforms.starlightWeight.value;

      effects.animate(time, reducedMotion, activity, interval, grade, sunsetW, starlightW, dawnWeight, Math.max(overcast, snowfall * 0.7), camera.position.x - groups.midground.position.x);
      diorama.animate(time, reducedMotion, grade, sunsetW, starlightW, activity, traveler.x, interval, dog.x, Math.max(overcast, snowfall * 0.7));
      weatherLayer.animate({
        weather, dawnWeight, time, dt: interval, reducedMotion, grade,
        view: { x: camera.position.x, width: camera.right - camera.left, top: camera.position.y + camera.top, bottom: camera.position.y + camera.bottom },
      });
      findSubjects.animate({ visible: finds, collected, time, dt: interval, reducedMotion, grade, activity, activityTime, travelerX: traveler.x });
      shoreRipples.animate({ traveler, dt: interval, reducedMotion, grade, starlightWeight: starlightW });
      momentEffects.animate({ activity, activityTime, traveler, time, reducedMotion, grade });
      dustPuffs.animate({ traveler, dt: interval, reducedMotion, grade });

      // Compute dynamic directional rim light + local warm point-light fill for traveler & dog
      rimColor.copy(rimDayColor).lerp(rimSunsetColor, sunsetW).lerp(rimStarColor, starlightW);
      const rimStrength = 0.24 + sunsetW * 0.34 + starlightW * 0.22;
      const rimDirX = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.85, -0.95, sunsetW), 0.75, starlightW);
      sampleActorWarmLight(traveler.x, travelerLight, sunsetW, starlightW, activity, activityTime, traveler.x, traveler.facing);
      sampleActorWarmLight(dog.x, dogLight, sunsetW, starlightW, activity, activityTime, traveler.x, traveler.facing);

      // Lift actorTint gently in Starlight/Sunset so traveler & dog stay clearly legible
      actorTint.copy(grade).lerp(whiteColor, starlightW * 0.38 + sunsetW * 0.14);

      actors.render({
        traveler,
        dog,
        time,
        mode,
        reducedMotion,
        tint: actorTint,
        rimColor,
        rimStrength,
        rimDirX,
        travelerLight,
        dogLight,
      });
      postPipeline.render(scene, camera, sunsetW, starlightW, dawnWeight);
    }

    return {
      render,
      setScene,
      dispose,
      metrics: () => ({
        sceneId: currentScene.id,
        activeConstellation: diorama.getActiveConstellation(),
        layers: LAYER_NAMES.map((name) => ({
          name,
          factor: name === 'foreground' ? 1.24 : name === 'near' ? 1.36 : (activeParallax[name] ?? 1),
        })),
        viewWidth: camera.right - camera.left,
        maxTextureSize: renderer.capabilities.maxTextureSize,
        drawCalls: renderer.info.render.calls,
        textures: renderer.info.memory.textures,
        pixelRatio,
        assetsMissing: [...assetsMissing],
      }),
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
