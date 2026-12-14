// e2e/seat-names-fit.spec.js — PLAYER NAMES NEVER BREAK MID-WORD, NEVER ELLIPSIZE (nov9: a lobby-bot persona read
// "RUSTYKNIGH / T" on a waiting-room seat). Every seat / roster surface draws a name through FitText: ONE line, scaled
// down only when it is wider than its box. Mocked socket, the longest names (16-char personas + a 20-char human, the
// name cap) at 360 / 390 / 1280 / 1366 / 1920 on: the room lobby, Word Bomb seats, Category Blitz progress, Word Race lanes.
// For every name: one line, inside its seat, no ellipsis, never scaled below the readable floor.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const SHOTS = process.env.SN_SHOTS || '';
const ME = 'e2e-player';
// the longest lobby-bot personas (lobbyBotPersonas.json) + a 20-character human (MAX_NAME_LENGTH)
const NAMES = ['MAXIMILIAN_THE_GREAT', 'caffeinatedowl68', 'CaffeinatedCloud', 'scarletthistle28', 'catalina_popcorn', 'bashfulboulder11', 'zeppelin_oatmeal', 'MR SPELLING BEE CHMP'];
const PLAYERS = NAMES.map((name, i) => ({ id: i === 0 ? ME : `p${i}`, name, ...(i > 0 ? { isBot: true, lobbyBot: true } : {}) }));
// a scaled name is never drawn smaller than this: 7.5px for a real persona-length name (<= 16 chars); the 20-char cap in a
// full 8-seat room is allowed down to 5.5px (the ring on a phone) - whole and on one line beats "CAFFEINATE…" (the ring's old ellipsis)
const minPx = (text) => (text.length <= 16 ? 7.5 : 5.5); // CI's fonts draw ~0.3px wider than local

const measure = (page, nameSel, seatSel) => page.evaluate(([ns, ss]) => {
  const out = [];
  for (const box of document.querySelectorAll(ns)) {
    const cs = getComputedStyle(box);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const inner = box.querySelector('.fit-in');
    const b = box.getBoundingClientRect();
    if (!b.width) continue;
    const r = (inner || box).getBoundingClientRect();
    const seat = box.closest(ss);
    const s = seat ? seat.getBoundingClientRect() : null;
    const m = /scale\(([\d.]+)\)/.exec(inner ? inner.style.transform : '');
    const k = m ? Number(m[1]) : 1;
    // the size it is DRAWN at: FitText's scale x any zoom on the way up (the lobby fit-zooms its box on a big screen)
    const z = box.offsetWidth ? b.width / box.offsetWidth : 1;
    const fs = parseFloat(getComputedStyle(inner || box).fontSize);
    const lh = parseFloat(getComputedStyle(inner || box).lineHeight) || fs * 1.4;
    out.push({
      text: box.textContent,
      fit: !!inner,
      ellipsis: cs.textOverflow === 'ellipsis' && box.scrollWidth > box.clientWidth + 1,
      oneLine: r.height < fs * k * z * 1.9, // .fit-in is nowrap: a second line would double the drawn height (x the fit-zoom: r is drawn)
      inBox: r.left >= b.left - 1 && r.right <= b.right + 1,
      inSeat: !s || (b.left >= s.left - 1 && b.right <= s.right + 1),
      px: +(fs * k * z).toFixed(1), k, ...(s ? { sl: Math.round(s.left), sr: Math.round(s.right), bl: Math.round(b.left), br: Math.round(b.right) } : {}), bw: Math.round(b.width), rw: Math.round(r.width), sw: box.scrollWidth, cw: box.clientWidth, rh: Math.round(r.height), lh: Math.round(lh),
    });
  }
  return out;
}, [nameSel, seatSel]);

function check(rows, where, floor = minPx) {
  expect(rows.length, `${where}: names drawn`).toBeGreaterThan(0);
  // eslint-disable-next-line no-console
  console.log(`NAMES | ${where} | min ${Math.min(...rows.map((r) => r.px))}px`);
  for (const r of rows) {
    expect(r.fit, `${where} "${r.text}" goes through FitText ${JSON.stringify(r)}`).toBe(true);
    expect(r.oneLine, `${where} "${r.text}" is one line (never broken mid-word) ${JSON.stringify(r)}`).toBe(true);
    expect(r.ellipsis, `${where} "${r.text}" is never ellipsized ${JSON.stringify(r)}`).toBe(false);
    // the ONE accepted edge: a 20-char name in a full 8-seat Word Bomb ring on a phone is wider than its label cap even at
    // FitText's floor - it then shows WHOLE past the cap (unclipped), never cut to "RIVA…"
    const ringEdge = where === 'word bomb' && r.text.length > 16 && r.k <= 0.451;
    if (!ringEdge) expect(r.inBox, `${where} "${r.text}" fits its box ${JSON.stringify(r)}`).toBe(true);
    expect(r.inSeat, `${where} "${r.text}" stays inside its seat ${JSON.stringify(r)}`).toBe(true);
    expect(r.px, `${where} "${r.text}" readable (${r.px}px)`).toBeGreaterThanOrEqual(floor(r.text));
  }
}

async function boot(page, vp) {
  await page.setViewportSize(vp);
  const mock = await installBackendMock(page);
  await page.addInitScript(() => {
    try { for (const k of ['taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems', 'taw.seenGameSpotlight', 'taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1'); } catch { /* blocked */ }
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  return mock;
}
const settle = async (page) => { await page.evaluate(() => document.fonts && document.fonts.ready); await page.waitForTimeout(500); };

for (const vp of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test(`@${vp.width}: room lobby + Word Bomb seats — 8 longest names, one line each`, async ({ page }) => {
    const mock = await boot(page, vp);
    mock.pushToClient({ type: 'room_update', payload: { code: 'LONGN', gameType: 'word-bomb', hostId: 'p1', difficultyKey: 'medium', players: PLAYERS } });
    await page.locator('.room-wrap').waitFor();
    await settle(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/room-${vp.width}.png`, fullPage: true });
    // "nothing tiny": EVERY name in a lobby seat - the 20-character cap included - is drawn at >= 11px
    check(await measure(page, '.room-player-name', '.room-player-chip'), 'room', () => 11);

    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players: PLAYERS.map((p) => ({ ...p, lives: 3, eliminated: false })), combo: 'ing', usedWords: [], timerSeconds: 20, maxLives: 3 } });
    await expect(page.locator('.wb-seat').first()).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(3500); // past the 3-2-1, so the shot shows the board
    await settle(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/wb-${vp.width}.png` });
    // the ring label hangs outside its avatar by design (wb-text-overlap.spec gates neighbours): checked against its own box only
    if (vp.width <= 700) {
      // A PHONE'S 6+ SEAT RING becomes the bomb over a grid of SEAT PLATES: every name whole, one line, inside its plate
      // and never under 11px ("nothing tiny") - for every bot persona; the board still fits the phone
      await expect(page.locator('.wb-ring-6up')).toBeVisible();
      check(await measure(page, '.game-player-name-text', '.wb-seat'), 'word bomb plates', () => 11);
      const scroll = await page.evaluate(() => document.scrollingElement.scrollHeight - window.innerHeight);
      expect(scroll, 'the board still fits the phone').toBeLessThanOrEqual(1);
      const bomb = await page.locator('.wb-core').boundingBox();
      expect(bomb && bomb.width, 'the bomb keeps a real size').toBeGreaterThanOrEqual(56);
      // the plates and the bomb stay inside the ring row: nothing collides with the prompt above or the input below
      const boxes = await page.evaluate(() => {
        const r = (q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect() : null; };
        const seats = [...document.querySelectorAll('.wb-seat')].map((e) => e.getBoundingClientRect());
        return { top: r('.wb-top'), bottom: r('.wb-bottom'), seatsTop: Math.min(...seats.map((s) => s.top)), seatsBottom: Math.max(...seats.map((s) => s.bottom)), core: r('.wb-core') };
      });
      expect(boxes.core.top, 'bomb below the prompt').toBeGreaterThanOrEqual(boxes.top.bottom - 1);
      expect(boxes.seatsBottom, 'plates above the bottom stack').toBeLessThanOrEqual(boxes.bottom.top + 1);
    } else {
      // DESKTOP (nov10): a 6+ seat board is plates too - every name >= 11px
      await expect(page.locator('.wb-ring-6up')).toBeVisible();
      check(await measure(page, '.game-player-name-text', '.wb-seat'), 'word bomb plates', () => 11);
    }
  });

  test(`@${vp.width}: Category Blitz progress + Word Race lanes — longest names, one line each`, async ({ page }) => {
    const mock = await boot(page, vp);
    mock.pushToClient({ type: 'room_update', payload: { code: 'LONGB', gameType: 'category-blitz', hostId: ME, players: PLAYERS } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 60, category: 'Pizza toppings', categoryId: 'pizza', rerollsRemaining: 1, topN: 376, pack: 'food' } });
    PLAYERS.forEach((p, i) => mock.pushToClient({ type: 'player_progress', payload: { playerId: p.id, answerCount: i } }));
    // the live rival strip (juice) or, without it, the OTHER PLAYERS list
    await expect(page.locator('.rj-name, .cb-progress-name-text').first()).toBeVisible({ timeout: 15000 });
    await settle(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/blitz-${vp.width}.png` });
    check(await measure(page, '.rj-name, .cb-progress-name-text', '.rj-row, .cb-progress-row'), 'blitz', () => 11);

    const racers = PLAYERS.slice(0, 5).map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot }));
    mock.pushToClient({ type: 'room_update', payload: { code: 'LONGR', gameType: 'word-race', hostId: ME, players: PLAYERS.slice(0, 5) } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
    const now = Date.now();
    mock.pushToClient({ type: 'race_start', payload: { seed: 1, variant: 'words', words: ['alpha', 'bravo', 'charlie'], fragments: ['alpha', 'bravo', 'charlie'], tiers: [1, 1, 1], target: 3, capMs: 90000, racers, serverNow: now, goAt: now + 3000 } });
    await expect(page.locator('.wr-lane-name-txt').first()).toBeVisible({ timeout: 15000 });
    await settle(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/race-${vp.width}.png` });
    check(await measure(page, '.wr-lane-name-txt', '.wr-lane'), 'word race', () => 11);
  });
}

// EIGHT 20-CHARACTER NAMES (the name cap, every seat) on the desktop Word Bomb board: all >= 11px, one line, in their plates
const LONG20 = ['MAXIMILIAN_THE_GREAT', 'ABCDEFGHIJKLMNOPQRST', 'WWWWWWWWWWWWWWWWWWWW', 'MR SPELLING BEE CHMP', 'QUEEN_OF_THE_LETTERS', 'ZZZZZZZZZZZZZZZZZZZZ', 'the_longest_name_yes', 'MMMMMMMMMMMMMMMMMMMM'];
for (const vp of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test(`@${vp.width}: Word Bomb with 8 x 20-character names - every plate name >= 11px`, async ({ page }) => {
    const mock = await boot(page, vp);
    const players = LONG20.map((name, i) => ({ id: i === 0 ? ME : `p${i}`, name }));
    mock.pushToClient({ type: 'room_update', payload: { code: 'LONGW', gameType: 'word-bomb', hostId: ME, players } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p3', players: players.map((p) => ({ ...p, lives: 3, eliminated: false })), combo: 'ing', usedWords: [], timerSeconds: 20, maxLives: 3 } });
    await expect(page.locator('.wb-ring-6up')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(3500);
    await settle(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/wb20-${vp.width}.png` });
    check(await measure(page, '.game-player-name-text', '.wb-seat'), 'word bomb plates (8 x 20)', () => 11);
    const scroll = await page.evaluate(() => document.scrollingElement.scrollHeight - window.innerHeight);
    expect(scroll, 'the board still fits the screen').toBeLessThanOrEqual(1);
  });
}
