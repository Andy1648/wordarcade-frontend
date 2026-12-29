// results-size-once.spec.js — the CATEGORY BLITZ end card picks its PC size ONCE (dec16). The progress parade's rows land up
// to ~1 s after the card (they wait for the quest RESULT + the board read); a card that sized itself on whether rows had
// ARRIVED (:has(.rp-row)) read 1.3x on its first frame and dropped to 1x under the player's eyes on a 1366 laptop. Now the
// size comes from the quest board when the game starts (GameScreen cbQuestRoom): a quest that could tick → 1x from frame one
// (the rows slot in), none → the grown 1.3x. Sampled every animation frame from the card's first paint for 2.5 s: the card's
// zoom and width never change.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { pinDay } from './support/fixedDay.js';

const ME = 'e2e-player';
const DAY = '2026-11-11';
const board = (picks, done = []) => JSON.stringify({
  v: 1, seed: 'e2e', day: DAY, week: '2026-11-09', picks, wpick: 'w-games25',
  prog: { 'q-games3': 1, 'q-bl-words': 4, 'w-games25': 7 }, seen: {}, done, paid: {}, pending: [], carry: [], rerolled: false, played: {}, hist: {},
});
const ANSWERS = ['APPLE', 'PEAR', 'PLUM', 'KIWI', 'MANGO', 'LIME', 'FIG'];

async function blitzEnd(page, quests) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await pinDay(page, `${DAY}T15:00:00`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/umami.is/**', (r) => r.abort());
  const mock = await installBackendMock(page, { quests: true });
  await page.addInitScript((q) => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    window.__TAW_NO_CONTRACTS = true;
    if (sessionStorage.getItem('so.seeded')) return;
    sessionStorage.setItem('so.seeded', '1');
    localStorage.setItem('taw.quests', q);
  }, quests);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  const ps = [{ id: ME, name: 'YOU', isHost: true }, { id: 'p2', name: 'RIVAL' }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'category-blitz', hostId: ME, difficultyKey: 'chill', players: ps } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 60, category: 'FRUITS', categoryId: 'fruits', rerollsRemaining: 1 } });
  await page.locator('.game-input').waitFor({ state: 'visible', timeout: 15000 });
  for (const a of ANSWERS) { mock.pushToClient({ type: 'answer_result', payload: { accepted: true, answer: a } }); await page.waitForTimeout(120); }
  // sample from the card's FIRST frame: a rAF loop armed before the game_over lands
  await page.evaluate(() => {
    window.__sizes = [];
    const t0 = { at: 0 };
    const tick = (now) => {
      const card = document.querySelector('.game-over-overlay .cb-over-card');
      if (card) {
        if (!t0.at) t0.at = now;
        // layout sizes (offsetWidth / offsetHeight), not the box on screen: the card's entrance is a transform
        // stop on the SAME rounded t it records: stopping on the raw time left a frame at 2500.0-2500.5 ms as the last
        // sample, t = 2500, and the wait below for t > 2500 could never pass (CI: "Received: 2500")
        const t = Math.round(now - t0.at);
        window.__sizes.push({ t, zoom: getComputedStyle(card).zoom, w: card.offsetWidth, h: card.offsetHeight, rows: card.querySelectorAll('.rp-row').length });
        if (t > 2500) return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  mock.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: [{ id: ME, name: 'YOU', score: 70 }, { id: 'p2', name: 'RIVAL', score: 20 }] } });
  await expect.poll(() => page.evaluate(() => (window.__sizes.at(-1) || { t: 0 }).t), { timeout: 10_000 }).toBeGreaterThan(2500);
  return page.evaluate(() => window.__sizes);
}

const changes = (s) => s.filter((x, i) => i && (x.zoom !== s[0].zoom || Math.abs(x.w - s[0].w) > 1));

test('a player with a Blitz quest: 1x from the first frame, the rows land, the card never resizes', async ({ page }) => {
  test.setTimeout(90_000);
  const s = await blitzEnd(page, board(['q-games3', 'q-bl-words', 'q-bl-win']));
  expect(s.length, 'frames sampled').toBeGreaterThan(10);
  expect(Number(s[0].zoom), 'first frame').toBe(1);
  expect(s.at(-1).rows, 'the quest rows landed (the case that used to shrink)').toBeGreaterThan(0);
  expect(s[0].rows, 'no row on the first frame').toBe(0);
  // the rows' room was held from the first frame: their landing grows the card by their EXTRA height only (was ~230px)
  const land = s.findIndex((x) => x.rows > 0);
  expect(s[land].h - s[land - 1].h, 'growth when the rows land').toBeLessThan(80);
  expect(changes(s).slice(0, 4), `zoom / width after the first paint (first ${JSON.stringify(s[0])})`).toEqual([]);
});

test('no quest this game could move: the grown 1.3x card from the first frame, and it stays', async ({ page }) => {
  test.setTimeout(90_000);
  const s = await blitzEnd(page, board(['q-wb-words', 'q-sat-caps', 'q-ch-links'], ['w-games25']));
  expect(s.length, 'frames sampled').toBeGreaterThan(10);
  expect(Number(s[0].zoom), 'first frame').toBeCloseTo(1.3, 2);
  expect(changes(s).slice(0, 4), `zoom / width after the first paint (first ${JSON.stringify(s[0])})`).toEqual([]);
});
