// e2e/lb-cover.spec.js — the open LEADERBOARD is an opaque full-screen layer, so the menu, wall art and particles under it
// must not be rendered (board review dec12: the wall's parallax, graffiti and cursor dot kept restyling + repainting
// every frame under the board — idle main thread 1.7-2.4 s per 3 s, 0.3-0.9 s with the cover). LeaderboardV2 marks
// <html data-lb-cover>; LeaderboardV2.css hides the covered layers with content-visibility. Closing the board must show
// the menu again, untouched.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';

const SECRET = 'c4'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const ROWS = Array.from({ length: 60 }, (_, i) => ({
  id: `p${i}`, username: `PLAYER${String(i).padStart(3, '0')}`, week_levels: 0, week_rebirths: 0, week_stars: 0,
  level: 900 - i * 7, rebirths: Math.max(0, 40 - i), stars: 0, lifetime_words: 9000 - i * 50, lifetime_letters: 40000,
  wins_per_word: 10, econ: 13, submitted_at: FUTURE,
}));
const COVERED = ['.homepage-stage', '.wall-scene', '.particle-field', '.cursor-trail', '.menu-xp-fx'];

async function boot(page) {
  await page.setViewportSize({ width: 1366, height: 625 });
  await installBackendMock(page);
  await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; });
  const me = { id: 'me', username: 'COVERME', level: 120, rebirths: 3, stars: 0, lifetime_words: 500, lifetime_letters: 3000, wins_per_word: 10, econ: 13, submitted_at: FUTURE };
  await mockBoard(page, [], { caps: true, shared: { rows: [...ROWS, me], secrets: new Map([[SECRET, 'me']]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, s2Weekly: true, rebirth: { delayMs: 0 }, season2: true });
  await page.addInitScript(({ secret, me }) => {
    if (sessionStorage.getItem('lbc.seeded')) return;
    sessionStorage.setItem('lbc.seeded', '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'me', username: me.username }));
    localStorage.setItem('taw.lb.secret', secret);
    localStorage.setItem('taw.econ', '12');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: me.level, f: 0.1, rc: me.rebirths, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', String(me.rebirths));
  }, { secret: SECRET, me });
  await page.goto('/?portal=1&season2=1');
  await navControl(page, 'leaderboard').waitFor({ state: 'visible' });
}

/** content-visibility of every present covered layer, by selector */
const coverState = (page) => page.evaluate((sels) => Object.fromEntries(sels
  .map((s) => [s, document.querySelector(s)])
  .filter(([, el]) => el)
  .map(([s, el]) => [s, getComputedStyle(el).contentVisibility])), COVERED);

test('the open board stops rendering the menu it covers, and closing it brings the menu back', async ({ page }) => {
  await boot(page);
  const before = await coverState(page);
  expect(Object.keys(before)).toEqual(expect.arrayContaining(['.homepage-stage', '.wall-scene'])); // the layers exist
  for (const v of Object.values(before)) expect(v).toBe('visible');

  await navControl(page, 'leaderboard').click();
  const lb = page.locator('.lb2');
  await lb.waitFor({ state: 'visible' });
  await expect(lb.locator('.lb2-scroll .lb2-row').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('html')).toHaveAttribute('data-lb-cover', '');
  const open = await coverState(page);
  for (const [sel, v] of Object.entries(open)) expect(v, `${sel} under the open board`).toBe('hidden');
  // the board itself is untouched by the cover: it fills the viewport and paints opaque
  const fill = await lb.evaluate((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, bg: getComputedStyle(el).backgroundColor }; });
  expect(fill.w).toBe(1366);
  expect(fill.h).toBe(625);
  expect(fill.bg).toMatch(/^rgb\(/); // opaque (no rgba alpha), so nothing under it could show anyway

  await page.keyboard.press('Escape');
  await lb.waitFor({ state: 'detached' });
  await expect(page.locator('html')).not.toHaveAttribute('data-lb-cover', /.*/);
  const after = await coverState(page);
  for (const [sel, v] of Object.entries(after)) expect(v, `${sel} after closing`).toBe('visible');
  await expect(navControl(page, 'leaderboard')).toBeVisible();
});
