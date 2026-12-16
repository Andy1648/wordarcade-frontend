// e2e/first-turn-ready-live.spec.js — FIRST-TURN READY HOLD against a REAL local backend (backend fix/first-turn-ready,
// dec16). Word Bomb's turn 1 clock (and Category Blitz's round 1 clock) now waits for every human's client_ready (GameScreen sends it once its 3-2-1 is over),
// capped at 8 s. Two browser contexts per case; every WebSocket is proxied through routeWebSocket so the test can time
// the frames — and anything that is not localhost is CLOSED (never touch the live backend from a harness).
//   1. a SLOW client (its GameScreen chunk held 3.5 s after START, so it goes live ~6 s in - inside the cap): no timer_tick until it is ready, then a full turn
//   2. two normal clients: the clock starts on the usual 3 s countdown — nobody is slowed
//   3. a client that never says ready (an old bundle): the clock releases at the 8 s cap
//
// OPT-IN (needs the backend branch running locally + a build pointed at it):
//   cd chain-reaction-backend && PORT=3012 HOUSE_ROOMS=0 FAKE_DICTIONARY=1 ANTHROPIC_API_KEY= node server.js
//   VITE_BACKEND_WS_URL=ws://localhost:3012 npx vite build && npx vite preview --port 4299
//   LIVE_BASE=http://localhost:4299 npx playwright test e2e/first-turn-ready-live.spec.js --workers=1
import { test, expect } from '@playwright/test';
import { menuReady } from './support/menu.js';
import { openCreateRoom } from './support/liveMenu.js';

const BASE = process.env.LIVE_BASE || '';
test.skip(!BASE, 'live check: set LIVE_BASE to a local build pointed at a local backend (see header)');
const LOCAL = /^(https?|wss?):\/\/(localhost|127\.0\.0\.1)[:/]/;
test.skip(!!BASE && !LOCAL.test(BASE), 'LIVE_BASE must be localhost: this spec never runs against a deployed site');

const BLOCK = /posthog\.com|googlesyndication|googletagmanager|google-analytics|sentry\.io|vercel-insights|\/_vercel\/insights|umami/;
const typeOf = (m) => { try { return JSON.parse(m).type; } catch { return '?'; } };

async function player(browser, tag, { dropReady = false } = {}) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  await ctx.route(BLOCK, (r) => r.abort());
  const log = [];
  await ctx.routeWebSocket(() => true, (ws) => {
    if (!LOCAL.test(ws.url())) { ws.close(); return; } // the guard: no frame ever leaves this machine
    const server = ws.connectToServer();
    ws.onMessage((m) => {
      const t = typeOf(m);
      log.push({ dir: 'out', t, at: Date.now() });
      if (dropReady && t === 'client_ready') return;
      server.send(m);
    });
    server.onMessage((m) => { log.push({ dir: 'in', t: typeOf(m), at: Date.now(), m }); ws.send(m); });
  });
  // the SLOW device: once armed, the GameScreen chunk is held until 3.5 s after START (a prefetch in the lobby waits too)
  const slow = { armedAt: 0 };
  await ctx.route(/\/assets\/GameScreen-[^/]+\.js$/, async (r) => {
    while (!slow.armedAt || Date.now() < slow.armedAt + 3500) {
      if (!slow.armedAt && tag !== 'slow') break;
      await new Promise((res) => setTimeout(res, 100));
    }
    await r.continue();
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('taw.seenGameSpotlight', '1');
      for (const k of ['taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
    } catch { /* storage blocked */ }
    window.__TAW_NO_AUTONAME = true;
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(`${tag} pageerror: ${e}`));
  return { page, log, slow, ctx };
}

async function nameAndGo(page, name) {
  const field = page.getByRole('textbox', { name: 'YOUR NAME' });
  const room = page.locator('.room-wrap');
  await Promise.race([field.waitFor({ timeout: 45000 }), room.waitFor({ timeout: 45000 })]);
  if (await field.isVisible()) {
    await field.fill(name);
    await page.getByRole('button', { name: 'CONTINUE' }).click();
  }
  await room.waitFor({ timeout: 45000 });
}

/** Host opens a private Word Bomb room, the guest joins by code, START. Returns the game_started time (host). */
async function startTwo(host, guest, onArm, mode = 'word-bomb') {
  await host.page.goto('/?portal=1&season2=1');
  await menuReady(host.page);
  await openCreateRoom(host.page, mode);
  await nameAndGo(host.page, 'HOSTFT');
  const code = (await host.page.locator('.room-code').getAttribute('aria-label')).replace('Room code ', '').trim();
  await guest.page.goto(`/room/${code}?season2=1`);
  await nameAndGo(guest.page, 'GUESTFT');
  await expect(host.page.locator('.room-player-chip')).toHaveCount(2, { timeout: 20000 });
  if (onArm) onArm();
  await host.page.locator('.room-start-btn').click();
  await expect.poll(() => host.log.find((f) => f.t === 'game_started'), { timeout: 20000 }).toBeTruthy();
  // wait out the first tick (cap 8 s + 1 s tick + slack)
  await expect.poll(() => host.log.find((f) => f.t === 'timer_tick'), { timeout: 20000 }).toBeTruthy();
  const at = (log, dir, t) => (log.find((f) => f.dir === dir && f.t === t) || {}).at;
  return {
    started: at(host.log, 'in', 'game_started'),
    firstTick: at(host.log, 'in', 'timer_tick'),
    guestReady: at(guest.log, 'out', 'client_ready'),
    hostReady: at(host.log, 'out', 'client_ready'),
    firstTickPayload: JSON.parse(host.log.find((f) => f.t === 'timer_tick').m).payload,
  };
}

const RESULTS = [];
test.afterAll(() => console.log('FIRST-TURN READY (ms after game_started):\n' + RESULTS.join('\n')));

// dec16: Category Blitz round 1 holds its round clock the same way (its board sends client_ready after round 1's 3-2-1)
for (const mode of ['word-bomb', 'category-blitz']) {
  test.describe(mode, () => {
    test('a SLOW client gets its whole first turn / round: the clock waits for its client_ready', async ({ browser }) => {
      test.setTimeout(180000);
      const host = await player(browser, 'host');
      const guest = await player(browser, 'slow');
      const r = await startTwo(host, guest, () => { guest.slow.armedAt = Date.now(); }, mode);
      RESULTS.push(`${mode} slow:    guest ready +${r.guestReady - r.started}, host ready +${r.hostReady - r.started}, first tick +${r.firstTick - r.started} (${r.firstTickPayload.secondsRemaining}s left)`);
      expect(r.guestReady - r.started, 'the slow client really was slow (past the old 3 s start)').toBeGreaterThan(4500);
      expect(r.guestReady - r.started, 'and still inside the 8 s cap, so its ready - not the cap - is what releases the clock').toBeLessThan(7500);
      expect(r.firstTick, 'no tick before the slow client is live').toBeGreaterThan(r.guestReady);
      expect(r.firstTick - r.guestReady, 'the clock starts the moment it is ready (first tick 1 s later)').toBeLessThan(1600);
      expect(r.firstTick - r.started, 'released by the ready, well before the cap (cap = first tick at ~9 s)').toBeLessThan(8600);
      for (const p of [host.page, guest.page]) expect(p.errors).toEqual([]);
      await host.ctx.close(); await guest.ctx.close();
    });

    test('two normal clients are not slowed: the clock starts on the usual 3 s countdown', async ({ browser }) => {
      test.setTimeout(180000);
      const host = await player(browser, 'host');
      const guest = await player(browser, 'guest');
      const r = await startTwo(host, guest, null, mode);
      RESULTS.push(`${mode} normal:  guest ready +${r.guestReady - r.started}, host ready +${r.hostReady - r.started}, first tick +${r.firstTick - r.started}`);
      expect(r.guestReady && r.hostReady, 'both clients sent client_ready').toBeTruthy();
      expect(r.firstTick - r.started).toBeGreaterThan(3800);
      expect(r.firstTick - r.started).toBeLessThan(5000);
      for (const p of [host.page, guest.page]) expect(p.errors).toEqual([]);
      await host.ctx.close(); await guest.ctx.close();
    });

    test('a client that never sends client_ready (an old bundle) releases the clock at the 8 s cap', async ({ browser }) => {
      test.setTimeout(180000);
      const host = await player(browser, 'host');
      const guest = await player(browser, 'old', { dropReady: true });
      const r = await startTwo(host, guest, null, mode);
      RESULTS.push(`${mode} missing: host ready +${r.hostReady - r.started}, first tick +${r.firstTick - r.started}`);
      expect(r.firstTick - r.started).toBeGreaterThan(8700);
      expect(r.firstTick - r.started).toBeLessThan(9800);
      for (const p of [host.page, guest.page]) expect(p.errors).toEqual([]);
      await host.ctx.close(); await guest.ctx.close();
    });
  });
}
