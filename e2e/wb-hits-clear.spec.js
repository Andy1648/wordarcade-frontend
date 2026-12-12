// e2e/wb-hits-clear.spec.js — dec10, Andy: "for word bomb (on pc screen), the number of hits overlaps with prompt and what I
// write". The streak badge was pinned to the prompt's centre, so a long word ran under it. At every desktop / Chromebook /
// phone size, with a live streak and a 15-letter word typed: the badge touches no letter, no label, no clock, and stays on
// the board.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';

const ME = 'e2e-player';
const WORDS = ['though', 'rough', 'tough', 'dough', 'cough', 'bough', 'enough', 'plough', 'trough', 'slough', 'brought'];

for (const [w, h] of [[1920, 950], [1366, 768], [1366, 625], [1280, 593], [1100, 700], [390, 844]]) {
  test(`${w}x${h}: 11 HITS never covers the typed word`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await page.addInitScript(() => { for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1'); });
    await page.goto('/?portal=1&season2=1');
    // the room is pushed once the socket is up, not after a fixed wait (a slow load left it on the menu)
    await expect.poll(() => mock.connectionAttempts(), { timeout: 20000 }).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    const used = [];
    const turn = (id = ME) => mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: id, players, combo: 'ough', timerSeconds: 22, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: used, usedAnswers: [] } });
    turn();
    const input = page.locator('.game-input');
    await expect(input).toBeEnabled({ timeout: 10000 });
    await page.waitForTimeout(3500); // the 3-2-1
    for (const word of WORDS) {
      await input.fill(word);
      await input.press('Enter');
      await page.waitForTimeout(350);
      mock.pushToClient({ type: 'word_result', payload: { accepted: true, word, playerId: ME } });
      await page.waitForTimeout(200);
      used.push(word.toUpperCase());
      turn('p2');
      await page.waitForTimeout(60);
      turn();
      await page.waitForTimeout(120);
    }
    const badge = page.locator('.combo-meter--wb .combo-badge');
    await expect(badge.locator('.combo-count')).not.toHaveText('0');
    await input.fill('thoroughgoingly');
    await page.waitForTimeout(900);
    const hits = await page.evaluate(() => {
      const r = (el) => el.getBoundingClientRect();
      const b = r(document.querySelector('.combo-meter--wb .combo-badge'));
      const range = document.createRange();
      const out = [];
      const check = (sel) => {
        for (const el of document.querySelectorAll(sel)) {
          range.selectNodeContents(el);
          const t = range.getBoundingClientRect();
          if (t.width && b.left < t.right - 1 && b.right > t.left + 1 && b.top < t.bottom - 1 && b.bottom > t.top + 1) out.push(`${sel} "${el.textContent}"`);
        }
      };
      check('.game-combo'); check('.game-combo-label'); check('.wb-timer');
      const s = r(document.querySelector('.game-stage--wb'));
      if (b.left < s.left || b.top < s.top) out.push('off the board');
      return out;
    });
    expect(hits).toEqual([]);
  });
}
