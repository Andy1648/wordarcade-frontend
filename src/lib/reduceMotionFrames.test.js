// The pooled-WAAPI half of REDUCE MOTION (dec14 audit): stillFrames pins every moving property to the resting pose and leaves
// the fade alone; playMotion pins while reduce is on and puts the original keyframes back when it is off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playMotion, setReduceMotion, reduceMotionReady } from './reduceMotion.js';
import { stillFrames } from './reduceMotionStill.js';

const C = 'translate(-50%,-50%) ';
const POP = [
  { transform: `${C}translateY(8px)`, opacity: 0, offset: 0 },
  { transform: `${C}translateY(-8px)`, opacity: 1, offset: 0.25 },
  { transform: `${C}translateY(-49px)`, opacity: 0, offset: 1 },
];

test('stillFrames pins the transform at the most-opaque frame and keeps the fade', () => {
  const s = stillFrames(POP);
  assert.deepEqual(s.map((f) => f.transform), [`${C}translateY(-8px)`, `${C}translateY(-8px)`, `${C}translateY(-8px)`]);
  assert.deepEqual(s.map((f) => f.opacity), [0, 1, 0]);
  assert.deepEqual(s.map((f) => f.offset), [0, 0.25, 1]);
});

test('stillFrames: a shake with no fade rests on its last frame', () => {
  const s = stillFrames([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }]);
  assert.deepEqual(s.map((f) => f.transform), ['translateX(0)', 'translateX(0)', 'translateX(0)', 'translateX(0)']);
});

test('stillFrames: frames that do not set a transform stay without one', () => {
  const s = stillFrames([{ transform: 'scale(1.5)', opacity: 0 }, { opacity: 1 }, { transform: 'scale(1)', opacity: 0 }]);
  assert.deepEqual(s.map((f) => f.transform), ['scale(1.5)', undefined, 'scale(1.5)']);
});

function fakeAnim(frames) {
  let kf = frames.map((f) => ({ ...f }));
  return { plays: 0, effect: { getKeyframes: () => kf.map((f) => ({ ...f })), setKeyframes: (f) => { kf = f.map((x) => ({ ...x })); } }, play() { this.plays += 1; } };
}

test('playMotion pins under reduce, restores when reduce goes off, and always plays', async () => {
  const a = fakeAnim(POP);
  setReduceMotion(true);
  await reduceMotionReady();
  playMotion(a);
  assert.equal(new Set(a.effect.getKeyframes().map((f) => f.transform)).size, 1);
  playMotion(a); // a second play under reduce keeps it pinned
  assert.equal(new Set(a.effect.getKeyframes().map((f) => f.transform)).size, 1);
  setReduceMotion(false);
  playMotion(a);
  assert.deepEqual(a.effect.getKeyframes().map((f) => f.transform), POP.map((f) => f.transform));
  assert.equal(a.plays, 3);
});

test('playMotion: keyframes re-set per spawn are pinned fresh, never swapped back to a stale original', async () => {
  const a = fakeAnim(POP);
  setReduceMotion(true);
  await reduceMotionReady();
  playMotion(a);
  a.effect.setKeyframes([{ transform: 'scale(2)', opacity: 1 }, { transform: 'scale(0)', opacity: 0 }]);
  playMotion(a);
  assert.deepEqual(a.effect.getKeyframes().map((f) => f.transform), ['scale(2)', 'scale(2)']);
  setReduceMotion(false);
});
