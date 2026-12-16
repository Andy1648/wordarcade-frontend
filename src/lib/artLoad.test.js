// artLoad.test.js — the fade decision, and the plate list staying in step with its CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkMs, ART_SLOTS, FADE_MIN_MS, ART_ALT, artStem, altSvg } from './artLoad.js';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'theme', 'artSlots.css'), 'utf8');

test('no record of the file counts as cached: it appears, it never fades', () => {
  assert.equal(networkMs([]), 0);
  assert.equal(networkMs(null), 0);
  assert.ok(networkMs([]) < FADE_MIN_MS);
});

test('the latest record decides', () => {
  assert.equal(networkMs([{ duration: 900 }, { duration: 12 }]), 12);
});

test('every listed slot has its plate, and the plate list has no extra slot', () => {
  const slots = ART_SLOTS.split(',').map((s) => s.trim());
  for (const s of slots) assert.ok(css.includes(`${s}:not([data-art])`), s);
  assert.equal((css.match(/:not\(\[data-art\]\)/g) || []).length, slots.length);
});

test('the plate is static: no animation in the file', () => {
  assert.ok(!/animation|@keyframes|transition/.test(css));
});

test('a failed icon is matched by its file stem, sizes and versions stripped', () => {
  assert.equal(artStem('https://typeaword.com/icons/news-128.webp?v=3'), 'news');
  assert.equal(artStem('/icons/gears-v2-160.webp'), 'gears');
  assert.equal(artStem('/fx/heart-empty.webp'), 'heart-empty');
  assert.equal(artStem(null), '');
  for (const k of ['leaderboard', 'achievements', 'news', 'settings', 'wins', 'gems', 'gem', 'flame']) assert.ok(ART_ALT[k], k);
});

test('the stand-in is an inline SVG: words at 30/100 (≥13px from a 44px box), glyphs bigger, text escaped', () => {
  const w = decodeURIComponent(altSvg('BOARD', '#FFE94A'));
  assert.ok(w.startsWith('data:image/svg+xml,<svg') && w.includes("font-size='30'") && w.includes('>BOARD<'));
  assert.ok(30 / 100 * 44 >= 13);
  assert.ok(decodeURIComponent(altSvg('◆', '#2EFFE0')).includes("font-size='72'"));
  assert.ok(decodeURIComponent(altSvg('<b>', '#fff')).includes('&lt;b>'));
});
