// e2e/pc-fit-social.spec.js — the in-room / in-game SOCIAL screens on a PC window (dec12): watching a live game
// (Word Bomb + Category Blitz), the Blitz round-break answer review, the Blitz final scoreboard and the 8-player Word
// Bomb results. A FULL 8-player lobby with 16-letter and CJK / Hangul names and long multi-word answers, on a mocked
// socket. Every screen: nothing overlaps, no text spills out of its box, nothing leaves the window.
//   * WATCHING BLITZ: no YOUR ANSWERS (a watcher types nothing) — THE RACE holds all 8 players, inside the rail.
//   * BLITZ FINAL: every name + score stays inside its row (two 200px columns used to run them off the card); on a
//     window with the height for it the 8 rows are ONE ranked column; on a 1920 window the card takes the width.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { expectNoLayoutDefects } from './support/overlap.js';

const ME = 'e2e-player';
const NAMES = ['ANDY', 'BETTERTHANANDYXX', '龍之谷の王様プレイヤー', 'MIA', 'SUPERCALIFRAGILI', '김민준최고수', 'ZED', 'XX_NOSCOPE_420XX'];
const LONG = ['pepperoni and pineapple', 'buffalo chicken with ranch', 'caramelized onions', 'sundried tomatoes', 'prosciutto di parma',
  'roasted red peppers', 'artichoke hearts', 'kalamata olives', 'gorgonzola', 'jalapenos', 'mozzarella', 'anchovies', 'basil', 'ham'];
const CATEGORY = 'Pizza toppings nobody admits to liking';
const SIZES = [[1920, 743], [1366, 625], [1280, 650], [1920, 1080]];

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => {
    window.__TAW_LUCKY = 'off';
    window.__TAW_RARE_POP = 'off';
    try { localStorage.setItem('taw.seenGameSpotlight', '1'); } catch { /* storage blocked */ }
  });
  const mock = await installBackendMock(page);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  return mock;
}

/** every finite animation on the page has landed (pop-ins, stamps, slides) — never a fixed sleep */
async function settled(page) {
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && t.iterations !== Infinity; })
    .map((a) => a.finished.catch(() => null))));
}

/** boxes of `sel` that leave `within` (or the window) by more than 1px */
const outside = (page, sel, within) => page.evaluate(({ sel, within }) => {
  const b = within ? document.querySelector(within).getBoundingClientRect() : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  return [...document.querySelectorAll(sel)].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width && (r.left < b.left - 1 || r.top < b.top - 1 || r.right > b.right + 1 || r.bottom > b.bottom + 1);
  }).map((el) => `${el.className} "${el.textContent.slice(0, 30)}"`);
}, { sel, within });

async function blitzFinal(page, w, h) {
  const m = await boot(page, w, h);
  const players = NAMES.map((name, i) => ({ id: i === 0 ? ME : `p${i}`, name, isHost: i === 0 }));
  m.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players, gameType: 'category-blitz', status: 'waiting' } });
  m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  m.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 30, category: CATEGORY, categoryId: 'x', rerollsRemaining: 1, topN: 376 } });
  await page.locator('.cb-category-display').waitFor();
  const res = players.map((p, i) => {
    const answers = LONG.slice(0, [14, 9, 12, 4, 8, 3, 10, 6][i]);
    return { id: p.id, name: p.name, answers, roundScore: answers.length };
  });
  m.pushToClient({ type: 'round_end', payload: { round: 1, totalRounds: 3, category: CATEGORY, nextInMs: 20000, sampleAnswers: ['figs', 'clams', 'kimchi'], playerResults: res } });
  await page.locator('.sc-show').waitFor();
  return { m, res };
}

for (const [w, h] of SIZES) {
  test(`watching Word Bomb, 8 players — fits ${w}x${h}`, async ({ page }) => {
    const m = await boot(page, w, h);
    const players = NAMES.map((name, i) => ({ id: `p${i}`, name, lives: 3, isHost: i === 0 }));
    m.pushToClient({ type: 'room_spectating', payload: { code: 'WXYZ' } });
    m.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', gameType: 'word-bomb', hostId: 'p0', difficultyKey: 'chill', players } });
    m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb', difficultyKey: 'chill', spectator: true, watchOnly: true } });
    m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players, combo: 'ing', timerSeconds: 20, maxLives: 3, usedWords: ['SINGING', 'BREATHTAKING', 'KINGDOM'] } });
    await expect(page.getByTestId('watch-chip')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.wb-seat')).toHaveCount(8);
    await settled(page);
    expect(await outside(page, '.wb-seat, .game-header, .game-watch-note')).toEqual([]);
    await expectNoLayoutDefects(expect, page, `WB watch ${w}x${h}`);
  });

  test(`watching Category Blitz, 8 players — the race holds everyone, fits ${w}x${h}`, async ({ page }) => {
    const m = await boot(page, w, h);
    const players = NAMES.map((name, i) => ({ id: `p${i}`, name, isHost: i === 0 }));
    m.pushToClient({ type: 'room_spectating', payload: { code: 'WXYZ' } });
    m.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', hostId: 'p0', players, gameType: 'category-blitz', status: 'playing' } });
    m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz', spectator: true, watchOnly: true } });
    m.pushToClient({ type: 'round_start', payload: { round: 2, totalRounds: 3, timerSeconds: 45, category: CATEGORY, categoryId: 'x', rerollsRemaining: 0, topN: 376 } });
    players.forEach((p, i) => m.pushToClient({ type: 'player_progress', payload: { playerId: p.id, answerCount: 3 + i * 2 } }));
    await expect(page.getByTestId('watch-chip')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.cb-round-side.is-watch')).toBeVisible();
    await expect(page.locator('.cb-my-answers'), 'a watcher has no answers to list').toHaveCount(0);
    await expect(page.locator('.rj-row:not(.is-out)')).toHaveCount(8);
    await settled(page);
    expect(await outside(page, '.rj-row', '.cb-round-side'), 'every race row inside the rail').toEqual([]);
    expect(await outside(page, '.cb-round-side, .cb-category-display')).toEqual([]);
    await expectNoLayoutDefects(expect, page, `Blitz watch ${w}x${h}`);
  });

  test(`Blitz round break + final scoreboard, 8 players — fit ${w}x${h}`, async ({ page }) => {
    test.setTimeout(60000);
    const { m, res } = await blitzFinal(page, w, h);
    await expect(page.locator('.sc-card')).toHaveCount(8);
    await settled(page);
    await expect.poll(() => outside(page, '.sc-card'), { timeout: 8000 }).toEqual([]);
    await expectNoLayoutDefects(expect, page, `Blitz break ${w}x${h}`);

    const totals = res.map((r) => ({ id: r.id, name: r.name, score: r.roundScore * 3 }));
    m.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: totals } });
    await expect(page.locator('.cb-score-row')).toHaveCount(8);
    await settled(page);
    const card = page.locator('.cb-over-card');
    // every name / score inside its own row, every row inside the card, the card inside the window
    const spill = await page.evaluate(() => [...document.querySelectorAll('.cb-score-row')].flatMap((row) => {
      const b = row.getBoundingClientRect();
      return [...row.querySelectorAll('.fit-in, .cb-score-pts, .cb-score-rank')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < b.left - 1 || r.right > b.right + 1;
      }).map((el) => el.textContent);
    }));
    expect(spill, 'names and scores stay inside their rows').toEqual([]);
    expect(await outside(page, '.cb-score-row', '.cb-over-card')).toEqual([]);
    expect(await outside(page, '.cb-over-card, .game-over-rematch, .game-over-leave')).toEqual([]);
    // two columns = some row starts past the middle of another (the winner row's own scale/tilt shifts it a few px)
    const cols = await page.evaluate(() => { const rs = [...document.querySelectorAll('.cb-score-row')].map((r) => r.getBoundingClientRect()); const min = Math.min(...rs.map((r) => r.left)); return rs.some((r) => r.left > min + r.width / 2) ? 2 : 1; });
    if (w >= 1160 && h >= 600) expect(cols, 'one ranked column').toBe(1);
    if (w >= 1500) expect((await card.boundingBox()).width, 'the card takes a big window\'s width').toBeGreaterThan(w * 0.6);
    await expectNoLayoutDefects(expect, page, `Blitz final ${w}x${h}`);
  });

  test(`Word Bomb results, 8 players — fit ${w}x${h}`, async ({ page }) => {
    test.setTimeout(60000);
    const m = await boot(page, w, h);
    const players = NAMES.map((name, i) => ({ id: i === 0 ? ME : `p${i}`, name, lives: 3, isHost: i === 0 }));
    m.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
    await page.waitForTimeout(80);
    m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    await page.waitForTimeout(80);
    const WORDS = ['STRAWBERRY', 'STRENGTHEN', 'STRAIGHTFORWARD', 'DISTRACTION', 'STRING', 'CONSTRUCTION'];
    let k = 0;
    for (const p of players) {
      m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: p.id, players, combo: 'str', timerSeconds: 22, maxLives: 3, round: 1, usedWords: [] } });
      await page.waitForTimeout(30);
      m.pushToClient({ type: 'word_result', payload: { accepted: true, word: WORDS[k++ % WORDS.length], playerId: p.id } });
      await page.waitForTimeout(40);
    }
    const dead = new Set();
    for (const id of ['p7', 'p6', 'p5', 'p4', 'p3', ME, 'p1']) {
      dead.add(id);
      m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players: players.map((p) => ({ ...p, lives: dead.has(p.id) ? 0 : 3 })), combo: 'ing', timerSeconds: 22, usedWords: [] } });
      await page.waitForTimeout(100);
    }
    m.pushToClient({ type: 'game_over', payload: { winnerId: 'p2' } });
    await page.locator('.game-over-overlay .rs2').waitFor();
    await settled(page);
    expect(await outside(page, '.rs2')).toEqual([]);
    await expectNoLayoutDefects(expect, page, `WB results ${w}x${h}`);
  });
}
