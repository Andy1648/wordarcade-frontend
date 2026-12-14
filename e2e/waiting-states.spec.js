// e2e/waiting-states.spec.js — every pre-game / between-rounds waiting screen fits a PC window and a phone (dec12 waiting-states pass):
// the room lobby (1 / 2 / 8 seats, long names, bots), the RACE lobby + its 3-2-1, the Blitz 3-2-1 and between-rounds card, a WB late
// joiner and a Blitz spectator, the class JOIN ROOM screen. Season 2 on, the extremes on (support/waitStates.js).
//  - nothing runs past the window (only the phone's seat list scrolls — it is a list);
//  - no text overlaps or runs out of its box;
//  - a full room keeps its full size on a PC (the lobby's fit-zoom shrank 8 seats' names to 12.5px);
//  - eight racers leave the 3-2-1 and the field on screen (they ran 154–289px past the window);
//  - the WB WATCHING line sits above the field, off the combo it used to print over;
//  - the RACE lobby's START RACE is a full 56px bar on a PC, and its eight seats print names at size (one row of eight was 7px).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { WAITS, SEED } from './support/waitStates.js';

const SIZES = [[1920, 743], [1366, 625], [390, 844]];
const LISTS = '.room-players-list'; // a list may scroll on a phone

// what each name / label really prints at: the computed size times any fit-zoom / FitText scale on the way up
const shown = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => {
  const inner = e.querySelector('.fit-in') || e;
  const k = inner.offsetHeight ? inner.getBoundingClientRect().height / inner.offsetHeight : 1;
  return +(parseFloat(getComputedStyle(inner).fontSize) * k).toFixed(1);
}), sel);

for (const [w, h] of SIZES) {
  for (const [name, m] of Object.entries(WAITS)) {
    test(`${name} ${w}x${h}`, async ({ page }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width: w, height: h });
      const mock = await installBackendMock(page);
      await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
      await m.go(page, mock);

      const scroll = await page.evaluate((lists) => [document.scrollingElement, ...document.querySelectorAll('*')]
        .filter((e) => e && e.scrollHeight - e.clientHeight > 2 && e.getClientRects().length && !e.matches(lists)
          && (e === document.scrollingElement || /(auto|scroll)/.test(getComputedStyle(e).overflowY)))
        .map((e) => `${String(e.className || e.tagName).slice(0, 30)} +${e.scrollHeight - e.clientHeight}`), LISTS);
      expect(scroll, 'nothing scrolls but a list').toEqual([]);
      const fit = (await page.evaluate(fitProblems, { rootSel: 'body' })).filter((p) => !/^\.g "/.test(p)); // the combo's own kerned glyphs
      expect(fit, 'no overlaps, nothing cut or off screen').toEqual([]);

      const pc = w >= 900;
      if (pc && /room-8$/.test(name)) {
        const sizes = await shown(page, '.room-player-name');
        expect(Math.min(...sizes), `8 seats keep their names at size (${sizes.join(', ')})`).toBeGreaterThanOrEqual(13);
      }
      if (name === 'race-countdown') {
        for (const sel of ['.wr-count', '.wr-input']) {
          const b = await page.locator(sel).first().boundingBox();
          expect(b && b.y >= 0 && b.y + b.height <= h + 1, `${sel} on screen with eight racers`).toBe(true);
        }
      }
      if (name === 'wb-watch-8') {
        const r = await page.evaluate(() => {
          const box = (s) => document.querySelector(s)?.getBoundingClientRect();
          return { chip: box('.game-spectating'), label: box('.game-combo-label'), field: box('.wb-bottombar input, .wb-bottombar .game-input') };
        });
        expect(r.chip.bottom <= r.field.top + 1, 'WATCHING sits above the field').toBe(true);
        expect(r.chip.top >= r.label.bottom, 'off the TYPE A WORD CONTAINING line').toBe(true);
      }
      if (/^race-lobby/.test(name)) {
        const sizes = await shown(page, '.wr-roster li:not(.is-open) .wr-roster-name');
        expect(Math.min(...sizes), `racers' names at size (${sizes.join(', ')})`).toBeGreaterThanOrEqual(13);
        if (pc) {
          const go = await page.getByRole('button', { name: 'START RACE' }).boundingBox();
          expect(go.height, 'START RACE is a full bar').toBeGreaterThanOrEqual(54);
        }
      }
    });
  }
}
