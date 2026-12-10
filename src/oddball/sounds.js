// oddball/sounds.js — the cannon game's synth voices, on the site's one audio graph (audioCore) behind the same
// event-sounds switch and volume as every other sound (gameSounds.ready()). No audio files.
import { ready } from '../audio/gameSounds.js';
import { tone } from '../audio/audioCore.js';

const play = (fn) => {
  const ctx = ready();
  if (ctx) fn(ctx.currentTime);
};
export const sndBoom = () => play((t) => {
  tone(t, { freq: 190, type: 'sawtooth', dur: 0.35, gain: 0.2, glideTo: 30, lowpass: 900 });
  tone(t, { freq: 90, type: 'square', dur: 0.4, gain: 0.16, glideTo: 25, lowpass: 700 });
});
export const sndLand = () => play((t) => tone(t, { freq: 110, type: 'square', dur: 0.12, gain: 0.16, glideTo: 50, lowpass: 900 }));
export const sndBonk = () => play((t) => tone(t, { freq: 260, type: 'sawtooth', dur: 0.25, gain: 0.18, glideTo: 60, lowpass: 1200 }));
export const sndLoaded = () => play((t) => {
  tone(t, { freq: 660, type: 'square', dur: 0.07, gain: 0.07 });
  tone(t + 0.07, { freq: 880, type: 'square', dur: 0.09, gain: 0.07 });
});
export const sndMaybe = () => play((t) => tone(t, { freq: 520, type: 'square', dur: 0.08, gain: 0.07 }));
export const sndTick = () => play((t) => tone(t, { freq: 700, type: 'square', dur: 0.06, gain: 0.06 }));
const STEPS = [0, 4, 7, 12, 16, 19];
export const sndTada = (size) => play((t) => STEPS.slice(0, Math.max(1, Math.min(6, size))).forEach((n, i) => (
  tone(t + i * 0.07, { freq: 330 * 2 ** (n / 12), type: 'square', dur: 0.14, gain: 0.07 })
)));
