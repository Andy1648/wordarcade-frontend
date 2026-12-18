// src/juice/audio.js
// Synthesized WebAudio cues for the juice layer - NO audio files. A single
// AudioContext is created lazily on the first call (inside a user gesture, so
// it's autoplay-safe) and every cue routes through a shared compressor/limiter
// so stacked effects can't clip. Each cue is wrapped so a missing/erroring
// audio stack never throws. Respects the global sound flag (mute).

import { soundAllowed } from './settings';
import { JUICE } from './config';
import { pitchRatio } from './ladder';

let ctx = null;

// Lazily create / resume the shared context. Returns null where Web Audio is
// unavailable so callers simply stay silent.
function getCtx() {
  try {
    // COLD LOAD (dec12): no SOUND before the page has had a user gesture. A context made earlier is born
    // suspended — it cannot sound — and its construction cost ~200 ms of the 4x-CPU boot (the READY? whoosh on
    // socket open asked for it). The first real click / key creates it, as unlockAudio() always intended.
    // FIRST KEY (dec16): the context may already exist by then (primeAudioCtx, built in an idle slot), so the
    // gesture check runs every time: a cue scheduled into the primed, still-suspended context would otherwise
    // wait there and all of them would sound at once on the first key.
    const ua = navigator.userActivation;
    if (ua && !ua.hasBeenActive) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

// FIRST KEY (dec16, perf/first-key-audio): building the context is the slow part of starting audio (tens to hundreds
// of ms on a slow Chromebook), and on a repeat visit — no splash — the first gesture is often the first KEY, so that
// cost landed between the key and its paint. The menu now builds it in an idle slot instead (useMusicPlayer). It is
// born suspended, never sounds before a gesture (getCtx above still answers null until then), and the first gesture
// only RESUMES it. Only where navigator.userActivation exists — without it getCtx could not keep the primed context
// silent. Returns the context (the music graph is built on it), or null. Never throws.
export function primeAudioCtx() {
  try {
    if (ctx) return ctx;
    if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.userActivation) return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  } catch {
    return null;
  }
}

// The one shared context for the MUSIC graph too (useMusicPlayer): one context to build instead of two. Inside a
// gesture this is getCtx (creates + resumes); null where Web Audio is unavailable.
export function sharedAudioCtx() {
  return getCtx();
}

// One shared limiter per context (stored on the context so it's rebuilt with it).
function getMaster(c) {
  if (c.__juiceMaster) return c.__juiceMaster;
  try {
    const comp = c.createDynamicsCompressor();
    const now = c.currentTime;
    comp.threshold.setValueAtTime(-4, now);
    comp.knee.setValueAtTime(4, now);
    comp.ratio.setValueAtTime(10, now);
    comp.attack.setValueAtTime(0.003, now);
    comp.release.setValueAtTime(0.12, now);
    comp.connect(c.destination);
    c.__juiceMaster = comp;
    return comp;
  } catch {
    return c.destination;
  }
}

// --- synthesis helpers -----------------------------------------------------
// One enveloped oscillator tone (10ms attack, exp decay to silence by `dur`).
function tone(c, { freq, type, start, dur, peak, dest }) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(peak, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(dest || getMaster(c));
  o.start(start);
  o.stop(start + dur + 0.02);
}

// A filtered white-noise burst with exponential decay.
function noise(c, { start, dur, peak, filter, dest }) {
  const frames = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, frames, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.setValueAtTime(peak, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  // src -> [filter] -> g(envelope) -> out. The gain MUST be the last node before
  // the destination or its decay envelope is bypassed.
  if (filter) src.connect(filter).connect(g);
  else src.connect(g);
  g.connect(dest || getMaster(c));
  src.start(start);
  src.stop(start + dur + 0.01);
}

// --- cues ------------------------------------------------------------------
const CUES = {
  // Short high blip, pitch randomized each press so rapid taps don't sound robotic.
  tap(c, now) {
    tone(c, { freq: 760 + Math.random() * 260, type: 'triangle', start: now, dur: 0.05, peak: 0.16 });
  },

  // Barely-there hover blip - lighter and quieter than tap.
  hover(c, now) {
    tone(c, { freq: 640 + Math.random() * 80, type: 'sine', start: now, dur: 0.03, peak: JUICE.MIX.hover });
  },

  // Accepted: a two-tone rising chime (a musical fifth). TRIANGLE = arcade
  // family, matching correctDing/validCue.
  accept(c, now) {
    tone(c, { freq: 880, type: 'triangle', start: now, dur: 0.08, peak: JUICE.MIX.accept });
    tone(c, { freq: 1320, type: 'triangle', start: now + 0.1, dur: 0.12, peak: JUICE.MIX.accept });
  },

  // Rejected: a short low square-wave buzz with a brief sustain.
  reject(c, now) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(150, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(JUICE.MIX.wrongBuzz, now + 0.01);
    g.gain.setValueAtTime(JUICE.MIX.wrongBuzz, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    o.connect(g).connect(getMaster(c));
    o.start(now);
    o.stop(now + 0.18);
  },

  // Sharp metallic shing: quick attack, slight high ring, fast decay. A bright
  // sine ring layered with a highpassed noise transient.
  slash(c, now) {
    const dest = getMaster(c);
    const ring = c.createOscillator();
    const rg = c.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(3200, now);
    ring.frequency.exponentialRampToValueAtTime(2300, now + 0.12); // slight downward ring
    rg.gain.setValueAtTime(0.0001, now);
    rg.gain.linearRampToValueAtTime(0.18, now + 0.004); // sharp attack
    rg.gain.exponentialRampToValueAtTime(0.0001, now + 0.14); // fast decay
    ring.connect(rg).connect(dest);
    ring.start(now);
    ring.stop(now + 0.16);
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2500, now);
    noise(c, { start: now, dur: 0.08, peak: 0.22, filter: hp, dest });
  },

  // Low whoosh: bandpassed noise sweeping its center downward.
  open(c, now) {
    const dur = 0.34;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(0.8, now);
    bp.frequency.setValueAtTime(700, now);
    bp.frequency.exponentialRampToValueAtTime(180, now + dur); // sweep down = low whoosh
    const dest = getMaster(c);
    const frames = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, frames, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < frames; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.06); // swell in
    g.gain.linearRampToValueAtTime(0.0001, now + dur);
    src.connect(bp).connect(g).connect(dest);
    src.start(now);
    src.stop(now + dur + 0.01);
  },

  // KO: a heavy low sine boom bending down, with a noise crack layered in.
  ko(c, now) {
    const dest = getMaster(c);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, now);
    o.frequency.exponentialRampToValueAtTime(42, now + 0.4); // boom bends down
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(JUICE.MIX.ko, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    o.connect(g).connect(dest);
    o.start(now);
    o.stop(now + 0.47);
    noise(c, { start: now, dur: 0.18, peak: JUICE.MIX.ko, dest }); // crack
  },

  // Win: an ascending C-E-G major arpeggio. TRIANGLE = arcade family (matches victory).
  win(c, now) {
    tone(c, { freq: 523.25, type: 'triangle', start: now, dur: 0.14, peak: JUICE.MIX.victory });
    tone(c, { freq: 659.25, type: 'triangle', start: now + 0.14, dur: 0.14, peak: JUICE.MIX.victory });
    tone(c, { freq: 783.99, type: 'triangle', start: now + 0.28, dur: 0.3, peak: JUICE.MIX.victory });
  },
};

// sfx(name): play a named cue. No-op when muted, when Web Audio is unavailable,
// or when the name is unknown. Lazily unlocks the context on first call.
export function sfx(name) {
  if (!soundAllowed()) return;
  const c = getCtx();
  if (!c) return;
  const cue = CUES[name];
  if (!cue) return;
  try {
    cue(c, c.currentTime);
  } catch {
    /* never let audio throw */
  }
}

// validCue(combo): the Word Bomb accept sound — a short rising triangle whose
// base pitch climbs with the combo so longer streaks read as higher-stakes.
// Pitch jittered a touch so repeats don't fatigue. Replaces the flat accept
// ding for Word Bomb (single sound per accept; honors the global mute).
// The climb follows the ESCALATION LADDER (ladder.js): +0 / +2 / +4 / +7 / +12 semitones by tier,
// capped at one octave — it used to add 45Hz per combo step with no ceiling.
export function validCue(combo = 0) {
  if (!soundAllowed()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    const base = JUICE.VALID.cuePitchBase * pitchRatio(combo) * (0.98 + Math.random() * 0.04);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(base, now);
    o.frequency.exponentialRampToValueAtTime(base * 1.5, now + 0.12); // rising
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(JUICE.MIX.accept, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    o.connect(g).connect(getMaster(c));
    o.start(now);
    o.stop(now + 0.18);
  } catch {
    /* never let audio throw */
  }
}

// --- JUICE 03 celebration cues (results screen) ----------------------------
// All route through the shared master limiter and honor the global mute.

// Heavy stamp impact: a low thud (pitch bends down) + a short noise crack.
export function stampThud() {
  if (!soundAllowed()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    const dest = getMaster(c);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, now);
    o.frequency.exponentialRampToValueAtTime(48, now + 0.16);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(JUICE.MIX.stampThud, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    o.connect(g).connect(dest);
    o.start(now);
    o.stop(now + 0.24);
    noise(c, { start: now, dur: 0.06, peak: JUICE.MIX.stampThud * 0.7, dest });
  } catch { /* never throw */ }
}

// One pitched tick during the score count-up; pitch rises with progress (0..1).
export function scoreTick(progress = 0) {
  if (!soundAllowed()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const p = Math.max(0, Math.min(1, progress));
    tone(c, { freq: 520 + p * 520 + Math.random() * 30, type: 'square', start: c.currentTime, dur: 0.035, peak: JUICE.MIX.scoreTick });
  } catch { /* never throw */ }
}

// Win fanfare: a quick bright ascending major arpeggio (richer than `win`).
export function fanfare() {
  if (!soundAllowed()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone(c, { freq: f, type: 'triangle', start: now + i * 0.09, dur: 0.18, peak: JUICE.MIX.fanfare });
    });
  } catch { /* never throw */ }
}

// Loss sting: a short descending tone.
export function defeatTone() {
  if (!soundAllowed()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(300, now);
    o.frequency.exponentialRampToValueAtTime(90, now + 0.5);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(JUICE.MIX.defeat, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    o.connect(g).connect(getMaster(c));
    o.start(now);
    o.stop(now + 0.57);
  } catch { /* never throw */ }
}

// New-best sparkle: two quick high bright blips.
export function sparkle() {
  if (!soundAllowed()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    tone(c, { freq: 1568, type: 'triangle', start: now, dur: 0.08, peak: JUICE.MIX.sparkle });
    tone(c, { freq: 2093, type: 'triangle', start: now + 0.08, dur: 0.1, peak: JUICE.MIX.sparkle });
  } catch { /* never throw */ }
}

// TIER-UP stinger (ESCALATION LADDER): a 3-note triangle arpeggio, the whole figure +2 semitones
// per tier so each step up the ladder sounds a notch hotter. Once per tier crossing, never per word.
export function tierStinger(tier = 1) {
  if (!soundAllowed()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    const root = 523.25 * Math.pow(2, (2 * Math.max(0, tier - 1)) / 12); // C5, +2 st per tier
    [1, 1.25, 1.5].forEach((r, i) => {
      tone(c, { freq: root * r, type: 'triangle', start: now + i * 0.06, dur: 0.12, peak: JUICE.MIX.combo });
    });
  } catch { /* never throw */ }
}

// Mid-game LEVEL-UP chime: two bright rising notes under the accept — LIGHT, the full celebration
// waits for the menu / receipt.
export function levelChime() {
  if (!soundAllowed()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    tone(c, { freq: 1046.5, type: 'triangle', start: now, dur: 0.1, peak: JUICE.MIX.sparkle });
    tone(c, { freq: 1568, type: 'triangle', start: now + 0.08, dur: 0.16, peak: JUICE.MIX.sparkle });
  } catch { /* never throw */ }
}

// Shared-context accessors for the tension layer (rumble/siren) so it builds its
// continuous voices on the ONE AudioContext + the ONE master limiter — never a
// second context. Return null when Web Audio is unavailable. The tension layer
// owns its own mute check (soundAllowed) since it runs persistent nodes.
export function getJuiceCtx() {
  return getCtx();
}
export function getJuiceMaster() {
  const c = getCtx();
  return c ? getMaster(c) : null;
}

// Create/resume the context inside a known user gesture (call from a real
// click/keydown) so later cues are allowed to sound. Safe to call repeatedly.
export function unlockAudio() {
  getCtx();
}

// --- RARITY CUES (feat/cut-secrets-rarity) ---------------------------------
// A rare word has to SOUND different, not just look different: the whole point of the rebuild is
// that rarity is an event at the moment it happens, and an event with no sound is half an event.
// Three cues that escalate the same way the colours do — UNCOMMON is a single bright blip that
// sits under the normal accept, RARE is a two-note rise, OBSCURE is a three-note chime with the
// top note ringing. A SECRET gets its own shape (a falling pair) so it is never mistaken for a
// rarity tier. Synthesis only, no files, and every one is silent when muted.
const RARITY_CUES = {
  UNCOMMON: [[880, 0, 0.1]],
  RARE: [[784, 0, 0.11], [1175, 0.07, 0.16]],
  OBSCURE: [[988, 0, 0.1], [1319, 0.07, 0.12], [1976, 0.15, 0.36]],
  SECRET: [[1319, 0, 0.13], [880, 0.1, 0.26]],
};
export function rarityCue(band) {
  if (!soundAllowed()) return;
  const notes = RARITY_CUES[band];
  if (!notes) return; // COMMON and anything unknown are silent by design
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    for (const [freq, at, dur] of notes) {
      tone(c, { freq, type: 'triangle', start: now + at, dur, peak: JUICE.MIX.accept });
    }
  } catch {
    /* never let audio throw */
  }
}

// THE UNLISTED (oct17): the lazy stamp chunk builds its own sting from these (unlisted/UnlistedStamp.jsx), so the sting's
// notes never ride the menu's first load. Same context, same master limiter, same mute check.
export const juiceSynth = { getCtx, tone, noise, soundAllowed };
