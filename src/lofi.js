// A small generative lo-fi band built from Web Audio: soft synth pads, a round bass,
// a mellow plucked guitar-like arpeggio, a brushed drum kit and faint vinyl crackle.
// No piano voices. Each world supplies its tempo and chord progression (MIDI notes).

const DEFAULT_STYLE = Object.freeze({
  bpm: 72,
  swing: 0.58,
  drums: 'full',
  // Four bars, one chord per bar, voiced in the mid range. The first note is the root.
  chords: Object.freeze([
    Object.freeze([53, 57, 60, 64]),
    Object.freeze([52, 55, 59, 62]),
    Object.freeze([50, 53, 57, 60]),
    Object.freeze([48, 52, 55, 59]),
  ]),
});

const mtof = (note) => 440 * 2 ** ((note - 69) / 12);

// Deterministic pseudo-random so the groove varies but stays repeatable.
function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createLofi(context, destination) {
  const random = makeRandom(2911);
  let style = { ...DEFAULT_STYLE };
  let pendingStyle = null;

  // Bus: gentle tape saturation and a warm low-pass, the "lo-fi" colour.
  const bus = new GainNode(context, { gain: 0.9 });
  const shaper = new WaveShaperNode(context, { curve: saturationCurve(), oversample: '2x' });
  const warmth = new BiquadFilterNode(context, { type: 'lowpass', frequency: 3600, Q: 0.5 });
  bus.connect(shaper).connect(warmth).connect(destination);

  // Pads duck a little under each kick, so the beat breathes.
  const padBus = new GainNode(context, { gain: 1 });
  const padFilter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 1100, Q: 0.4 });
  padBus.connect(padFilter).connect(bus);
  const drumBus = new GainNode(context, { gain: 0.85 });
  drumBus.connect(bus);

  const noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  const noiseRandom = makeRandom(77);
  for (let i = 0; i < noiseData.length; i++) noiseData[i] = noiseRandom() * 2 - 1;

  // Vinyl: a soft hiss bed plus occasional crackles.
  const hiss = new AudioBufferSourceNode(context, { buffer: noiseBuffer, loop: true });
  const hissFilter = new BiquadFilterNode(context, { type: 'bandpass', frequency: 5200, Q: 0.6 });
  const hissGain = new GainNode(context, { gain: 0.004 });
  hiss.connect(hissFilter).connect(hissGain).connect(bus);
  hiss.start();

  let step = 0;
  let nextStepTime = context.currentTime + 0.2;
  let bar = 0;

  function sixteenth() { return 60 / style.bpm / 4; }

  function noiseHit(time, { type, frequency, q = 0.8, level, decay, target = drumBus }) {
    const source = new AudioBufferSourceNode(context, { buffer: noiseBuffer });
    const filter = new BiquadFilterNode(context, { type, frequency, Q: q });
    const gain = new GainNode(context, { gain: 0 });
    source.connect(filter).connect(gain).connect(target);
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    source.start(time, random() * 0.8);
    source.stop(time + decay + 0.02);
  }

  function kick(time, level) {
    const osc = new OscillatorNode(context, { type: 'sine', frequency: 110 });
    const gain = new GainNode(context, { gain: 0 });
    osc.connect(gain).connect(drumBus);
    osc.frequency.setValueAtTime(110, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.18);
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);
    osc.start(time);
    osc.stop(time + 0.45);
    // Duck the pads under the kick.
    padBus.gain.cancelScheduledValues(time);
    padBus.gain.setValueAtTime(0.62, time);
    padBus.gain.linearRampToValueAtTime(1, time + 0.32);
  }

  function snare(time, level) {
    noiseHit(time, { type: 'bandpass', frequency: 1700, q: 0.7, level, decay: 0.2 });
    const body = new OscillatorNode(context, { type: 'triangle', frequency: 190 });
    const gain = new GainNode(context, { gain: 0 });
    body.connect(gain).connect(drumBus);
    gain.gain.setValueAtTime(level * 0.5, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
    body.start(time);
    body.stop(time + 0.1);
  }

  function hat(time, level) {
    noiseHit(time, { type: 'highpass', frequency: 7200, q: 0.5, level, decay: 0.045 });
  }

  // Warm pad voice: two detuned saws, slow swell and release.
  function pad(time, note, length, level) {
    const gain = new GainNode(context, { gain: 0 });
    gain.connect(padBus);
    for (const detune of [-7, 6]) {
      const osc = new OscillatorNode(context, { type: 'sawtooth', frequency: mtof(note), detune });
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + length + 1.3);
    }
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.6);
    gain.gain.setValueAtTime(level, time + length - 0.1);
    gain.gain.linearRampToValueAtTime(0, time + length + 1.2);
  }

  function bass(time, note, length, level) {
    const osc = new OscillatorNode(context, { type: 'triangle', frequency: mtof(note) });
    const sub = new OscillatorNode(context, { type: 'sine', frequency: mtof(note) * 0.5 });
    const subGain = new GainNode(context, { gain: 0.35 });
    const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 650, Q: 0.6 });
    const gain = new GainNode(context, { gain: 0 });
    osc.connect(filter);
    sub.connect(subGain).connect(filter);
    filter.connect(gain).connect(bus);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.03);
    gain.gain.setTargetAtTime(level * 0.55, time + 0.08, 0.25);
    gain.gain.setTargetAtTime(0, time + length, 0.08);
    for (const o of [osc, sub]) { o.start(time); o.stop(time + length + 0.5); }
  }

  // A mellow plucked string, like a muted nylon guitar.
  function pluck(time, note, level) {
    const osc = new OscillatorNode(context, { type: 'triangle', frequency: mtof(note) });
    const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 2400, Q: 0.7 });
    const gain = new GainNode(context, { gain: 0 });
    osc.connect(filter).connect(gain).connect(bus);
    filter.frequency.setValueAtTime(2400, time);
    filter.frequency.exponentialRampToValueAtTime(600, time + 0.5);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 1.1);
    osc.start(time);
    osc.stop(time + 1.15);
  }

  function playStep(time) {
    const s = step % 16;
    const chords = style.chords.length ? style.chords : DEFAULT_STYLE.chords;
    const chord = chords[bar % chords.length];
    const barLength = sixteenth() * 16;
    const full = style.drums === 'full';

    if (s === 0) {
      for (const note of chord) pad(time, note, barLength, 0.03);
      bass(time, chord[0] - 12, sixteenth() * 6, 0.075);
    }
    if (s === 10 && random() < 0.7) bass(time, chord[0] - 12, sixteenth() * 4, 0.06);
    if (s === 14 && random() < 0.35) bass(time, chord[2] - 12, sixteenth() * 2, 0.05);

    // Brushed kit: kick on 1 and the "and" of 2, snare on 2 and 4, soft eighth hats.
    if (s === 0 || (s === 7 && random() < 0.8) || (s === 10 && full && random() < 0.4)) kick(time, full ? 0.34 : 0.22);
    if (s === 4 || s === 12) {
      if (full) snare(time, 0.16);
      else noiseHit(time, { type: 'bandpass', frequency: 2400, q: 0.5, level: 0.05, decay: 0.16 });
    }
    if (s % 2 === 0) hat(time, (s % 4 === 0 ? 0.03 : 0.05) * (0.7 + random() * 0.5) * (full ? 1 : 0.7));

    // Sparse plucked arpeggio, an octave up, leaving plenty of space.
    if ((s === 2 || s === 6 || s === 9 || s === 13) && random() < 0.42) {
      const note = chord[Math.floor(random() * chord.length)] + 12;
      pluck(time, note, 0.085);
    }

    // Vinyl crackle.
    if (random() < 0.12) {
      noiseHit(time + random() * sixteenth(), { type: 'highpass', frequency: 3000, q: 0.4, level: 0.02 + random() * 0.02, decay: 0.012, target: bus });
    }
  }

  return {
    setStyle(next) {
      // Switch at the next bar so a world change never cuts a chord short.
      pendingStyle = { ...DEFAULT_STYLE, ...(next || {}) };
    },
    // Call often (every frame is fine); schedules a little ahead of the clock.
    schedule(now) {
      if (nextStepTime < now - 0.5) nextStepTime = now + 0.05;
      while (nextStepTime < now + 0.25) {
        if (step % 16 === 0) {
          if (pendingStyle) { style = pendingStyle; pendingStyle = null; bar = 0; }
        }
        const swingOffset = step % 2 === 1 ? (style.swing - 0.5) * 2 * sixteenth() : 0;
        playStep(nextStepTime + swingOffset);
        step += 1;
        if (step % 16 === 0) bar += 1;
        nextStepTime += sixteenth();
      }
    },
    stop() {
      try { hiss.stop(); } catch { /* already stopped */ }
      bus.disconnect();
    },
  };
}

function saturationCurve() {
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * 1.6) / Math.tanh(1.6);
  }
  return curve;
}
