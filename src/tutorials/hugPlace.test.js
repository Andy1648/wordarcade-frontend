// hugPlace.test.js — a menu tip's line hugs its tile: touching the ring, on screen, never on the ring, covering as
// little of the menu as it can (node:test, pure geometry).
import test from 'node:test';
import assert from 'node:assert/strict';
import { hugPlace, HUG_GAP, HUG_EDGE } from './hugPlace.js';

const ring = { left: 20, top: 30, right: 120, bottom: 130 }; // a rail tile, top-left
const forms = [{ mw: null, w: 700, h: 120 }, { mw: 460, w: 440, h: 170 }];
const gapTo = (b) => Math.max(0, ring.left - (b.left + b.w), b.left - ring.right, ring.top - (b.top + b.h), b.top - ring.bottom);
const hits = (b, o) => Math.min(b.left + b.w, o.right) > Math.max(b.left, o.left) && Math.min(b.top + b.h, o.bottom) > Math.max(b.top, o.top);

test('beside the ring, on screen, never on it', () => {
  const p = hugPlace(ring, forms, [], 1366, 768);
  assert.ok(p);
  assert.ok(gapTo(p) <= HUG_GAP * 1.5, `touches the ring (gap ${gapTo(p)})`);
  assert.ok(!hits(p, ring), 'not on the ring');
  assert.ok(p.left >= HUG_EDGE && p.top >= HUG_EDGE && p.left + p.w <= 1366 - HUG_EDGE && p.top + p.h <= 768 - HUG_EDGE);
  assert.equal(p.mw, null, 'nothing in the way: the widest form');
});

test('it takes the side with nothing under it', () => {
  // the whole band right of the tile is text; below the tile is free
  const wall = { left: 130, top: 0, right: 1366, bottom: 140 };
  const p = hugPlace(ring, forms, [wall], 1366, 768);
  assert.equal(p.covered, 0);
  assert.ok(p.top >= ring.bottom, 'below the tile');
});

test('crowded everywhere: still beside the tile, covering the least', () => {
  const obstacles = [{ left: 0, top: 0, right: 1366, bottom: 768 }];
  const p = hugPlace(ring, forms, obstacles, 1366, 768);
  assert.ok(p && gapTo(p) <= HUG_GAP * 1.5);
  assert.equal(p.mw, 460, 'the form that covers the least area (440x170 < 700x120)');
});

test('no form fits beside the ring on screen → null', () => {
  assert.equal(hugPlace(ring, [{ mw: null, w: 2000, h: 900 }], [], 1366, 768), null);
});
