// e2e/room-host-followups.spec.js — two host-side follow-ups from the dec12 PC host pass.
// (1) the pre-game 3-2-1 dims the whole game, the "3 WORDS TO EARN" pill included: the countdown's scrim is the top
//     element at the pill's centre (it used to sit above the scrim, undimmed). After GO the pill is back on top.
// (2) ADD BOT OPPONENT is for a host with a free seat: a room the lobby bots have filled (8/8) hides it; a lone host
//     (1/8) still gets it. Mocked socket, render only.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const SIZES = [[1920, 743], [1366, 625], [1280, 650], [390, 844]];
const ME = 'e2e-player';
const you = { id: ME, name: 'YOU', lives: 3, isHost: true };
const bots = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `BOTTY${i}`, lives: 3, isBot: true, lobbyBot: true }));
const room = (players) => ({ type: 'room_update', payload: { code: 'WXYZ', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  const m = await installBackendMock(page);
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  return m;
}

// is the scrim (or something inside it) the top element at the pill's centre?
const pillUnderScrim = (page) => page.evaluate(() => {
  const pill = document.querySelector('.wins-hud');
  if (!pill) return null;
  const r = pill.getBoundingClientRect();
  // the pill is pointer-events:none (it never blocks play), which hit-testing skips: lend it pointer events for the probe
  pill.style.pointerEvents = 'auto';
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  pill.style.pointerEvents = '';
  return { covered: !!(top && top.closest('.countdown-overlay')), onPill: !!(top && top.closest('.wins-hud')) };
});

for (const [w, h] of SIZES) {
  test(`3-2-1 dims the WORDS TO EARN pill @ ${w}x${h}`, async ({ page }) => {
    test.setTimeout(60000);
    const m = await boot(page, w, h);
    const four = [you, ...bots(3)];
    m.pushToClient(room(four));
    await page.locator('.room-start-btn').waitFor();
    m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: four, combo: 'ing', timerSeconds: 20, maxLives: 3, usedWords: [] } });
    await page.locator('.countdown-text').first().waitFor({ timeout: 8000 });
    await page.locator('.wins-hud').waitFor();
    expect(await pillUnderScrim(page), 'the countdown scrim covers the pill').toEqual({ covered: true, onPill: false });
    await page.locator('.countdown-overlay').waitFor({ state: 'detached', timeout: 8000 });
    expect(await pillUnderScrim(page), 'after GO the pill is back on top').toEqual({ covered: false, onPill: true });
  });

  test(`ADD BOT hides when no seat is free @ ${w}x${h}`, async ({ page }) => {
    test.setTimeout(60000);
    const m = await boot(page, w, h);
    m.pushToClient(room([you]));
    await expect(page.locator('.room-addbot-btn'), 'a lone host (1/8) can add a bot').toBeVisible();
    m.pushToClient(room([you, ...bots(6)]));
    await expect(page.locator('.room-players-label')).toContainText('7/8');
    await expect(page.locator('.room-addbot-btn'), 'a free seat (7/8) still offers it').toBeVisible();
    m.pushToClient(room([you, ...bots(7)]));
    await expect(page.locator('.room-players-label')).toContainText('8/8');
    await expect(page.locator('.room-addbot-btn'), 'a full room (8/8) has no seat for a bot').toHaveCount(0);
    await expect(page.locator('.room-start-btn'), 'START still there').toBeVisible();
  });
}
