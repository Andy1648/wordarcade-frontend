// e2e/gameover-consistent.spec.js — ONE END CARD (dec12 fit sweep, round 13). Every mode's game-over / results screen at 1920x743,
// 1366x625, 1920x1080 and 390x844, with the extremes: an empty run (0), and for the multiplayer modes EIGHT players with the longest
// names and 7-digit scores. Every card holds:
//   PLAY AGAIN  the loudest exit: >= 54px tall, at least as wide as the way back, fully on screen without scrolling
//   MENU        the way back: >= 44px tall, fully on screen
//   NO SCROLL   the page and the card do not scroll (SAT's results are a page and scroll by design — its retro print is untouched)
//   NOTHING ON TOP OF ANYTHING, nothing cut, nothing tiny (fitProblems over the card)
// SHOTS=<dir> saves the pictures.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { OVERS, SEED } from './support/gameOvers.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });

const BTN = {
  'word bomb': { again: '.game-over-rematch', menu: '.game-over-leave' },
  blitz: { again: '.game-over-rematch', menu: '.game-over-leave' },
  chain: { again: '.solo-restart', menu: '.solo-exit' },
  fuse: { again: '.solo-restart', menu: '.solo-exit' },
  'word race': { again: '.wr-over-actions [data-parade-again]', menu: '.wr-over-actions .wr-btn-ghost' },
  oddball: { again: '.ob-btn.is-cyan', menu: '.ob-btn.is-pale' },
  sat: { again: '.sr-respage [data-parade-again]', menu: '.sr-respage .sr-btn-ghost', scrolls: true },
};

for (const [w, h] of [[1920, 743], [1366, 625], [1920, 1080], [390, 844]]) {
  for (const [name, m] of Object.entries(OVERS)) {
    for (const crowd of m.multi ? [false, true] : [false]) {
      const b = BTN[name];
      test(`${name}${crowd ? ' (8 players, long names, huge scores)' : ''} ${w}x${h}: the end card fits, PLAY AGAIN leads, MENU is there`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width: w, height: h });
        const mock = await installBackendMock(page);
        await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
        await m.go(page, mock, crowd);
        await page.waitForTimeout(3500);
        await page.mouse.click(5, 5); // a parade skips to its end state
        await page.waitForTimeout(600);
        if (OUT) await page.screenshot({ path: `${OUT}/${name.replace(' ', '-')}${crowd ? '-crowd' : ''}-${w}x${h}.png` });
        const [again, menu] = await Promise.all([b.again, b.menu].map((s) => page.locator(s).first().boundingBox()));
        const onScreen = (r) => r && r.x >= 0 && r.y >= 0 && r.x + r.width <= w + 0.5 && r.y + r.height <= h + 0.5;
        expect.soft(again, 'PLAY AGAIN is there').not.toBeNull();
        expect.soft(menu, 'MENU is there').not.toBeNull();
        if (again && menu) {
          // SAT's print results compact every action to a 44px bar on a short laptop (SatRushPlay.css, min-width 1000 + max-height 700) so the
          // page fits: PLAY AGAIN still leads by width there, at the tap floor
          expect.soft(again.height, 'PLAY AGAIN is a full-size bar').toBeGreaterThanOrEqual(name === 'sat' && w >= 1000 && h <= 700 ? 44 : 54);
          expect.soft(again.width, 'PLAY AGAIN is at least as wide as MENU').toBeGreaterThanOrEqual(menu.width - 1);
          expect.soft(menu.height, 'MENU is >= 44px tall').toBeGreaterThanOrEqual(44);
          if (!b.scrolls) {
            expect.soft(onScreen(again), `PLAY AGAIN is on screen (${JSON.stringify(again)})`).toBe(true);
            expect.soft(onScreen(menu), `MENU is on screen (${JSON.stringify(menu)})`).toBe(true);
          }
        }
        if (!b.scrolls) {
          const scroll = await page.evaluate(() => [document.scrollingElement, ...document.querySelectorAll('*')]
            .filter((e) => e && e.scrollHeight - e.clientHeight > 2 && (e === document.scrollingElement || /(auto|scroll)/.test(getComputedStyle(e).overflowY)))
            .map((e) => `${(e.className || e.tagName).toString().slice(0, 40)} scrolls ${e.scrollHeight - e.clientHeight}px`));
          expect.soft(scroll, 'nothing scrolls').toEqual([]);
        }
        let fit = await page.evaluate(fitProblems, { rootSel: m.card });
        if (b.scrolls) {
          // SAT's CASE FILE is a list in a scrolling page (.sr-results scrolls; the window does not): a row half past the window's
          // bottom edge is the list continuing, which fitProblems' "off screen" (the row's unclipped box) cannot tell from a spill.
          // dec13: 7 runs in 10 flagged whichever row ("cogent", 834-855 of 844) happened to straddle the fold — the same probe
          // gap tablet-band closed in #866. Rows a scroll away are fine; a row the scroller can't reach, or past the side, is not:
          fit = fit.filter((x) => !/^\.sr-(casefile|missing|panel|brief)[\w-]* ".*" is off screen$/.test(x));
          const spill = await page.evaluate(() => {
            let el = document.querySelector('.sr-respage');
            while (el && el !== document.body && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
            const sc = el && el !== document.body ? el : document.scrollingElement;
            const reach = (sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top) + sc.scrollHeight - sc.scrollTop;
            return [...document.querySelectorAll('.sr-respage :is(.sr-casefile-word, .sr-casefile-out, .sr-casefile-mastery)')].map((e) => {
              const r = e.getBoundingClientRect();
              if (r.bottom > reach + 1) return `${e.textContent} is past the end of the page's scroll`;
              if (r.left < -1 || r.right > innerWidth + 1) return `${e.textContent} spills sideways`;
              return '';
            }).filter(Boolean);
          });
          expect.soft(spill, `${name} ${w}x${h}: case-file rows a scroll can reach, inside the width`).toEqual([]);
        }
        expect.soft(fit, `${name} ${w}x${h} end card`).toEqual([]);
      });
    }
  }
}

// dec21 sweep: REBIRTH READY joined the end card's foot. On a PC the Blitz foot made it one of four equal buttons, so at
// 1093 it wrapped to FOUR lines; on a phone it pinned 66px more over a full lobby and rows 6-8 slid under it. With EIGHT
// players and the rebirth ready: the button reads in one or two lines, every score row sits clear of the pinned foot, and
// the card does not scroll.
for (const mode of ['blitz', 'word bomb']) {
  for (const [w, h] of [[360, 640], [390, 844], [1093, 614], [1366, 768]]) {
    test(`${mode} (8 players) ${w}x${h}: REBIRTH READY in 1-2 lines, no row under the foot, no scroll`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: w, height: h });
      const mock = await installBackendMock(page);
      await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
      // the REBIRTH is READY (SEED alone is not, and this check then measured nothing - dec24): a season-2 save past the R2 gate
      await page.addInitScript(() => {
        if (sessionStorage.getItem('rr.seeded')) return;
        sessionStorage.setItem('rr.seeded', '1');
        for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier', 'pv10']) localStorage.setItem(`taw.tut.${k}`, '1');
        const s = { 'taw.s2.welcome': JSON.stringify({ st: 'done' }), 'taw.s2.xp': JSON.stringify({ lv: 64, f: 0.3, rc: 2, v: 10 }), 'taw.s2.rebirths': '2', 'taw.s2.playsec': '9000', 'taw.s2.gems': JSON.stringify({ v: 1, bal: 340, peak: 900, streak: 2, mig: 1 }) };
        for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
        window.__TAW_NO_ACHIEVEMENT_GRANT = true; window.__TAW_NO_CONTRACTS = true;
      });
      await OVERS[mode].go(page, mock, true);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(3500);
      await page.mouse.click(5, 5);
      await page.waitForTimeout(600);
      const m = await page.evaluate(() => {
        const vis = (e) => { const b = e && e.getBoundingClientRect(); return b && b.width && b.height ? b : null; };
        const rr = document.querySelector('.game-over-overlay .rr-ready-btn');
        const rb = vis(rr);
        let lines = 0;
        if (rb) { const g = document.createRange(); g.selectNodeContents(rr); lines = new Set([...g.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top))).size; }
        const foot = vis(rr && rr.closest('.game-over-actions'));
        const under = foot ? [...document.querySelectorAll('.game-over-overlay .cb-score-row')].map(vis).filter(Boolean)
          .filter((b) => Math.min(b.bottom, foot.bottom) - Math.max(b.top, foot.top) > 1 && Math.min(b.right, foot.right) - Math.max(b.left, foot.left) > 1).length : 0;
        const card = document.querySelector('.game-over-card');
        return { shown: !!rb, lines, under, scroll: card ? card.scrollHeight - card.clientHeight : 0 };
      });
      // the phone WORD BOMB card tucks REBIRTH READY away when it is tight (data-ko-tight) — nothing to read there; everywhere else it shows
      if (mode === 'word bomb' && w < 900 && !m.shown) return;
      expect(m.shown, 'REBIRTH READY is on the card').toBe(true);
      if (OUT) await page.screenshot({ path: `${OUT}/rr-${mode.replace(' ', '-')}-${w}x${h}.png` });
      expect(m.lines, 'REBIRTH READY reads in one or two lines').toBeLessThanOrEqual(2);
      expect(m.under, 'no score row sits under the pinned foot').toBe(0);
      expect(m.scroll, 'the end card does not scroll').toBeLessThanOrEqual(3);
    });
  }
}
