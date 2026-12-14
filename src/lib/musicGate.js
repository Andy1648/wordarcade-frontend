// musicGate.js — WHEN the menu music may start downloading (dec13, the in-game cold path). The track (firecracker.mp3,
// 1.6 MB, already 96 kbps) used to be fetched in full on the FIRST pointerdown — for a cold visitor usually the press on
// a mode card, so on a slow link it shared the line with that mode's code and word list. useMusicPlayer unlocks playback
// inside the gesture (a silent clip) and attaches the real track when this gate opens: SETTLE_MS after the request (a
// card press takes its hold on CLICK, a few ms after the pointerdown), with no hold left (lib/modePreload.js holds it
// until a mode's first-round loads settle), in an idle slot. After MAX_WAIT_MS it opens regardless (never left silent).
const SETTLE_MS = 400;
const MAX_WAIT_MS = 15000;
let holds = 0;
const waiters = new Set();

/** Hold the music fetch while `promise` (a first-round load) is in flight. */
export function holdMusicFor(promise) {
  holds += 1;
  const release = () => { holds -= 1; if (!holds) waiters.forEach((w) => w()); };
  Promise.resolve(promise).then(release, release);
}

export const musicHolds = () => holds;

/** Run `cb` once the music may load. Returns a cancel function. */
export function whenMusicMayLoad(cb) {
  let done = false;
  const fire = () => { if (!done) { done = true; waiters.delete(check); cb(); } };
  const check = () => {
    if (done || holds) return;
    if (globalThis.requestIdleCallback) globalThis.requestIdleCallback(() => { if (!holds) fire(); }, { timeout: 1500 });
    else setTimeout(() => { if (!holds) fire(); }, 50);
  };
  const t1 = setTimeout(() => { waiters.add(check); check(); }, SETTLE_MS);
  const t2 = setTimeout(fire, MAX_WAIT_MS);
  return () => { done = true; waiters.delete(check); clearTimeout(t1); clearTimeout(t2); };
}

export function __resetMusicGate() { holds = 0; waiters.clear(); }
