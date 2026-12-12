// e2e/roll-reveal-index-fit.spec.js — the GEARS ROLL REVEAL and the INDEX at PC sizes (Andy dec12 "fill the screen on PC",
// overnight brief). At Andy's real Chrome (1920x743), the Chromebook sizes and 1920x1080:
//   - the MYTHIC / SECRET reveal (pinned roll): the card's frame brackets, the tier ribbon, "1 IN N", the perk plate and
//     TAP TO CONTINUE never overlap and all stay on screen (at 1920x743 the brackets ran into TAP TO CONTINUE);
//   - after the reveal: the result line under the reel is the topmost thing at its centre (no dim / shade over it);
//   - the INDEX grid spans the window on a big screen (it sat six 180px cards in a 1600px column, ~240px empty a side),
//     its cards never overlap, and the phone keeps its one-up column.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { holdRoll } from './support/roll.js';

const OWN = ['mk-hydra', 'mk-origin', 'mk-chronos', 'mk-singularity', 'mk-kraken', 'mk-monsoon', 'mk-headmaster', 'mk-blaze', 'mk-thunderclap', 'mk-leviathan'];

async function openGears(page, w, h, { pin } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  const marks = {};
  OWN.forEach((id, i) => { marks[id] = { n: 3, first: 1 + i }; });
  await page.addInitScript(({ marks }) => {
    if (sessionStorage.getItem('rrif.seeded')) return;
    sessionStorage.setItem('rrif.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    for (const [k, v] of Object.entries({
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.s2.xp': JSON.stringify({ lv: 87, f: 0.6, rc: 12, v: 10 }), 'taw.s2.rebirths': '12',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: 184250, peak: 60, streak: 3, mig: 1 }),
      'taw.markRolls': JSON.stringify({ v: 3, rolls: 600, sinceEpic: 3, sinceLegendary: 59, everEpic: true, starter: true, marks, milestones: [] }),
      'taw.permanentMarks': JSON.stringify(Object.keys(marks)), 'taw.mark': 'mk-hydra',
    })) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  }, { marks });
  // MYTHIC+ is forced by pinning the roll's Math.random for the press only (as e2e/gear-borders.spec.js)
  if (pin) await page.addInitScript((r) => { const real = Math.random; Math.random = () => (window.__rollRng ? r : real()); }, pin);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.locator('[data-nav="gears"]:visible').first().click();
  await page.locator('.rs-roll').waitFor({ timeout: 40_000 });
  await page.waitForTimeout(600);
}

/** The ink box of `root` — itself and every painted descendant, minus the GearFx glow (it breathes past by design). */
const inkBox = (page, root) => page.evaluate((root) => {
  const el = document.querySelector(root);
  if (!el) return null;
  let l = Infinity; let t = Infinity; let r = -Infinity; let b = -Infinity; let who = {};
  for (const d of [el, ...el.querySelectorAll('*')]) {
    if (d.closest('.gfx, .rv-sparks, .rv-ring, .rs-parts')) continue;
    const q = d.getBoundingClientRect();
    if (q.width < 1 || q.height < 1 || getComputedStyle(d).visibility === 'hidden') continue;
    if (q.top < t) who.t = d.className; if (q.bottom > b) who.b = d.className;
    l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
  }
  return { l, t, r, b, who };
}, root);

for (const [w, h] of [[1920, 743], [1366, 625], [1280, 650], [1920, 1080]]) {
  test(`${w}x${h} MYTHIC+ reveal: frame, ribbon, odds, plate and TAP TO CONTINUE never overlap; the result line is never dimmed`, async ({ page }) => {
    test.setTimeout(90_000);
    await openGears(page, w, h, { pin: 0.9996 });
    await page.evaluate(() => { window.__rollRng = true; });
    await holdRoll(page);
    const cut = page.getByTestId('roll-cutscene');
    await expect(cut).toHaveClass(/is-on/, { timeout: 12_000 });
    await page.evaluate(() => { window.__rollRng = false; });
    await expect(cut).toHaveClass(/is-(mythic|secret)/);
    await expect(page.locator('.rs-cut-keep')).toBeVisible({ timeout: 15_000 });
    // the face has landed and every finite slam / fan-in / ray turn has ended (a mid-slam ribbon is 1.6x its size)
    await page.waitForTimeout(4000);
    const boxes = {
      card: await inkBox(page, '.rs-cut-mark'),
      ribbon: await inkBox(page, '.rs-cut-tier'),
      odds: await inkBox(page, '.rs-cut-stamp'),
      tap: await inkBox(page, '.rs-cut-keep'),
    };
    const bad = [];
    const names = Object.keys(boxes).filter((k) => boxes[k] && Number.isFinite(boxes[k].l));
    for (let i = 0; i < names.length; i += 1) {
      const a = boxes[names[i]];
      if (a.l < -1 || a.t < -1 || a.r > w + 1 || a.b > h + 1) bad.push(`${names[i]} off screen`);
      for (let j = i + 1; j < names.length; j += 1) {
        const b = boxes[names[j]];
        const x = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const y = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (x > 2 && y > 2) bad.push(`${names[i]} × ${names[j]} (${Math.round(x)}×${Math.round(y)})`);
      }
    }
    expect(bad, `reveal at ${w}x${h} ${JSON.stringify(boxes)}`).toEqual([]);
    // the card is the reveal's main thing: at least half the window's height
    const sz = await page.evaluate(() => { const c = document.querySelector('.rv-card').getBoundingClientRect(); const p = document.querySelector('.rv-stats'); const pr = p && p.getBoundingClientRect(); const t = p && [...p.querySelectorAll('*')].filter((e) => e.childNodes[0]?.nodeType === 3).map((e) => parseFloat(getComputedStyle(e).fontSize)); return { cw: c.width, ch: c.height, pw: pr && pr.width, ph: pr && pr.height, pf: t && Math.min(...t) }; });
    // NOTHING TINY (mission control dec12): the card itself is ≥ 40% of the window height, its ink (frame included) ≥ 45%,
    // and the perk plate's text never drops under the 16px floor
    expect(sz.ch / h, `the reveal card's own height (${Math.round(sz.cw)}x${Math.round(sz.ch)})`).toBeGreaterThanOrEqual(0.4);
    expect(boxes.card.b - boxes.card.t, 'the reveal card dominates').toBeGreaterThan(h * 0.45);
    if (sz.pf != null) expect(sz.pf, 'perk plate text size').toBeGreaterThanOrEqual(16);

    await cut.click();
    await expect(cut).not.toHaveClass(/is-on/, { timeout: 5000 });
    await page.waitForTimeout(900);
    const top = await page.locator('.rs-result').first().evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 14));
      return hit && el.contains(hit) ? '' : `${hit && hit.className}`;
    });
    expect(top, 'nothing (dim, shade, wash) lies over the result line').toBe('');
  });
}

for (const [w, h] of [[1920, 743], [1920, 1080], [1366, 625], [1280, 650], [390, 844]]) {
  test(`${w}x${h} INDEX: the grid spans the window, its cards never overlap`, async ({ page }) => {
    test.setTimeout(90_000);
    await openGears(page, w, h);
    await page.locator('[data-testid="roll-index"]').click();
    await page.locator('.mx-tile').first().waitFor();
    await page.waitForTimeout(800);
    const m = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll('.mx-tile')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 1);
      const row = tiles.filter((r) => Math.abs(r.top - tiles[0].top) < 2);
      const overlaps = [];
      for (let i = 0; i < tiles.length; i += 1) for (let j = i + 1; j < tiles.length; j += 1) {
        const a = tiles[i]; const b = tiles[j];
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) overlaps.push(i + '×' + j);
      }
      return { overlaps, n: row.length, w: tiles[0].width, span: row[row.length - 1].right - row[0].left, off: row.filter((r) => r.left < 0 || r.right > innerWidth).length };
    });
    expect(m.overlaps, 'overlapping cards').toEqual([]);
    expect(m.off, 'a card off the screen sideways').toBe(0);
    if (w >= 1500) {
      expect(m.w, 'big-screen cards are the ×1.2 size').toBeGreaterThanOrEqual(215);
      expect(m.span / w, `a row spans the window (${m.n} cards)`).toBeGreaterThan(0.85);
    } else if (w > 560) {
      expect(m.span / w, `a row spans the window (${m.n} cards)`).toBeGreaterThan(0.8);
    } else {
      expect(m.n, 'the phone keeps one card a row').toBe(1);
    }
  });
}
