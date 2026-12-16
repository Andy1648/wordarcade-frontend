// e2e/spectate-views.spec.js — WATCHING a live game on a PC (dec14, mission control: "WB, Blitz and Race spectate views at
// 1366x768 and 1920x1080: the watcher's board readable, the WATCHING line clear, the seats full size, nothing implies you can
// type"). A mocked socket hands the page a watcher's frames (room_spectating → room_update → a watchOnly game_started → the
// live snapshot), the way a SPECTATE tap from the room list does. Each view:
//   * fitProblems at the 13px floor: nothing on top of anything, nothing cut, nothing off the window;
//   * the WATCHING pill is on screen, its words at 13px or more;
//   * nothing a watcher could mistake for typing: no visible text field, no SEND / SKIP / SUBMIT, no "TYPE A WORD" prompt;
//   * WORD BOMB: the watcher's seats are the SAME size as a player's on the same board (a watcher is not handed a smaller
//     table), and the board's own text (the combo, the names) reads at size.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { fitProblems } from './support/fitProblems.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const SIZES = [[1366, 768], [1920, 1080]];
const ME = 'e2e-player';
const NAMES = ['ANDY', 'BETTERTHANANDYXX', 'MIA', 'SUPERCALIFRAGILI', 'ZED', 'XX_NOSCOPE_420XX', 'caffeinatedowl68', 'MAXIMILIAN_THE_GRT'];
const CATEGORY = 'Pizza toppings nobody admits to liking';
const RACE_WORDS = ['harbor', 'lantern', 'quiver', 'meadow', 'thimble', 'crescent', 'gallop', 'orchard', 'pebble', 'saddle', 'tundra', 'whistle'];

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

/** every finite animation has landed — never a fixed sleep */
const settled = (page) => page.evaluate(() => Promise.all(document.getAnimations()
  .filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && t.iterations !== Infinity; })
  .map((a) => a.finished.catch(() => null))));

/** what a watcher must never see: a field to type in, or a button that sends one */
const typingCues = (page) => page.evaluate(() => {
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return false;
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false;
    }
    return true;
  };
  const out = [];
  for (const el of document.querySelectorAll('input:not([type=range]):not([type=checkbox]), textarea, [contenteditable="true"]')) {
    if (shown(el)) out.push(`field ${el.className || el.tagName}`);
  }
  for (const el of document.querySelectorAll('button')) {
    if (shown(el) && /^(SEND|SKIP|SUBMIT|ENTER)\b/i.test(el.textContent.trim())) out.push(`button "${el.textContent.trim().slice(0, 20)}"`);
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (/TYPE A WORD|TYPE (AN|YOUR) ANSWER|YOUR TURN/i.test(n.textContent) && n.parentElement && shown(n.parentElement)) {
      out.push(`prompt "${n.textContent.trim().slice(0, 30)}"`);
    }
  }
  return out;
});

/** the WATCHING pill: on screen, its words at 13px+ */
const watchPill = (page) => page.evaluate(() => {
  const el = [...document.querySelectorAll('[data-testid="watch-chip"]')].find((e) => e.getClientRects().length);
  if (!el) return 'no WATCHING pill';
  const r = el.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return 'the WATCHING pill leaves the window';
  const small = [...el.querySelectorAll('*'), el].filter((e) => e.childNodes.length && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))
    .map((e) => parseFloat(getComputedStyle(e).fontSize)).filter((px) => px < 13);
  return small.length ? `WATCHING text at ${small[0]}px` : null;
});

async function judge(page, tag, root) {
  await settled(page);
  if (OUT) await page.screenshot({ path: `${OUT}/${tag}.png` });
  // the combo's letters are kerned into each other on purpose (the WB board specs exempt the same .g spans)
  const fit = (await page.evaluate(fitProblems, { rootSel: root, minFont: 13 })).filter((x) => !/^\.g ".*" is on \.g "/.test(x));
  expect.soft(fit, `${tag}: fit`).toEqual([]);
  expect.soft(await typingCues(page), `${tag}: nothing says you can type`).toEqual([]);
  expect.soft(await watchPill(page), `${tag}: WATCHING`).toBeNull();
}

const seatSize = (page) => page.evaluate(() => {
  const s = document.querySelector('.wb-seat');
  return s ? Math.round(s.getBoundingClientRect().width) : 0;
});

async function wbBoard(page, w, h, watch, n = 8) {
  const m = await boot(page, w, h);
  const players = NAMES.slice(0, n).map((name, i) => ({ id: i === n - 1 && !watch ? ME : `p${i}`, name, lives: 3, isHost: i === 0, eliminated: false }));
  if (watch) m.pushToClient({ type: 'room_spectating', payload: { code: 'WXYZ' } });
  m.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', gameType: 'word-bomb', hostId: 'p0', difficultyKey: 'chill', players } });
  m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb', difficultyKey: 'chill', ...(watch ? { spectator: true, watchOnly: true } : {}) } });
  m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p0', players, combo: 'ing', timerSeconds: 20, maxLives: 3, usedWords: ['singing', 'breathtaking', 'kingdom'] } });
  if (watch) await expect(page.getByTestId('watch-chip')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.wb-seat')).toHaveCount(n, { timeout: 15000 });
  if (!watch) await page.waitForTimeout(3500); // past the player's 3-2-1
  return m;
}

for (const [w, h] of SIZES) {
  const sz = `${w}x${h}`;

  for (const n of [8, 2]) test(`${sz} watching WORD BOMB, ${n} players: readable, WATCHING clear, full-size seats, nothing to type`, async ({ page, browser }) => {
    test.setTimeout(90000);
    await wbBoard(page, w, h, true, n);
    await judge(page, `wb${n}-watch-${sz}`, '.game-wrap');
    // a player's board at the same size, the same eight seats: the watcher's seats match it
    const ctx = await browser.newContext();
    const play = await ctx.newPage();
    await wbBoard(play, w, h, false, n);
    await settled(play);
    if (OUT) await play.screenshot({ path: `${OUT}/wb${n}-player-${sz}.png` });
    const [mine, theirs] = [await seatSize(page), await seatSize(play)];
    expect(mine, `the watcher's seats (${mine}px) are a player's size (${theirs}px)`).toBeGreaterThanOrEqual(theirs - 1);
    await ctx.close();
  });

  test(`${sz} watching CATEGORY BLITZ, 8 players: readable, WATCHING clear, nothing to type`, async ({ page }) => {
    const m = await boot(page, w, h);
    const players = NAMES.map((name, i) => ({ id: `p${i}`, name, isHost: i === 0 }));
    m.pushToClient({ type: 'room_spectating', payload: { code: 'WXYZ' } });
    m.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', hostId: 'p0', players, gameType: 'category-blitz', status: 'playing' } });
    m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz', spectator: true, watchOnly: true } });
    m.pushToClient({ type: 'round_start', payload: { round: 2, totalRounds: 3, timerSeconds: 45, category: CATEGORY, categoryId: 'x', rerollsRemaining: 0, topN: 376, spectate: true } });
    players.forEach((p, i) => m.pushToClient({ type: 'player_progress', payload: { playerId: p.id, answerCount: 3 + i * 2 } }));
    await expect(page.getByTestId('watch-chip')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.rj-row:not(.is-out)')).toHaveCount(8);
    await judge(page, `cb-watch-${sz}`, '.game-wrap');
  });

  test(`${sz} watching WORD RACE, 5 racers: readable, WATCHING clear, nothing to type`, async ({ page }) => {
    const m = await boot(page, w, h);
    const racers = NAMES.slice(0, 5).map((name, i) => ({ id: `p${i}`, name, isHost: i === 0 }));
    m.pushToClient({ type: 'room_spectating', payload: { code: 'WXYZ' } });
    m.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', gameType: 'word-race', hostId: 'p0', difficultyKey: 'chill', players: racers } });
    m.pushToClient({ type: 'game_started', payload: { gameType: 'word-race', spectator: true, watchOnly: true } });
    const now = Date.now();
    m.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words: RACE_WORDS, target: RACE_WORDS.length, capMs: 60000, racers, serverNow: now, goAt: now - 5000 } });
    m.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now - 5000, endsAt: now + 55000 } });
    racers.forEach((r, i) => m.pushToClient({ type: 'race_progress', payload: { racerId: r.id, index: 1 + i * 2, word: RACE_WORDS[i * 2] } }));
    await expect(page.getByTestId('watch-chip')).toBeVisible({ timeout: 20000 });
    await page.locator('.wr-root').waitFor();
    await judge(page, `race-watch-${sz}`, '.wr-root');
  });
}
