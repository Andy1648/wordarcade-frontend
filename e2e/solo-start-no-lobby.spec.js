// e2e/solo-start-no-lobby.spec.js — the title's one-tap PLAY (Word Bomb vs a bot) never shows the room LOBBY (dec16 phone
// first-30s film: the lobby — code, CHILL/HARD/CRAZY/HELL, players, START — flashed ~0.5 s between PLAY and the 3-2-1).
// App still renders RoomScreen off the live view while the room is provisioned; SoloStartCover sits on top of it. This
// films every animation frame from the PLAY tap to the game and FAILS on any frame where the lobby is what the player sees
// (the element under the screen's centre is inside .room-wrap). The fake server answers with a real-ish lag (LAG_MS per
// frame), so the room view is up for several frames, and the spec checks it WAS up (the cover hid a real room view, it
// did not skip it). Second case: a start that never comes drops the cover after its cap and shows the real, usable room.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const ME = 'e2e-player';
const LAG_MS = 120;

/** A one-room Word Bomb server that answers each frame after LAG_MS; `startGame: false` never answers start_game. */
async function laggyServer(page, { startGame = true } = {}) {
  // the suite's mock first (storage seeds, HTTP blocks): the route registered LAST handles the socket, and that is this one
  await installBackendMock(page, { freshReveal: true, autoName: true, seedReduceMotion: false });
  const g = { players: [], sent: [] };
  await page.routeWebSocket(/onrender\.com/, (ws) => {
    const send = (type, payload) => setTimeout(() => ws.send(JSON.stringify({ type, payload })), LAG_MS);
    const room = () => send('room_update', { code: 'SOLO', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: g.players.map((p) => ({ ...p })) });
    ws.send(JSON.stringify({ type: 'connected', payload: { id: ME } }));
    ws.onMessage((raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      g.sent.push(m.type);
      const p = m.payload || {};
      if (m.type === 'create_room') { g.players = [{ id: ME, name: p.name || 'YOU', lives: 3, isHost: true }]; room(); }
      else if (m.type === 'add_bot') { g.players.push({ id: 'b1', name: 'BOT', isBot: true, botDifficulty: p.difficulty || 'medium', lives: 3 }); room(); }
      else if (['set_game_type', 'set_difficulty', 'set_name', 'set_hero'].includes(m.type)) room();
      else if (m.type === 'start_game' && startGame) {
        send('game_started', { gameType: 'word-bomb' });
        send('turn_update', { currentPlayerId: ME, players: g.players, combo: 'st', timerSeconds: 20, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: [] });
      }
    });
  });
  return g;
}

/** Records, every animation frame, the view and whether the room lobby is what is on top at the screen's centre. */
const startFilm = (page) => page.evaluate(() => {
  const f = (window.__soloFilm = { frames: [], on: true });
  const tick = () => {
    if (!f.on) return;
    const view = document.documentElement.getAttribute('data-view');
    const room = document.querySelector('.room-wrap');
    const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    const cover = !!document.querySelector('[data-testid="solo-start-cover"]');
    f.frames.push({ t: Math.round(performance.now()), view, room: !!room, lobbyOnTop: !!(room && top && room.contains(top)), cover });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const stopFilm = (page) => page.evaluate(() => { window.__soloFilm.on = false; return window.__soloFilm.frames; });

async function toTitle(page, W) {
  await page.goto('/?season2=1');
  const splashPlay = page.getByRole('button', { name: /PLAY (TAP|TYPE) TO START/i });
  await splashPlay.waitFor({ timeout: 30_000 });
  await splashPlay.tap();
  await menuReady(page, 30_000);
  for (let i = 0; i < 3; i += 1) { // the first-run tour: a tap on the empty top edge moves it on
    const cap = page.locator('.spotlight-caption');
    if (!(await cap.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false))) break;
    await page.waitForTimeout(800);
    await page.touchscreen.tap(W / 2, 4);
    await page.waitForTimeout(1000);
  }
  for (let i = 0; i < 4 && (await page.locator('.ut-line:visible').count()); i += 1) { await page.keyboard.press('Escape'); await page.waitForTimeout(900); }
  const play = page.locator('.tp-play:visible').first();
  await expect(play).toBeEnabled();
  return play;
}

const phone = (browser) => browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'no-preference' });

test('the title PLAY goes straight to the 3-2-1: no frame of the room lobby', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await phone(browser);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const g = await laggyServer(page);
  const play = await toTitle(page, 390);
  await startFilm(page);
  await play.tap();
  await page.locator('.countdown-overlay').waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForTimeout(300);
  const frames = await stopFilm(page);
  const roomFrames = frames.filter((f) => f.view === 'room');
  expect(g.sent, 'the solo start ran (create_room … start_game)').toEqual(expect.arrayContaining(['create_room', 'add_bot', 'start_game']));
  expect(roomFrames.length, 'the room view really was up (the cover hid it, App did not skip it)').toBeGreaterThan(3);
  expect(roomFrames.filter((f) => f.room && !f.cover), 'every room-view frame with the lobby mounted is covered').toEqual([]);
  expect(frames.filter((f) => f.lobbyOnTop), 'no frame shows the lobby').toEqual([]);
  expect(frames.some((f) => f.view === 'game' && !f.cover), 'the game is on screen, uncovered').toBe(true);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('a solo start that never begins drops the cover and shows the real room', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await phone(browser);
  const page = await ctx.newPage();
  await laggyServer(page, { startGame: false });
  const play = await toTitle(page, 390);
  await play.tap();
  await expect(page.locator('[data-testid="solo-start-cover"]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-testid="solo-start-cover"]')).toHaveCount(0, { timeout: 9_000 });
  const leave = page.locator('.room-wrap').getByRole('button', { name: /leave|back|menu/i }).first();
  await expect(leave, 'the room is usable').toBeVisible();
  const own = await leave.evaluate((el) => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === el || el.contains(t)); });
  expect(own, 'nothing covers the room').toBe(true);
  await ctx.close();
});
