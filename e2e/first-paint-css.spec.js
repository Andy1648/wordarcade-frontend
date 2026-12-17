// e2e/first-paint-css.spec.js (dec16, perf/first-paint): the entry stylesheet no longer blocks the boot shell, and main.jsx
// mounts React once window.__cssReady settles (vite.config.js asyncEntryCssPlugin). Gating the mount must never blank the app:
//  (a) the sheet finished BEFORE main.jsx ran (cache / fast link): no load event comes later, so the mount is immediate;
//  (b) the sheet FAILS (404, a school filter): onerror releases the mount at once, not after the cap;
//  (c) the sheet HANGS: the styled boot shell holds the screen, and the 15 s cap mounts the app anyway.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';

const ENTRY_CSS = /\/assets\/index-[^/]+\.css$/;
const ENTRY_JS = /\/assets\/index-[^/]+\.js$/;

// when (page clock) the first React screen replaced the boot shell, and the entry sheet's state at that moment
async function watchMount(page) {
  await page.addInitScript(() => {
    window.__mount = null;
    new MutationObserver((_m, obs) => {
      const root = document.getElementById('root');
      if (root && root.firstElementChild && !root.querySelector('.boot')) {
        const link = document.querySelector('link[rel=stylesheet][href*="/assets/index-"]');
        window.__mount = { t: performance.now(), media: link && link.media };
        obs.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
}
const mount = (page) => page.evaluate(() => window.__mount);
const resEnd = (page, re) => page.evaluate((src) => {
  const e = performance.getEntriesByType('resource').find((r) => new RegExp(src).test(r.name));
  return e ? e.responseEnd : null;
}, re.source);

test.beforeEach(async ({ page }) => {
  await installBackendMock(page);
  await watchMount(page);
});

test('(a) sheet already in before main.jsx runs: React mounts at once, sheet applied', async ({ page }) => {
  // the app JS is held until well after the sheet has landed, like a cached sheet on a slow script
  await page.route(ENTRY_JS, async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
  await page.goto('/');
  await expect.poll(() => mount(page), { timeout: 15000 }).not.toBeNull();
  const m = await mount(page);
  const cssEnd = await resEnd(page, ENTRY_CSS);
  const jsEnd = await resEnd(page, ENTRY_JS);
  expect(cssEnd, 'precondition: the sheet finished before the app script').toBeLessThan(jsEnd);
  expect(m.media, 'the sheet had flipped to all when React mounted').toBe('all');
  expect(m.t - jsEnd, 'mounted right after the script ran, no wait for a load event that already fired').toBeLessThan(2000);
});

test('(b) sheet fails (404 / filtered): React mounts at once, not after the 15 s cap', async ({ page }) => {
  await page.route(ENTRY_CSS, (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/');
  await expect.poll(() => mount(page), { timeout: 10000 }).not.toBeNull();
  const m = await mount(page);
  const jsEnd = await resEnd(page, ENTRY_JS);
  expect(m.t - jsEnd, 'onerror released the mount').toBeLessThan(2000);
  expect(m.t, 'well inside the cap').toBeLessThan(10000);
});

test('(c) sheet hangs: the boot shell holds the screen, the 15 s cap mounts the app', async ({ page }) => {
  test.setTimeout(60000);
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route(ENTRY_CSS, async (route) => { await held; await route.continue().catch(() => {}); });
  await page.goto('/', { waitUntil: 'commit' }); // the load event waits on the held sheet
  await page.waitForTimeout(5000);
  // what the player sees during the cap: the inline-styled boot shell (dark page, pink title, creeping bar), never white
  expect(await mount(page), 'not mounted while the sheet is still loading').toBeNull();
  const shell = await page.evaluate(() => {
    const t = document.querySelector('.boot-t');
    return { bg: getComputedStyle(document.querySelector('.boot')).backgroundColor, title: t && getComputedStyle(t).color, h: t && t.getBoundingClientRect().height };
  });
  expect(shell.bg).toBe('rgb(13, 6, 24)');
  expect(shell.title).toBe('rgb(255, 79, 163)');
  expect(shell.h).toBeGreaterThan(20);
  await expect.poll(() => mount(page), { timeout: 15000 }).not.toBeNull();
  const m = await mount(page);
  expect(m.t, 'the cap fired').toBeGreaterThan(14500);
  expect(m.t).toBeLessThan(20000);
  release();
});
