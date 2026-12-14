// src/lib/reduceMotion.js — THE one source of truth for "reduce motion".
//
// WHY THIS EXISTS: school Chromebooks are managed devices that report
// `prefers-reduced-motion: reduce` by policy, so honouring the OS media query switched off nearly
// every animation for exactly the players who never asked for it. The app no longer reads the OS
// setting AT ALL. Reduce motion is an in-game toggle (the 🔊 settings panel), OFF by default.
//
//   - JS: every motion check calls reduceMotion() (juice/settings.js reduced() included).
//   - CSS: the build rewrites every `@media (prefers-reduced-motion: reduce)` block into rules scoped
//     to `:root[data-reduce-motion]` (postcss/reduceMotionScope.js), and this module owns that
//     attribute. index.html sets it before first paint; main.jsx calls initReduceMotion() as a fallback.
//
// Storage: localStorage `taw.reduceMotion` — '1' on, '0' explicitly off, absent = default (off).
// Pure-ish: importing installs nothing; every DOM/storage touch is wrapped (node tests, blocked storage).

export const REDUCE_MOTION_KEY = 'taw.reduceMotion';

let cached = null; // null = not read yet
const subs = new Set();

function readStored() {
  try {
    return globalThis.localStorage?.getItem(REDUCE_MOTION_KEY) === '1';
  } catch {
    return false;
  }
}

function applyAttr(on) {
  try {
    const de = globalThis.document?.documentElement;
    if (!de) return;
    if (on) de.dataset.reduceMotion = '1';
    else delete de.dataset.reduceMotion;
  } catch {
    /* no DOM */
  }
}

function update(on) {
  const prev = reduceMotion();
  cached = on;
  applyAttr(on);
  if (prev === on) return;
  for (const cb of [...subs]) {
    try {
      cb(on);
    } catch {
      /* a subscriber must never break the toggle */
    }
  }
}

/** Is reduce motion ON? Cached boolean; never consults the OS media query. */
export function reduceMotion() {
  if (cached === null) cached = readStored();
  return cached;
}

/** Turn reduce motion on/off. Persists, flips the <html> attribute and notifies subscribers — live. */
export function setReduceMotion(on) {
  const v = !!on;
  try {
    globalThis.localStorage?.setItem(REDUCE_MOTION_KEY, v ? '1' : '0');
  } catch {
    /* storage blocked — still applies for this session */
  }
  update(v);
}

/** Subscribe to changes. Returns the unsubscribe function. */
export function onReduceMotionChange(cb) {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

let inited = false;
/** Boot: re-assert the attribute (the index.html inline script is the first-paint path) and follow
 *  changes made in another tab (the `storage` event never fires in the tab that wrote it). */
export function initReduceMotion() {
  applyAttr(reduceMotion());
  if (inited) return;
  inited = true;
  try {
    window.addEventListener('storage', (e) => {
      if (e.key === REDUCE_MOTION_KEY || e.key === null) update(readStored());
    });
  } catch {
    /* no window */
  }
}

// ---------------------------------------------------------------------------------------------
// POOLED WAAPI UNDER REDUCE MOTION (dec14 audit). A pooled effect (the menu key pops, the LEVEL N card, the wins stamp) is
// created once and re-keyed per spawn, so it cannot pick its keyframes at creation. playMotion(anim) is the one door: with
// reduce motion ON it PINS every moving property (transform / translate / scale / rotate) to the animation's RESTING pose — the
// value at its most-opaque keyframe (the pose the player reads), or the last keyframe when nothing fades — so the effect
// still fades in and out where it always did but nothing slides, pops, spins or shakes. OFF: the original keyframes (kept
// from the last pin) are put back. Pure apart from the animation it is handed.
const MOVE_KEYS = ['transform', 'translate', 'scale', 'rotate'];
const pinned = new WeakMap(); // anim -> { orig, json }

/** keyframes with every moving property pinned to the resting pose (see above); opacity / offsets / easing untouched */
export function stillFrames(frames) {
  if (!Array.isArray(frames) || !frames.length) return frames;
  let rest = frames.length - 1;
  let best = -1;
  frames.forEach((f, i) => {
    const o = f.opacity === undefined || f.opacity === null || f.opacity === '' ? null : Number(f.opacity);
    if (o !== null && o > best) { best = o; rest = i; }
  });
  const pose = {};
  for (const k of MOVE_KEYS) {
    // the resting frame's value, else the nearest frame before it that sets the property, else any frame that does
    let v;
    for (let i = rest; i >= 0 && v === undefined; i -= 1) if (frames[i][k] !== undefined) v = frames[i][k];
    for (let i = rest + 1; i < frames.length && v === undefined; i += 1) if (frames[i][k] !== undefined) v = frames[i][k];
    if (v !== undefined) pose[k] = v;
  }
  return frames.map((f) => {
    const g = { ...f };
    for (const k of Object.keys(pose)) if (g[k] !== undefined) g[k] = pose[k];
    return g;
  });
}

/** anim.play(), with its motion pinned while REDUCE MOTION is on (and restored when it is off) */
export function playMotion(anim) {
  if (!anim) return;
  try {
    const fx = anim.effect;
    if (fx && fx.getKeyframes && fx.setKeyframes) {
      const cur = fx.getKeyframes();
      const was = pinned.get(anim);
      const isPinned = was && JSON.stringify(cur) === was.json;
      if (reduceMotion()) {
        if (!isPinned) {
          fx.setKeyframes(stillFrames(cur));
          pinned.set(anim, { orig: cur, json: JSON.stringify(fx.getKeyframes()) });
        }
      } else if (isPinned) {
        fx.setKeyframes(was.orig);
        pinned.delete(anim);
      }
    }
  } catch {
    /* a detached node: just play it */
  }
  anim.play();
}
