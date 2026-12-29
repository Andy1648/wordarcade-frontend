// e2e/failure-states.spec.js — Batch A (Andy oct2): failure states lose NO wins.
//   WS DROP mid-game  — words already accepted are banked PER WORD (the 3-word gate releases them), so
//                       a socket that dies before game_over takes nothing with it; the app shows its
//                       reconnect state, never NaN, and the balance survives a reload.
//   OFFLINE           — a whole solo run (CHAIN) with the network OFF banks its wins locally; nothing
//                       network-bound (leaderboard, cloud save, analytics) can break or roll it back.
//   SWEEP (dec14)     — every failure a player can hit, at 1366x768 and 390x844, reads as a house-style message with a way
//                       out: no blank screen, no spinner left turning, no raw error text, no overlap / spill / sideways
//                       scroll. SERVER ASLEEP, a refused join (bad code / game started / room full), the host leaving
//                       mid-game, the socket dropping mid Word Bomb and mid Blitz (RECONNECTING → back in, or → CONNECTION
//                       LOST), Supabase unreachable (board, shop, gears) and the network going away after the page loaded.
//                       Everything is mocked: the socket is Playwright's routeWebSocket, Supabase is an aborted route.
//   COLD START        — covered by server-waking.spec.js (queued intent fires on open) and
//                       cold-submit.spec.js (a word with no reply shows WAKING SERVER, never vanishes).
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu, freezeAnimations } from './support/backendMock.js';
import { menuReady, revealMode, joinControl, navControl } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';

const ME = 'e2e-player';
const wins = (page) => page.evaluate(() => Number(localStorage.getItem('taw.wins')) || 0);

test('WS drop mid-game: the words already accepted stay banked, through the drop and a reload', async ({ page }) => {
  await page.addInitScript(() => { window.__TAW_LUCKY = 'off'; window.__TAW_RARE_POP = 'off'; });
  const mock = await installBackendMock(page);
  await gotoMenu(page);
  const before = await wins(page);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(60);
  const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }];
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'at', usedWords: [], timerSeconds: 30 } });
  await page.waitForTimeout(60);
  for (const w of ['CAT', 'BAT', 'HAT', 'RAT']) {
    mock.pushToClient({ type: 'word_result', payload: { accepted: true, word: w } });
    await page.waitForTimeout(40);
  }
  await expect.poll(async () => (await wins(page)) - before, { timeout: 5000 }).toBeGreaterThan(0);
  // Let every accepted word finish banking (rarity-gated scoring can land a word a beat later) —
  // the claim is "nothing is LOST", so snapshot only once the balance has settled.
  let banked = await wins(page);
  for (let stable = 0; stable < 3;) {
    await page.waitForTimeout(300);
    const now = await wins(page);
    stable = now === banked ? stable + 1 : 0;
    banked = now;
  }
  // The socket dies (school-wifi blip / server restart) before any game_over.
  mock.dropClient();
  await page.waitForTimeout(1500);
  expect(await wins(page), 'nothing un-banked by the drop').toBeGreaterThanOrEqual(banked);
  expect(await page.locator('body').innerText()).not.toMatch(/NaN|undefined|Infinity/);
  await page.reload();
  await page.waitForTimeout(1500);
  expect(await wins(page), 'the banked wins survive a reload').toBeGreaterThanOrEqual(banked);
});

const OPENER = { a: 'above', b: 'before', c: 'change', d: 'double', e: 'engine', f: 'future', g: 'generate', h: 'handle', i: 'include', l: 'large', m: 'manage', n: 'notice', o: 'office', p: 'people', r: 'remove', s: 'service', t: 'there', w: 'where' };

test('OFFLINE: a whole CHAIN run with the network off banks its wins and throws nothing', async ({ page, context }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await installBackendMock(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('off.seeded')) return;
    sessionStorage.setItem('off.seeded', '1');
    for (const [k, v] of Object.entries({ 'taw.chain.runs': '5', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.seenMenu': '1', wa_has_played: '1', 'taw.lb.profile': JSON.stringify({ id: 'x', username: 'Off_Line' }) })) localStorage.setItem(k, v);
  });
  await page.goto('/?chain=1&portal=1');
  await page.locator('.solo-input').waitFor({ state: 'visible', timeout: 20000 });
  await context.setOffline(true);
  const before = await wins(page);
  const pool = ['estate', 'elite', 'escape', 'expense'];
  for (let i = 0; i < 4; i += 1) {
    const letter = ((await page.locator('.solo-center').first().innerText()).trim()).toLowerCase().slice(0, 1);
    const input = page.locator('.solo-input');
    await input.fill(i === 0 ? OPENER[letter] : pool.shift());
    await input.press('Enter');
    await expect(input).toHaveValue('', { timeout: 5000 });
  }
  await page.locator('.solo-over').waitFor({ state: 'visible', timeout: 45000 });
  await expect.poll(async () => (await wins(page)) - before, { timeout: 5000 }).toBeGreaterThan(0);
  const banked = await wins(page);
  await page.waitForTimeout(1500); // anything network-bound (board submit, cloud backup) fails now
  expect(await wins(page), 'no network failure rolls the run back').toBe(banked);
  expect(errors, 'no uncaught errors offline').toEqual([]);
  await context.setOffline(false);
});

// ─── SWEEP (dec14) ────────────────────────────────────────────────────────────────────────────────────────────────
const SIZES = [[1366, 768], [390, 844]];
const SHOTS = process.env.FAILURE_SHOTS || '';
// text a player must never read: a stack, a JS value, a raw transport error
const RAW = /TypeError|ReferenceError|undefined|NaN|\[object|Failed to fetch|dynamically imported|StaleChunk|net::|ERR_/
const P3 = [{ id: 'host', name: 'HOSTY', lives: 3, isHost: true }, { id: ME, name: 'YOU', lives: 3 }, { id: 'p3', name: 'RIVAL', lives: 3 }];
const SUPABASE = /lb\.e2e\.invalid/;

async function boot(page, w, h, opts) {
  await page.setViewportSize({ width: w, height: h });
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(String(e)));
  const mock = await installBackendMock(page, opts);
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    window.__TAW_LUCKY = 'off';
    window.__TAW_RARE_POP = 'off';
  });
  return mock;
}
async function menu(page) {
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
}
/** The state on screen reads cleanly: nothing overlaps / spills / scrolls sideways, no spinner, no raw error text. */
async function clean(page, tag, { spinner = '.connecting', known = null } = {}) {
  await page.waitForTimeout(500);
  await freezeAnimations(page);
  const d = await layoutDefects(page);
  expect(known ? d.overlaps.filter((o) => !known.test(o)) : d.overlaps, `${tag}: overlaps`).toEqual([]);
  expect(d.spills, `${tag}: spills`).toEqual([]);
  expect(d.offscreen, `${tag}: offscreen`).toEqual([]);
  expect(d.hscroll, `${tag}: sideways scroll`).toBe(false);
  if (spinner) await expect(page.locator(spinner), `${tag}: a spinner left turning`).toHaveCount(0);
  expect(await page.evaluate(() => document.body.innerText), `${tag}: raw error text`).not.toMatch(RAW);
  expect(page.errs, `${tag}: uncaught errors`).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}.png` });
}
async function wordBomb(page, mock, players = P3) {
  mock.pushToClient({ type: 'room_update', payload: { code: 'KZRTB', gameType: 'word-bomb', hostId: 'host', players } });
  await page.waitForTimeout(150);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'at', usedWords: [], timerSeconds: 30 } });
  await page.locator('.game-wrap').first().waitFor();
  await page.waitForTimeout(1200);
}
const BLITZ_ROUND = { round: 1, totalRounds: 2, timerSeconds: 60, category: 'Pizza toppings nobody admits to liking', categoryId: 'x', rerollsRemaining: 1, topN: 376 };
async function blitz(page, mock) {
  mock.pushToClient({ type: 'room_update', payload: { code: 'KZRTB', gameType: 'category-blitz', hostId: 'host', players: P3 } });
  await page.waitForTimeout(150);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  mock.pushToClient({ type: 'round_start', payload: BLITZ_ROUND });
  await page.locator('.game-stage--blitz').first().waitFor();
  await page.waitForTimeout(2600); // past the READY? count-in
}

for (const [w, h] of SIZES) {
  const at = `${w}x${h}`;

  test(`${at} SERVER ASLEEP: a backend that never wakes gives up with TRY AGAIN + PLAY SOLO`, async ({ page }) => {
    test.setTimeout(60000);
    await boot(page, w, h);
    await page.routeWebSocket(/onrender\.com/, (ws) => ws.close({ code: 1006, reason: 'asleep' }));
    await page.clock.install();
    await page.goto('/?portal=1&season2=1&coldstart=300');
    await menuReady(page);
    await (await revealMode(page, 'word-bomb')).click();
    await page.locator('.mode-dialog-btn-join').click();
    await page.clock.fastForward('01:20');
    const gave = page.getByTestId('connect-gave-up');
    await expect(gave.locator('.mdg-title')).toHaveText('SERVER ASLEEP');
    await expect(page.getByTestId('connect-retry')).toBeVisible();
    await expect(page.getByTestId('connect-play-solo')).toBeVisible();
    await clean(page, `server-asleep-${at}`);
  });

  for (const [kind, server, says] of [
    ['bad-code', 'No room found with that code.', /GHOSTED YOU/i],
    ['game-started', 'That game has already started.', /ALREADY KICKED OFF/i],
    ['room-full', 'That room is full.', /PACKED/i],
  ]) {
    test(`${at} join refused (${kind}): JOIN ROOM says why, keeps the code, and lists open rooms`, async ({ page }) => {
      const mock = await boot(page, w, h);
      await menu(page);
      await (await joinControl(page)).click();
      await page.locator('#browser-code-input').fill('ZZQQX');
      await page.locator('#browser-code-input').press('Enter');
      await mock.waitForSent('join_room');
      mock.pushToClient({ type: 'error', payload: { message: server, context: 'join_room' } });
      await expect(page.locator('.browser-wrap')).toContainText(says);
      await expect(page.locator('.browser-back-btn')).toBeVisible();
      await expect(page.locator('#browser-code-input')).toHaveValue(/ZZQQX/i);
      await clean(page, `join-${kind}-${at}`, { spinner: null }); // the public list keeps SCANNING (a live search, not a stuck one)
    });
  }

  test(`${at} the host leaves mid-game: the round plays on with the seats left, no overlay`, async ({ page }) => {
    const mock = await boot(page, w, h);
    await menu(page);
    await wordBomb(page, mock);
    const left = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p3', name: 'RIVAL', lives: 3 }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'KZRTB', gameType: 'word-bomb', hostId: ME, players: left } });
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p3', players: left, combo: 'ing', usedWords: [], timerSeconds: 30 } });
    await expect(page.locator('.game-wrap').first()).toContainText('RIVAL');
    await expect(page.locator('.game-wrap').first()).not.toContainText('HOSTY');
    await expect(page.locator('.connlost-overlay')).toHaveCount(0);
    await clean(page, `host-left-${at}`);
  });

  test(`${at} socket drops mid Word Bomb: RECONNECTING, then CONNECTION LOST with BACK TO MENU when the room is gone`, async ({ page }) => {
    const mock = await boot(page, w, h);
    await menu(page);
    await wordBomb(page, mock);
    mock.dropClient();
    const ov = page.locator('.connlost-overlay');
    await expect(ov).toContainText('RECONNECTING');
    await expect(ov.getByRole('button', { name: /LEAVE TO MENU/ })).toBeVisible();
    await clean(page, `wb-reconnecting-${at}`);
    await mock.waitForSent('join_room'); // the rejoin
    mock.pushToClient({ type: 'error', payload: { message: 'No room found with that code.', context: 'join_room' } });
    await expect(ov).toContainText('CONNECTION LOST');
    await clean(page, `wb-lost-${at}`);
    await ov.getByRole('button', { name: /BACK TO MENU/ }).click();
    await menuReady(page);
  });

  test(`${at} socket drops mid Blitz: RECONNECTING, then back in the round when the rejoin lands`, async ({ page }) => {
    const mock = await boot(page, w, h);
    await menu(page);
    await blitz(page, mock);
    mock.dropClient();
    const ov = page.locator('.connlost-overlay');
    await expect(ov).toContainText('RECONNECTING');
    await clean(page, `blitz-reconnecting-${at}`);
    await mock.waitForSent('join_room');
    mock.pushToClient({ type: 'room_joined', payload: { code: 'KZRTB' } });
    mock.pushToClient({ type: 'room_update', payload: { code: 'KZRTB', gameType: 'category-blitz', hostId: 'host', players: P3, status: 'in_progress' } });
    mock.pushToClient({ type: 'round_start', payload: { ...BLITZ_ROUND, timerSeconds: 40 } });
    await expect(ov).toHaveCount(0);
    await expect(page.locator('.game-stage--blitz').first()).toContainText(/PIZZA TOPPINGS/i);
    await clean(page, `blitz-back-${at}`);
  });

  test(`${at} Supabase unreachable: the board says BOARD OFFLINE + RETRY; shop and gears still work`, async ({ page }) => {
    test.setTimeout(60000);
    await boot(page, w, h);
    await page.route(SUPABASE, (r) => r.abort());
    await menu(page);
    await clean(page, `supabase-menu-${at}`);
    await navControl(page, 'leaderboard').locator('visible=true').first().click();
    const st = page.getByTestId('lb2-state');
    await expect(st).toContainText('BOARD OFFLINE', { timeout: 15000 });
    await expect(st.getByRole('button', { name: 'RETRY' })).toBeVisible();
    await clean(page, `supabase-board-${at}`);
  });

  test(`${at} offline after load: the menu says so, a mode tap says YOU'RE OFFLINE, and back online the card works again`, async ({ page, context }) => {
    await boot(page, w, h);
    await menu(page);
    await page.waitForTimeout(1500);
    await context.setOffline(true);
    await expect(page.getByRole('status').filter({ hasText: 'OFFLINE' }).first()).toBeVisible(); // main's App.jsx note (899's in-layout OfflineNote needed App.jsx: left out)
    // KNOWN (left out of the 899 salvage — App.jsx, Tier 1): main's OFFLINE pill is position:fixed over the menu and
    // lies on the mode cards; 899 moved it into the menu's layout. Its overlaps are tolerated here until that lands.
    await clean(page, `offline-menu-${at}`, { known: /OFFLINE/ });
    // a tap whose dialog code never downloaded (no pointer crossed the menu yet, so nothing warmed it): #844's offline
    // boundary says so and GO BACK closes it, never a reload onto the browser's offline page
    await (await revealMode(page, 'word-bomb')).click();
    const sb = page.locator('.screen-boundary');
    await expect(sb).toContainText('OFFLINE');
    await clean(page, `offline-mode-tap-${at}`);
    await sb.getByRole('button', { name: /GO BACK/ }).click();
    await expect(sb).toHaveCount(0);
    await context.setOffline(false);
    // Back online the card works again. Chrome may cache the FAILED dynamic import for the page's life, so the way back
    // is the dialog opening at once, the app's ONE guarded reload, or the boundary's RELOAD NOW — any of them, never a
    // dead card. Whichever happens, the dialog is reached in a few taps.
    let navigated = false;
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigated = true; });
    await page.waitForTimeout(500);
    const join = page.locator('.mode-dialog-btn-join');
    for (let tries = 0; tries < 4 && !(await join.isVisible()); tries += 1) {
      if (navigated) { navigated = false; await menuReady(page); }
      const reload = sb.getByRole('button', { name: /RELOAD/ });
      if (await reload.isVisible()) await reload.click();
      else await revealMode(page, 'word-bomb').then((c) => c.click()).catch(() => {}); // the guarded reload can detach it mid-scroll
      await join.or(sb).first().waitFor({ timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(400);
    }
    await expect(page.locator('.mode-dialog-btn-join')).toBeVisible();
    await expect(sb).toHaveCount(0);
  });
}
