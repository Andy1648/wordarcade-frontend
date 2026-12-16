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
  const slow = { armedAt: 0, holdMs: 3500 };
  await ctx.route(/\/assets\/(GameScreen|WordRaceScreen|OddballVersus)-[^/]+\.js$/, async (r) => {
    while (!slow.armedAt || Date.now() < slow.armedAt + slow.holdMs) {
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
    try { localStorage.setItem('wa_playername', 'FT' + Math.random().toString(36).slice(2, 6).toUpperCase()); } catch { /* storage blocked */ }
    // WORD RACE: when did this page's race input first open, and did it ever show WAITING FOR RACERS
    window.__ftr = { inputOpenAt: 0, sawWaiting: false };
    setInterval(() => {
      const i = document.querySelector('.wr-input, [data-testid=oddball-input]');
      if (i && !i.disabled && !window.__ftr.inputOpenAt) window.__ftr.inputOpenAt = Date.now();
      if (document.querySelector('[data-testid=race-waiting], [data-testid=oddball-waiting]')) window.__ftr.sawWaiting = true;
    }, 20);
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(`${tag} pageerror: ${e}`));
  return { page, log, slow, ctx };
}

// WORD RACE has its own lobby (WordRaceLobby.jsx)
const LOBBY = (mode) => (mode === 'word-race'
  ? { room: '.wr-lobby', code: '.wr-code', chip: '.wr-roster li:not(.is-open)', start: '.wr-btn-go', started: 'race_start' }
  : { room: '.room-wrap', code: '.room-code', chip: '.room-player-chip', start: '.room-start-btn', started: 'game_started' });

async function nameAndGo(page, name, mode) {
  const field = page.getByRole('textbox', { name: 'YOUR NAME' });
  const room = page.locator(LOBBY(mode).room);
  await Promise.race([field.waitFor({ timeout: 45000 }), room.waitFor({ timeout: 45000 })]);
  if (await field.isVisible()) {
    await field.fill(name);
    const go = page.getByRole('button', { name: /^(CONTINUE|JOIN)$/ });
    if (await go.count()) await go.first().click(); else await field.press('Enter');
  }
  await room.waitFor({ timeout: 45000 });
}

/** Host opens a private Word Bomb room, the guest joins by code, START. Returns the game_started time (host). */
async function startOdd(host, guest, onArm) {
  await host.page.goto('/longshot');
  await host.page.getByRole('button', { name: /^ROOM/ }).click();
  await host.page.getByTestId('browser-create-mode').click();
  await host.page.getByTestId('oddball-lobby').waitFor({ timeout: 45000 });
  const code = (await host.page.getByTestId('oddball-code').textContent()).trim();
  await guest.page.goto(`/?join=${code}`);
  await guest.page.getByTestId('oddball-lobby').waitFor({ timeout: 45000 });
  await expect.poll(() => host.page.locator('.ob-seats li:not(.is-add)').count(), { timeout: 20000 }).toBeGreaterThanOrEqual(2);
  if (onArm) onArm();
  await host.page.getByRole('button', { name: /^START/ }).click();
  await expect.poll(() => host.log.find((f) => f.t === 'odd_round'), { timeout: 20000 }).toBeTruthy();
  expect(guest.log.find((f) => f.t === 'odd_start'), 'the guest is dealt into this game').toBeTruthy();
  const at = (log, dir, t) => (log.find((f) => f.dir === dir && f.t === t) || {}).at;
  return {
    started: at(host.log, 'in', 'odd_start'),
    firstTick: at(host.log, 'in', 'odd_round'),
    guestReady: at(guest.log, 'out', 'client_ready'),
    hostReady: at(host.log, 'out', 'client_ready'),
    firstTickPayload: {},
  };
}

async function startTwo(host, guest, onArm, mode = 'word-bomb') {
  if (mode === 'oddball') return startOdd(host, guest, onArm);
  await host.page.goto('/?portal=1&season2=1');
  await menuReady(host.page);
  await openCreateRoom(host.page, mode);
  const L = LOBBY(mode);
  await nameAndGo(host.page, 'HOSTFT', mode);
  const code = (await host.page.locator(L.code).getAttribute('aria-label')).replace('Room code ', '').trim();
  await guest.page.goto(`/room/${code}?season2=1`);
  await nameAndGo(guest.page, 'GUESTFT', mode);
  await expect.poll(() => host.page.locator(L.chip).count(), { timeout: 20000 }).toBeGreaterThanOrEqual(2);
  if (onArm) onArm();
  // a private race lobby fills with bots and may auto-start first - either way the race starts
  await host.page.locator(L.start).click({ timeout: 5000 }).catch(() => {});
  await expect.poll(() => host.log.find((f) => f.t === L.started), { timeout: 20000 }).toBeTruthy();
  expect(guest.log.find((f) => f.t === L.started), 'the guest is dealt into this game').toBeTruthy();
  // wait out the clock's first sign (cap 8 s + 1 s tick + slack): a timer_tick, or Word Race's race_go
  const clock = CLOCK[mode];
  await expect.poll(() => host.log.find((f) => f.t === clock), { timeout: 20000 }).toBeTruthy();
  const at = (log, dir, t) => (log.find((f) => f.dir === dir && f.t === t) || {}).at;
  return {
    started: at(host.log, 'in', L.started),
    firstTick: at(host.log, 'in', clock),
    guestReady: at(guest.log, 'out', 'client_ready'),
    hostReady: at(host.log, 'out', 'client_ready'),
    firstTickPayload: JSON.parse(host.log.find((f) => f.t === clock).m).payload,
  };
}

const CLOCK = { 'word-bomb': 'timer_tick', 'category-blitz': 'timer_tick', 'word-race': 'race_go', oddball: 'odd_round' };
const GOES = (mode) => mode === 'word-race' || mode === 'oddball'; // their first frame IS the start (no 1 s tick lag); their ready is sent on mount
const RESULTS = [];
test.afterAll(() => console.log('FIRST-TURN READY (ms after game_started):\n' + RESULTS.join('\n')));

// dec16: Category Blitz round 1 holds its round clock the same way (its board sends client_ready after round 1's 3-2-1)
for (const mode of ['word-bomb', 'category-blitz', 'word-race', 'oddball']) {
  // the clock's first sign lands 1 s after the clock starts (a timer_tick) - Word Race's race_go IS the start
  const LAG = GOES(mode) ? 0 : 1000;
  test.describe(mode, () => {
    test('a SLOW client gets its whole first turn / round: the clock waits for its client_ready', async ({ browser }) => {
      test.setTimeout(180000);
      const host = await player(browser, 'host');
      const guest = await player(browser, 'slow');
      // WB / Blitz send ready after their 3 s 3-2-1, a racer the moment its board mounts: hold the race chunk longer so all land ~6 s
      guest.slow.holdMs = GOES(mode) ? 6300 : 3500;
      const r = await startTwo(host, guest, () => { guest.slow.armedAt = Date.now(); }, mode);
      RESULTS.push(`${mode} slow:    guest ready +${r.guestReady - r.started}, host ready +${r.hostReady - r.started}, first tick +${r.firstTick - r.started} (${GOES(mode) ? CLOCK[mode] : r.firstTickPayload.secondsRemaining + 's left'})`);
      expect(r.guestReady - r.started, 'the slow client really was slow (past the old 3 s start)').toBeGreaterThan(4500);
      expect(r.guestReady - r.started, 'and still inside the 8 s cap, so its ready - not the cap - is what releases the clock').toBeLessThan(7500);
      expect(r.firstTick, 'no tick / go before the slow client is live').toBeGreaterThanOrEqual(r.guestReady);
      expect(r.firstTick - r.guestReady, 'the clock starts the moment it is ready (first tick 1 s later)').toBeLessThan(600 + LAG);
      expect(r.firstTick - r.started, 'released by the ready, well before the cap (cap = first tick at ~9 s)').toBeLessThan(7600 + LAG);
      if (GOES(mode)) {
        // the FAST racer never had an open input the server would refuse: it waited (WAITING FOR RACERS) and opened on race_go
        await expect.poll(() => host.page.evaluate(() => window.__ftr.inputOpenAt), { timeout: 5000 }).toBeGreaterThan(0);
        const fast = await host.page.evaluate(() => window.__ftr);
        RESULTS.push(`${mode} fast player: input opened +${fast.inputOpenAt - r.started} (${CLOCK[mode]} +${r.firstTick - r.started}), saw WAITING: ${fast.sawWaiting}`);
        expect(fast.inputOpenAt, 'the fast racer input opens only after race_go').toBeGreaterThanOrEqual(r.firstTick);
        expect(fast.sawWaiting, 'and it showed WAITING FOR RACERS while held').toBe(true);
      }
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
      if (GOES(mode)) {
        // no hold: the input opens on race_go, which lands on the usual count - no WAITING flash, nothing opened early
        await expect.poll(() => host.page.evaluate(() => window.__ftr.inputOpenAt), { timeout: 5000 }).toBeGreaterThan(0);
        const fast = await host.page.evaluate(() => window.__ftr);
        RESULTS.push(`${mode} normal input: opened +${fast.inputOpenAt - r.started} (${CLOCK[mode]} +${r.firstTick - r.started}), saw WAITING: ${fast.sawWaiting}`);
        expect(fast.inputOpenAt).toBeGreaterThanOrEqual(r.firstTick);
        expect(fast.inputOpenAt - r.firstTick).toBeLessThan(300);
        expect(fast.sawWaiting).toBe(false);
      }
      expect(r.firstTick - r.started).toBeGreaterThan(2800 + LAG);
      expect(r.firstTick - r.started).toBeLessThan(4000 + LAG);
      for (const p of [host.page, guest.page]) expect(p.errors).toEqual([]);
      await host.ctx.close(); await guest.ctx.close();
    });

    test('a client that never sends client_ready (an old bundle) releases the clock at the 8 s cap', async ({ browser }) => {
      test.setTimeout(180000);
      const host = await player(browser, 'host');
      const guest = await player(browser, 'old', { dropReady: true });
      const r = await startTwo(host, guest, null, mode);
      RESULTS.push(`${mode} missing: host ready +${r.hostReady - r.started}, first tick +${r.firstTick - r.started}`);
      expect(r.firstTick - r.started).toBeGreaterThan(7700 + LAG);
      expect(r.firstTick - r.started).toBeLessThan(8800 + LAG);
      for (const p of [host.page, guest.page]) expect(p.errors).toEqual([]);
      await host.ctx.close(); await guest.ctx.close();
    });
  });
}
