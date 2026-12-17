// e2e/solo-rematch.spec.js — PLAY AGAIN against bots goes straight into the next round (dec16 second-game film: a solo player's
// PLAY AGAIN landed back in the LOBBY — a blank second while RoomScreen loaded, then a START to press). Now:
//   - alone with bots in a private room → the client sends `rematch` then `start_game` on the same socket, and the screen
//     goes results → the next round's countdown without ever showing the lobby (every animation frame is checked);
//   - another HUMAN in the room, or a PUBLIC room → only `rematch`: the lobby is where they meet, exactly as before.
// The fake server answers like roomManager: rematch → room_update + game_reset; start_game → game_started + the first turn.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';

const ME = 'e2e-player';
const LAG_MS = 60;

async function server(page, { others, isPublic = false }) {
  const g = { sent: [], games: 0 };
  await page.routeWebSocket(/onrender\.com/, (ws) => {
    const send = (type, payload) => setTimeout(() => ws.send(JSON.stringify({ type, payload })), LAG_MS);
    let players = [];
    const room = () => send('room_update', { code: 'AGIN', gameType: 'word-bomb', hostId: ME, isPublic, difficultyKey: 'chill', players });
    const start = () => {
      g.games += 1;
      for (const p of players) p.lives = 3;
      send('game_started', { gameType: 'word-bomb' });
      send('turn_update', { currentPlayerId: ME, players, combo: 'st', timerSeconds: 20, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: [] });
      if (g.games === 1) setTimeout(() => send('game_over', { winnerId: others[0].id }), 700); // the first game ends at once
    };
    ws.send(JSON.stringify({ type: 'connected', payload: { id: ME } }));
    ws.onMessage((raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      g.sent.push(m.type);
      const p = m.payload || {};
      if (m.type === 'create_room') { players = [{ id: ME, name: p.name || 'YOU', lives: 3, isHost: true }, ...others.map((o) => ({ ...o, lives: 3 }))]; room(); }
      else if (['set_game_type', 'set_difficulty', 'add_bot', 'set_name', 'set_hero'].includes(m.type)) room();
      else if (m.type === 'start_game') start();
      else if (m.type === 'rematch') { room(); send('game_reset', {}); }
    });
  });
  return g;
}

const film = (page) => page.evaluate(() => {
  const f = (window.__rm = { frames: [], on: true });
  const tick = () => {
    if (!f.on) return;
    const room = document.querySelector('.room-wrap');
    const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    f.frames.push({ view: document.documentElement.getAttribute('data-view'), lobbyOnTop: !!(room && top && room.contains(top)) });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

const BOT = { id: 'b1', name: 'BOT', isBot: true, botDifficulty: 'medium' };
const HUMAN = { id: 'h2', name: 'PAL' };

async function toResults(page, opts) {
  await installBackendMock(page);
  const g = await server(page, opts);
  await page.goto('/word-bomb/play');
  const again = page.locator('.game-over-rematch');
  await expect(again).toBeVisible({ timeout: 30_000 });
  await expect(again).toBeEnabled();
  return { g, again };
}

test('alone with a bot: PLAY AGAIN starts the next round without the lobby', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const { g, again } = await toResults(page, { others: [BOT] });
  const before = g.sent.length;
  await film(page);
  await again.click();
  await expect(page.locator('.countdown-overlay')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(300);
  const frames = await page.evaluate(() => { window.__rm.on = false; return window.__rm.frames; });
  expect(g.sent.slice(before), 'rematch then start_game, on the same socket').toEqual(['rematch', 'start_game']);
  expect(g.games).toBe(2);
  expect(frames.filter((f) => f.lobbyOnTop), 'no frame shows the lobby').toEqual([]);
  expect(errors).toEqual([]);
});

test('another human in the room: PLAY AGAIN keeps the lobby', async ({ page }) => {
  test.setTimeout(90_000);
  const { g, again } = await toResults(page, { others: [BOT, HUMAN] });
  const before = g.sent.length;
  await again.click();
  await expect(page.locator('.room-wrap')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  expect(g.sent.slice(before)).toEqual(['rematch']);
  expect(g.games).toBe(1);
});

test('a public room: PLAY AGAIN keeps the lobby', async ({ page }) => {
  test.setTimeout(90_000);
  const { g, again } = await toResults(page, { others: [BOT], isPublic: true });
  const before = g.sent.length;
  await again.click();
  await expect(page.locator('.room-wrap')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  expect(g.sent.slice(before)).toEqual(['rematch']);
});
