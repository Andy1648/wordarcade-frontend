// e2e/regression-live.spec.js — THE CLAUDE.md REGRESSION CHECKLIST as Playwright, against a REAL LOCAL backend (dec14, mission
// control: "post-merge multiplayer regression on current main … A creates a room, B joins by code"). Andy does not run 2-device
// play-tests; this is that pass. Two browser contexts per test:
//   - WORD BOMB: A creates, B joins by code, A starts → BOTH enter the game (no freeze, no dark screen, B never kicked back to
//     the waiting room), one valid word each and the turn passes, B is BACKGROUNDED ~3 s (hidden + frozen, like a phone) and
//     comes back still in the game, and the game still moves.
//   - CATEGORY BLITZ: the same, an answer each judged by the server.
//   - WORD RACE: the race lobby by code (a public one says PUBLIC ROOM), both race, a word each accepted, B backgrounded and back, B's next word accepted.
//   - LATE JOIN: a third context joins the WB round by code mid-game → WATCHING, then dealt in at the next turn.
// Every page: 0 page errors, 0 red console errors, 0 React key warnings.
//
// OPT-IN (needs a running LOCAL backend + a build pointed at it, so the normal suite skips it):
//   (backend)  cd chain-reaction-backend && PORT=3101 node server.js
//   (frontend) VITE_BACKEND_WS_URL=ws://localhost:3101 npx vite build      (into dist/: vite preview serves dist/)
//              npx vite preview --port 4196
//   LIVE_BASE=http://localhost:4196 PW_PORT=4196 npx playwright test e2e/regression-live.spec.js --workers=1
// The page REFUSES any WebSocket that isn't localhost: a build pointed at the live backend fails loudly, never opens rooms on prod.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openCreateRoom } from './support/liveMenu.js';
import { gotoMenu } from './support/backendMock.js';

const BASE = process.env.LIVE_BASE || '';
test.skip(!BASE, 'live check: set LIVE_BASE to a build pointed at a running LOCAL backend (see header)');
if (BASE && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE)) throw new Error(`regression-live: LIVE_BASE must be local, got ${BASE}`);

const WORDS = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8')
  .split(/\s+/).map((w) => w.trim().toLowerCase()).filter((w) => /^[a-z]{4,9}$/.test(w));
const BLOCK = /posthog\.com|googlesyndication|googletagmanager|google-analytics|sentry\.io|vercel-insights|\/_vercel\/insights|supabase\.co|lb\.e2e\.invalid/;
const NOISE = /Failed to load resource|net::ERR_|posthog|adsbygoogle|sentry|supabase|lb\.e2e/i;
const KEY_WARN = /unique "key"|same key|Encountered two children/i;

async function freshPage(browser, tag) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1366, height: 768 } });
  await ctx.route(BLOCK, (route) => route.abort());
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('taw.seenMenu', '1');
      localStorage.setItem('taw.seenMenuSpotlight', '1');
      localStorage.setItem('taw.seenGameSpotlight', '1');
      for (const k of ['taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
    } catch { /* storage blocked */ }
    window.__TAW_NO_AUTONAME = true;
    // NEVER PRODUCTION: refuse any socket that isn't this machine (dec12: a stale build once sent a probe to Render)
    const RealWS = window.WebSocket;
    window.WebSocket = new Proxy(RealWS, {
      construct(target, args) {
        if (!/^wss?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(String(args[0]))) throw new Error(`regression-live: refused non-local WebSocket ${args[0]}`);
        return Reflect.construct(target, args);
      },
    });
    // BACKGROUNDING: a phone's tab goes hidden before it freezes; the page reads document.hidden / visibilityState
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    // every screen-change WIPE that plays (lib/navWipe sets the pooled overlay to data-state=play), with its word
    window.__wipes = [];
    new MutationObserver((ms) => {
      // one playWipe = one synchronous burst (stop() -> idle, then play) = one observer batch
      const o = ms.map((m) => m.target).find((t) => t.classList && t.classList.contains('transition-overlay'));
      if (o && o.dataset.state === 'play') window.__wipes.push(o.textContent);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
    window.__setHidden = (h) => { hidden = h; document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event(h ? 'pagehide' : 'pageshow')); };
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.frames = [];
  page.on('pageerror', (e) => page.errors.push(`${tag} pageerror: ${e}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' && !NOISE.test(t)) page.errors.push(`${tag} console: ${t}`);
    else if (KEY_WARN.test(t)) page.errors.push(`${tag} key warning: ${t}`);
  });
  page.on('websocket', (ws) => ws.on('framereceived', (f) => { page.frames.push(String(f.payload)); }));
  return page;
}

/** ~3 s in the background like a phone: hidden, then FROZEN (no JS runs; frames queue), then back. */
async function background(page, ms = 3000) {
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => window.__setHidden(true));
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
  await new Promise((r) => setTimeout(r, ms));
  await cdp.send('Page.setWebLifecycleState', { state: 'active' });
  await page.evaluate(() => window.__setHidden(false));
  await cdp.detach();
}

async function intoRoom(page, name, wrap = '.room-wrap') {
  const field = page.getByRole('textbox', { name: 'YOUR NAME' });
  const room = page.locator(wrap);
  await Promise.race([field.waitFor({ timeout: 45000 }), room.waitFor({ timeout: 45000 })]);
  if (await field.isVisible()) {
    await field.fill(name);
    await page.getByRole('button', { name: 'CONTINUE' }).click();
  }
  await room.waitFor({ timeout: 45000 });
}

const codeOf = async (page, sel) => ((await page.locator(sel).first().getAttribute('aria-label')) || '').replace('Room code ', '').trim();

async function twoInRoom(browser, mode) {
  const host = await freshPage(browser, 'A');
  await gotoMenu(host);
  await openCreateRoom(host, mode);
  await intoRoom(host, 'REGA');
  const code = await codeOf(host, '.room-code');
  expect(code, 'the room shows its code').toMatch(/^[A-Z0-9]{4,6}$/);
  const guest = await freshPage(browser, 'B');
  await guest.goto(`/room/${code}`);
  await intoRoom(guest, 'REGB');
  await expect(host.locator('.room-player-chip')).toHaveCount(2, { timeout: 20000 });
  await host.locator('.room-start-btn').click();
  for (const p of [host, guest]) {
    await expect(p.locator('.room-wrap')).toHaveCount(0, { timeout: 30000 });
    await expect(p.locator('.game-input').first()).toBeVisible({ timeout: 30000 });
  }
  return { host, guest, code };
}

/** nobody is bounced back to the waiting room once the game is on (the room_update-after-game_started trap) */
async function stillInGame(pages, ms = 2500) {
  await pages[0].waitForTimeout(ms);
  for (const p of pages) {
    await expect(p.locator('.room-wrap'), 'not kicked back to the waiting room').toHaveCount(0);
    await expect(p.locator('.game-input').first()).toBeVisible();
  }
}

async function turnOwner(pages) {
  for (const p of pages) if (await p.locator('.game-input:enabled').first().isVisible().catch(() => false)) return p;
  return null;
}

/** One valid word on `me`'s turn; resolves once the turn has passed off `me` (to `other`). */
async function playWord(me, other, used) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const combo = ((await me.locator('.wbl-combo').first().textContent().catch(() => '')) || '').trim().toLowerCase();
    expect(combo, 'a combo is shown').toMatch(/^[a-z]{1,4}$/);
    const word = WORDS.find((w) => w.includes(combo) && !used.has(w));
    expect(word, `a word containing "${combo}"`).toBeTruthy();
    used.add(word);
    await me.locator('.game-input').first().fill(word);
    await me.locator('.game-send-btn').first().click();
    const passed = await other.locator('.game-input:enabled').first().waitFor({ timeout: 6000 }).then(() => true, () => false);
    if (passed) return word;
  }
  throw new Error('no word was accepted in 6 tries');
}

const noErrors = (pages) => { for (const p of pages) expect(p.errors, 'no page errors, red console errors or key warnings').toEqual([]); };

test('WORD BOMB: create, join by code, both in, a word each, the turn passes, B backgrounded 3 s and back', async ({ browser }) => {
  test.setTimeout(240000);
  const { host, guest, code } = await twoInRoom(browser, 'word-bomb');
  await stillInGame([host, guest]);
  await expect.poll(() => turnOwner([host, guest]), { timeout: 30000 }).not.toBeNull();
  const used = new Set();
  let me = await turnOwner([host, guest]);
  let other = me === host ? guest : host;
  const w1 = await playWord(me, other, used);
  [me, other] = [other, me];
  const w2 = await playWord(me, other, used);
  await background(guest);
  await stillInGame([host, guest], 1500);
  // the game still moves after B is back: whoever holds the turn plays, and it passes
  me = await turnOwner([host, guest]);
  expect(me, 'someone holds the turn after B came back').not.toBeNull();
  other = me === host ? guest : host;
  const w3 = await playWord(me, other, used);
  console.log(`WB room ${code}: ${w1} / ${w2} / after background: ${w3}`);
  noErrors([host, guest]);
});

const wipes = (p) => p.evaluate(() => window.__wipes.splice(0));

test('REMATCH: game -> lobby -> game plays NO wipe for either player; the first menu -> room -> game still wipes', async ({ browser }) => {
  test.setTimeout(420000);
  const { host, guest, code } = await twoInRoom(browser, 'word-bomb');
  const [hostIn, guestIn] = [await wipes(host), await wipes(guest)];
  expect(hostIn, 'the host came menu -> lobby -> room -> game with wipes').toContain("LET'S GO!");
  expect(guestIn.length, 'the guest got its entry wipe').toBeGreaterThan(0);
  // nobody types: the bomb runs both players' lives out
  for (const p of [host, guest]) await expect(p.locator('.game-over-rematch').first()).toBeVisible({ timeout: 300000 });
  await wipes(host); await wipes(guest);
  await host.locator('.game-over-rematch').first().click();
  for (const p of [host, guest]) await expect(p.locator('.room-wrap')).toBeVisible({ timeout: 20000 });
  await expect(host.locator('.room-player-chip')).toHaveCount(2, { timeout: 20000 });
  await host.locator('.room-start-btn').click();
  for (const p of [host, guest]) {
    await expect(p.locator('.room-wrap')).toHaveCount(0, { timeout: 30000 });
    await expect(p.locator('.game-input').first()).toBeVisible({ timeout: 30000 });
  }
  await host.waitForTimeout(1000);
  const [hostRe, guestRe] = [await wipes(host), await wipes(guest)];
  console.log(`REMATCH room ${code}: in host=${JSON.stringify(hostIn)} guest=${JSON.stringify(guestIn)}; rematch host=${JSON.stringify(hostRe)} guest=${JSON.stringify(guestRe)}`);
  expect(guestRe, 'the guest sees no SQUAD UP / LET\'S GO! on the rematch bounce').toEqual([]);
  expect(hostRe, 'nor does the host').toEqual([]);
  noErrors([host, guest]);
});

test('CATEGORY BLITZ: create, join by code, both in, an answer each judged, B backgrounded 3 s and back', async ({ browser }) => {
  test.setTimeout(240000);
  const { host, guest, code } = await twoInRoom(browser, 'category-blitz');
  await stillInGame([host, guest]);
  const judged = async (p, a) => {
    const from = p.frames.length;
    await p.locator('.game-input').first().fill(a);
    await p.keyboard.press('Enter');
    await expect.poll(() => p.frames.slice(from).some((f) => f.includes('"answer_result"')), { timeout: 10000 }).toBe(true);
  };
  await judged(host, 'pizza');
  await judged(guest, 'banana');
  await background(guest);
  await stillInGame([host, guest], 1500);
  await judged(guest, 'apple');
  console.log(`BLITZ room ${code}: answers judged before and after the background`);
  noErrors([host, guest]);
});

/** the race asks for a word (TYPE THE WORD x) or a word containing a fragment; answer it and wait for the server's verdict */
async function raceWord(page, used) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const ask = ((await page.locator('.wr-play .wr-sr').first().textContent({ timeout: 15000 })) || '').trim();
    let word;
    const exact = /^Type the word (\S+)/i.exec(ask);
    const frag = /^Type a word containing (\S+)/i.exec(ask);
    if (exact) word = exact[1].toLowerCase();
    else if (frag) word = WORDS.find((w) => w.includes(frag[1].toLowerCase()) && !used.has(w));
    expect(word, `an answer for "${ask}"`).toBeTruthy();
    used.add(word);
    const from = page.frames.length;
    await page.locator('.wr-input').first().fill(word);
    await page.locator('.wr-input').first().press('Enter');
    let verdict = null;
    await expect.poll(() => {
      const f = page.frames.slice(from).find((x) => x.includes('"race_word_result"'));
      if (f) verdict = /"accepted":\s*true/.test(f);
      return verdict !== null;
    }, { timeout: 10000 }).toBe(true);
    if (verdict) return word;
  }
  throw new Error('no race word was accepted in 6 tries');
}

test('WORD RACE: create, join by code, both race, a word each, B backgrounded 3 s and back, B races on', async ({ browser }) => {
  test.setTimeout(240000);
  const host = await freshPage(browser, 'A');
  await gotoMenu(host);
  await openCreateRoom(host, 'word-race');
  await intoRoom(host, 'REGA', '.wr-lobby');
  const code = await codeOf(host, '.wr-code');
  expect(code, 'the race lobby shows its code').toMatch(/^[A-Z0-9]{4,6}$/);
  const guest = await freshPage(browser, 'B');
  await guest.goto(`/room/${code}`);
  await intoRoom(guest, 'REGB', '.wr-lobby');
  // B is in when the host's roster holds two racers (B may carry an auto-generated name: the link join skips the name
  // prompt) — or a public lobby's auto-start clock already started the race with B aboard
  await expect(host.locator('.wr-roster > li:not(.is-open)').nth(1).or(host.locator('.wr-input'))).toBeVisible({ timeout: 20000 });
  // the header names the room's kind: a lobby running the server's STARTS IN clock is PUBLIC (dec14: it always printed PRIVATE)
  if (await host.getByTestId('room-autostart').isVisible().catch(() => false)) {
    await expect(host.getByTestId('race-lobby-kind')).toHaveText('PUBLIC ROOM');
  }
  const go = host.getByRole('button', { name: /START RACE/ });
  if (await go.isVisible().catch(() => false)) await go.click({ timeout: 3000 }).catch(() => { /* the auto-start won the race */ });
  for (const p of [host, guest]) {
    await expect(p.locator('.wr-lobby')).toHaveCount(0, { timeout: 30000 });
    await expect(p.locator('.wr-input').first()).toBeEnabled({ timeout: 30000 }); // past the 3-2-1
  }
  const used = new Set();
  const a1 = await raceWord(host, used);
  const b1 = await raceWord(guest, used);
  await background(guest);
  await guest.waitForTimeout(1500);
  for (const p of [host, guest]) await expect(p.locator('.wr-lobby')).toHaveCount(0);
  const b2 = await raceWord(guest, used);
  console.log(`RACE room ${code}: ${a1} / ${b1} / after background: ${b2}`);
  noErrors([host, guest]);
});

test('LATE JOIN: a third player joins the Word Bomb round by code → WATCHING, then dealt in at the next turn', async ({ browser }) => {
  test.setTimeout(240000);
  const { host, guest, code } = await twoInRoom(browser, 'word-bomb');
  await expect.poll(() => turnOwner([host, guest]), { timeout: 30000 }).not.toBeNull();
  const late = await freshPage(browser, 'C');
  await late.goto(`/room/${code}`);
  const field = late.getByRole('textbox', { name: 'YOUR NAME' });
  await Promise.race([field.waitFor({ timeout: 45000 }), late.locator('.game-spectating').waitFor({ timeout: 45000 })]);
  if (await field.isVisible()) {
    await field.fill('REGC');
    await late.getByRole('button', { name: 'CONTINUE' }).click();
  }
  await expect(late.locator('.game-spectating'), 'the late joiner watches').toBeVisible({ timeout: 30000 });
  await expect(late.locator('.room-wrap')).toHaveCount(0);
  // the players are not disturbed: the turn still passes, and the newcomer is dealt in
  const used = new Set();
  const me = await turnOwner([host, guest]);
  const other = me === host ? guest : host;
  const w = await playWord(me, other, used);
  await expect(late.locator('.game-spectating'), 'dealt in at the next turn').toHaveCount(0, { timeout: 30000 });
  await expect(host.locator('.wb-seat')).toHaveCount(3, { timeout: 15000 });
  await stillInGame([host, guest, late], 1000);
  console.log(`LATE JOIN room ${code}: ${w}, C dealt in`);
  noErrors([host, guest, late]);
});
