// NOTHING SITS ON THE TYPING BOX. (dec9, Andy: "make sure theres no overlap in typing box and nearby design ui")
// Short windows are where it broke: player plates over the Word Bomb field, the seconds chip over the CHAIN/FUSE field.
// Each case asks one question: does any painted element outside the box overlap the box's drawn frame?
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';

const ME = 'e2e-player';
const NAMES = ['YOU', 'RIVAL', 'KIMBERLY', 'SAMWISE', 'BARTHOLOMEW', 'ZED', 'PENELOPE', 'MAXIMILIAN'];
const SIZES = [[1366, 768], [1366, 625], [1280, 551], [1024, 600], [700, 600], [390, 844], [360, 640], [390, 470], [844, 390]];

// Runs in the page. `slack` px of touching is allowed: the house style tilts its cards a degree.
function coversBox({ selector, slack }) {
  const box = [...document.querySelectorAll(selector)].find((e) => e.getBoundingClientRect().width > 4);
  if (!box) return ['NO TYPING BOX ON SCREEN'];
  const b = box.getBoundingClientRect();
  const hits = [];
  if (b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight) hits.push('THE BOX IS OFF SCREEN');
  const visible = (e) => {
    for (let a = e; a && a !== document.documentElement; a = a.parentElement) {
      const c = getComputedStyle(a);
      if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false;
    }
    return true;
  };
  for (const e of document.querySelectorAll('#root *')) {
    // scenery behind the board, and the marks that belong to the box itself
    if (box.contains(e) || e.contains(box) || e.closest('.wall-scene,.wb-structure,.solo-structure,.flying-letter,.solo-input-mirror,.wb-turn-flash,svg *')) continue;
    const c = getComputedStyle(e);
    const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
    if (!text && !['IMG', 'CANVAS', 'BUTTON'].includes(e.tagName) && parseFloat(c.borderTopWidth) < 2 && c.backgroundColor === 'rgba(0, 0, 0, 0)') continue;
    // the part its clipping ancestors let through: a lane scrolled out of the racer list is not under the box (dec26, 1029)
    let r = e.getBoundingClientRect();
    for (let p = e.parentElement; p && p !== document.documentElement && r; p = p.parentElement) {
      const pc = getComputedStyle(p);
      if (pc.overflowX === 'visible' && pc.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      const left = Math.max(r.left, q.left), top = Math.max(r.top, q.top), right = Math.min(r.right, q.right), bottom = Math.min(r.bottom, q.bottom);
      r = right > left && bottom > top ? { left, top, right, bottom, width: right - left, height: bottom - top } : null;
    }
    if (!r) continue;
    const ox = Math.min(r.right, b.right) - Math.max(r.left, b.left);
    const oy = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
    if (ox <= slack || oy <= slack || !visible(e)) continue;
    if (r.width > innerWidth * 0.9 && r.height > innerHeight * 0.6) continue; // the panel under everything
    if (e.contains(box.parentElement)) continue;
    hits.push(`${e.tagName}.${typeof e.className === 'string' ? e.className : ''} ${Math.round(ox)}x${Math.round(oy)}`);
  }
  return hits;
}
const clear = (page, selector, slack = 3) => expect.poll(() => page.evaluate(coversBox, { selector, slack }), { timeout: 4000 }).toEqual([]);
// the app's socket is open and its handlers are mounted (a frame pushed sooner is lost)
const online = async (page, mock) => {
  await expect.poll(() => mock.sentTypes().length, { timeout: 15000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1200);
};
const quietTeach = (page) => page.addInitScript(() => {
  for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
});

for (const [width, height] of SIZES) {
  for (const n of [2, 8]) {
    test(`WORD BOMB ${n}p ${width}x${height}: the box is clear at rest and after a reject`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const mock = await installBackendMock(page);
      await quietTeach(page);
      await page.goto('/?portal=1&season2=1');
      await online(page, mock);
      const players = Array.from({ length: n }, (_, i) => ({ id: i ? `p${i + 1}` : ME, name: NAMES[i], lives: 3, isHost: i === 0 }));
      mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
      await page.waitForTimeout(80);
      mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
      await page.waitForTimeout(80);
      mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'ough', timerSeconds: 22, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: ['THOUGH', 'BREATHTAKING'], usedAnswers: [] } });
      const input = page.locator('.game-input');
      await expect(input).toBeVisible();
      await page.waitForTimeout(3500); // the round-start cards clear
      await clear(page, '.game-input');
      await input.fill('cat');
      await input.press('Enter');
      await page.waitForTimeout(250); // the MUST CONTAIN line is up (it clears itself, so no waiting on it)
      expect(await page.evaluate(coversBox, { selector: '.game-input', slack: 3 })).toEqual([]);
    });
  }
  for (const mode of ['chain', 'fuse']) {
    test(`${mode.toUpperCase()} ${width}x${height}: the box is clear`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await installBackendMock(page);
      await quietTeach(page);
      await page.goto(`/?${mode}=1&portal=1`);
      await expect(page.locator('.solo-hero')).toBeVisible({ timeout: 15000 });
      await page.waitForTimeout(2500);
      await clear(page, '.solo-input', -4); // and 4px of air: CI's fallback font stands taller than a laptop's
    });
  }
  test(`WORD RACE ${width}x${height}: the box is clear`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const mock = await installBackendMock(page);
    await quietTeach(page);
    await page.goto('/?portal=1&season2=1');
    await online(page, mock);
    const racers = NAMES.slice(0, 5).map((name, i) => ({ id: i ? `p${i + 1}` : ME, name, isHost: i === 0 }));
    mock.pushToClient({ type: 'room_update', payload: { code: 'RACE1', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: racers } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
    const words = ['planet', 'rocket', 'silver', 'garden', 'window', 'pepper', 'meadow', 'harbor', 'jungle', 'kitten', 'ladder', 'walrus'];
    const now = Date.now();
    mock.pushToClient({ type: 'race_start', payload: { seed: 11, variant: 'words', words, target: words.length, capMs: 60000, racers, serverNow: now, goAt: now + 50 } });
    mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
    await page.locator('.wr-root[data-race-status="racing"]').waitFor({ state: 'visible' });
    await page.waitForTimeout(2500);
    await clear(page, '.wr-input');
  });
  test(`BLITZ ${width}x${height}: the box is clear`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const mock = await installBackendMock(page);
    await quietTeach(page);
    await page.goto('/?portal=1&season2=1');
    await online(page, mock);
    const players = NAMES.map((name, i) => ({ id: i ? `p${i + 1}` : ME, name, isHost: i === 0 }));
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players, gameType: 'category-blitz', status: 'waiting' } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 60, category: 'Pizza toppings', categoryId: 'pizza', rerollsRemaining: 1, topN: 376, pack: 'food' } });
    await page.waitForTimeout(800);
    for (const answer of ['PEPPERONI', 'MUSHROOM', 'PINEAPPLE', 'ANCHOVIES', 'OLIVES']) mock.pushToClient({ type: 'answer_result', payload: { accepted: true, answer } });
    await page.waitForTimeout(4000);
    await clear(page, '.game-input');
  });
  test(`ODDBALL ${width}x${height}: the box is clear`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await installBackendMock(page);
    await quietTeach(page);
    await page.goto('/longshot');
    await page.getByRole('button', { name: /^PLAY/ }).click({ timeout: 20000 });
    await expect(page.getByTestId('oddball')).toHaveAttribute('data-phase', 'play');
    await page.waitForTimeout(1500);
    await clear(page, '.ob-input');
  });
}
