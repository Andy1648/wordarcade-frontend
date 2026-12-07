// engine.test.js — ODDBALL's pure rules: tiers, scoring (prior + crowd), the deck draw, the share text, the store.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TIERS, tierFor, priorPoints, rarerThan, scoreAnswer, scoreDaily, nextEndless, dailyLists, dailyShareText,
  endlessShareText, shareLink, DAILY_COUNT, CROWD_MIN,
} from './engine.js';
import { newRun, loadRun, saveRun, resumeAt, finishDay, currentStreak, loadStreak, loadBest, recordEndless } from './store.js';
import { bankOddballAnswer } from './payout.js';

import { existsSync, readFileSync } from 'node:fs';
const deck = JSON.parse(readFileSync(new URL('./deck.json', import.meta.url), 'utf8'));
import { listSlug } from './slug.js';

test('tiers climb with points and every prior band lands in its own tier', () => {
  assert.equal(tierFor(0).id, 'miss');
  assert.equal(tierFor(10).id, 'common');
  assert.equal(tierFor(100).id, 'oddball');
  const ids = [0, 0.1, 0.3, 0.6, 0.85, 0.97].map((p) => tierFor(priorPoints(p)).id);
  assert.deepEqual(ids, ['common', 'uncommon', 'rare', 'epic', 'legendary', 'oddball']);
  assert.equal(tierFor(priorPoints(null)).id, 'rare'); // on the list, unranked
  for (let p = 0; p < 1; p += 0.01) assert.ok(priorPoints(p + 0.01) >= priorPoints(p), 'monotonic');
  assert.equal(TIERS.length, 7);
  assert.equal(rarerThan(0.834), 83);
  assert.equal(rarerThan(null), null);
});

test('the crowd takes over on a busy day; only-you is an ODDBALL', () => {
  assert.equal(scoreAnswer(0.9, null), priorPoints(0.9));
  assert.equal(scoreAnswer(0.9, { count: 1, plays: 3 }), priorPoints(0.9)); // too quiet to count
  assert.equal(scoreAnswer(0.0, { count: 1, plays: CROWD_MIN }), 100);
  assert.ok(scoreAnswer(0.9, { count: 40, plays: 80 }) < 40); // half the crowd said it: common
  const d = scoreDaily([{ key: 'a', pct: 0 }, { key: null }, { key: 'b', pct: 0.99 }, null, { key: 'c', pct: 0.5 }, { key: 'd', pct: 0.2 }]);
  assert.equal(d.rows[1].tier.id, 'miss');
  assert.equal(d.best, 2);
  assert.equal(d.total, d.rows.reduce((s, r) => s + r.points, 0));
});

test('the daily is six real lists, the same for everyone, and every list file exists', () => {
  const a = dailyLists(340);
  assert.equal(a.length, DAILY_COUNT);
  assert.deepEqual(dailyLists(340), a);
  for (const n of a) assert.ok(existsSync(new URL(`./lists/${listSlug(n)}.json`, import.meta.url)), n);
  for (const n of deck.endless) assert.ok(existsSync(new URL(`./lists/${listSlug(n)}.json`, import.meta.url)), n);
  assert.ok(deck.endless.length > 200);
});

test('endless never repeats a list until the deck runs out', () => {
  const used = new Set();
  const seen = new Set();
  for (let i = 0; i < deck.endless.length; i++) {
    const n = nextEndless(deck.endless, used);
    assert.ok(!seen.has(n));
    seen.add(n);
    used.add(n);
  }
  assert.ok(nextEndless(deck.endless, used));
});

test('share text is spoiler-free and links back', () => {
  const rows = scoreDaily([{ key: 'a', pct: 0.99 }, { key: null }, { key: 'b', pct: 0 }, { key: 'c', pct: 0.3 }, { key: 'd', pct: 0.6 }, { key: 'e', pct: 0.85 }]).rows;
  const t = dailyShareText({ dayNumber: 340, rows, total: 412, streak: 3, origin: 'https://typeaword.com' });
  assert.match(t, /ODDBALL #340/);
  assert.match(t, /⭐⬛⬜🟦🟪🟨 412\/600/);
  assert.match(t, /3-DAY STREAK/);
  assert.ok(t.endsWith('https://typeaword.com/oddball?s=share'));
  assert.equal(shareLink('http://localhost:5173/'), 'http://localhost:5173/oddball?s=share');
  assert.match(endlessShareText({ total: 900, answers: 12, bestTier: tierFor(100) }), /RAREST: ⭐ ODDBALL/);
});

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test('store: one run a day — a reload mid-prompt counts that prompt as a miss', () => {
  const s = memStore();
  const run = newRun(295);
  run.rows.push({ key: 'texas', display: 'Texas', pct: 0.1, typed: 'texas' });
  run.started = 2;
  saveRun(run, s);
  const { run: r, at } = resumeAt(loadRun(295, s));
  assert.equal(at, 2);
  assert.equal(r.rows[1].key, null);
  assert.equal(loadRun(296, s).rows.length, 0);
});

test('store: streak once a day, endless best only goes up', () => {
  const s = memStore();
  finishDay(10, 300, s);
  finishDay(10, 500, s);
  finishDay(11, 200, s);
  assert.equal(loadStreak(s).streak, 2);
  assert.equal(currentStreak(12, s), 2);
  assert.equal(currentStreak(13, s), 0);
  assert.equal(recordEndless(400, 6, s).isNew, true);
  assert.equal(recordEndless(300, 9, s).isNew, false);
  assert.equal(loadBest(s).total, 400);
});

test('payout: the Blitz 3-answer gate, then rarer tiers bank more', () => {
  globalThis.localStorage = memStore();
  let st = { words: 0, weight: 0 };
  const paid = [];
  for (const t of ['common', 'common', 'legendary']) {
    const r = bankOddballAnswer({ answer: 'pepperoni', tier: TIERS.find((x) => x.id === t), prevWords: st.words, prevWeight: st.weight });
    st = { words: st.words + 1, weight: r.nowWeight };
    paid.push(r.wins);
  }
  assert.equal(paid[0], 0);
  assert.equal(paid[1], 0);
  assert.ok(st.weight > 3); // the LEGENDARY weighed more than a COMMON
});
