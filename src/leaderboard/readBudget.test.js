// readBudget.test.js — the board's read budget (dec16): my rank memo, the unchanged-push skip, the lb_caps memo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { statsSig, samePush, memoRank, memoCaps, readJson, writeJson, RANK_FRESH_MS, SAME_PUSH_MS, CAPS_FRESH_MS } from './readBudget.js';

const S = { level: 50, rebirths: 3, lifetimeWords: 900, lifetimeLetters: 5000, winsPerWord: 4.2 };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('a push is its id + every number it carries', () => {
  const a = statsSig('me', S, 13);
  assert.equal(a, statsSig('me', { ...S }, 13));
  for (const d of [{ level: 51 }, { rebirths: 4 }, { lifetimeWords: 901 }, { lifetimeLetters: 1 }, { winsPerWord: 4.3 }]) assert.notEqual(a, statsSig('me', { ...S, ...d }, 13));
  assert.notEqual(a, statsSig('you', S, 13));
  assert.notEqual(a, statsSig('me', S, 12));
  assert.equal(statsSig(null, S, 13), '');
});

test('the same push minutes later is skipped; a new number, a stale one or no record is sent', () => {
  const sig = statsSig('me', S, 13);
  assert.equal(samePush({ sig, at: 1000 }, sig, 1000 + SAME_PUSH_MS - 1), true);
  assert.equal(samePush({ sig, at: 1000 }, sig, 1000 + SAME_PUSH_MS), false);
  assert.equal(samePush({ sig, at: 1000 }, statsSig('me', { ...S, lifetimeWords: 901 }, 13), 2000), false);
  assert.equal(samePush(null, sig, 2000), false);
  assert.equal(samePush({ sig, at: 5000 }, sig, 1000), false, 'a clock that went back never trusts the record');
  assert.equal(samePush({ sig: '', at: 1000 }, '', 1000), false);
});

test('my rank is remembered for the push it was read after, for a few minutes', () => {
  const memo = { id: 'me', sig: 'A', rank: 57, at: 1000 };
  assert.equal(memoRank(memo, { id: 'me', sig: 'A', now: 1000 + RANK_FRESH_MS - 1 }), 57);
  assert.equal(memoRank(memo, { id: 'me', sig: 'B', now: 2000 }), null, 'a new push reads again');
  assert.equal(memoRank(memo, { id: 'you', sig: 'A', now: 2000 }), null);
  assert.equal(memoRank(memo, { id: 'me', sig: 'A', now: 1000 + RANK_FRESH_MS }), null);
  assert.equal(memoRank({ ...memo, rank: 0 }, { id: 'me', sig: 'A', now: 2000 }), null);
  assert.equal(memoRank({ ...memo, sig: '' }, { id: 'me', sig: '', now: 2000 }), 57, 'no push yet this browser: still remembered');
});

test('lb_caps is kept half an hour', () => {
  const c = { econ2: 13 };
  assert.equal(memoCaps({ at: 1000, c }, 1000 + CAPS_FRESH_MS - 1), c);
  assert.equal(memoCaps({ at: 1000, c }, 1000 + CAPS_FRESH_MS), null);
  assert.equal(memoCaps(null, 1000), null);
});

test('storage round trip; blocked or junk storage reads as nothing', () => {
  const s = mem();
  writeJson('k', { a: 1 }, s);
  assert.deepEqual(readJson('k', s), { a: 1 });
  s.setItem('j', '{bad');
  assert.equal(readJson('j', s), null);
  const blocked = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  assert.equal(readJson('k', blocked), null);
  writeJson('k', { a: 1 }, blocked);
});
