// e2e/static-pages-pc.spec.js — the narrow static pages on a PC (dec12). The language-rush covers were a small cream
// card in a big dark window; /privacy and /terms were an empty left-hugging hero over newspaper columns. On a PC the
// rush cover now grows with the window (its title never cut by the card) and the documents read as ONE centred
// column at a readable measure (~70ch). Mode articles already fill (f06067f1) — cold-pages-fit covers them.
import { test, expect } from '@playwright/test';
import { layoutDefects } from './support/overlap.js';

const SIZES = [[1920, 743], [1920, 1080], [1366, 768]];
const SHOTS = process.env.STATIC_SHOTS;
const RUSHES = ['french', 'spanish', 'italian', 'latin', 'chinese'];

for (const [w, h] of SIZES) {
  for (const lang of RUSHES) {
    test(`/${lang}-rush ${w}x${h}: the cover fills the window, its title inside the card`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`/${lang}-rush`);
      const cover = page.locator('.fr-cover');
      await expect(cover).toBeVisible({ timeout: 15000 });
      await page.waitForTimeout(900); // the one-shot rise
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${lang}-${w}x${h}.png` });
      const c = await cover.boundingBox();
      expect(c.width, 'the cover is a page, not a postcard').toBeGreaterThanOrEqual(Math.min(w * 0.6, (h - 64) * 1.4));
      expect(c.height).toBeGreaterThanOrEqual(Math.min(h - 80, 900));
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.y + c.height).toBeLessThanOrEqual(h + 1);
      expect(Math.abs(c.x + c.width / 2 - w / 2)).toBeLessThanOrEqual(2);
      const t = await page.locator('.fr-cover .sr-title').evaluate((el) => {
        const r = el.getBoundingClientRect();
        const p = el.closest('.fr-cover').getBoundingClientRect();
        return { left: r.left - p.left, right: p.right - r.right, overflow: el.scrollWidth - el.clientWidth, size: parseFloat(getComputedStyle(el).fontSize) };
      });
      expect(t.overflow, 'the title fits its line').toBeLessThanOrEqual(1);
      expect(t.left, 'the title sits inside the card').toBeGreaterThanOrEqual(4);
      expect(t.right).toBeGreaterThanOrEqual(4);
      expect(t.size).toBeGreaterThanOrEqual(64);
      for (const b of await page.locator('.fr-cover-actions .sr-btn').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(56);
      const d = await layoutDefects(page);
      expect([...d.overlaps, ...d.offscreen]).toEqual([]);
      expect(d.hscroll).toBe(false);
    });
  }

  for (const doc of ['privacy', 'terms']) {
    test(`/${doc} ${w}x${h}: one centred column at a readable measure`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`/${doc}`);
      const main = page.locator('main.lp-doc');
      await expect(main).toBeVisible();
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${doc}-${w}x${h}.png` });
      const m = await main.boundingBox();
      expect(m.width, '~70ch of Space Mono').toBeGreaterThanOrEqual(600);
      expect(m.width).toBeLessThanOrEqual(820);
      expect(Math.abs(m.x + m.width / 2 - w / 2)).toBeLessThanOrEqual(2);
      // the title block is centred and compact (no empty first screen), the first section starts on screen 1
      const h1 = await page.locator('main.lp-doc h1').boundingBox();
      expect(Math.abs(h1.x + h1.width / 2 - w / 2)).toBeLessThanOrEqual(4);
      const first = await page.locator('main.lp-doc .lp-section').first().boundingBox();
      expect(first.y).toBeLessThan(h * 0.75);
      // a single column: every section shares the column's left edge and width
      const boxes = await page.locator('main.lp-doc .lp-section').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; }));
      expect(new Set(boxes.map((b) => b.join())).size).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}
