// node --test — dec6: the MODERN words (words.modern.txt — slang / internet / brand words the reject log showed players typing)
// are accepted from the first run, and are acceptance-only: none rides RECALL, which is what the game generates and shows from.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const modern = read('./words.modern.txt').split(/\s+/).filter(Boolean);
const recall = new Set(read('./words.recall.txt').split(' '));

test('the modern list is lowercase a-z words of 3+ letters, no duplicates', () => {
  assert.ok(modern.length >= 150);
  for (const w of modern) assert.match(w, /^[a-z]{3,}$/, w);
  assert.equal(new Set(modern).size, modern.length);
});

test('words.js adds the modern list to the accept set', () => {
  const src = read('./words.js');
  assert.match(src, /modernRaw/);
  for (const w of ['larp', 'rizz', 'yeet', 'wordle', 'minecraft']) assert.ok(modern.includes(w), w);
});

test('acceptance only: nothing generated reads it (the reject-log words are not in RECALL)', () => {
  for (const w of ['larp', 'rizz', 'yeet', 'wordle', 'queef']) assert.equal(recall.has(w), false, w);
  assert.doesNotMatch(read('./chain.js') + read('./fuse.js'), /modern/);
});
