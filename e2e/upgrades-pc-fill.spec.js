// e2e/upgrades-pc-fill.spec.js — UPGRADES fills a PC screen (dec12, Andy: every PC screen "as clean and full as the menu").
// The 1280×720 stage used to stop at the screen's height and leave empty bands either side on a wide, short screen (1920x743:
// ~300px each); it now takes the screen's width (ShopV2 useStageScale --sp2-w). At every desktop / Chromebook size, on all
// three shelves (BOOSTS, COSMETICS, PACKS) and after a buy, this FAILS on: the stage not spanning the screen, anything off
// the screen or past its bottom, two cards on each other, the DEAL sash on the card's name, and a POP STYLE look that can't
// be reached (the shelf had clipped its later rows with no scroll).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { navControl } from './support/menu.js';

const SIZES = [[1920, 743], [1920, 1080], [1440, 900], [1366, 768], [1366, 625], [1280, 650], [1024, 600]];
const WINS_DEAL_HOUR = 1796085000000; // v3/stock.js dealOf: WINS BOOST wears the −30% sash this hour

async function open(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.clock.setFixedTime(WINS_DEAL_HOUR);
  await installBackendMock(page);
  await page.addInitScript(() => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    if (sessionStorage.getItem('up.seeded')) return;
    sessionStorage.setItem('up.seeded', '1');
    localStorage.setItem('taw.s2.gems', JSON.stringify({ bal: 999999, mig: 1 }));
  });
  await page.goto('/?portal=1&season2=1&payments=1');
  await navControl(page, 'shop').first().click();
  await page.locator('.sp2-card.is-deal').waitFor();
  await page.waitForTimeout(700); // the shelf's deal-in
}

// what is on screen: anything outside it, and any two cards on each other
const layout = (page, cardSel) => page.evaluate((sel) => {
  const R = (el) => el.getBoundingClientRect();
  const out = [];
  for (const el of document.querySelectorAll(`.sp2-head, .sp2-power, .sp2-tab, .sp2-grid:not([hidden]), .cz-body, ${sel}`)) {
    let r = R(el);
    if (r.width === 0) continue;
    // an item of a scrolling list shows only inside its list: judge the part the list shows (the list itself is checked too)
    const list = el.parentElement && el.parentElement.closest('.sp2-grid, .cz-body');
    if (list && list.scrollHeight > list.clientHeight + 1) {
      const lb = R(list);
      const top = Math.max(r.top, lb.top);
      const bottom = Math.min(r.bottom, lb.bottom);
      if (bottom <= top) continue;
      r = { left: r.left, right: r.right, top, bottom };
    }
    if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) out.push(`${el.className.split(' ')[0]} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]`);
  }
  const cards = [...document.querySelectorAll(sel)].map(R).filter((r) => r.width > 0);
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
  const overlaps = cards.flatMap((a, i) => cards.slice(i + 1).filter((b) => hit(a, b))).length;
  const stage = R(document.querySelector('.sp2-scale'));
  return { out, overlaps, cards: cards.length, stage: { left: stage.left, right: stage.right, bottom: stage.bottom } };
}, cardSel);

async function expectClean(page, w, what, sel) {
  const m = await layout(page, sel);
  expect(m.cards, `${what}: cards on the shelf`).toBeGreaterThan(1);
  expect(m.out, `${what}: off the screen`).toEqual([]);
  expect(m.overlaps, `${what}: cards on each other`).toBe(0);
  // THE FILL: the stage spans the screen edge to edge, and never runs past its bottom
  expect(m.stage.left, `${what}: the stage starts at the left edge`).toBeLessThanOrEqual(1);
  expect(m.stage.right, `${what}: the stage reaches the right edge`).toBeGreaterThanOrEqual(w - 1);
  expect(m.stage.bottom).toBeLessThanOrEqual(await page.evaluate(() => innerHeight) + 1);
}

for (const [w, h] of SIZES) {
  test(`UPGRADES fills ${w}x${h}: three shelves + a buy, nothing off-screen or overlapping, the sash off the name`, async ({ page }) => {
    test.setTimeout(60000);
    await open(page, w, h);
    await expectClean(page, w, 'BOOSTS', '.sp2-card .kstc-card');

    // the DEAL sash runs corner to corner across its box: each line of the name ends left of the sash's inner edge
    const clear = await page.evaluate(() => {
      const c = document.querySelector('.sp2-card.is-deal');
      const rib = c.querySelector('.sp2-deal').getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(c.querySelector('.sp2-name'));
      return [...range.getClientRects()].map((l) => rib.left + Math.max(0, l.top - rib.top) - 14 - l.right);
    });
    for (const gap of clear) expect(gap, 'the −30% sash clears the deal card\'s name').toBeGreaterThanOrEqual(2);

    // a buy: the deal card's stock drops, the shelf stays put
    await page.locator('.sp2-card.is-deal .sp2-price').click();
    await page.waitForTimeout(800);
    await expectClean(page, w, 'BOOSTS after a buy', '.sp2-card .kstc-card');

    await page.locator('.sp2-tab[data-shelf="cosmetics"]').click();
    await expect(page.locator('.cz-tab[data-cz="pop"]')).toHaveAttribute('aria-selected', 'true');
    await page.waitForTimeout(500);
    await expectClean(page, w, 'COSMETICS · POP STYLE', '.sp2-look');
    // every look can be reached: the last one scrolls into the list's view
    const last = page.locator('.sp2-look').last();
    await last.scrollIntoViewIfNeeded();
    const reach = await last.evaluate((el) => {
      const b = el.closest('.cz-body').getBoundingClientRect();
      const r = el.getBoundingClientRect();
      return { inList: r.bottom <= b.bottom + 1 && r.top >= b.top - 1, onScreen: r.bottom <= innerHeight + 1 };
    });
    expect(reach, 'the last POP STYLE can be reached').toEqual({ inList: true, onScreen: true });
    if (w >= 1900 && h <= 800) {
      // the wide, short screen holds all of them in two whole rows
      const sc = await page.locator('.sp2-shelf-cz .cz-body').evaluate((e) => e.scrollHeight - e.clientHeight);
      expect(sc, '1920x743: every POP STYLE on screen').toBeLessThanOrEqual(1);
    }

    await page.locator('.sp2-tab[data-shelf="packs"]').click();
    await page.locator('.pk-card').first().waitFor();
    await page.waitForTimeout(400);
    await expectClean(page, w, 'PACKS', '.pk-card');
  });
}
