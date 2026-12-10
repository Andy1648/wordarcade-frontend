import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gainFor, flightMs, travelAt } from './flight.js';
import { nearMiss } from './judge.js';
import { GAMES, ALWAYS_SHOWN } from '../gameData.js';
import { pickMenuModes } from '../progress/menuModes.js';

test('distance: points x 10 m, a bounce 40%, a BONK half, nothing capped', () => {
  assert.equal(gainFor(100), 1000);
  assert.equal(gainFor(60, 1), 240);
  assert.equal(gainFor(60, 4), 240); // every bounce pays the same share; only the window shrinks
  assert.equal(gainFor(100, 0, true), 500);
  assert.equal(gainFor(0), 0);
});

test('each flight in a chain is shorter, so the bounce window closes by itself', () => {
  const chain = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => flightMs(60, n));
  for (let i = 1; i < chain.length; i++) assert.ok(chain[i] < chain[i - 1]);
  assert.ok(chain[8] < 700);
  assert.ok(flightMs(100) > flightMs(10), 'a rare answer stays up longer');
  assert.equal(travelAt(0), 0);
  assert.equal(travelAt(1), 1);
});

test('near miss: one letter off is offered, anything further is not', () => {
  const list = JSON.parse(readFileSync(new URL('./lists/pizza-toppings.json', import.meta.url), 'utf8'));
  assert.equal(nearMiss(list, 'peperoni'), 'Pepperoni'); // missed letter
  assert.equal(nearMiss(list, 'pepperonni'), 'Pepperoni'); // extra
  assert.equal(nearMiss(list, 'peppreoni'), 'Pepperoni'); // swapped
  assert.equal(nearMiss(list, 'zzqxv'), null);
  assert.equal(nearMiss(list, 'ham'), null); // too short to guess at
});

test('ODDBALL is the 3rd card whatever this browser plays most', () => {
  assert.deepEqual(GAMES.slice(0, 3).map((g) => g.id), ['word-bomb', 'category-blitz', 'oddball']);
  const picks = Object.fromEntries(GAMES.filter((g) => g.id !== 'oddball').map((g) => [g.id, 50]));
  assert.equal(pickMenuModes({ games: GAMES, picks, pinned: ALWAYS_SHOWN }).shown[2].id, 'oddball');
});
