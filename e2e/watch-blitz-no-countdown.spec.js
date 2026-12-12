// e2e/watch-blitz-no-countdown.spec.js — a WATCHER of a Category Blitz game never gets the 3-2-1-GO (dec12). The
// mid-round snapshot (round_start { spectate }) already skipped it, but the NEXT round's start played the full
// countdown + GO burst over the board for someone who can't type (seen on a phone). Word Bomb already skips it for a
// watcher (join-midgame.spec.js). Control: a seated player still counts down into the next round.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const ME = 'e2e-player';
const PLAYERS = [{ id: 'host', name: 'HOST', isHost: true }, { id: 'p2', name: 'TWO' }];
const round = (n, extra = {}) => ({ type: 'round_start', payload: { round: n, totalRounds: 3, timerSeconds: 45, category: 'Pizza toppings', categoryId: 'x', rerollsRemaining: 0, topN: 376, ...extra } });
const roundEnd = (n) => ({ type: 'round_end', payload: { round: n, totalRounds: 3, category: 'Pizza toppings', nextInMs: 3000, sampleAnswers: ['figs'], playerResults: PLAYERS.map((p) => ({ id: p.id, name: p.name, answers: ['ham'], roundScore: 1 })) } });

// count every mount of the countdown from the first paint (a point-in-time check could miss it)
async function watchCountdown(page) {
  await page.addInitScript(() => {
    window.__countdownSeen = 0;
    const go = () => new MutationObserver(() => {
      if (document.querySelector('.countdown-overlay')) window.__countdownSeen += 1;
    }).observe(document.documentElement, { childList: true, subtree: true });
    if (document.documentElement) go(); else document.addEventListener('DOMContentLoaded', go);
  });
}

async function boot(page, vp) {
  await page.setViewportSize(vp);
  await page.route('**/umami.is/**', (r) => r.abort());
  await watchCountdown(page);
  const m = await installBackendMock(page);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  return m;
}

for (const vp of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
  test(`${vp.width}: a Blitz watcher sees the next round start with no 3-2-1-GO`, async ({ page }) => {
    const m = await boot(page, vp);
    m.pushToClient({ type: 'room_spectating', payload: { code: 'WXYZ' } });
    m.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', hostId: 'host', players: PLAYERS, gameType: 'category-blitz', status: 'playing' } });
    m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz', spectator: true, watchOnly: true } });
    m.pushToClient(round(1, { spectate: true })); // the mid-round snapshot
    await expect(page.getByTestId('watch-chip')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.cb-category-display')).toBeVisible();
    // the round ends and the NEXT one starts while they watch
    m.pushToClient(roundEnd(1));
    await expect(page.locator('.sc-show')).toBeVisible();
    m.pushToClient(round(2));
    await expect(page.locator('.cb-category-display')).toBeVisible();
    await page.waitForTimeout(1500); // the countdown would be up by now (it lasts ~2.8 s)
    expect(await page.evaluate(() => window.__countdownSeen), 'a watcher never gets the countdown').toBe(0);
  });
}

test('control: a seated Blitz player still counts down into the next round', async ({ page }) => {
  const m = await boot(page, { width: 1366, height: 768 });
  const seated = [...PLAYERS, { id: ME, name: 'YOU' }];
  m.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', hostId: 'host', players: seated, gameType: 'category-blitz', status: 'waiting' } });
  m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  m.pushToClient(round(1));
  await expect(page.locator('.cb-category-display')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__countdownSeen), { timeout: 5000 }).toBeGreaterThan(0);
  const first = await page.evaluate(() => window.__countdownSeen);
  await expect(page.locator('.countdown-overlay')).toHaveCount(0, { timeout: 8000 });
  m.pushToClient(roundEnd(1));
  await expect(page.locator('.sc-show')).toBeVisible();
  m.pushToClient(round(2));
  await expect.poll(() => page.evaluate(() => window.__countdownSeen), { timeout: 5000 }).toBeGreaterThan(first);
});
