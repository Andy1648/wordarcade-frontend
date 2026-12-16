// acceptSet.test.js — the parted accept set answers exactly like one big Set (dec16, Chromebook feel).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AcceptSet } from './acceptSet.js';
import { createChainEngine } from './chain.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('base + parts: has / size / iteration match one Set, base words first', () => {
  const a = new AcceptSet(new Set(['cat', 'dog']));
  const part = new Set(['emu', 'yak']);
  a.addPart(part);
  a.addPart(part); // the same part twice (still filling) is listed once
  assert.equal(a.parts.length, 1);
  for (const w of ['cat', 'dog', 'emu', 'yak']) assert.ok(a.has(w), w);
  assert.ok(!a.has('cow'));
  assert.equal(a.size, 4);
  assert.deepEqual([...a], ['cat', 'dog', 'emu', 'yak']);
  a.add('emu'); // already in a part: never duplicated into the base
  a.add('owl');
  assert.equal(a.size, 5);
});

test('the real extension merged in parts accepts the same words as one merged Set', () => {
  const recall = read('./words.recall.txt').split(' ');
  const base = new Set(recall);
  for (const w of read('./words.accept.txt').split(' ')) base.add(w);
  const merged = new Set(base);
  const a = new AcceptSet(new Set(base));
  const ext = read('./words.accept-ext.txt').split(' ').filter(Boolean);
  let part = null; // the words.js merge: a part is listed when opened and fills across slices
  for (const w of ext) {
    merged.add(w);
    if (a.has(w)) continue;
    if (!part || part.size >= 6000) a.addPart((part = new Set()));
    part.add(w);
  }
  assert.ok(a.parts.length <= Math.ceil(ext.length / 6000), 'few parts');
  assert.equal(a.size, merged.size);
  for (let i = 0; i < ext.length; i += 997) assert.ok(a.has(ext[i]), ext[i]);
  const eng = createChainEngine({ accept: a, topCommon: recall.slice(0, 3000), rng: () => 0.5 });
  assert.ok(eng, 'CHAIN engine takes it');
});
