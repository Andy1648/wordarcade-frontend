// showcaseRead.test.js — the profile card's showcase read tells NONE from FAILED (dec12). A network error used to come
// back as null — the same as "this player has no showcase yet" — so a card that couldn't load showed "?" tiles as if
// there were nothing to show. GET-only: the fetch is a stub, nothing leaves the process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readShowcaseWith } from './showcase.js';

const BASE = 'https://lb.test.invalid';
const KEY = 'anon';
const answer = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('a row comes back as the row', async () => {
  const row = { profile_id: 'p1', gear1: 'mk-kraken' };
  assert.deepEqual(await readShowcaseWith(answer(200, [row]), BASE, KEY, 'p1'), { row, failed: false });
});

test('NONE: an empty answer, a 404 (the view not there yet), no backend — never "failed"', async () => {
  assert.deepEqual(await readShowcaseWith(answer(200, []), BASE, KEY, 'p1'), { row: null, failed: false });
  assert.deepEqual(await readShowcaseWith(answer(404, {}), BASE, KEY, 'p1'), { row: null, failed: false });
  assert.deepEqual(await readShowcaseWith(answer(200, []), '', KEY, 'p1'), { row: null, failed: false });
  assert.deepEqual(await readShowcaseWith(null, BASE, KEY, 'p1'), { row: null, failed: false });
});

test('FAILED: a thrown fetch (offline), a 5xx, a 401, a body that is not a list', async () => {
  const offline = async () => { throw new TypeError('Failed to fetch'); };
  assert.deepEqual(await readShowcaseWith(offline, BASE, KEY, 'p1'), { row: null, failed: true });
  assert.deepEqual(await readShowcaseWith(answer(503, {}), BASE, KEY, 'p1'), { row: null, failed: true });
  assert.deepEqual(await readShowcaseWith(answer(401, {}), BASE, KEY, 'p1'), { row: null, failed: true });
  assert.deepEqual(await readShowcaseWith(answer(200, { message: 'x' }), BASE, KEY, 'p1'), { row: null, failed: true });
});

test('it only ever GETs the one player\'s row', async () => {
  const seen = [];
  const spy = async (url, init) => { seen.push([url, init && init.method]); return { ok: true, status: 200, json: async () => [] }; };
  await readShowcaseWith(spy, BASE, KEY, 'p 1');
  assert.equal(seen.length, 1);
  assert.equal(seen[0][1], undefined, 'no method = GET');
  assert.match(seen[0][0], /profile_showcase\?select=\*&profile_id=eq\.p%201$/);
});
