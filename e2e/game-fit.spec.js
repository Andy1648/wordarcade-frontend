// e2e/game-fit.spec.js — dec12 overnight fit sweep (Andy, on Word Bomb at 1920x743: "PMO" — the prompt, the typed word and the
// HITS badge ran into each other). The same class, hunted in LONGSHOT, CHAIN, FUSE and WORD RACE at the PC, Chromebook and phone
// sizes: each mode is played with 15+ letter words to its results, and at every step support/fitProblems.js finds no text on
// text, no text under a badge / button / box, nothing off the window, nothing cut by its own box, nothing under 12px.
// What it caught on dec12: RACE's long word ran under the streak badge on a phone; the quest banner's second line ran off the
// ribbon; LONGSHOT's six results rows scrolled with the sixth cut in half at 1366x625 / 1280x650; CHAIN's FEW LEFT line was
// cut by the board at 1366x768. SHOTS=<dir> saves a picture of every step.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { menuReady } from './support/menu.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const SIZES = [[1366, 768], [1920, 743], [1920, 1080], [1440, 900], [1366, 625], [1280, 650], [390, 844]];
const ACCEPT = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8').split(/\s+/).filter((w) => /^[a-z]+$/.test(w));
const LONG = ACCEPT.filter((w) => w.length >= 15).sort((a, b) => b.length - a.length);
const ME = 'e2e-player';
// a full table: seven rivals, the longest names the name filter lets through
const SEATS = ['MAXIMUMOVERDRIVE', 'QUINTESSENTIALLY', 'BETTERTHANANDY', 'KIMBERLYWOODS', 'SAMWISEGAMGEE', 'ZED', 'LOUISEBELCHER'];
const OUGH = ['though', 'rough', 'tough', 'dough', 'cough', 'bough', 'enough', 'plough', 'trough', 'slough', 'brought'];
const TOPPINGS = ['PEPPERONI', 'MUSHROOMS', 'OLIVES', 'PINEAPPLE', 'JALAPENOS', 'ANCHOVIES', 'BASIL', 'BUFFALO CHICKEN', 'HAM', 'BACON',
  'ONIONS', 'SPINACH', 'GARLIC', 'SAUSAGE', 'FETA', 'ARUGULA', 'CORN', 'CARAMELIZED ONIONS', 'EGG', 'SALAMI', 'CAPERS', 'PESTO',
  'SUNDRIED TOMATOES', 'TOMATO'];

const seed = (page) => page.addInitScript(() => {
  for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
  localStorage.setItem('taw.chain.runs', '9'); localStorage.setItem('taw.fuse.runs', '9');
  window.__TAW_NO_CONTRACTS = true;
});
const snap = async (page, tag, rootSel, skip = []) => {
  await page.waitForTimeout(500);
  // the entrances (rows rising, a count-up) finish first: a mid-flight frame is not the layout
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 4000 }).catch(() => {});
  if (OUT) await page.screenshot({ path: `${OUT}/${tag}.png` });
  expect(await page.evaluate(fitProblems, { rootSel, skip }), tag).toEqual([]);
  // the quest banner: its words stay on the ribbon's band, clear of the edges and the folded tails
  const off = await page.evaluate(() => {
    const n = document.querySelector('.rp-nudge.has-art');
    const t = n && n.querySelector('.rp-nudge-t');
    if (!t || !n.offsetParent) return null;
    const r = document.createRange();
    r.selectNodeContents(t);
    const a = r.getBoundingClientRect();
    const b = n.getBoundingClientRect();
    return a.top < b.top + 6 || a.bottom > b.bottom - 6 || a.left < b.left + 22 ? `${Math.round(a.top - b.top)} / ${Math.round(b.bottom - a.bottom)} / ${Math.round(a.left - b.left)}` : null;
  });
  expect(off, `${tag}: the quest banner's words run off its band (top / bottom / left room)`).toBeNull();
};

// THE PC FILL (dec12, Andy: "fill the space"): on a wide window the board is the screen, not a 1366 board in the middle of it
const fills = async (page, sel, tag) => {
  const m = await page.evaluate((q) => { const r = document.querySelector(`${q}:not(.is-loadstate)`).getBoundingClientRect(); return { w: r.width / innerWidth, h: r.height / innerHeight }; }, sel);
  expect(m.w, `${tag}: the board takes ${Math.round(m.w * 100)}% of the width`).toBeGreaterThanOrEqual(0.8);
};

for (const [w, h] of SIZES) {
  const sz = `${w}x${h}`;
  for (const mode of ['chain', 'fuse']) {
    test(`${mode.toUpperCase()} ${sz}: 15+ letter words, play and run-over fit`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: w, height: h });
      await installBackendMock(page);
      await seed(page);
      await page.goto(`/?${mode}=1&portal=1&soloms=9000`);
      await page.locator('.solo-root:not(.is-loadstate)').waitFor({ state: 'visible', timeout: 30000 });
      const input = page.locator('.solo-root input').first();
      const used = new Set();
      const pick = async () => {
        const ph = (await input.getAttribute('placeholder', { timeout: 3000 }).catch(() => '')) || '';
        const need = (/"([^"]+)"/.exec(ph) || [])[1]?.toLowerCase();
        if (!need) return null;
        const ok = (x) => !used.has(x) && (mode === 'chain' ? x.startsWith(need) : x.includes(need));
        return LONG.find(ok) || ACCEPT.find((x) => x.length > 6 && ok(x));
      };
      for (let i = 0; i < 5; i++) {
        const word = await pick();
        if (!word) break;
        used.add(word);
        // a slow machine can run the clock out between two words: the run-over card is the next step anyway
        const typed = await input.fill(word, { timeout: 3000 }).then(() => input.press('Enter', { timeout: 3000 })).then(() => true, () => false);
        if (!typed) break;
        await page.waitForTimeout(450);
      }
      const next = await page.locator('.solo-deathcard').isVisible() ? null : await pick();
      if (next) await input.fill(next, { timeout: 3000 }).catch(() => {});
      await snap(page, `${mode}-${sz}-play`, '.solo-root', w < 900 ? ['.solo-hero-cap'] : []);
      if (w >= 1700) await fills(page, '.solo-root', `${mode}-${sz}`);
      await input.fill('', { timeout: 3000 }).catch(() => {});
      await page.locator('.solo-deathcard').waitFor({ state: 'visible', timeout: 40000 });
      await snap(page, `${mode}-${sz}-over`, '.solo-root');
    });
  }

  test(`WORD RACE ${sz}: a 22-letter word, a 9 streak and the results fit`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await seed(page);
    await page.goto('/?portal=1');
    await menuReady(page);
    const words = LONG.slice(0, 12);
    const racers = [{ id: ME, name: 'YOU' }, { id: 'b1', name: 'MAXIMUMOVERDRIVE', isBot: true }, { id: 'b2', name: 'QUINTESSENTIALLY', isBot: true }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: racers.map((r, i) => ({ ...r, isHost: i === 0 })) } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
    await page.waitForTimeout(80);
    const now = Date.now();
    mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words, target: words.length, capMs: 60000, racers, serverNow: now, goAt: now + 50 } });
    mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
    await page.locator('.wr-root[data-race-status="racing"]').waitFor({ timeout: 15000 });
    const input = page.locator('.wr-input');
    for (let i = 0; i < 9; i++) await input.pressSequentially(words[i], { delay: 2 });
    await input.pressSequentially(words[9].slice(0, 9), { delay: 2 });
    await snap(page, `race-${sz}-play`, '.wr-root');
    if (w >= 1700) await fills(page, '.wr-root', `race-${sz}`);
    mock.pushToClient({ type: 'race_over', payload: { winnerId: 'b1', reason: 'finish', standings: [
      { id: 'b1', name: 'MAXIMUMOVERDRIVE', place: 1, words: 12, isBot: true },
      { id: 'b2', name: 'QUINTESSENTIALLY', place: 2, words: 11, isBot: true },
      { id: ME, name: 'YOU', place: 3, words: 4 }] } });
    await page.waitForTimeout(2500);
    await snap(page, `race-${sz}-over`, 'body');
  });

  test(`LONGSHOT ${sz}: ask, refused, landed and the six results fit`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await seed(page);
    await page.goto('/longshot');
    const root = page.getByTestId('oddball');
    const input = page.getByTestId('oddball-input');
    const go = page.getByTestId('oddball-go');
    await page.getByRole('button', { name: /^PLAY/ }).click();
    await input.waitFor();
    await input.fill('extraterrestrialness');
    await snap(page, `longshot-${sz}-ask`, '.ob-root');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await snap(page, `longshot-${sz}-refused`, '.ob-root');
    await input.fill('');
    await go.click(); // SKIP
    await page.getByTestId('oddball-reveal').waitFor({ timeout: 15000 });
    await snap(page, `longshot-${sz}-landed`, '.ob-root');
    for (let i = 1; i < 6; i += 1) {
      await page.waitForTimeout(550);
      await go.click();
      await input.waitFor();
      await go.click();
      await page.getByTestId('oddball-reveal').waitFor({ timeout: 15000 });
    }
    await page.waitForTimeout(550);
    await go.click();
    await root.and(page.locator('[data-phase="results"]')).waitFor({ timeout: 15000 });
    await snap(page, `longshot-${sz}-results`, '.ob-root');
  });
  // WORD BOMB: a full 8-seat table with long names, an 11 streak, a 15-letter word typed; then the K.O. card
  test(`WORD BOMB ${sz}: 8 players, an 11 streak, a 15-letter word and the K.O. fit`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await seed(page);
    await page.goto('/?portal=1');
    await menuReady(page);
    const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, ...SEATS.map((name, i) => ({ id: `p${i}`, name, lives: 3, isBot: i % 2 === 0 }))];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    const used = [];
    const turn = (id = ME, ps = players) => mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: id, players: ps, combo: 'ough', timerSeconds: 22, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: used, usedAnswers: [] } });
    turn();
    const input = page.locator('.game-input');
    await expect(input).toBeEnabled({ timeout: 15000 });
    await page.waitForTimeout(3500); // the 3-2-1
    for (const word of OUGH) {
      await input.fill(word);
      await input.press('Enter');
      await page.waitForTimeout(300);
      mock.pushToClient({ type: 'word_result', payload: { accepted: true, word, playerId: ME } });
      await page.waitForTimeout(150);
      used.push(word.toUpperCase());
      turn('p0');
      await page.waitForTimeout(60);
      turn();
      await page.waitForTimeout(100);
    }
    await input.fill('thoroughgoingly');
    await snap(page, `wb-${sz}-play`, '.game-wrap');
    if (w >= 1700) await fills(page, '.game-stage--wb', `wb-${sz}`);
    if (w >= 1700 && h >= 900) { // the play cluster (feed rail → used-word rail) spreads across the board, not a 1366 island in it
      const span = await page.evaluate(() => (document.querySelector('.game-stage--wb .game-used').getBoundingClientRect().right - document.querySelector('.wb-rail--left').getBoundingClientRect().left) / innerWidth);
      expect(span, `wb-${sz}: the feed-to-used-words span is ${Math.round(span * 100)}% of the width`).toBeGreaterThanOrEqual(0.65);
    }
    const final = players.map((p) => ({ ...p, lives: p.id === 'p0' ? 2 : 0 }));
    turn('p0', final);
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: 'p0' } });
    await page.waitForTimeout(2500);
    await snap(page, `wb-${sz}-over`, 'body');
  });

  // CATEGORY BLITZ: 8 players, 24 answers (long ones too), an 11 streak; then the game-over
  test(`CATEGORY BLITZ ${sz}: 8 players, 24 answers and the game-over fit`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await seed(page);
    await page.addInitScript(() => { window.__TAW_LUCKY = 'off'; window.__TAW_RARE_POP = 'off'; });
    await page.goto('/?portal=1');
    await menuReady(page);
    const players = [{ id: ME, name: 'YOU', isHost: true }, ...SEATS.map((name, i) => ({ id: `p${i}`, name, isBot: i % 2 === 0 }))];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'category-blitz', hostId: ME, difficultyKey: 'chill', players } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 60, category: 'Things a lighthouse keeper would keep in a drawer', categoryId: 'pizza', rerollsRemaining: 1, topN: 376, pack: 'food' } });
    const input = page.locator('.game-input');
    await input.waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(5500); // the round countdown
    for (const answer of TOPPINGS) {
      mock.pushToClient({ type: 'answer_result', payload: { accepted: true, answer } });
      await page.waitForTimeout(60);
    }
    SEATS.forEach((_, i) => mock.pushToClient({ type: 'player_progress', payload: { playerId: `p${i}`, answerCount: 3 + i } }));
    await input.fill('extraterrestrialness');
    await snap(page, `blitz-${sz}-play`, '.game-wrap');
    if (w >= 1700) await fills(page, '.game-stage--blitz', `blitz-${sz}`);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: 'p1', finalScores: players.map((p, i) => ({ id: p.id, name: p.name, score: 400 - i * 37 })) } });
    await page.waitForTimeout(2500);
    await snap(page, `blitz-${sz}-over`, 'body');
    // and on a PC nothing is hidden behind a scroll: 8 players, the exits and TRY WORD BOMB all show at once
    if (w >= 900) expect(await page.evaluate(() => { const c = document.querySelector('.game-over-card'); return c.scrollHeight - c.clientHeight; }), `blitz-${sz}: the card scrolls`).toBeLessThanOrEqual(1);
  });
}
