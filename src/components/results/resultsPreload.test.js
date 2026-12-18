// resultsPreload.test.js — the near-the-end rule + once per game (dec18 perf/results-preload). node --test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preloadResults, wbEndNear, __resetResultsPreload } from './resultsPreload.js';

const P = (...lives) => lives.map((l, i) => ({ id: `p${i}`, lives: l }));

test('Word Bomb end is near: two or fewer alive and one on a last life', () => {
  assert.equal(wbEndNear(P(3, 3)), false, 'a fresh duel');
  assert.equal(wbEndNear(P(3, 1)), true, 'the next lost life ends it');
  assert.equal(wbEndNear(P(1, 1, 1)), false, 'three still alive');
  assert.equal(wbEndNear(P(0, 2, 1)), true, 'two left, one on a last life');
  assert.equal(wbEndNear(P(0, 3, 2)), false, 'two left, both have spare lives');
  assert.equal(wbEndNear(null), false);
  assert.equal(wbEndNear([{ id: 'solo', lives: 1 }]), false, 'one seat is not a duel');
});

test('the preload runs once per game key, code jobs first', async () => {
  __resetResultsPreload();
  const ran = [];
  assert.equal(preloadResults('wb-1', { jobs: [() => ran.push('a'), () => ran.push('b')] }), true);
  assert.equal(preloadResults('wb-1', { jobs: [() => ran.push('again')] }), false, 'the same game never loads twice');
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(ran, ['a', 'b']);
  assert.equal(preloadResults('wb-2', { jobs: [() => ran.push('c')] }), true, 'the next game loads its own');
  assert.equal(preloadResults(null), false);
});

test('a failing job is swallowed', async () => {
  __resetResultsPreload();
  assert.doesNotThrow(() => preloadResults('wb-x', { jobs: [() => { throw new Error('offline'); }, () => Promise.reject(new Error('404'))] }));
  await new Promise((r) => setTimeout(r, 5));
});
