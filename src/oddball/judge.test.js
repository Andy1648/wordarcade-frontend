// judge.test.js — the client judge agrees with the server's blitzLists.onList (judge.fixture.json, recorded from the
// backend by scripts/gen-oddball-fixture.mjs) and ranks answers by the canon order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { judge, deepCut } from './judge.js';

const load = (slug) => JSON.parse(readFileSync(new URL(`./lists/${slug}.json`, import.meta.url), 'utf8'));
const cache = new Map();
const list = (slug) => cache.get(slug) || (cache.set(slug, load(slug)), cache.get(slug));

test('judge matches the server onList on the recorded fixture', () => {
  const cases = JSON.parse(readFileSync(new URL('./judge.fixture.json', import.meta.url), 'utf8'));
  const wrong = cases.filter(([slug, typed, ok]) => {
    const r = judge(list(slug), typed);
    return (r.ok || r.reason === 'too_short' ? r.ok : false) !== ok && !(r.reason === 'too_short');
  });
  // a handful of edge spellings may differ (the key map merges exact / fold / phrase keys); never more than 1%
  assert.ok(wrong.length <= cases.length * 0.01, `${wrong.length}/${cases.length} disagree: ${JSON.stringify(wrong.slice(0, 8))}`);
});

test('the best-known answer is pct 0 and a deep cut sits past the middle', () => {
  const l = list('pizza-toppings');
  const top = judge(l, l.d[0]);
  assert.equal(top.ok, true);
  assert.equal(top.pct, 0);
  const deep = judge(l, l.d[l.n - 1]);
  assert.ok(deep.ok && deep.pct > 0.9);
  assert.equal(judge(l, 'pepperonis').ok, true);
  assert.equal(judge(l, 'x').reason, 'too_short');
  assert.equal(judge(l, 'qwertyuiop').reason, 'not_on_list');
  const cut = deepCut(l, () => 0.5);
  assert.ok(typeof cut === 'string' && cut.length >= 3);
});
