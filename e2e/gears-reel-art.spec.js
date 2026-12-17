// e2e/gears-reel-art.spec.js — THE GEARS REEL'S ART ON DEMAND (dec16 side-screen art pass). Opening GEARS fetched the painted
// glyph of every one of the reel's ~37 cells (~850K on Fast 3G; 7 on screen), and a spin's fresh strip still showed cells
// whose glyph was loading (87-133 blank frames per spin on Fast 3G). Now:
//   - at rest only the cells in the window draw their glyph; the off-screen cells are the same sized card without it;
//   - the ROLL button warms the whole rollable set (hover / focus / press), and the set also warms on its own once the
//     cells on screen have their art;
//   - a spin starts AT ONCE (tap → reel moving ≤ 1.2 s). Its art is fetched in the order the reel needs it — the landing
//     cell and the cells it slows over first — and until that art is decoded the reel HOLDS its launch speed (a loop of
//     the blur). A passing cell whose art is not in yet shows a flat TOKEN, never a hole; the cells the reel slows over
//     (the landing cell, 7 before it, 4 after) are NEVER a token or a loading glyph — checked frame by frame, with each
//     glyph fetch held back 1.5 s, by mouse (hover first) and by a cold touch tap.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const LAND_AT = 38; // reelPlan.LAND_AT
const NEAR = 5; // Reel VISIBLE_CELLS
const SLOW_FROM = LAND_AT - 7; // reelPlan NEED_BEFORE: from this cell on the reel is slowing — art only, never a token
const GLYPH_DELAY = 1500; // per glyph: the landing art is late, so the reel must hold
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

// every animation frame while the reel moves: an on-window cell with no glyph AND no token = a HOLE (never allowed);
// a cell the reel slows over (index ≥ SLOW_FROM) showing a token or a still-loading glyph = LATE (never allowed)
const watchSpin = (page) => page.evaluate((SLOW) => {
  const f = (window.__spin = { on: true, frames: 0, moving: 0, tokens: 0, hole: [], late: [], tap: null, moveAt: null });
  const win = document.querySelector('.rs-win');
  const track = document.querySelector('.rs-track');
  const btn = document.querySelector('.rs-roll');
  const press = () => { if (f.tap == null) f.tap = performance.now(); };
  btn.addEventListener('pointerdown', press, true);
  btn.addEventListener('click', press, true);
  const cells = [...track.querySelectorAll('.rs-cell')];
  const tick = () => {
    if (!f.on) return;
    f.frames += 1;
    if (track.getAnimations().length) {
      if (f.moveAt == null) f.moveAt = performance.now();
      f.moving += 1;
      const W = win.getBoundingClientRect();
      cells.forEach((c, i) => {
        if (!c.dataset.mark) return;
        const r = c.getBoundingClientRect();
        if (r.right < W.left + 4 || r.left > W.right - 4) return;
        const im = c.querySelector('.mc-badge image');
        const token = c.querySelector('.mc-badge .mb-token');
        const glyph = im || c.querySelector('.mc-badge g path');
        if (token) f.tokens += 1;
        if (!glyph && !token) f.hole.push(`${i}:${c.dataset.mark}`);
        if (i >= SLOW && (token || (im && !window.__glyphReady(im.getAttribute('href'))))) f.late.push(`${i}:${c.dataset.mark}:${token ? 'token' : 'loading'}`);
      });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, SLOW_FROM);
const spinReport = (page) => page.evaluate(() => {
  const f = window.__spin;
  f.on = false;
  return { frames: f.frames, moving: f.moving, tokens: f.tokens, hole: [...new Set(f.hole)], late: [...new Set(f.late)], startMs: f.tap != null && f.moveAt != null ? Math.round(f.moveAt - f.tap) : null };
});
const expectClean = (r) => {
  expect(r.moving, 'the reel spun').toBeGreaterThan(10);
  expect(r.startMs, 'tap → the reel moving').not.toBeNull();
  expect(r.startMs, 'tap → the reel moving ≤ 1.2 s').toBeLessThanOrEqual(1200);
  expect(r.hole, 'no frame shows a cell with neither its glyph nor a token').toEqual([]);
  expect(r.late, 'no frame of the slow-down / landing shows a token or a loading glyph').toEqual([]);
};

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

test('mouse (hover warms): the reel moves within 1.2 s and never slows over a missing glyph, every glyph held back 1.5 s', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, { glyphDelay: GLYPH_DELAY });
  const roll = page.locator('.rs-roll');
  await roll.hover();
  await watchSpin(page);
  await roll.click();
  await expect(page.locator('[data-testid="mark-roll-result"]')).toBeVisible({ timeout: 30_000 });
  const r = await spinReport(page);
  console.log('reel-art mouse', JSON.stringify({ ...r, hole: r.hole.length, late: r.late.length }));
  expectClean(r);
  expect(r.tokens, 'the art was late, so the blur showed tokens (the hold really ran)').toBeGreaterThan(0);
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('a cold tap (no hover): the reel moves within 1.2 s and never slows over a missing glyph, every glyph held back 1.5 s', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, { glyphDelay: GLYPH_DELAY });
    await watchSpin(page);
    await page.locator('.rs-roll').tap();
    await expect(page.locator('[data-testid="mark-roll-result"]')).toBeVisible({ timeout: 30_000 });
    const r = await spinReport(page);
    console.log('reel-art touch', JSON.stringify({ ...r, hole: r.hole.length, late: r.late.length }));
    expectClean(r);
  });
});
