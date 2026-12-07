// ascendSounds.js — the ASCENSION moment's synth cues (Web Audio, no files), on the shared audioCore (one context,
// one limiter, C minor pentatonic). Proven in the POWERS LAB round 2 (hold SPACE to ASCEND).
import { ensureCtx, audioCtx, masterNode, registerVoice, tone, pentFreq, NOTE } from './audioCore';

const now = () => (audioCtx() ? audioCtx().currentTime : 0);

/** Call inside the user's gesture. */
export function wakeAscendAudio() {
  return ensureCtx();
}

/** The charge: a saw rising two octaves over the hold. Returns { stop(release) }. */
export function ascendRiser(holdS = 2) {
  const ctx = audioCtx();
  const out = masterNode();
  if (!ctx || !out) return { stop() {} };
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(55, t);
  o.frequency.exponentialRampToValueAtTime(440, t + holdS);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(400, t);
  lp.frequency.exponentialRampToValueAtTime(2600, t + holdS);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.09, t + 0.05);
  o.connect(lp);
  lp.connect(g);
  g.connect(out);
  o.start(t);
  const voice = { osc: o, gain: g, stopAt: t + 30 };
  registerVoice(voice);
  let done = false;
  return {
    stop(release = 0.1) {
      if (done) return;
      done = true;
      const s = ctx.currentTime;
      try {
        g.gain.cancelScheduledValues(s);
        g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), s);
        g.gain.exponentialRampToValueAtTime(0.0001, s + release);
        o.stop(s + release + 0.02);
        voice.stopAt = s + release + 0.02;
      } catch { /* already stopped */ }
    },
  };
}

/** Let go early: the charge falls away. */
export function ascendDrop() {
  tone(now(), { freq: 300, glideTo: 80, dur: 0.35, type: 'triangle', gain: 0.08 });
}

/** The new world lands: a sub thump and a rising major-ish chord in the house key. */
export function ascendBoom() {
  const t = now();
  tone(t, { freq: 140, glideTo: 30, dur: 0.7, type: 'sine', gain: 0.35 });
  [NOTE.C5, NOTE.Eb5, NOTE.G5, NOTE.C6].forEach((n, i) => tone(t + 0.04 + i * 0.05, { freq: pentFreq(n), dur: 0.9, type: 'triangle', gain: 0.09 }));
}
