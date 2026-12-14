// e2e/first-visit-cold.spec.js (dec14, perf/first-visit) — a cold first visit on a slow Chromebook must not spend the
// TYPE TO START splash on work nobody can see yet. Two fixes, each held here:
//  1. MenuXp's pooled pop animations are built LAZILY (a slot's WAAPI animation on its first use, then reused). Built
//     all at once on mount it was ~150 el.animate() calls inside the commit that shows the splash, and again when the
//     menu mounted. Now mounting builds only the handful of one-node effects (level-up, burst, stamps, crit shake).
//  2. The rarity index (words.recall, 100 KB + a Map build) waits until the splash and the fight-card intro are gone.
// Both keep the splash keys working: typing still lights the gate pips and still pops on the menu.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';

// el.animate() calls made by the time the splash is up and settled, before any key. The eager pools alone were 4 x 28 +
// 32 = 144 (pops, letters, rings, sparks, shards); a generous ceiling the eager pools would blow straight past.
const MOUNT_ANIMATE_CEILING = 60;

test('first visit: no eager pop pools, no rarity fetch under the splash; the gate still works', async ({ page }) => {
  await page.addInitScript(() => {
    window.__animateCalls = 0;
    const orig = Element.prototype.animate;
    Element.prototype.animate = function (...args) { window.__animateCalls += 1; return orig.apply(this, args); };
  });
  const recall = [];
  page.on('request', (r) => { if (/words\.recall/i.test(r.url())) recall.push(r.url()); });
  await installBackendMock(page);
  await page.goto('/');
  await page.locator('.splash-screen').waitFor();
  await expect(page.getByText(/TYPE TO START/i)).toBeVisible();
  // long enough for the load event + an idle slot (the old preload fired here) and every mount effect
  await page.waitForTimeout(3500);

  const calls = await page.evaluate(() => window.__animateCalls);
  expect(calls, 'el.animate() calls before the first key (the pop pools must be lazy)').toBeLessThan(MOUNT_ANIMATE_CEILING);
  expect(await page.locator('.splash-screen').count(), 'still on the splash').toBe(1);
  expect(recall, 'the rarity index is not fetched while the splash is up').toEqual([]);

  // the gate still counts keys (a throw in the lazy pop path would leave every pip dark)
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const k of 'start') { await page.keyboard.press(k); await page.waitForTimeout(120); }
  await expect.poll(() => page.locator('.splash-screen').count(), { timeout: 10000 }).toBe(0);
  expect(errors, 'no page errors while typing the gate').toEqual([]);

  // once the menu is up the index loads after all, and a menu key still pops
  await expect.poll(() => recall.length, { timeout: 20000, message: 'rarity index loads once the menu is up' }).toBeGreaterThan(0);
  await expect.poll(() => page.locator('.intro-overlay').count(), { timeout: 15000 }).toBe(0);
  await page.keyboard.press('q');
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.menu-xp-pop')]
    .some((el) => el.getAnimations().some((a) => a.playState === 'running'))), { timeout: 5000 }).toBe(true);
  expect(errors).toEqual([]);
});
