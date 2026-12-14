// mix.test.js — the balance of a game of six, and the 60 niche topics against a blind player.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { POOLS, levelOf, nextLevel, dealNext, mixForDay } from './mix.js';
import { judge } from './judge.js';
import { listSlug, tidy } from './slug.js';
import { answerKey } from '../dailyBlitz/answerKey.js';
import { NICHE_NAME } from '../../scripts/oddball-asks.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const RULE = read('../../scripts/oddball-mix.json').rule.slots;

function checkGame(names, what) {
  assert.equal(new Set(names).size, 6, `${what}: no prompt twice`);
  const levels = names.map(levelOf);
  levels.forEach((l, i) => {
    if (RULE[i] !== 'any') assert.equal(l, RULE[i], `${what}: ${levels}`);
    assert.ok(!(l === 'kind' && levels[i - 1] === 'kind'), `${what}: two kind-of-niche in a row`);
  });
  assert.ok(levels.filter((l) => l === 'fan').length <= 1);
  return levels;
}

test('every day for three years: known, known, kind, known, kind, any', () => {
  const last = {};
  let fan = 0;
  for (let d = 344; d < 344 + 1095; d++) {
    const names = mixForDay(d);
    if (checkGame(names, `day ${d}`)[5] === 'fan') fan += 1;
    for (const n of names) last[n] = d;
  }
  assert.deepEqual(mixForDay(344), mixForDay(344));
  assert.ok(fan > 60 && fan < 160, `a fan prompt about one day in ten (${fan} of 1095)`);
  assert.ok(Object.keys(last).length > 340, 'the whole deck comes round');
});

test('a game dealt at random keeps the same rule, for as long as a room plays', () => {
  const used = new Set();
  let lastGame = [];
  for (let g = 0; g < 400; g++) {
    const dealt = [];
    for (let i = 0; i < 6; i++) dealNext(used, dealt);
    checkGame(dealt, `game ${g}`);
    if (g < 20) assert.ok(!dealt.some((n) => lastGame.includes(n)), 'nothing from the game before');
    lastGame = dealt;
  }
  // endless repeats the six; a long run never sticks
  const run = [];
  for (let i = 0; i < 600; i++) dealNext(used, run);
  run.map(levelOf).forEach((l, i, a) => assert.ok(!(l === 'kind' && a[i - 1] === 'kind')));
});

test('one fan prompt a game at most, and "any" never makes two kind-of-niche in a row', () => {
  const before = ['known', 'known', 'kind', 'known', 'kind'];
  assert.equal(nextLevel(5, before, () => 0.5), 'known');
  assert.equal(nextLevel(5, before, () => 0.8), 'known'); // a kind roll
  assert.equal(nextLevel(5, before, () => 0.95), 'fan');
  assert.equal(nextLevel(5, ['fan', ...before.slice(1)], () => 0.95), 'known');
});

test('every prompt has its list file, and every answer on it can be typed', () => {
  for (const n of Object.values(POOLS).flat()) assert.ok(existsSync(new URL(`./lists/${listSlug(n)}.json`, import.meta.url)), n);
  for (const n of Object.values(NICHE_NAME)) {
    const l = read(`./lists/${listSlug(n)}.json`);
    for (const d of l.d) assert.ok(answerKey(tidy(d)).length > 0, `${n}: "${d}"`);
  }
});

test('a topic word at the end, a sign and a foreign letter do not cost an answer', () => {
  const on = (slug, typed) => judge(read(`./lists/${slug}.json`), typed);
  assert.equal(on('sharks', 'tiger').idx, on('sharks', 'tiger shark').idx);
  assert.equal(on('sharks', 'shark').ok, false);
  const [c, cpp, cs] = ['C', 'c++', 'c#'].map((x) => on('programming-languages', x));
  assert.deepEqual([c.display, cpp.display, cs.display], ['C', 'C++', 'C#']);
  assert.equal(on('sharks', 'c').reason, 'too_short');
  assert.equal(on('famous-bridges', 'oresund bridge').ok, true);
});

test('2,400 guesses written without seeing the 60 lists: at least 99% count', () => {
  const blind = read('../../scripts/oddball-blind.json');
  let all = 0;
  const no = [];
  for (const [slug, guesses] of Object.entries(blind)) {
    const l = read(`./lists/${listSlug(NICHE_NAME[slug])}.json`);
    for (const g of guesses) {
      all += 1;
      if (!judge(l, g).ok) no.push(`${slug}: ${g}`);
    }
  }
  assert.ok(all >= 2390, `${all} guesses`);
  assert.ok(no.length <= all * 0.01, `${no.length} of ${all} refused: ${no.join(', ')}`);
  console.log(`blind guesses: ${all - no.length}/${all} accepted (refused: ${no.join(', ')})`);
});
