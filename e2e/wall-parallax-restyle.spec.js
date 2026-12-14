// e2e/wall-parallax-restyle.spec.js — the menu wall's cursor parallax must restyle its three layers, never the wall (dec12 perf).
// It used to publish --mx / --my on the .wall-scene ROOT: an inherited custom property, so every glide frame restyled all
// ~410 wall nodes (at 4x CPU, 1.3-3.3 s of style work per 1.5 s of mouse movement — the pointer move that opens any overlay
// included). Now each layer gets its own transform. Guarded two ways: no custom property on the root, and a trace of a glide
// that never restyles the whole wall frame after frame.
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu } from './support/backendMock.js';

test.use({ reducedMotion: 'no-preference', hasTouch: false });

test('a mouse glide restyles the three layers, not the ~400-node wall', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.intro.seen']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.reveal', 'all');
    localStorage.removeItem('taw.reduceMotion');
  });
  await installBackendMock(page);
  await gotoMenu(page);
  await page.locator('.wall-scene.parallax-on').waitFor({ state: 'attached', timeout: 10000 });
  await page.waitForTimeout(1500);
  const wallNodes = await page.evaluate(() => document.querySelector('.wall-scene').getElementsByTagName('*').length);
  expect(wallNodes, 'the wall is big enough for this guard to mean something').toBeGreaterThan(250);

  await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
  await page.mouse.move(1200, 120, { steps: 6 });
  await page.waitForTimeout(900);
  await page.mouse.move(150, 650, { steps: 6 });
  await page.waitForTimeout(900);
  const ev = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
  const recalcs = ev.filter((e) => e.name === 'UpdateLayoutTree' && e.ph === 'X').map((e) => (e.args && e.args.elementCount) || 0);

  const state = await page.evaluate(() => {
    const root = document.querySelector('.wall-scene');
    return {
      rootVars: [...root.style].filter((p) => p.startsWith('--')),
      layers: [...document.querySelectorAll('.wall-parallax-layer')].map((e) => e.style.transform),
    };
  });
  expect(state.rootVars, 'no custom property on the wall root (it restyles every node under it)').toEqual([]);
  expect(state.layers.every((t) => /translate\(/.test(t)), `each layer carries its own transform: ${state.layers.join(' | ')}`).toBe(true);
  expect(state.layers[0], 'the deep layer keeps its edge-hiding scale').toMatch(/^scale\(1\.05\) translate\(/);
  expect(recalcs.length, 'the glide ran').toBeGreaterThan(3);
  // the old cost's signature: a recalc the size of the whole wall (its ~410 nodes plus a few), once per glide frame — 14 per
  // glide before the fix. A single larger recalc (the pointer coming to rest over a card) is hover, not the glide.
  const wholeWall = recalcs.filter((n) => n >= wallNodes - 5 && n <= wallNodes + 40);
  expect(wholeWall.length, `whole-wall recalcs during the glide (wall = ${wallNodes} nodes): ${recalcs.join(',')}`).toBeLessThan(2);
});
