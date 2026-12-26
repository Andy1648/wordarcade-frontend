// e2e/end-slam.spec.js — THE END SLAM prototype (?endslam=1, components/results/endSlam.js; dec25 audit #3: "one end-screen
// moment, the slam first, the receipt second"). Word Bomb's results card and CHAIN's run-over card:
//   * OFF (no flag): both cards are exactly as before (no data-endslam, the receipt rows shown, no headline);
//   * ON: the receipt (WB: WORDS/LETTERS, XP, BASE × M, bonus lines · CHAIN: the links list, WORDS line, SCORE/BEST/STREAK)
//     is hidden, the headline + total own the card, PLAY AGAIN / RESTART has the focus, nothing scrolls, every animation is
//     finite; SEE BREAKDOWN brings the receipt back (and the focus stays on PLAY AGAIN / RESTART);
//   * the flag survives the app tidying the address bar (routerBoot stashes it).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { pinDay } from './support/fixedDay.js';

const ME = 'e2e-player';
const WORDS = ['STRAND', 'INSTRUCT', 'STRONGEST', 'ASTRAY', 'DESTROY', 'STRIPE', 'CONSTRUCT', 'STRESS'];

async function boot(page, seed = {}) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await pinDay(page, '2026-11-11T15:00:00');
  const mock = await installBackendMock(page);
  await page.addInitScript((seed) => {
    window.__TAW_NO_CONTRACTS = true;
    if (sessionStorage.getItem('es.seeded')) return;
    sessionStorage.setItem('es.seeded', '1');
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.reduceMotion', '0');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  }, seed);
  return mock;
}

async function wbWin(page, flag) {
  const mock = await boot(page);
  await page.goto(`/?portal=1&season2=1${flag ? '&endslam=1' : ''}`);
  await menuReady(page);
  const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'b1', name: 'BOTTY', lives: 3, isBot: true }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(80);
  for (let k = 0; k < WORDS.length; k += 1) {
    const p = players[k % 2];
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: p.id, players, combo: 'str', timerSeconds: 22, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: [], usedAnswers: [] } });
    await page.waitForTimeout(40);
    mock.pushToClient({ type: 'word_result', payload: { accepted: true, word: WORDS[k], playerId: p.id } });
    await page.waitForTimeout(60);
  }
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: [players[0], { ...players[1], lives: 0 }], combo: 'ing', timerSeconds: 22, usedWords: [] } });
  await page.waitForTimeout(120);
  mock.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
  await page.locator('.game-over-overlay .rs2').waitFor();
}

const CH = fs.readFileSync('src/solo/words.accept.txt', 'utf8').split(/\s+/).filter((x) => /^[a-z]{4,9}$/.test(x)).slice(0, 20000);
async function chainRun(page, flag) {
  await boot(page, { 'taw.chain.runs': '5', wa_solo_chain_best: '40' });
  await page.goto(`/?chain=1&portal=1&season2=1&soloms=5000${flag ? '&endslam=1' : ''}`);
  const input = page.locator('.solo-input');
  await input.waitFor({ state: 'visible', timeout: 20000 });
  const used = new Set();
  for (let i = 0; i < 6; i++) {
    const raw = await page.evaluate(() => (document.querySelector('.solo-center .solo-cl') || {}).textContent || '');
    const pick = CH.find((x) => !used.has(x) && x.startsWith(raw.trim().toLowerCase().slice(0, 1)));
    if (!pick) break;
    used.add(pick);
    await input.fill(pick);
    await input.press('Enter');
    await page.waitForTimeout(250);
  }
  await page.locator('.solo-deathcard').waitFor({ timeout: 30000 });
}

const noScroll = (sel) => (page) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  const d = document.scrollingElement;
  return { card: el.scrollHeight - el.clientHeight, page: d.scrollHeight - d.clientHeight };
}, sel);
// the infinite animations on the page, by what they run on (the end cards add none: the same list with the flag off)
const infinite = (page) => page.evaluate(() => document.getAnimations().filter((a) => {
  const t = a.effect && a.effect.getTiming && a.effect.getTiming();
  return t && t.iterations === Infinity;
}).map((a) => `${a.animationName || 'waapi'} ${(a.effect.target && a.effect.target.className) || ''}`).sort());

test('WORD BOMB off: the results card is unchanged', async ({ page }) => {
  test.setTimeout(60_000);
  await wbWin(page, false);
  const card = page.locator('.rs2');
  await expect(card).not.toHaveAttribute('data-endslam', /.*/);
  await expect(page.locator('.rs2-wins')).toBeVisible();
  await expect(page.locator('.rs2-receipt-btn')).toHaveCount(0);
});

test('WORD BOMB on: WIN + the total first, the receipt behind SEE BREAKDOWN, PLAY AGAIN focused', async ({ page }) => {
  test.setTimeout(60_000);
  await wbWin(page, true);
  const card = page.locator('.rs2');
  await expect(card).toHaveAttribute('data-endslam', 'closed');
  for (const sel of ['.rs2-stats', '.rs2-wins']) await expect(page.locator(sel)).toBeHidden();
  await expect(page.locator('.rs2-stamp')).toContainText('WIN');
  await expect(page.locator('.rs2-total')).toBeVisible();
  await expect(page.locator('.rs2-total .rs2-sr')).toBeVisible(); // WINS EARNED is said on the slam box
  await expect(page.locator('.rs2 .game-over-rematch')).toBeFocused();
  // the total counts into the wallet: the wallet ends on the balance
  await page.waitForTimeout(3200);
  const total = Number(await page.locator('.rs2-total-num').getAttribute('data-wins-total'));
  expect(total).toBeGreaterThan(0);
  expect(await page.locator('.rs2-total-num').textContent()).toBe(`+${total}`);
  expect(await noScroll('.rs2')(page)).toEqual({ card: 0, page: 0 });
  expect(await infinite(page)).toEqual([]); // the flag-off card runs none either
  await page.locator('.rs2-receipt-btn').click();
  await expect(card).toHaveAttribute('data-endslam', 'open');
  await expect(page.locator('.rs2-wins')).toBeVisible();
  await expect(page.locator('.rs2-receipt-btn')).toHaveCount(0);
  await expect(page.locator('.rs2 .game-over-rematch')).toBeFocused();
  await page.waitForTimeout(500);
  expect(await noScroll('.rs2')(page)).toEqual({ card: 0, page: 0 });
});

test('CHAIN off: the run-over card is unchanged', async ({ page }) => {
  test.setTimeout(60_000);
  await chainRun(page, false);
  await expect(page.locator('.solo-deathcard')).not.toHaveAttribute('data-endslam', /.*/);
  await expect(page.locator('[data-testid="solo-slam"]')).toHaveCount(0);
  await expect(page.locator('.solo-scoreline')).toBeVisible();
});

test('CHAIN on: NEW BEST + the score slam first, the receipt behind SEE BREAKDOWN, RESTART focused', async ({ page }) => {
  test.setTimeout(60_000);
  await chainRun(page, true);
  const card = page.locator('.solo-deathcard');
  await expect(card).toHaveAttribute('data-endslam', 'closed');
  const slam = page.locator('[data-testid="solo-slam"]');
  await expect(slam).toBeVisible();
  await expect(slam.locator('.solo-slam-k')).toHaveText('NEW BEST');
  for (const sel of ['.solo-death-links', '.solo-scoreline', '.wins-earned-line']) await expect(page.locator(sel).first()).toBeHidden();
  await expect(page.locator('.wins-earned-num')).toBeVisible();
  await expect(page.locator('.solo-restart')).toBeFocused();
  await page.waitForTimeout(2200);
  const score = await page.evaluate(() => document.querySelector('.solo-slam-n').textContent);
  expect(Number(score.replace(/,/g, ''))).toBeGreaterThan(40);
  expect(await noScroll('.solo-deathcard')(page)).toEqual({ card: 0, page: 0 });
  expect(await infinite(page)).toEqual(['mascot-breathe mascot-bounce']); // the death card's mascot, flag off too — nothing new
  await page.locator('.solo-receipt-btn').click();
  await expect(card).toHaveAttribute('data-endslam', 'open');
  await expect(page.locator('.solo-scoreline')).toBeVisible();
  await expect(page.locator('.solo-death-links')).toBeVisible();
  await expect(page.locator('.solo-restart')).toBeFocused();
  // Enter on the focused RESTART is ONE restart (the window's armed Enter), never a second click
  await page.keyboard.press('Enter');
  await expect(page.locator('.solo-input')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('taw.chain.runs'))).toBe('7');
});
