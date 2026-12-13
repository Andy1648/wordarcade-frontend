// e2e/narrow-titles.spec.js — two titles that did not fit their box (dec12 afternoon sweep):
//   1. the LANGUAGE RUSH cover title on a phone: 14cqw printed FRENCH RUSH 25px past both edges of the page (SPANISH /
//      CHINESE RUSH ~6px). It is now sized to the page by its letter count: inside the page at every phone width. On the same
//      cover a single long word on a half-width button (REJOINDRE, PALABRAS, APERĪ) ran out of it: those fit now too.
//   2. the WORD BOMB / WORD RACE mode popup title on PC wrapped WORD / BOMB once the house ✕ took a 24px gutter (#804). A size
//      down (never under 43px) keeps it one line wherever that is a small step; 1920x1080 would need 41px and still wraps —
//      either way the title never reaches the ✕.
// NARROW_SHOTS=<dir> saves the shots.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock, gotoMenu } from './support/backendMock.js';
import { layoutDefects } from './support/overlap.js';

const OUT = process.env.NARROW_SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const RUSHES = ['french', 'spanish', 'italian', 'latin', 'chinese'];

for (const [w, h] of [[390, 844], [360, 640], [375, 667], [430, 932]]) {
  test(`${w}x${h}: every language rush cover title + button label sits inside its page`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.route('**/umami.is/**', (r) => r.abort());
    for (const r of RUSHES) {
      await page.goto(`/${r}-rush`);
      await page.locator('.fr-cover .sr-title').waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400); // the cover's one-shot entrance
      const m = await page.evaluate(() => {
        const t = document.querySelector('.fr-cover .sr-title');
        const c = document.querySelector('.fr-cover');
        const range = document.createRange();
        range.selectNodeContents(t);
        const tr = range.getBoundingClientRect();
        const cr = c.getBoundingClientRect();
        // a single long word on a half-width button (REJOINDRE, PALABRAS, APERĪ) must fit it too
        const cut = [...c.querySelectorAll('.sr-btn')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim());
        return { fs: parseFloat(getComputedStyle(t).fontSize), left: tr.left - cr.left, right: cr.right - tr.right, over: t.scrollWidth - t.clientWidth, hs: document.documentElement.scrollWidth - innerWidth, cut };
      });
      expect(m.left, `${r}: the title clears the page's left edge`).toBeGreaterThanOrEqual(8);
      expect(m.right, `${r}: the title clears the page's right edge`).toBeGreaterThanOrEqual(8);
      expect(m.over, `${r}: nothing of the title is cut`).toBeLessThanOrEqual(1);
      expect(m.fs, `${r}: still a cover-size title`).toBeGreaterThanOrEqual(26);
      expect(m.hs, `${r}: no sideways scroll`).toBeLessThanOrEqual(0);
      expect(m.cut, `${r}: no button label runs out of its button`).toEqual([]);
      if (OUT) await page.screenshot({ path: `${OUT}/${r}-rush-${w}x${h}.png` });
    }
    await ctx.close();
  });
}

const PC = [[1920, 743, 1], [1366, 768, 1], [1366, 625, 1], [1280, 650, 1], [1100, 700, 1], [1920, 1080, 2]];
for (const [w, h, maxLines] of PC) {
  test(`${w}x${h}: WORD BOMB / WORD RACE popup titles — ${maxLines === 1 ? 'one line' : 'may wrap'}, clear of the ✕`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/umami.is/**', (r) => r.abort());
    await installBackendMock(page);
    await page.addInitScript(() => localStorage.setItem('taw.reveal', 'all'));
    await gotoMenu(page);
    await page.evaluate(() => document.fonts.ready);
    for (const name of ['WORD BOMB', 'WORD RACE']) {
      await page.locator(`.game-card[aria-label^="${name}"]`).first().click();
      const title = page.locator('.mode-dialog-title');
      await title.waitFor();
      await page.waitForTimeout(700); // the card -> dialog morph has landed
      const m = await title.evaluate((t) => {
        const cs = getComputedStyle(t);
        const range = document.createRange();
        range.selectNodeContents(t);
        const rects = [...range.getClientRects()].filter((r) => r.width > 2);
        const tops = new Set(rects.map((r) => Math.round(r.top / 8)));
        const tr = range.getBoundingClientRect();
        const x = t.closest('[role="dialog"]').querySelector('.mode-dialog-close, .kb--close');
        const xr = x.getBoundingClientRect();
        const hitsX = tr.right > xr.left - 2 && tr.left < xr.right && tr.top < xr.bottom && tr.bottom > xr.top;
        return { fs: parseFloat(cs.fontSize), lines: tops.size, hitsX };
      });
      expect(m.lines, `${name}: ${maxLines === 1 ? 'one line' : 'at most two lines'}`).toBeLessThanOrEqual(maxLines);
      expect(m.hitsX, `${name}: the title never reaches the ✕`).toBe(false);
      expect(m.fs, `${name}: a title size, not a squeeze`).toBeGreaterThanOrEqual(42.5);
      const d = await layoutDefects(page, { scope: '[role="dialog"]:not([data-tut])' });
      expect(d.overlaps, `${name}: nothing in the popup overlaps`).toEqual([]);
      if (OUT) await page.screenshot({ path: `${OUT}/${name.replace(' ', '-').toLowerCase()}-${w}x${h}.png` });
      await page.keyboard.press('Escape');
      await expect(title).toHaveCount(0);
    }
  });
}
