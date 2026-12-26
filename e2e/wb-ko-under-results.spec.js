// e2e/wb-ko-under-results.spec.js — the last K.O. never plays over Word Bomb's results card (dec25: sat-feel saw the board's
// K.O. slam sit on the card's middle column for ~1 s, because the server sends game_over right behind the last knockout and the
// slam, a fixed z-60 layer, outlived the board it belongs to). The bomb's blast did the same. Once the results overlay is up there is no K.O. and no blast on screen, at
// 1920x1080 / 1366x768 / 390x844, with motion on (the slam's real timeline).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const ME = 'e2e-player';
for (const vp of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`word bomb @ ${vp.width}x${vp.height}: the last K.O. never sits on the results card`, async ({ page }) => {
    await page.setViewportSize(vp);
    const mock = await installBackendMock(page);
    await page.addInitScript(() => {
      window.__TAW_NO_CONTRACTS = true;
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    });
    await page.goto('/?portal=1&race=1&season2=1');
    await menuReady(page);
    const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 1 }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players, combo: 'an', usedWords: [], timerSeconds: 30, maxLives: 3 } });
    await page.waitForTimeout(4700); // the intro countdown
    // the rival's bomb goes off: the knockout, then game_over right behind it (as the server sends them)
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: [players[0], { ...players[1], lives: 0, eliminated: true }], combo: 'an', usedWords: [], timerSeconds: 30, maxLives: 3 } });
    await page.waitForTimeout(120);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
    await page.locator('.game-over-overlay').waitFor({ timeout: 8000 });
    const shots = process.env.SHOTS;
    let seen = 0;
    for (let t = 0; t < 2000; t += 100) {
      if (await page.locator('.ko-overlay, .explosion-blast').count()) seen++;
      if (shots && (t === 400 || t === 700)) await page.screenshot({ path: `${shots}/ko-${vp.width}-${t}.png` });
      await page.waitForTimeout(100);
    }
    expect(seen, 'frames with a K.O. over the results').toBe(0);
  });
}
