// e2e/solo-bot-flows.spec.js — the solo "vs bot" flow fits a PC window and a phone (dec12 solo-bot pass): the boot screen a cold
// /word-bomb/play or /category-blitz/play visitor sees while the bot is seated, the 2-seat Word Bomb table (the bot's turn with its
// THINKING… / live typing, your turn), a Blitz round vs the bot, every end card vs the bot, and REMATCH (STARTING…). The bot wears
// the server's longest persona name (support/soloBot.js).
//  - nothing scrolls, no overlaps, no text under 12px (FitText scale and zoom included);
//  - the boot screen's way out is the kit BACK, top-right, >= 44px;
//  - a duo's characters take a real share of the ring, and the bot's name prints at size under them, THINKING… under the name;
//  - the MATCH card's TURN names the bot whole (it read "MAINFRAME-MA…").
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { SOLO, SEED } from './support/soloBot.js';

const GLYPHS = /^\.(g|wobble-letter) "/; // a kerned word's own letters

for (const [w, h] of [[1920, 743], [1366, 625], [390, 844]]) {
  for (const [name, m] of Object.entries(SOLO)) {
    test(`${name} ${w}x${h}`, async ({ page }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width: w, height: h });
      const mock = await installBackendMock(page);
      await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
      await m.go(page, mock);

      const r = await page.evaluate(() => {
        const scroll = [document.scrollingElement, ...document.querySelectorAll('*')]
          .filter((e) => e && e.scrollHeight - e.clientHeight > 2 && e.getClientRects().length
            && (e === document.scrollingElement || /(auto|scroll)/.test(getComputedStyle(e).overflowY)))
          .map((e) => `${String(e.className || e.tagName).slice(0, 30)} +${e.scrollHeight - e.clientHeight}`);
        const small = [...document.querySelectorAll('body *')]
          .filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
            && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0')
          .map((e) => { const b = e.getBoundingClientRect(); const z = e.offsetHeight ? b.height / e.offsetHeight : 1; return [`${String(e.className).slice(0, 24)} "${e.textContent.trim().slice(0, 16)}"`, +(parseFloat(getComputedStyle(e).fontSize) * z).toFixed(1)]; })
          .filter((x) => x[1] < 12).map((x) => x.join(' '));
        return { scroll, small };
      });
      expect(r.scroll, 'nothing scrolls').toEqual([]);
      expect(r.small, 'no text under 12px').toEqual([]);
      const fit = (await page.evaluate(fitProblems, { rootSel: 'body' })).filter((p) => !GLYPHS.test(p));
      expect(fit, 'no overlaps, nothing cut or off screen').toEqual([]);

      if (/-boot$/.test(name)) {
        const exit = page.locator('.deepland-exit');
        await expect(exit).toHaveClass(/kb--back/);
        const b = await exit.boundingBox();
        expect(b.height, 'the way out is >= 44px').toBeGreaterThanOrEqual(44);
        expect(b.x + b.width / 2, 'top-right').toBeGreaterThan(w / 2);
      }
      if (name === 'wb-bot-typing' || name === 'wb-my-turn') {
        const g = await page.evaluate(() => {
          // the ring's own size, not its box: a duo's box on a PC is wider, it also holds the names under the seats (dec19)
          const ring = parseFloat(getComputedStyle(document.querySelector('.wb-ring')).getPropertyValue('--wb-size'));
          const seat = document.querySelector('.wb-seat').getBoundingClientRect();
          return { ring, seat: seat.width, turn: document.querySelector('.wb-status-row .fit-box')?.textContent };
        });
        expect(g.seat / g.ring, `a duo's seat is a real share of its ring (${Math.round(g.seat)} of ${Math.round(g.ring)})`).toBeGreaterThan(w >= 1000 ? 0.28 : 0.19);
        if (name === 'wb-bot-typing') expect(g.turn).toBe('MAINFRAME-MABEL');
      }
    });
  }
}
