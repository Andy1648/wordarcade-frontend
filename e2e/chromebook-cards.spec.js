// e2e/chromebook-cards.spec.js — the desktop menu's SCROLLING CARD GRID (feat/menu-six-grid; it replaced the
// feat/chromebook-card-pages carousel, Andy oct5 "game cards are flattened and look horrendous", and the MORE GAMES
// panel — Andy nov25 "that but like make it scrollable downwards").
//
// dec10 (Andy: "theres so much extra space for the game cards to be bigger in the first place so why not just increase
// their sizes"): all seven modes sit on the first screen, four over three wider ones, filling the panel edge to edge. At
// every desktop / Chromebook size this FAILS on a card missing, cut off, covered or scrolled away, a row that stops short
// of either edge, leftover height, and NEWS lying on the OPEN ROOMS panel.
import { test, expect } from '@playwright/test';
import { GAMES } from '../src/gameData.js';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const TOL = 0.5;

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/?portal=1');
  await menuReady(page);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400); // the fit-math's second rAF pass
}

// every grid card's shape, and for the ones fully in the scrollport: off-viewport overhang + whether it is covered
function readCards(page) {
  return page.evaluate(() => {
    const s = document.querySelector('.homepage-cards-scroll');
    const port = s.getBoundingClientRect();
    return [...document.querySelectorAll('.homepage-cards-grid > .game-card-magnet')].map((m) => {
      const card = m.querySelector('.game-card');
      const r = card.getBoundingClientRect();
      const inView = r.top >= port.top - 0.5 && r.bottom <= port.bottom + 0.5;
      const peeks = !inView && r.top < port.bottom - 8 && r.bottom > port.bottom;
      const clip = Math.max(0 - r.left, r.right - innerWidth, 0 - r.top, r.bottom - innerHeight, 0);
      const hit = inView ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      const covered = hit && !m.contains(hit) ? `${hit.tagName.toLowerCase()}.${String(hit.getAttribute('class') || '').split(' ')[0]}` : '';
      return { game: m.getAttribute('data-game'), w: card.offsetWidth, h: card.offsetHeight, ratio: card.offsetWidth / card.offsetHeight, inView, peeks, clip, covered };
    });
  });
}

const SIZES = [[1920, 1080], [1920, 950], [1536, 730], [1440, 900], [1366, 768], [1366, 657], [1366, 625], [1280, 720], [1280, 593], [1280, 551], [1163, 501]];

for (const [w, h] of SIZES) {
  test(`${w}x${h}: every mode is on the first screen, four over three, filling the cards area`, async ({ page }) => {
    await installBackendMock(page);
    await boot(page, w, h);
    await expect(page.locator('.homepage-stage')).toHaveAttribute('data-paged', '');
    await expect(page.locator('.homepage-cards-arrow, .homepage-cards-dot, .homepage-cards-nav, .homepage-cards-more'), 'no pager / MORE left').toHaveCount(0);
    const cards = await readCards(page);
    expect(cards.length, 'every mode is on the grid').toBe(GAMES.length);
    for (const c of cards) {
      expect(c.inView, `${c.game} is not fully on the first screen`).toBe(true);
      expect(c.clip, `${c.game} off the viewport`).toBeLessThanOrEqual(TOL);
      expect(c.covered, `${c.game} is under another element`).toBe('');
    }
    // FILLED (dec10, Andy: "there's still a gap between the word bomb and the left menu"): both rows reach both edges of
    // the panel, and the cards take the height there is
    const g = await page.evaluate(() => {
      const box = document.querySelector('.homepage-cards-region').getBoundingClientRect();
      const rows = {};
      for (const m of document.querySelectorAll('.homepage-cards-grid > .game-card-magnet')) {
        const r = m.querySelector('.game-card').getBoundingClientRect();
        (rows[Math.round(r.top)] ||= []).push(r);
      }
      const list = Object.values(rows);
      return {
        per: list.map((x) => x.length),
        gaps: list.map((x) => [Math.min(...x.map((r) => r.left)) - box.left, box.right - Math.max(...x.map((r) => r.right))]),
        used: (Math.max(...list.flat().map((r) => r.bottom)) - Math.min(...list.flat().map((r) => r.top))) / box.height,
        news: (() => { const n = document.querySelector('[data-nav="news"]'); const m = document.querySelector('.mr-panel'); if (!n || !m) return ''; const a = n.getBoundingClientRect(); const b = m.getBoundingClientRect(); return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top ? 'NEWS lies on OPEN ROOMS' : ''; })(),
      };
    });
    expect(g.per).toEqual([4, GAMES.length - 4]);
    for (const [l, r] of g.gaps) { expect(l, 'gap on the left').toBeLessThanOrEqual(12); expect(r, 'gap on the right').toBeLessThanOrEqual(12); }
    expect(g.used, 'the cards use the height').toBeGreaterThan(0.9);
    expect(g.news).toBe('');
    // the last card opens its mode
    const last = await page.locator('.homepage-cards-grid > .game-card-magnet').last().getAttribute('data-game');
    await page.locator(`.homepage-cards-grid > .game-card-magnet[data-game="${last}"] .game-card`).click();
    await expect(page.locator('.mode-dialog-shell, .lp-panel').first()).toBeVisible();
  });
}

// (e) Andy oct6 SEASON 2 #5 "centre game cards exactly": the cards are centred IN THE CONSOLE (equal gaps to the cards
// region's edges, ±1.5px).
for (const { w, h } of [{ w: 1366, h: 657 }, { w: 1366, h: 768 }, { w: 1280, h: 551 }, { w: 1920, h: 1080 }]) {
  test(`${w}x${h}: the cards are centred — left gap = right gap`, async ({ page }) => {
    await installBackendMock(page);
    await boot(page, w, h);
    const g = await page.evaluate(() => {
      const rs = [...document.querySelectorAll('.homepage-cards-grid > .game-card-magnet')].map((m) => m.getBoundingClientRect());
      const box = document.querySelector('.homepage-cards-region').getBoundingClientRect();
      return { left: Math.min(...rs.map((r) => r.left)) - box.left, right: box.right - Math.max(...rs.map((r) => r.right)) };
    });
    expect(g.left, 'a card is outside the console').toBeGreaterThanOrEqual(0);
    expect(Math.abs(g.left - g.right), `left gap ${g.left.toFixed(1)} vs right gap ${g.right.toFixed(1)}`).toBeLessThanOrEqual(1.5);
  });
}
