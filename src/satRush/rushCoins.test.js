// rushCoins.test.js — THE RUN'S COINS (dec20): every answer pays, faster pays more; a shop every few answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { payFor, createWallet, earn, missWith, shopDue, markShop, buy, canBuy, startWord, saveCoinBest, readCoinBest } from './rushCoins.js';
import { RUSH_COINS } from './rushLang.js';

const C = RUSH_COINS;

test('pay: +max on the first frame, +min from decayMs on, falling in between', () => {
  assert.equal(payFor(0, 1, C), C.max);
  assert.equal(payFor(C.decayMs, 1, C), C.min);
  assert.equal(payFor(C.decayMs * 3, 1, C), C.min, 'never below the floor');
  const mid = payFor(C.decayMs / 2, 1, C);
  assert.ok(mid < C.max && mid > C.min);
  assert.ok(payFor(1000, 1, C) > payFor(2000, 1, C), 'faster pays more');
});

test('pay: times the streak, capped', () => {
  assert.equal(payFor(0, 3, C), C.max * 3);
  assert.equal(payFor(0, 99, C), C.max * C.streakCap);
  assert.equal(payFor(0, 0, C), C.max, 'a first answer is ×1');
});

test('the shop: every shopEvery answers, once each', () => {
  let w = createWallet();
  for (let i = 0; i < C.shopEvery - 1; i++) w = earn(w, 500, 1, C).wallet;
  assert.equal(shopDue(w, C), false);
  w = missWith(w).wallet; // a miss counts as an answer too
  assert.equal(shopDue(w, C), true);
  assert.equal(shopDue(w, C, true), false, 'never after the last word');
  w = markShop(w);
  assert.equal(shopDue(w, C), false, 'once');
});

test("buy: costs its price, refuses what you can't afford", () => {
  let w = { ...createWallet(), coins: 1000 };
  for (const item of C.items) {
    assert.ok(canBuy(w, item.id, C), item.id);
    const r = buy(w, item.id, C);
    assert.equal(r.ok, true);
    assert.equal(r.wallet.coins, w.coins - item.price);
  }
  const poor = buy(createWallet(), 'double', C);
  assert.equal(poor.ok, false);
  assert.equal(poor.wallet.coins, 0);
});

test('×2 doubles the next words, then wears off', () => {
  const double = C.items.find((i) => i.id === 'double');
  let w = buy({ ...createWallet(), coins: double.price }, 'double', C).wallet;
  for (let i = 0; i < double.words; i++) {
    const r = earn(w, 0, 1, C);
    assert.equal(r.amount, C.max * 2);
    w = r.wallet;
  }
  assert.equal(earn(w, 0, 1, C).amount, C.max);
});

test('+1 s holds the full pay a second longer', () => {
  const hold = C.items.find((i) => i.id === 'hold');
  const w = buy({ ...createWallet(), coins: hold.price }, 'hold', C).wallet;
  assert.equal(earn(w, C.holdMs, 1, C).amount, C.max);
  assert.ok(earn(createWallet(), C.holdMs, 1, C).amount < C.max);
});

test('a shield is spent on the next miss', () => {
  let w = buy({ ...createWallet(), coins: 1000 }, 'shield', C).wallet;
  let r = missWith(w);
  assert.equal(r.shielded, true);
  r = missWith(r.wallet);
  assert.equal(r.shielded, false);
});

test('50/50 takes away two wrong choices on the next word, never the answer', () => {
  const w = buy({ ...createWallet(), coins: 1000 }, 'fifty', C).wallet;
  const r = startWord(w, ['a', 'b', 'c', 'd', 'e'], 'c', () => 0);
  assert.equal(r.hide.length, 2);
  assert.ok(!r.hide.includes('c'));
  assert.equal(startWord(r.wallet, ['a', 'b', 'c'], 'c').hide.length, 0, 'spent');
});

test("the run's best total is a local record per language + mode + length", () => {
  const mem = new Map();
  globalThis.window = { localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } };
  assert.deepEqual(saveCoinBest('es', 'lineup', 10, 900), { best: 0, isNew: true });
  assert.deepEqual(saveCoinBest('es', 'lineup', 10, 800), { best: 900, isNew: false });
  assert.equal(readCoinBest('fr', 'lineup', 10), 0);
});

test('the shop stays shut when nothing in it can be bought (a struggling student is never walled by greyed buttons)', () => {
  const broke = { ...createWallet(), answers: 5, coins: 0 };
  assert.equal(shopDue(broke, RUSH_COINS), false);
  const cheapest = Math.min(...RUSH_COINS.items.map((i) => i.price));
  assert.equal(shopDue({ ...broke, coins: cheapest - 1 }, RUSH_COINS), false);
  assert.equal(shopDue({ ...broke, coins: cheapest }, RUSH_COINS), true);
});
