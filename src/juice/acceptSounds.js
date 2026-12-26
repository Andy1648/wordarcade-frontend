// juice/acceptSounds.js — the per-action feedback cues (dec25 addictiveness audit #2), on the juice layer's ONE context
// and master limiter. Its own module so it rides the lazy CHAIN / FUSE / LONGSHOT chunks, not the eager bundle.
import { getJuiceCtx as getCtx, getJuiceMaster } from './audio.js';
import { soundAllowed } from './settings';
import { JUICE } from './config';
import { pitchRatio } from './ladder';

const getMaster = (c) => getJuiceMaster() || c.destination;
// ACCEPT FEEDBACK (dec25 addictiveness audit #2: CHAIN/FUSE were silent on ~2 of 3 words — their chime is the
// event-sounds set, default OFF, so only the combo-step stinger sounded). One short pluck on EVERY accepted word,
// pitch stepping up the escalation ladder with the streak; the step stinger still lands on top. Honors the juice
// mute and the arcade SETTINGS switch when it is turned OFF ('0'). Two nodes, no buffers.
const settingsOff = () => { try { return localStorage.getItem('taw.sfxEvents') === '0'; } catch { return false; } };
export function acceptTick(streak = 0) {
  if (!soundAllowed() || settingsOff()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    const f = 620 * pitchRatio(streak);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f, now);
    o.frequency.exponentialRampToValueAtTime(f * 1.25, now + 0.05);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(JUICE.MIX.accept * 0.8, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    o.connect(g).connect(getMaster(c));
    o.start(now);
    o.stop(now + 0.1);
  } catch { /* never throw */ }
}

// LONGSHOT FIRE (audit #2: nothing for ~0.9 s after submit by default — its boom is the event set too): an instant
// low thump + a short crack, the frame you fire. The crack's noise buffer is made once and reused.
let crackBuf = null;
export function cannonThump() {
  if (!soundAllowed() || settingsOff()) return;
  const c = getCtx();
  if (!c) return;
  try {
    const now = c.currentTime;
    const dest = getMaster(c);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(130, now);
    o.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(JUICE.MIX.stampThud, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    o.connect(g).connect(dest);
    o.start(now);
    o.stop(now + 0.26);
    if (!crackBuf || crackBuf.sampleRate !== c.sampleRate) {
      crackBuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.07), c.sampleRate);
      const d = crackBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    }
    const src = c.createBufferSource();
    src.buffer = crackBuf;
    const ng = c.createGain();
    ng.gain.setValueAtTime(JUICE.MIX.stampThud * 0.6, now);
    src.connect(ng).connect(dest);
    src.start(now);
  } catch { /* never throw */ }
}
