// src/lib/reduceMotionStill.js — the pooled-WAAPI half of REDUCE MOTION, LAZY (dec14 #892 payload trim): only a player who
// turns REDUCE MOTION on ever needs it, so it is its own chunk; reduceMotion.js keeps the tiny playMotion door and loads this
// the moment the toggle is on (or at boot when it already is).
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

/** anim.play(), with its motion pinned while `on` (and restored when it is off) */
export function pinPlay(anim, on) {
  if (!anim) return;
  try {
    const fx = anim.effect;
    if (fx && fx.getKeyframes && fx.setKeyframes) {
      const cur = fx.getKeyframes();
      const was = pinned.get(anim);
      const isPinned = was && JSON.stringify(cur) === was.json;
      if (on) {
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
