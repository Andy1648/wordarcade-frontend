// recentFrags — the rolling cross-run window (dec6): earlier runs stay remembered, a refreshed fragment moves to the newest end,
// the window never grows past RECENT_CAP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollRecent, RECENT_CAP } from './recentFrags.js';

test('a run joins the earlier runs instead of replacing them', () => {
  assert.deepEqual(rollRecent(['ab', 'cd'], ['ef', 'gh']), ['ab', 'cd', 'ef', 'gh']);
});
test('a fragment served again moves to the newest end, once', () => {
  assert.deepEqual(rollRecent(['ab', 'cd', 'ef'], ['ab', 'zz']), ['cd', 'ef', 'ab', 'zz']);
});
test('the window keeps the newest RECENT_CAP', () => {
  const old = Array.from({ length: RECENT_CAP }, (_, i) => `o${i}`);
  const out = rollRecent(old, ['n1', 'n2']);
  assert.equal(out.length, RECENT_CAP);
  assert.deepEqual(out.slice(-2), ['n1', 'n2']);
  assert.equal(out[0], 'o2');
});
