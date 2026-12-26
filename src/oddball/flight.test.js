import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gainFor, flightMs, travelAt, heightAt, flightHeight } from './flight.js';
import { displayName } from './display.js';
import { nearMiss } from './judge.js';
import { GAMES, ALWAYS_SHOWN } from '../gameData.js';
import { pickMenuModes } from '../progress/menuModes.js';

test('distance: points x 10 m, a bounce 40%, a BONK half, nothing capped', () => {
  assert.equal(gainFor(100), 1000);
  assert.equal(gainFor(60, 1), 240);
  assert.equal(gainFor(100, 0, true), 500);
  assert.equal(gainFor(0), 0);
});

test('airtime is the same for every answer, so everybody gets the same bounce window', () => {
  assert.equal(flightMs(10), flightMs(100));
  assert.ok(flightMs(100, 1) < flightMs(100));
  assert.ok(flightMs(0) < 1000, 'a dud is over quickly');
  assert.equal(travelAt(0), 0);
  assert.equal(travelAt(1), 1);
});

test('answer names: no capital after the apostrophe in "Its" or "Ritas", real names (O-Neal) keep theirs', () => {
  assert.equal(displayName("it's a small world"), "It's A Small World");
  assert.equal(displayName("rita's"), "Rita's");
  assert.equal(displayName("don't starve"), "Don't Starve");
  assert.equal(displayName("shaquille o'neal"), "Shaquille O'Neal");
  for (const s of ['FC Cincinnati', 'Apple TV', 'Henry VIII', 'PS5', 'DVDs', 'Mr Mole', 'Dr. Pepper', 'Honey BBQ', 'ID Card', 'Ai Sugiyama', 'Among Us', 'La Croix']) assert.equal(displayName(s.toLowerCase()), s);
  assert.equal(displayName('Attack on Titan'), 'Attack on Titan');
  const dir = new URL('./lists/', import.meta.url);
  const wrong = [];
  for (const f of readdirSync(dir)) {
    const l = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    if (l.t) continue; // the 60 ODDBALL-only topics come with their own capitals ("Attack on Titan")
    for (const d of l.d) if (displayName(d.toLowerCase()) !== d) wrong.push(`${f}: ${d}`);
  }
  assert.deepEqual(wrong, []);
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

test('a flight never rises over the room under the word, launch kick included (dec25 overlap)', () => {
  for (const cap of [6, 20, 40, 60, 96, 200]) {
    for (const first of [true, false]) {
      const arc = flightHeight(80, first ? 0 : 1);
      let top = 0;
      for (let i = 0; i <= 200; i++) top = Math.max(top, heightAt(i / 200, arc, cap, first));
      assert.ok(top <= cap + 1e-9, `cap ${cap} first ${first}: peak ${top}`);
    }
  }
  // a tall phone has room: the arc is untouched
  assert.equal(heightAt(0.5, 96, 400, true), 96 + 15);
  assert.ok(Math.abs(heightAt(1, 96, 40, true)) < 1e-9, 'it lands');
});
