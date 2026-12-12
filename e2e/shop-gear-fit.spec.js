// e2e/shop-gear-fit.spec.js — dec12 (mission control: "the shop and the gear sheet / equip screen at 1920x743 and
// 1366x625. Fill, no overlaps, nothing tiny, and the floating '−42' after a buy must not cross the RESTOCK timer").
//
// For the SHOP (BOOSTS shelf), the EQUIP picker and the GEAR SHEET, at the short PC windows + the usual PC sizes:
//   - the panel FILLS the window (no postage stamp in the middle of a 1920 screen)
//   - no overlaps / spills / off-screen text (support/overlap.js)
//   - nothing TINY: no visible text under 12px
// and the SHOP's purchase: the gems pill's spend pop (−N) is sampled frame by frame through its whole flight and must
// never touch the RESTOCK chip.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, navControl } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';

const SHOTS = process.env.SHOTS;
const T = 1796085000000; // a fixed hour (the deal / restock are dealt from the clock)
const SIZES = [[1920, 743], [1366, 625], [1366, 768], [1920, 1080], [1280, 650]];
const OWN = ['mk-hydra', 'mk-origin', 'mk-chronos', 'mk-singularity', 'mk-kraken', 'mk-monsoon', 'mk-headmaster', 'mk-blaze', 'mk-leviathan'];

async function boot(page, w, h) {
  await page.clock.setFixedTime(T);
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.continue());
  const marks = {};
  OWN.forEach((id, i) => { marks[id] = { n: 9, first: 1 + i }; });
  await page.addInitScript(({ marks }) => {
    if (sessionStorage.getItem('sgf.seeded')) return;
    sessionStorage.setItem('sgf.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    for (const [k, v] of Object.entries({
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.s2.xp': JSON.stringify({ lv: 60, f: 0, rc: 9, v: 10 }), 'taw.s2.rebirths': '9', 'taw.s2.wins': '50000',
      'taw.s2.gems': JSON.stringify({ bal: 1000, mig: 1 }),
      'taw.markRolls': JSON.stringify({ v: 3, rolls: 999, sinceEpic: 0, sinceLegendary: 0, everEpic: true, starter: true, marks, milestones: [] }),
      'taw.permanentMarks': JSON.stringify(Object.keys(marks)),
      'taw.mark': 'mk-leviathan',
    })) localStorage.setItem(k, v);
  }, { marks });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.evaluate(() => document.fonts.ready);
}

/** fill of `sel`'s box against the window, + every visible text run under 12px */
async function measure(page, sel) {
  return page.evaluate((sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const tiny = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const p = n.parentElement;
      if (!n.textContent.trim() || !p) continue;
      const r = p.getBoundingClientRect();
      if (!r.width || !r.height || p.closest('[aria-hidden="true"], .rp-sr, [hidden]')) continue;
      const cs = getComputedStyle(p);
      if (cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
      const fs = parseFloat(cs.fontSize);
      if (fs < 12) tiny.push(`${p.className || p.tagName} "${n.textContent.trim().slice(0, 20)}" ${fs.toFixed(1)}px`);
    }
    return { w: b.width / innerWidth, h: b.height / innerHeight, tiny: [...new Set(tiny)] };
  }, sel);
}

async function judge(page, name, sel, scope, { fillW, fillH }) {
  await page.waitForTimeout(450);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
  const m = await measure(page, sel);
  expect(m, `${name}: ${sel} on screen`).not.toBeNull();
  const d = await layoutDefects(page, { scope });
  expect.soft(d.overlaps, `${name}: overlaps`).toEqual([]);
  // the next POWER FORM's level tag ("P2") hangs off its tile's bottom edge on purpose — a tag, not a spill
  expect.soft(d.spills.filter((x) => !/^span\.sp2-next-at /.test(x)), `${name}: spills`).toEqual([]);
  expect.soft(d.offscreen, `${name}: off the screen`).toEqual([]);
  expect.soft(m.tiny, `${name}: tiny text`).toEqual([]);
  expect.soft(m.w, `${name}: fills the width (${m.w.toFixed(2)})`).toBeGreaterThan(fillW);
  expect.soft(m.h, `${name}: fills the height (${m.h.toFixed(2)})`).toBeGreaterThan(fillH);
}

for (const [w, h] of SIZES) {
  const tag = `${w}x${h}`;
  const fill = { fillW: w >= 1900 ? 0.8 : 0.86, fillH: 0.86 };

  test(`${tag} SHOP: fills, nothing overlaps or is tiny, and the −N spend pop never crosses RESTOCK`, async ({ page }) => {
    test.setTimeout(60_000);
    await boot(page, w, h);
    await navControl(page, 'shop').click();
    await page.locator('.sp2').waitFor({ state: 'visible' });
    await judge(page, `shop-${tag}`, '.sp2', '.sp2', fill);
    // BUY: sample the spend pop's flight in the page (rAF, the whole 1 s) against the RESTOCK chip
    const cardSel = '.sp2-card:has([data-stock="xp25"])';
    await page.locator(cardSel).scrollIntoViewIfNeeded();
    const hits = page.evaluate(() => new Promise((res) => {
      const pop = document.querySelector('.sp2 .kp.kp-tone-gems .kp-pop, .sp2 .kp:nth-of-type(2) .kp-pop') || [...document.querySelectorAll('.sp2 .kp-pop')].pop();
      const timer = document.querySelector('.sp2-timer');
      const out = { seen: 0, hit: [] };
      const t0 = performance.now();
      const tick = () => {
        if (pop && timer && parseFloat(getComputedStyle(pop).opacity) > 0.05) {
          out.seen++;
          const a = pop.querySelector('.kp-pop-t').getBoundingClientRect();
          const b = timer.getBoundingClientRect();
          const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (x > 0 && y > 0) out.hit.push(`${Math.round(x)}x${Math.round(y)} @${Math.round(performance.now() - t0)}ms`);
        }
        if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res(out);
      };
      requestAnimationFrame(tick);
    }));
    await page.locator(cardSel).click();
    await page.waitForTimeout(260);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/shop-buy-${tag}.png` });
    const r = await hits;
    expect(r.seen, 'the spend pop flew').toBeGreaterThan(0);
    expect(r.hit, `${tag}: the −N pop crosses the RESTOCK chip`).toEqual([]);
  });

  test(`${tag} EQUIP picker + GEAR SHEET: fill, nothing overlaps or is tiny`, async ({ page }) => {
    test.setTimeout(60_000);
    await boot(page, w, h);
    await page.locator('.menu-mark').first().click();
    const equip = page.getByTestId('equip-screen');
    await expect(equip.locator('.mx-tile').first()).toBeVisible();
    await judge(page, `equip-${tag}`, '[data-testid="equip-screen"] .mx-panel, [data-testid="equip-screen"]', '[data-testid="equip-screen"]', fill);
    await equip.locator('.mx-tile[data-mark="mk-origin"]').first().click();
    await expect(page.locator('.mx-sheet')).toBeVisible();
    await judge(page, `sheet-${tag}`, '.mx-sheet', '.mx-sheet', { fillW: 0.6, fillH: 0.45 });
    // EQUIP is on screen without scrolling the sheet
    const eq = await page.getByTestId('gear-equip').boundingBox();
    const sh = await page.locator('.mx-sheet').boundingBox();
    expect(!!eq && eq.y + eq.height <= sh.y + sh.height + 1, `${tag}: EQUIP inside the sheet, no scroll`).toBe(true);
    // nothing to scroll: a PC sheet shows everything (overflow visible), or a scroller has no hidden content
    expect(await page.locator('.mx-sheet').evaluate((e) => (getComputedStyle(e).overflowY === 'visible' ? 0 : e.scrollHeight - e.clientHeight)), `${tag}: the sheet does not scroll`).toBeLessThanOrEqual(1);
    expect(eq.y + eq.height, `${tag}: EQUIP inside the window`).toBeLessThanOrEqual(h);
  });
}
