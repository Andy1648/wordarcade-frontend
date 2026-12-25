// e2e/credits-fit.spec.js — CREDITS fits a short PC window without a scrollbar (dec25: at 1280x600 it scrolled 6px in the
// real fonts, which no-scroll.spec.js never saw — CI runs that one in the fallback fonts only). This one is cheap and runs in
// the real-fonts job too (.github/workflows/e2e.yml), so the gap cannot come back.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const SIZES = [[1280, 600], [1366, 620], [1024, 600], [1366, 650], [1280, 551], [1366, 768], [1920, 1080], [390, 844]];

for (const [w, h] of SIZES) {
  test(`credits fits without scrolling at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await page.addInitScript(() => {
      window.__TAW_NO_ACHIEVEMENT_GRANT = true;
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.tut.markRolls']) localStorage.setItem(k, '1');
    });
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await page.locator('[data-nav="settings"]:visible').first().click();
    await page.locator('.sp-credits:visible').click();
    await page.locator('.credits-wrap').waitFor();
    await page.waitForTimeout(500);
    if (process.env.CR_SHOT) await page.screenshot({ path: `.probe/cr/${process.env.CR_SHOT}-${w}x${h}.png` });
    const m = await page.evaluate(() => {
      const wrap = document.querySelector('.credits-wrap');
      const de = document.scrollingElement;
      const box = document.querySelector('.credits-box').getBoundingClientRect();
      return { wrap: wrap.scrollHeight - wrap.clientHeight, page: de.scrollHeight - innerHeight, top: box.top, bottom: innerHeight - box.bottom };
    });
    expect(m.wrap, `credits scrolls ${m.wrap}px`).toBeLessThanOrEqual(1);
    expect(m.page, `the page scrolls ${m.page}px`).toBeLessThanOrEqual(1);
    expect(m.top, 'the card starts on screen').toBeGreaterThanOrEqual(0);
    expect(m.bottom, 'the card ends on screen').toBeGreaterThanOrEqual(0);
  });
}
