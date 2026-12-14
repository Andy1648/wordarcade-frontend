// Every hero a leaderboard row can wear has its small head copy (headSrc.js), and it really is small.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { ALL_HEROES } from './cast.js';
import { headSrc } from './headSrc.js';

const file = (src) => new URL(`../../public${src}`, import.meta.url);

test('every hero has a small head copy under 20 KB', () => {
  for (const h of ALL_HEROES) {
    const src = headSrc(h.id);
    assert.ok(existsSync(file(src)), `${h.id}: ${src} is missing. Run: python -I scripts/hero-heads.py && node scripts/art-manifest.mjs`);
    assert.ok(statSync(file(src)).size < 20_000, `${h.id}: ${src} is too big for a 40 px head`);
  }
});
