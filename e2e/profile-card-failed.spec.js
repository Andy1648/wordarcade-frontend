// e2e/profile-card-failed.spec.js — a profile card whose showcase read BREAKS says COULDN'T LOAD (dec12). Before, a
// network error came back as "no showcase" and the card showed "?" tiles as if the player had nothing to show. GET-only:
// the board and every profile_showcase read are stubbed (boardMock + page.route); nothing is written anywhere.
//   • read aborted (offline) or a 503 → the COULDN'T LOAD line, readable, inside the card, over nothing
//   • an empty answer (a player with no showcase yet) → NO such line, just the "?" tiles, as before
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';

const SHOTS = process.env.PCF_SHOTS || '';
const FUTURE = Date.now() + 86400000;
const ROWS = Array.from({ length: 12 }, (_, i) => ({
  id: `r${i}`, username: `PLAYER${i}`, level: 900 - i * 10, rebirths: 9, stars: 0,
  lifetime_words: 5000 - i, lifetime_letters: 25000, wins_per_word: 10, econ: 13, submitted_at: FUTURE,
}));

async function openCard(page, w, h, showcase) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await mockBoard(page, [], { caps: true, shared: { rows: ROWS.map((r) => ({ ...r })), secrets: new Map(), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('pcf')) return;
    sessionStorage.setItem('pcf', '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.seen.patch', '2026-10-22');
    localStorage.setItem('taw.econ', '12');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 835, f: 0.1, rc: 9, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', '9');
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    window.__TAW_NO_CONTRACTS = true;
    window.__TAW_NO_AUTONAME = true;
  });
  const methods = [];
  await page.route('**/rest/v1/profile_showcase*', (route) => {
    methods.push(route.request().method());
    return showcase(route);
  });
  await page.goto('/?portal=1&season2=1');
  await navControl(page, 'leaderboard').click();
  const lb = page.locator('.lb2');
  await lb.waitFor({ state: 'visible' });
  const row = lb.locator('.lb2-row[data-id="r6"]');
  await row.waitFor({ timeout: 15000 });
  await row.scrollIntoViewIfNeeded();
  await row.click();
  const card = page.getByTestId('profile-card');
  await expect(card).toBeVisible({ timeout: 10000 });
  return { card, methods };
}

for (const [W, H] of [[1920, 743], [1366, 625], [390, 844]]) {
  for (const [why, showcase] of [
    ['offline', (r) => r.abort('internetdisconnected')],
    ['a 503', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"down"}' })],
  ]) {
    test(`${W}x${H}: the showcase read fails (${why}) — the card says COULDN'T LOAD`, async ({ page }) => {
      const { card, methods } = await openCard(page, W, H, showcase);
      const line = card.getByTestId('profile-failed');
      await expect(line).toBeVisible();
      await expect(line).toContainText('COULDN’T LOAD');
      const m = await line.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const c = el.closest('[data-testid="profile-card"]').getBoundingClientRect();
        const k = el.offsetHeight ? r.height / el.offsetHeight : 1;
        return { px: parseFloat(getComputedStyle(el).fontSize) * Math.min(1, k), inside: r.left >= c.left - 1 && r.right <= c.right + 1 && r.bottom <= c.bottom + 1, font: getComputedStyle(el).fontFamily };
      });
      expect(m.px, 'readable').toBeGreaterThanOrEqual(12.9);
      expect(m.inside, 'inside the card').toBe(true);
      expect(m.font).toMatch(/Space Mono/);
      const { overlaps } = await layoutDefects(page);
      expect(overlaps.filter((o) => /COULDN/.test(o)), 'over nothing').toEqual([]);
      expect(methods.length).toBeGreaterThan(0);
      expect(methods.every((x) => x === 'GET'), 'GET only').toBe(true);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/couldnt-load-${why.replace(/\W+/g, '')}-${W}x${H}.png` });
    });
  }
}

test('a player with NO showcase yet still shows the "?" tiles — and no COULDN\'T LOAD', async ({ page }) => {
  const { card } = await openCard(page, 1366, 625, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await expect(card.locator('.pc-gear[data-slot="1"] .pc-gear-name')).toHaveText('?', { timeout: 10000 });
  await expect(card.getByTestId('profile-failed')).toHaveCount(0);
});
