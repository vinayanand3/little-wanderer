import { DEFAULT_SCENE_ID, getScene } from './scenes/index.mjs';
import { createLofi } from './lofi.js';

const DEFAULT_AUDIO = Object.freeze({
  windFreq: 330,
  windLevel: 0.28,
  waterFreq: 267,
  waterBase: 0.10,
  waterPeak: 0.65,
  waterFocusX: 6,
  waterSpread: 11,
  birdStyle: 'forest',
  birdInterval: 12,
  chord: [130.81, 196.0, 293.66],
  chordInterval: 15,
  chordLevel: 0.018,
});

function resolveAudioConfig(sceneOrId) {
  const scene = sceneOrId && typeof sceneOrId === 'object' && sceneOrId.audio
    ? sceneOrId
    : getScene(typeof sceneOrId === 'string' ? sceneOrId : DEFAULT_SCENE_ID);
  return { ...DEFAULT_AUDIO, ...(scene?.audio || {}) };
}

// iPhones route Web Audio through the ringer channel, so the silent switch mutes it.
// Asking for a playback session (and, on older Safari, keeping a silent media element
// playing) moves the game's sound to the media channel, like music or video.
function preferPlaybackSession() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
  } catch { /* not supported */ }
}

let silentKeeper;
function startSilentKeeper() {
  if (silentKeeper) {
    if (silentKeeper.paused) silentKeeper.play().catch(() => {});
    return;
  }
  if (typeof Audio === 'undefined') return;
  try {
    // One second of 8 kHz mono silence as a WAV file, built in memory.
    const samples = 8000;
    const bytes = new Uint8Array(44 + samples);
    const view = new DataView(bytes.buffer);
    const text = (offset, value) => { for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i); };
    text(0, 'RIFF'); view.setUint32(4, 36 + samples, true); text(8, 'WAVE');
    text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
    text(36, 'data'); view.setUint32(40, samples, true);
    bytes.fill(128, 44);
    silentKeeper = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
    silentKeeper.loop = true;
    silentKeeper.setAttribute('playsinline', '');
    silentKeeper.play().catch(() => { silentKeeper = undefined; });
  } catch {
    silentKeeper = undefined;
  }
}

export function createAudio(initialScene) {
  let context, channels, master, windFilter, windGain, waterFilter, waterGain, rainFilter, rainGain, birds, lofi;
  // Light and weather: rain adds a soft hiss, snow muffles the wind, birds rest at night and in rain.
  let conditions = { time: 'daylight', weather: 'clear' };
  // The wind and water beds sit well under the music, as a soft texture rather than a hiss.
  const BED = 0.3;
  let nextBird = 0;
  let nextMusician = 0;
  let waterLevel = 0.13;
  let enabled = false;
  let settings;
  let sceneAudio = resolveAudioConfig(initialScene);
  let activeSceneId = typeof initialScene === 'object' ? (initialScene?.id || DEFAULT_SCENE_ID) : (initialScene || DEFAULT_SCENE_ID);
  let chimeStep = 0;
  let musicianStep = 0;
  const sources = [];

  function noise(filterType, frequency, level, target, seed) {
    const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const data = buffer.getChannelData(0);
    let smoothed = 0;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      smoothed += (seed / 2147483648 - 1 - smoothed) * 0.035;
      data[i] = smoothed * Math.min(1, i / 220, (data.length - i) / 220);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = new BiquadFilterNode(context, { type: filterType, frequency, Q: 0.65 });
    const gain = new GainNode(context, { gain: level });
    source.connect(filter).connect(gain).connect(target);
    source.start();
    sources.push(source);
    return { filter, gain: gain.gain };
  }

  function tone(frequency, start, duration, level, channel, end = frequency, type = 'sine') {
    const oscillator = new OscillatorNode(context, { type, frequency });
    const volume = new GainNode(context, { gain: 0 });
    oscillator.connect(volume).connect(channel);
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, end), start + duration);
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), start + Math.min(0.1, duration / 3));
    volume.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  function applySceneParameters(rampSeconds = 0.55) {
    if (!context || !windFilter || !waterFilter) return;
    const now = context.currentTime;
    const snowing = conditions.weather === 'snow';
    const raining = conditions.weather === 'rain';
    windFilter.frequency.setTargetAtTime(sceneAudio.windFreq * (snowing ? 0.6 : 1), now, rampSeconds);
    windGain.setTargetAtTime(sceneAudio.windLevel * BED * (snowing ? 0.55 : 1), now, rampSeconds);
    rainGain?.setTargetAtTime(raining ? 0.11 : 0, now, Math.max(rampSeconds, 2.2));
    waterFilter.frequency.setTargetAtTime(sceneAudio.waterFreq * 2.2, now, rampSeconds);
    waterLevel = sceneAudio.waterBase;
    waterGain.setTargetAtTime(waterLevel * BED, now, rampSeconds);
  }

  function playAmbientVoice(now) {
    const style = sceneAudio.birdStyle;
    if (style === 'forest') {
      tone(932, now + 0.03, 0.23, 0.023, birds, 1479);
      tone(1175, now + 0.28, 0.33, 0.016, birds, 784);
    } else if (style === 'gull') {
      tone(740, now + 0.04, 0.48, 0.014, birds, 540);
      tone(660, now + 0.62, 0.36, 0.010, birds, 510);
    } else if (style === 'chime') {
      const pentatonic = [587.33, 659.25, 880.0, 987.77, 1174.66];
      const f1 = pentatonic[chimeStep % pentatonic.length];
      const f2 = pentatonic[(chimeStep + 2) % pentatonic.length];
      chimeStep += 1;
      tone(f1, now + 0.03, 1.35, 0.018, birds, f1 * 0.997, 'sine');
      tone(f2, now + 0.42, 1.55, 0.012, birds, f2 * 0.997, 'sine');
    } else if (style === 'sparrow') {
      tone(1046.5, now + 0.03, 0.16, 0.016, birds, 1318.5);
      tone(1174.66, now + 0.23, 0.22, 0.013, birds, 987.77);
    }
  }

  function sync() {
    if (!context || !settings) return;
    const now = context.currentTime;
    master.gain.setTargetAtTime(enabled && !settings.muted ? 0.75 : 0, now, 0.16);
    for (const name of Object.keys(channels)) channels[name].gain.setTargetAtTime(settings[name], now, 0.12);
  }

  return {
    // Call from inside a tap or key press: phones only allow sound to start during one.
    async unlock() {
      preferPlaybackSession();
      startSilentKeeper();
      if (!context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return false;
        try {
          context = new AudioContext();
          master = new GainNode(context, { gain: 0 });
          master.connect(context.destination);
          channels = Object.fromEntries(['music', 'ambience', 'effects'].map((name) => [name, new GainNode(context)]));
          for (const channel of Object.values(channels)) channel.connect(master);
          const wind = noise('lowpass', sceneAudio.windFreq, sceneAudio.windLevel * BED, channels.ambience, 724);
          windFilter = wind.filter;
          windGain = wind.gain;
          const stream = noise('lowpass', sceneAudio.waterFreq * 2.2, sceneAudio.waterBase * BED, channels.ambience, 166);
          waterFilter = stream.filter;
          waterGain = stream.gain;
          waterLevel = sceneAudio.waterBase;
          const rain = noise('bandpass', 1900, 0, channels.ambience, 913);
          rainFilter = rain.filter;
          rainFilter.Q.value = 0.4;
          rainGain = rain.gain;
          birds = channels.ambience;
          nextBird = context.currentTime + 2.5;
          lofi = createLofi(context, channels.music);
          lofi.setStyle(sceneAudio.lofi);
        } catch {
          context?.close().catch(() => {});
          context = null;
          return false;
        }
      }
      if (context.state !== 'running') {
        try { await context.resume(); } catch { return false; }
      }
      applySceneParameters(0.25);
      sync();
      return true;
    },
    setScene(sceneDef) {
      sceneAudio = resolveAudioConfig(sceneDef);
      activeSceneId = typeof sceneDef === 'object' ? (sceneDef?.id || DEFAULT_SCENE_ID) : (sceneDef || DEFAULT_SCENE_ID);
      applySceneParameters(0.65);
      if (context) {
        const now = context.currentTime;
        nextBird = now + 2.4;
        nextMusician = now + 1.2;
      }
      lofi?.setStyle(sceneAudio.lofi);
    },
    setConditions(value) {
      if (value?.time === conditions.time && value?.weather === conditions.weather) return;
      conditions = { time: value?.time ?? 'daylight', weather: value?.weather ?? 'clear' };
      applySceneParameters(1.2);
    },
    get running() { return context?.state === 'running'; },
    settings(value) { settings = value; sync(); },
    active(value) {
      enabled = value;
      // Let the silent keeper rest while the game is paused or hidden, so it never lingers in the phone's media controls.
      if (!value && silentKeeper && !silentKeeper.paused) silentKeeper.pause();
      else if (value && silentKeeper?.paused && context) silentKeeper.play().catch(() => {});
      sync();
    },
    update(position, activity) {
      if (!enabled || context?.state !== 'running') return;
      const now = context.currentTime;
      const hasFocus = typeof sceneAudio.waterFocusX === 'number' && sceneAudio.waterPeak > 0;
      const waterTarget = hasFocus
        ? sceneAudio.waterBase + Math.max(0, 1 - Math.abs(position - sceneAudio.waterFocusX) / Math.max(1, sceneAudio.waterSpread)) * sceneAudio.waterPeak
        : sceneAudio.waterBase;
      if (Math.abs(waterLevel - waterTarget) > 0.02) {
        waterLevel = waterTarget;
        waterGain.setTargetAtTime(waterLevel * BED, now, 0.4);
      }
      const nearMusician = activity === 'musician' || (activeSceneId === 'water-city' && Math.abs(position - 6) < 2.2);
      if (nearMusician && now > nextMusician) {
        const phrases = [
          [293.66, 349.23, 440.0, 587.33, 440.0],
          [329.63, 440.0, 493.88, 659.25, 493.88],
        ];
        const phrase = phrases[musicianStep % phrases.length];
        musicianStep += 1;
        phrase.forEach((f, idx) => {
          tone(f, now + 0.04 + idx * 0.42, 1.35, 0.022, channels.music, f * 0.998, 'triangle');
        });
        nextMusician = now + 4.4;
      }
      if (sceneAudio.birdStyle !== 'none' && now > nextBird) {
        const quiet = conditions.weather === 'rain' || (conditions.time === 'starlight' && sceneAudio.birdStyle !== 'chime');
        if (!quiet) playAmbientVoice(now);
        // The dawn chorus is a little busier.
        const pace = conditions.time === 'dawn' ? 0.6 : 1;
        nextBird = now + sceneAudio.birdInterval * pace + Math.sin(now) * 2.5;
      }
      lofi?.schedule(now);
    },
    chime() {
      if (!enabled || context?.state !== 'running') return;
      tone(523.25, context.currentTime + 0.02, 0.8, 0.06, channels.effects);
      tone(783.99, context.currentTime + 0.19, 1.05, 0.042, channels.effects);
    },
    dispose() {
      for (const source of sources) {
        try { source.stop(); } catch { /* already stopped */ }
      }
      sources.length = 0;
      lofi?.stop();
      lofi = null;
      context?.close().catch(() => {});
      context = null;
      silentKeeper?.pause();
    },
  };
}
