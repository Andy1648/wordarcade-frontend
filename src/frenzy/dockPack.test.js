import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PACK_BANDS, packFrom, dockPacked } from './dockPack.js';

// a tiny matcher for the three band queries: (min-width), (min-height), (max-height) in px
const at = (w, h) => (q) => [...q.matchAll(/\((min|max)-(width|height):\s*(\d+)px\)/g)].every(([, m, d, v]) => {
  const x = d === 'width' ? w : h;
  return m === 'min' ? x >= +v : x <= +v;
});

test('pack bands: from 3 up to 690px tall, 4 up to 879px, 6 from 880px; never under 1200px wide', () => {
  assert.equal(packFrom(at(1366, 625)), 3);
  assert.equal(packFrom(at(1280, 610)), 3);
  assert.equal(packFrom(at(1200, 690)), 3);
  assert.equal(packFrom(at(1200, 691)), 4);
  assert.equal(packFrom(at(1920, 743)), 4);
  assert.equal(packFrom(at(1920, 879)), 4);
  assert.equal(packFrom(at(1920, 880)), 6);
  assert.equal(packFrom(at(1920, 1080)), 6);
  assert.equal(packFrom(at(1199, 700)), Infinity);
  assert.equal(dockPacked(2, at(1366, 625)), false);
  assert.equal(dockPacked(3, at(1366, 625)), true);
  assert.equal(dockPacked(5, at(1920, 1080)), false);
  assert.equal(dockPacked(7, at(1920, 1080)), true);
});

test('the bands cover every height >= 1200px wide exactly once', () => {
  for (let h = 300; h <= 2200; h++) assert.equal(PACK_BANDS.filter((b) => at(1400, h)(b.query)).length, 1, `h=${h}`);
});

test('BoostDock.css keeps no pack threshold of its own (the rule lives in dockPack.js)', () => {
  const css = readFileSync(new URL('./BoostDock.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /data-n=/);
  assert.match(css, /\.boost-dock\[data-pack\]/);
});
