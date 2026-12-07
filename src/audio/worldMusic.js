// worldMusic.js — each ASCENSION WORLD's menu music, SYNTHESIZED (no audio files; Andy nov13: "per-world music is a
// good idea but hard to source, so synthesize it"). LAZY: useMusicPlayer imports it only once a world is painted
// (★1+), so the ARCADE (★0) still plays Firecracker and this code never loads for it.
//
// A small step sequencer on the shared AudioContext: a lookahead timer schedules 16th-note events ~0.25 s ahead on
// ctx.currentTime (sample-accurate, immune to timer jitter). Every voice is a fresh oscillator / noise burst that stops
// itself. The output feeds the player's analyser AND gain, so the menu's beat sync, mute and in-game ducking work
// exactly as they do for the mp3. A punchy kick on the beat is what useBeatSync's spectral-flux detector locks onto.

const LOOKAHEAD_S = 0.25;
const TICK_MS = 50;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// ---- the worlds' tracks -------------------------------------------------------------------------------------------------
// NEON CITY (★1): night-drive synthwave. 104 BPM, A minor, Am – F – C – G; four-on-the-floor kick, backbeat snare,
// off-beat hats, an 8th-note saw bass, a 16th-note arp walking the chord and a slow detuned pad.
export const TRACKS = {
  neon: {
    bpm: 104,
    chords: [
      [57, 60, 64], // Am (A3 C4 E4)
      [53, 57, 60], // F
      [48, 52, 55], // C
      [55, 59, 62], // G
    ],
    bass: [45, 41, 36, 43], // A2 F2 C2 G2
    kick: [0, 4, 8, 12],
    snare: [4, 12],
    hat: [2, 6, 10, 14],
    arp: [0, 1, 2, 1, 0, 1, 2, 3, 0, 1, 2, 1, 0, 2, 3, 2], // chord-tone index per 16th (3 = the root an octave up)
  },
};

let noiseBuf = null;
function noise(ctx) {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 0.4);
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let seed = 1648;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    d[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  return noiseBuf;
}

function env(ctx, g, t, peak, attack, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function osc(ctx, out, t, { type, freq, glideTo, dur, peak, attack = 0.005, lowpass, detune = 0 }) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur * 0.6);
  if (detune) o.detune.setValueAtTime(detune, t);
  const g = ctx.createGain();
  env(ctx, g, t, peak, attack, dur);
  let tail = g;
  if (lowpass) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(lowpass, t);
    g.connect(f);
    tail = f;
  }
  o.connect(g);
  tail.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function hit(ctx, out, t, { type, freq, dur, peak }) {
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  const g = ctx.createGain();
  env(ctx, g, t, peak, 0.002, dur);
  s.connect(f);
  f.connect(g);
  g.connect(out);
  s.start(t);
  s.stop(t + dur + 0.05);
}

function step(ctx, out, tr, n, t, sixteenth) {
  const bar = Math.floor(n / 16) % tr.chords.length;
  const s = n % 16;
  const chord = tr.chords[bar];
  if (tr.kick.includes(s)) osc(ctx, out, t, { type: 'sine', freq: 150, glideTo: 45, dur: 0.28, peak: 0.9, attack: 0.002 });
  if (tr.snare.includes(s)) {
    hit(ctx, out, t, { type: 'bandpass', freq: 1800, dur: 0.16, peak: 0.35 });
    osc(ctx, out, t, { type: 'triangle', freq: 190, glideTo: 140, dur: 0.1, peak: 0.18 });
  }
  if (tr.hat.includes(s)) hit(ctx, out, t, { type: 'highpass', freq: 7500, dur: 0.05, peak: 0.12 });
  if (s % 2 === 0) osc(ctx, out, t, { type: 'sawtooth', freq: midi(tr.bass[bar] + (s % 8 === 6 ? 12 : 0)), dur: sixteenth * 1.8, peak: 0.16, lowpass: 520 });
  const idx = tr.arp[s];
  const note = idx === 3 ? chord[0] + 12 : chord[idx];
  osc(ctx, out, t, { type: 'square', freq: midi(note + 12), dur: sixteenth * 0.9, peak: 0.045, lowpass: 2600 });
  if (s === 0) {
    for (const nn of chord) {
      osc(ctx, out, t, { type: 'sawtooth', freq: midi(nn), dur: sixteenth * 15, peak: 0.03, attack: 0.4, lowpass: 1200, detune: -7 });
      osc(ctx, out, t, { type: 'sawtooth', freq: midi(nn), dur: sixteenth * 15, peak: 0.03, attack: 0.4, lowpass: 1200, detune: 7 });
    }
  }
}

/**
 * Start a world's track on `ctx`, into every node of `outs` (the player's analyser + gain). Returns { stop() }.
 * Unknown track → a silent handle.
 */
export function startWorldMusic(ctx, outs, trackId) {
  const tr = TRACKS[trackId];
  if (!ctx || !tr || !outs || !outs.length) return { stop() {} };
  const bus = ctx.createGain();
  bus.gain.value = 0.7;
  for (const o of outs) bus.connect(o);
  const sixteenth = 60 / tr.bpm / 4;
  let n = 0;
  let next = ctx.currentTime + 0.08;
  const timer = setInterval(() => {
    while (next < ctx.currentTime + LOOKAHEAD_S) {
      step(ctx, bus, tr, n, next, sixteenth);
      n += 1;
      next += sixteenth;
    }
  }, TICK_MS);
  return {
    stop() {
      clearInterval(timer);
      try {
        bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        setTimeout(() => { try { bus.disconnect(); } catch { /* gone */ } }, 400);
      } catch { /* closed */ }
    },
  };
}
