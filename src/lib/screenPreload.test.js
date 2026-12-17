// screenPreload.test.js — the menu's intent preload: one listener set, once per screen, never throws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preloadScreen, installNavPreload, __SCREEN_PRELOAD } from './screenPreload.js';

const fakeDoc = () => {
  const on = new Map();
  return {
    on,
    addEventListener: (t, fn) => on.set(t, fn),
    removeEventListener: (t) => on.delete(t),
  };
};
const target = (nav) => ({ closest: (sel) => (sel === '[data-nav]' && nav ? { getAttribute: () => nav } : null) });

test('every side screen the film covers has a plan', () => {
  for (const nav of ['leaderboard', 'shop', 'gears', 'stats', 'contracts', 'profile']) assert.ok(__SCREEN_PRELOAD.PLAN[nav], nav);
});

test('a screen preloads once per page; an unknown button starts nothing; nothing throws', async () => {
  const first = preloadScreen('stats');
  assert.ok(first.length >= 1, 'the body import (and any registered preloader) started');
  assert.deepEqual(preloadScreen('stats'), [], 'the second intent is free');
  assert.deepEqual(preloadScreen('credits'), []);
  await Promise.all(first); // a failed import (no bundler here) is swallowed
});

test('installNavPreload: hover / focus / press on a [data-nav] button preloads it; uninstall removes every listener', () => {
  const doc = fakeDoc();
  const off = installNavPreload(doc);
  assert.deepEqual([...doc.on.keys()].sort(), ['focusin', 'pointerdown', 'pointerover', 'touchstart']);
  doc.on.get('pointerover')({ target: target('shop') });
  assert.ok(__SCREEN_PRELOAD.started.has('shop'));
  doc.on.get('pointerdown')({ target: target(null) }); // not a menu button: ignored
  doc.on.get('touchstart')({ target: {} }); // a target without closest (text node): ignored
  off();
  assert.equal(doc.on.size, 0);
});
