// e2e/gears-reel-art.spec.js — THE GEARS REEL'S ART ON DEMAND (dec16 side-screen art pass). Opening GEARS fetched the painted
// glyph of every one of the reel's ~37 cells (~850K on Fast 3G; 7 on screen), and a spin's fresh strip still showed cells
// whose glyph was loading (87-133 blank frames per spin on Fast 3G). Now:
//   - at rest only the cells in the window draw their glyph; the off-screen cells are the same sized card without it;
//   - the ROLL button warms the whole rollable set (hover / focus / press), and the set also warms on its own once the
//     cells on screen have their art;
//   - a spin starts only once its strip's art is decoded (capped), so EVERY frame of a spin shows every passing cell's
//     glyph — checked here frame by frame with each glyph fetch held back, by mouse (hover first) and by a cold touch tap.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const LAND_AT = 38; // reelPlan.LAND_AT
const NEAR = 5; // Reel VISIBLE_CELLS
const SEED = {
  'taw.rollsOn': '1',
  'taw.seenMenu': '1',
  'taw.seenMenuSpotlight': '1',
  'taw.xp': JSON.stringify({ lv: 12, into: 0 }),
  'taw.marksRevealed': '1',
  'taw.marksOwned': '[]',
  'taw.marksSeen': '[]',
  'taw.wins': '50000000',
  'taw.gems': JSON.stringify({ v: 1, bal: 1000, peak: 12, streak: 0, mig: 1 }),
};

async function open(page, { glyphDelay = 0 } = {}) {
  await installBackendMock(page);
  if (glyphDelay) await page.route('**/gear/**', async (r) => { await new Promise((ok) => setTimeout(ok, glyphDelay)); await r.continue(); });
  await page.addInitScript((s) => {
    if (!sessionStorage.getItem('ra.seeded')) {
      sessionStorage.setItem('ra.seeded', '1');
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    }
    // has this glyph's art finished downloading? Every finished fetch, from a PerformanceObserver (it sees them all - the
    // resource-timing BUFFER stops at 250 and this app passes that). An SVG <image>'s own load event fires a task after it
    // is inserted even when its art is already in memory, and art an SVG <image> loaded never makes a probe Image()
    // complete, so neither can be the test.
    const done = new Set();
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) done.add(e.name); }).observe({ type: 'resource', buffered: true }); } catch { /* */ }
    window.__glyphReady = (href) => done.has(new URL(href, location.href).href);
  }, SEED);
  await page.goto('/?portal=1');
  await menuReady(page);
  await page.locator('.hp-nav.is-gears:visible').first().click();
  await page.locator('.rs-overlay').waitFor();
  await page.waitForTimeout(1500); // the pool's idle fill
}

const cellArt = (page) => page.evaluate(() => [...document.querySelectorAll('.rs-cell')].map((c, i) => ({
  i, mark: c.dataset.mark || null, img: !!c.querySelector('.mc-badge image'),
})));

// every animation frame while the reel moves: an on-window cell whose glyph is missing or still loading = BLANK
const watchSpin = (page) => page.evaluate(() => {
  const f = (window.__spin = { on: true, frames: 0, moving: 0, blank: [] });
  const win = document.querySelector('.rs-win');
  const track = document.querySelector('.rs-track');
  const tick = () => {
    if (!f.on) return;
    f.frames += 1;
    if (track.getAnimations().length) {
      f.moving += 1;
      const W = win.getBoundingClientRect();
      for (const c of document.querySelectorAll('.rs-cell[data-mark]')) {
        const r = c.getBoundingClientRect();
        if (r.right < W.left + 4 || r.left > W.right - 4) continue;
        const im = c.querySelector('.mc-badge image');
        const glyph = im || c.querySelector('.mc-badge g path');
        if (!glyph) f.blank.push(`${c.dataset.mark}:none`);
        else if (im && !window.__glyphReady(im.getAttribute('href'))) f.blank.push(`${c.dataset.mark}:loading`);
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const spinReport = (page) => page.evaluate(() => { const f = window.__spin; f.on = false; return { frames: f.frames, moving: f.moving, blank: [...new Set(f.blank)] }; });

test('at rest only the window draws its glyphs; the off-screen cells are sized cards without one', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  const cells = await cellArt(page);
  const far = cells.filter((c) => c.mark && Math.abs(c.i - LAND_AT) > NEAR);
  const near = cells.filter((c) => c.mark && Math.abs(c.i - LAND_AT) <= 2);
  expect(far.length, 'the reel has off-screen cells').toBeGreaterThan(20);
  expect(far.filter((c) => c.img), 'no off-screen cell draws (or fetches) its glyph at rest').toEqual([]);
  expect(near.every((c) => c.img), 'the cells under the pointer draw theirs').toBe(true);
  // the empty cells keep the card's box: same size as a drawn one
  const sizes = await page.evaluate(() => [...document.querySelectorAll('.rs-cell')].map((c) => Math.round(c.getBoundingClientRect().width)));
  expect(new Set(sizes).size).toBe(1);
});

test('a spin never shows a blank cell: mouse (hover warms), every glyph fetch held back 400 ms', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, { glyphDelay: 400 });
  const roll = page.locator('.rs-roll');
  await roll.hover();
  await watchSpin(page);
  await roll.click();
  await expect(page.locator('[data-testid="mark-roll-result"]')).toBeVisible({ timeout: 20_000 });
  const r = await spinReport(page);
  expect(r.moving, 'the reel spun').toBeGreaterThan(10);
  expect(r.blank, 'no frame of the spin shows a cell without its glyph').toEqual([]);
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('a spin never shows a blank cell: a cold tap (no hover), every glyph fetch held back 400 ms', async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, { glyphDelay: 400 });
    await watchSpin(page);
    await page.locator('.rs-roll').tap();
    await expect(page.locator('[data-testid="mark-roll-result"]')).toBeVisible({ timeout: 20_000 });
    const r = await spinReport(page);
    expect(r.moving, 'the reel spun').toBeGreaterThan(10);
    expect(r.blank, 'no frame of the spin shows a cell without its glyph').toEqual([]);
  });
});
