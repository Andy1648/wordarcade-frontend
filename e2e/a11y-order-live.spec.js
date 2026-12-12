// e2e/a11y-order-live.spec.js — the second keyboard / screen-reader pass (dec12):
//   1. the menu's Tab order reaches the GAME CARDS before CREDITS (CREDITS sat earlier in the DOM; it is placed by grid-area,
//      so moving it last changes the Tab order only — the shot comparison stays in the PR);
//   2. play speaks through ONE pooled polite live region: a word accepted / rejected + why, whose turn (your letters), a life
//      lost, the winner; a Blitz round's category and results. One node for the whole game, and typing writes nothing to it;
//   3. tonight's CSS one-shots (the splash's yellow flash, the empty / loading state card) stop under the in-app REDUCE MOTION.
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu } from './support/backendMock.js';

const ME = 'e2e-player';
const quiet = async (page) => {
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.intro.seen']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.reveal', 'all');
    window.__TAW_LUCKY = 'off';
    window.__TAW_RARE_POP = 'off';
  });
};
const spoken = (page) => page.evaluate(() => {
  const n = document.querySelectorAll('[data-announcer]');
  return { count: n.length, text: n[0] ? n[0].textContent : '', live: n[0] ? n[0].getAttribute('aria-live') : null };
});

for (const [w, h] of [[1366, 768], [1920, 743]]) {
  test(`${w}x${h}: Tab reaches every game card before CREDITS`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await quiet(page);
    await installBackendMock(page);
    await gotoMenu(page);
    await page.waitForTimeout(1200);
    const order = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const k = await page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? null : (a.classList.contains('game-card') ? 'CARD' : a.classList.contains('homepage-credits-link') ? 'CREDITS' : 'x'); });
      if (k === null && order.length) break;
      order.push(k);
    }
    const credits = order.indexOf('CREDITS');
    const lastCard = order.lastIndexOf('CARD');
    expect(lastCard, 'cards reached').toBeGreaterThan(-1);
    if (credits > -1) expect(credits, `order ${order.join(',')}`).toBeGreaterThan(lastCard);
  });
}

test('Word Bomb speaks: your turn + letters, a reject + why, an accept, a life lost, the winner — one node, silent while typing', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await quiet(page);
  const mock = await installBackendMock(page);
  await gotoMenu(page);
  const players = [{ id: ME, name: 'ANDY', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, players, status: 'waiting' } });
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'at', usedWords: [], timerSeconds: 30 } });
  const input = page.locator('.game-wrap input').first();
  await expect(input).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => (await spoken(page)).text, { timeout: 8000 }).toContain('Your turn. Letters: A T.');
  expect((await spoken(page)).live).toBe('polite');

  // typing writes NOTHING to the live node
  const writes = await page.evaluate(() => { const n = document.querySelector('[data-announcer]'); window.__annW = 0; new MutationObserver((m) => { window.__annW += m.length; }).observe(n, { childList: true, characterData: true, subtree: true }); return true; });
  expect(writes).toBe(true);
  await input.pressSequentially('catc', { delay: 40 });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__annW), 'no write per keystroke').toBe(0);

  // a local reject (too short) says why
  await input.fill('at');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await spoken(page)).text, { timeout: 5000 }).toMatch(/Rejected: too short/i);

  // an accept, then the turn passes and I lose a life
  mock.pushToClient({ type: 'word_result', payload: { accepted: true, word: 'catalog', playerId: ME } });
  await expect.poll(async () => (await spoken(page)).text, { timeout: 5000 }).toContain('catalog accepted.');
  const hurt = [{ ...players[0], lives: 2 }, players[1]];
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players: hurt, combo: 'in', usedWords: ['catalog'], timerSeconds: 30 } });
  await expect.poll(async () => (await spoken(page)).text, { timeout: 5000 }).toMatch(/You lost a life\. 2 lives left\./);
  await expect.poll(async () => (await spoken(page)).text, { timeout: 5000 }).toMatch(/RIVAL's turn\./);

  mock.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
  await expect.poll(async () => (await spoken(page)).text, { timeout: 5000 }).toContain('Game over. You win!');
  expect((await spoken(page)).count, 'ONE pooled live node for the whole game').toBe(1);
});

test('Category Blitz speaks: the round + category, an answer, the round results', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await quiet(page);
  const mock = await installBackendMock(page);
  await gotoMenu(page);
  const players = [{ id: ME, name: 'ANDY', isHost: true }, { id: 'p2', name: 'RIVAL' }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players, gameType: 'category-blitz', status: 'waiting' } });
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 60, category: 'Pizza toppings', categoryId: 'pizza', rerollsRemaining: 1, topN: 376, pack: 'food' } });
  await expect.poll(async () => (await spoken(page)).text, { timeout: 10000 }).toContain('Round 1 of 3. Category: Pizza toppings.');
  mock.pushToClient({ type: 'answer_result', payload: { accepted: true, answer: 'pepperoni' } });
  await expect.poll(async () => (await spoken(page)).text, { timeout: 5000 }).toContain('pepperoni accepted.');
  mock.pushToClient({ type: 'round_end', payload: { round: 1, totalRounds: 3, category: 'Pizza toppings', sampleAnswers: [], playerResults: [{ id: ME, name: 'ANDY', roundScore: 40, answers: ['pepperoni'] }, { id: 'p2', name: 'RIVAL', roundScore: 90, answers: ['ham', 'olives'] }] } });
  await expect.poll(async () => (await spoken(page)).text, { timeout: 5000 }).toContain('Round 1 over. You scored 40 with 1 answer. RIVAL led with 90.');
  expect((await spoken(page)).count).toBe(1);
});

test("tonight's one-shots stop under the in-app REDUCE MOTION", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await quiet(page);
  await installBackendMock(page);
  await page.goto('/');
  await page.locator('.splash-screen').waitFor({ state: 'visible' });
  const anim = (on) => page.evaluate((on) => {
    if (on) document.documentElement.dataset.reduceMotion = '1'; else delete document.documentElement.dataset.reduceMotion;
    const host = document.createElement('div');
    host.innerHTML = '<div class="splash-burst"></div><div class="kstate-card"></div>';
    document.body.appendChild(host);
    const out = [...host.children].map((el) => getComputedStyle(el).animationName);
    host.remove();
    return out;
  }, on);
  const off = await anim(false);
  expect(off[0], 'the splash flash plays with motion on').toBe('splash-burst-flash');
  const onn = await anim(true);
  expect(onn[0], 'the splash flash is off under REDUCE MOTION').toBe('none');
  // the house state card's CSS ships in the LEADERBOARD chunk: open the board, then check it
  await gotoMenu(page);
  await page.locator('[aria-label="Open leaderboard"]').first().click();
  await expect.poll(async () => (await anim(false))[1], { timeout: 10000, message: 'the state card pops with motion on' }).toBe('kstate-in');
  expect((await anim(true))[1], 'the state card does not pop under REDUCE MOTION').toBe('none');
});
