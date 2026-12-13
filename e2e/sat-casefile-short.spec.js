// e2e/sat-casefile-short.spec.js — the SAT case file keeps its first screen on a short PC window (dec12): small-laptop-game
// caught MASTERED (the stat line under the progress parade) off a 1093x614 screen. The parade's fold check only kept the PARADE on
// screen, so a quest row could push the line under it off; it now keeps the page's `data-fold-keep` line too (dropping a row
// instead), and on a short PC window the page is tight from its first frame (it only tightened once the parade's data landed).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { menuReady, revealMode, satSetupGo } from './support/menu.js';

for (const [w, h] of [[1093, 614], [1280, 650], [1366, 625]]) {
  test(`SAT case file fits ${w}x${h} while the parade loads`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/umami.is/**', (r) => r.abort());
    await installBackendMock(page);
    await page.addInitScript(() => {
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
      localStorage.setItem('taw.chain.runs', '9'); localStorage.setItem('taw.fuse.runs', '9');
      localStorage.setItem('taw.xp', JSON.stringify({ lv: 100, into: 0 }));
      window.__TAW_NO_CONTRACTS = true;
    });
    await page.goto('/?satRush=1&portal=1&season2=1');
    await menuReady(page);
    await page.waitForTimeout(400);
    await (await revealMode(page, 'sat-rush')).click();
    await page.getByRole('button', { name: /LINEUP/ }).click();
    await satSetupGo(page);
    await page.locator('.sr-slots').waitFor({ state: 'visible', timeout: 20000 });
    for (let i = 0; i < 60 && !(await page.locator('.sr-respage').isVisible()); i++) {
      await page.keyboard.press('Escape'); await page.waitForTimeout(250);
      await page.keyboard.press('x'); await page.waitForTimeout(250);
    }
    await page.locator('.sr-respage').waitFor({ timeout: 20000 });
    await page.waitForTimeout(1500);
    const fit = (await page.evaluate(fitProblems, { rootSel: '.sr-respage' }))
      .filter((x) => !/^\.sr-mult ".*" is cut by \.sr-cardframe$/.test(x));
    expect(fit, 'nothing off screen or overlapping').toEqual([]);
    const line = await page.locator('.sr-resline').boundingBox();
    expect(line.y + line.height, 'the stat line is on the first screen').toBeLessThanOrEqual(h - 8);
    expect(await page.locator('.sr-resline[data-fold-keep]').count(), 'the parade keeps the stat line on the first screen').toBe(1);
  });
}
