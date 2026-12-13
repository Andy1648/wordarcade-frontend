// e2e/wall-no-tags-in-game.spec.js — the background wall stops self-writing during a game (dec12, Chromebook idle-Blitz
// trace). A fresh graffiti tag animates stroke-dashoffset on SVG text: a main-thread repaint of the whole wall every frame
// for 2.5 s, every 10-15 s, under a game screen that covers it. At 4x CPU an idle Blitz round ran 185-230 main frames per
// 15 s with it and ~60 without. The wall still self-writes on the menu (WallScene keeps scheduling, it skips the 'game' view).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const ME = 'e2e-player';

test('no graffiti tag is painted on the wall while a Blitz round sits idle', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1' })) localStorage.setItem(k, v); });
  const mock = await installBackendMock(page);
  await page.goto('/?portal=1');
  await menuReady(page);
  const players = [{ id: ME, name: 'YOU', isHost: true }, { id: 'p2', name: 'RIVAL' }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'category-blitz', hostId: ME, difficultyKey: 'chill', players } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 90, category: 'FRUITS', categoryId: 'fruits', rerollsRemaining: 1 } });
  await page.locator('.game-input').waitFor({ state: 'visible', timeout: 15000 });
  // count every tag the wall mounts from here on (a new one is due every 10-15 s)
  await page.evaluate(() => {
    window.__tags = 0;
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches('.wall-graffiti') || n.querySelector('.wall-graffiti'))) window.__tags += 1; })
      .observe(document.body, { subtree: true, childList: true });
  });
  await page.waitForTimeout(16_500);
  await expect(page.locator('.game-input')).toBeVisible();
  expect(await page.evaluate(() => window.__tags), 'tags painted during the round').toBe(0);
  expect(await page.locator('.wall-graffiti').count(), 'live tags on the wall in game').toBe(0);
});
