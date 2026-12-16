// NEVER A SCREEN WITHOUT ITS STYLESHEET (dec14 fix/css-race).
//
// App's idle warm import()s the menu overlays' modules (LeaderboardV2, ShopV2, …) on the first gesture, and each is
// ALSO a lazyWithReload() in its parent screen. Vite's preload helper waits for a chunk's CSS only on the import()
// that inserts the <link>, so the second one resolved as soon as the JS was in: a screen opened mid-warm mounted
// UNSTYLED until its sheet landed (~3.6 s on a held sheet: browser-default buttons, a full-size mascot, the page
// scrolling). chunkReload.js now waits for any stylesheet still loading (capped, released on a CSS error).
//
// The guard: hold the screen's stylesheet, let the warm request it, open the screen, and sample every frame. The
// screen's root may not exist while its stylesheet is still loading. A sheet that FAILS must not hold the screen
// back past the cap.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';

test.use({ viewport: { width: 1366, height: 768 } });

const HOLD_MS = 2500;
const SCREENS = [
  { name: 'leaderboard', nav: 'leaderboard', css: /\/assets\/LeaderboardV2-[^/]+\.css$/, root: '.lb2' },
  { name: 'shop', nav: 'shop', css: /\/assets\/ShopV2-[^/]+\.css$/, root: '.sp2' },
];

async function boot(page) {
  await installBackendMock(page);
  await mockBoard(page, [], { caps: true, econ: true, boardEcon: true, weekly: true, season2: true });
}

// every frame from now: does the root exist, and is its own stylesheet loaded yet?
async function sample(page, s) {
  await page.evaluate(({ root, css }) => {
    const re = new RegExp(css);
    window.__frames = [];
    const t0 = performance.now();
    const tick = () => {
      const el = document.querySelector(root);
      const links = [...document.querySelectorAll('link[rel=stylesheet]')].filter((l) => re.test(l.href));
      const styled = links.length > 0 && links.every((l) => !!l.sheet);
      window.__frames.push({ t: Math.round(performance.now() - t0), mounted: !!el, styled, pos: el ? getComputedStyle(el).position : '' });
      if (performance.now() - t0 < 6000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, { root: s.root, css: s.css.source });
}

for (const s of SCREENS) {
  test(`${s.name} opened mid-warm never renders without its stylesheet`, async ({ page }) => {
    await boot(page);
    let asked = 0;
    await page.route(s.css, async (route) => {
      asked = Date.now();
      await new Promise((r) => setTimeout(r, HOLD_MS));
      await route.continue();
    });
    await page.goto('/?portal=1&season2=1');
    await menuReady(page, 30000);
    await page.mouse.move(40, 40);
    await page.mouse.move(60, 60); // the first gesture starts App's warm
    await expect.poll(() => asked, { timeout: 20000, message: `the warm requested ${s.name}'s stylesheet` }).toBeGreaterThan(0);
    await page.waitForTimeout(300); // its JS is in, its CSS still held
    await sample(page, s);
    await navControl(page, s.nav).first().click();
    await page.waitForTimeout(HOLD_MS + 1500);
    const frames = await page.evaluate(() => window.__frames);
    const bare = frames.filter((f) => f.mounted && !f.styled);
    expect(bare.map((f) => `${f.t}ms ${f.pos}`), `${s.name} mounted before its stylesheet loaded`).toEqual([]);
    await expect(page.locator(s.root)).toBeVisible();
    expect(await page.locator(s.root).evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
  });
}

// A sheet the screen waits on that FAILS releases it at once, not after the cap. (A failed chunk normally reloads the tab
// once, chunkReload.js reloadOnceForStaleChunk: that retry is marked spent here, as on a second failure in one tab.)
test('a stylesheet that FAILS mid-wait releases the screen at once, not after the cap', async ({ page }) => {
  await boot(page);
  await page.addInitScript(() => { try { sessionStorage.setItem('taw.chunkReload', '1'); } catch { /* storage blocked */ } });
  const FAIL_AFTER_MS = 1500;
  let asked = 0;
  let failedAt = 0;
  await page.route(/\/assets\/LeaderboardV2-[^/]+\.css$/, async (route) => {
    asked = Date.now();
    await new Promise((r) => setTimeout(r, FAIL_AFTER_MS));
    failedAt = Date.now();
    await route.abort();
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page, 30000);
  await page.mouse.move(40, 40);
  await page.mouse.move(60, 60); // the warm requests the board's sheet, which will fail
  await expect.poll(() => asked, { timeout: 20000 }).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  await navControl(page, 'leaderboard').first().click();
  await page.locator('.lb2').waitFor({ state: 'attached', timeout: 8000 });
  const mountedAt = Date.now();
  expect(failedAt, 'the sheet failed before the board mounted (the board waited on it)').toBeGreaterThan(0);
  expect(mountedAt - failedAt, 'released by the error, not by the 3 s cap').toBeLessThan(1500);
});
