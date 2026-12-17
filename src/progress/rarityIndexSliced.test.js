// The time-sliced rarity build (dec16, intro long tasks) must give EXACTLY the Map the one-shot build gives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRarityIndex } from './rarity.js';
import { buildSliced } from './rarityIndex.js';

test('buildSliced matches buildRarityIndex: same keys, same first-occurrence ranks', async () => {
  const words = [];
  for (let i = 0; i < 60000; i++) words.push(i % 7 === 3 ? '' : `w${i % 45000}`); // blanks + duplicates (first wins)
  const text = words.join(' ');
  const a = buildRarityIndex(text.split(' '));
  const b = await buildSliced(text);
  assert.equal(b.size, a.size);
  for (const [k, v] of a) assert.equal(b.get(k), v, k);
});

test('buildSliced: double / trailing spaces rank like split(\' \')', async () => {
  const text = 'a  b c a ';
  const a = buildRarityIndex(text.split(' '));
  const b = await buildSliced(text);
  assert.deepEqual([...b], [...a]);
});

test('buildSliced: empty list resolves to an empty Map', async () => {
  assert.equal((await buildSliced('')).size, 0);
});
