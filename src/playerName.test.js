// playerName.test.js — the generated handle (board review dec12): wide enough that 10k new players do not form
// VAPORRACCOON85-style families, short enough for the board, and clean in every adjective + noun pairing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ADJECTIVES, NOUNS, randomPlayerName } from './playerName.js';
import { isNameBlocked, NAME_SHAPE } from './leaderboard/nameFilter.js';

/** mulberry32: a seeded generator, so the collision numbers are the same every run */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const stem = (n) => n.replace(/\d+$/, '');

test('the word lists are unique, uppercase and short', () => {
  for (const list of [ADJECTIVES, NOUNS]) {
    assert.equal(new Set(list).size, list.length, 'no repeated word');
    for (const w of list) assert.match(w, /^[A-Z]+$/);
  }
  assert.ok(ADJECTIVES.length >= 64 && NOUNS.length >= 64);
  assert.ok(Math.max(...ADJECTIVES.map((w) => w.length)) + Math.max(...NOUNS.map((w) => w.length)) + 2 <= 16, 'every name fits the board');
});

test('every adjective + noun pairing passes the board name filter and shape', () => {
  const bad = [];
  for (const a of ADJECTIVES) for (const n of NOUNS) {
    for (const d of ['10', '69', '99']) {
      const name = `${a}${n}${d}`;
      if (!NAME_SHAPE.test(name) || isNameBlocked(name)) bad.push(name);
    }
  }
  assert.deepEqual(bad, []);
});

test('10k generated names: few families and few exact repeats', () => {
  for (const seed of [1, 2, 3]) {
    const rand = seeded(seed);
    const names = Array.from({ length: 10_000 }, () => randomPlayerName(rand));
    const fam = new Map();
    for (const n of names) fam.set(stem(n), (fam.get(stem(n)) || 0) + 1);
    const sizes = [...fam.values()];
    const mean = names.length / fam.size;
    const max = Math.max(...sizes);
    const repeats = names.length - new Set(names).size;
    // old lists: 240 stems -> every stem in use, ~42 names each, the biggest ~60
    assert.ok(fam.size > 3_500, `stems in use: ${fam.size}`);
    assert.ok(mean < 3, `mean family ${mean.toFixed(2)}`);
    assert.ok(max <= 15, `largest family ${max}`);
    // a repeat is just a lb_claim 'username_taken' that autoName retries; keep it rare
    assert.ok(repeats / names.length < 0.03, `exact repeats ${repeats}`);
    for (const n of names) assert.ok(n.length <= 15, n);
  }
});

test('the default generator still makes a board-shaped name', () => {
  for (let i = 0; i < 200; i++) assert.match(randomPlayerName(), /^[A-Z]{6,13}\d{2}$/);
});
