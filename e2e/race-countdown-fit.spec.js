// e2e/race-countdown-fit.spec.js — dec26 live sweep: an EIGHT-racer WORD RACE 3-2-1 ran the panel past the window with the REAL
// fonts (9px at 1366x625, 20px at 390x844, 130px at 360x640): +0 WINS sat on the bottom border and on a small phone the field fell
// under the fold. CI's fallback font measured it as fitting, so this spec loads the real Bungee / Space Mono (backendMock
// realFonts) and, if they cannot load (offline), says so instead of measuring the wrong glyphs.
//   * the panel never scrolls (only the LANES may, being a list);
//   * the 3-2-1, the field and the WINS line sit wholly inside the panel and the window;
//   * no text overlaps, is cut or runs off (fitProblems).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { WAITS } from './support/waitStates.js';

for (const [w, h] of [[1366, 625], [1366, 768], [390, 844], [360, 640]]) {
  test(`RACE 3-2-1, eight racers, real fonts ${w}x${h}: the panel fits, the field and WINS show`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page, { realFonts: true });
    await WAITS['race-countdown'].go(page, mock);
    const fonts = await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('40px Bungee') && document.fonts.check('16px "Space Mono"'); });
    test.skip(!fonts, 'Google Fonts did not load (offline): the real glyphs are what this spec measures');
    const m = await page.evaluate(() => {
      const root = document.querySelector('.wr-root');
      const rb = root.getBoundingClientRect();
      const box = (s) => { const e = root.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { s, top: b.top, bottom: b.bottom }; };
      return {
        rootScroll: root.scrollHeight - root.clientHeight,
        pageScroll: document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight,
        root: { top: rb.top, bottom: rb.bottom },
        parts: ['.wr-count', '.wr-input', '.wr-earn'].map(box),
      };
    });
    expect(m.rootScroll, 'the race panel scrolls (only the lanes may)').toBeLessThanOrEqual(0);
    expect(m.pageScroll, 'the page scrolls').toBeLessThanOrEqual(0);
    for (const p of m.parts) {
      expect(p, 'the 3-2-1, the field and the WINS line are on the board').not.toBeNull();
      expect(p.bottom, `${p.s} runs past the panel`).toBeLessThanOrEqual(m.root.bottom - 4 + 0.5); // inside the 4px border
      expect(p.bottom, `${p.s} runs past the window`).toBeLessThanOrEqual(h);
    }
    expect(await page.evaluate(fitProblems, { rootSel: 'body' })).toEqual([]);
  });
}
