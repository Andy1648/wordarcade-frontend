// screenArt.test.js — the on-intent art lists stay true (dec18 perf/art-on-intent). node --test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREEN_ART, preloadScreenArt, __SCREEN_ART } from './screenArt.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const SRC = walk(path.join(ROOT, 'src'))
  .filter((f) => /\.(jsx?|css)$/.test(f) && !/\.test\.js$/.test(f) && !/screenArt\.js$/.test(f))
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n');

test('every on-intent image exists in public/ (a rename must update the list)', () => {
  for (const [nav, list] of Object.entries(SCREEN_ART)) {
    for (const url of list) assert.ok(fs.existsSync(path.join(ROOT, 'public', url)), `${nav}: ${url} is not in public/`);
  }
});

test('every on-intent image is still used by the app (no bytes for art nothing paints)', () => {
  for (const [nav, list] of Object.entries(SCREEN_ART)) {
    for (const url of list) {
      const dir = url.slice(0, url.lastIndexOf('/') + 1);
      const file = url.slice(dir.length);
      // the full path, the file name, or its family (a templated path such as `/fx/shine-${tier}.svg` or `/art/rolls/`)
      const family = `${dir}${file.split('-')[0]}-`;
      const used = SRC.includes(url) || SRC.includes(file) || SRC.includes(family) || SRC.includes(`'${dir}'`) || /vessel-/.test(file);
      assert.ok(used, `${nav}: ${url} is not referenced anywhere in src/`);
    }
  }
});

test('the lists have no duplicates and stay small', () => {
  for (const [nav, list] of Object.entries(SCREEN_ART)) {
    assert.equal(new Set(list).size, list.length, `${nav}: a duplicate`);
    assert.ok(list.length <= 24, `${nav}: keep the on-intent list to what paints on open`);
  }
});

test('the art starts once per screen per page', () => {
  __SCREEN_ART.started.clear();
  const made = [];
  const make = () => { const o = { decoding: '', fetchPriority: 'auto' }; made.push(o); return o; };
  const first = preloadScreenArt('gears', make);
  assert.equal(first.length, SCREEN_ART.gears.length);
  assert.ok(made.every((m) => m.fetchPriority === 'auto'), 'default priority: a low hint pinned the art behind the code');
  assert.deepEqual(preloadScreenArt('gears', make), [], 'a second hover starts nothing');
  assert.deepEqual(preloadScreenArt('nope', make), []);
});
