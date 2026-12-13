// e2e/app-churn-live.spec.js — the TIER 1 gate for the App churn pass (stable GameScreen props + memo(GameScreen)),
// against a REAL local backend. Two browser contexts: A creates a room, B joins by link; A starts; BOTH enter the game
// (no freeze, no kick back to waiting); Word Bomb: one valid word each and the turn passes; Category Blitz: one answer
// each and the server judges it. Zero page errors, red console errors or React key warnings on either page.
//
// Then the CHURN number: A sits idle for IDLE_MS while the server's timer_tick frames keep App committing. A commit hook
// (the React DevTools global hook, which production React calls too) counts commits and how often GameScreen RENDERED.
// Before the pass every App commit re-rendered GameScreen (ratio ~1.0: a WS frame renders App twice, once when it lands
// in useWebSocket's queue and once when App handles it, and GameScreen got 10 fresh handlers both times). After it the
// "landed" commit skips GameScreen, so the ratio must stay under 0.75.
//
// OPT-IN (needs a running LOCAL backend + a build pointed at it, so the normal suite skips it):
//   (backend)  cd chain-reaction-backend && PORT=3101 node server.js
//   (frontend) VITE_BACKEND_WS_URL=ws://localhost:3101 npx vite build      (build into dist/: vite preview serves dist/)
//              npx vite preview --port 4196
//   LIVE_BASE=http://localhost:4196 PW_PORT=4196 npx playwright test e2e/app-churn-live.spec.js --workers=1
// The page REFUSES any WebSocket that isn't localhost, so a build that points at the live backend fails loudly
// instead of opening rooms on production.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openCreateRoom } from './support/liveMenu.js';
import { gotoMenu } from './support/backendMock.js';

const BASE = process.env.LIVE_BASE || '';
const IDLE_MS = Number(process.env.CHURN_IDLE_MS || 7000);
test.skip(!BASE, 'live check: set LIVE_BASE to a build pointed at a running LOCAL backend (see header)');
if (BASE && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE)) throw new Error(`app-churn-live: LIVE_BASE must be local, got ${BASE}`);

const WORDS = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8')
  .split(/\s+/).map((w) => w.trim().toLowerCase()).filter((w) => /^[a-z]{4,9}$/.test(w));
const BLOCK = /posthog\.com|googlesyndication|googletagmanager|google-analytics|sentry\.io|vercel-insights|\/_vercel\/insights/;
const NOISE = /Failed to load resource|net::ERR_|posthog|adsbygoogle|sentry/i;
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
    // NEVER PRODUCTION: refuse any socket that isn't this machine (dec12: a stale build once sent a probe to Render).
    const RealWS = window.WebSocket;
    window.WebSocket = new Proxy(RealWS, {
      construct(target, args) {
        if (!/^wss?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(String(args[0]))) throw new Error(`app-churn-live: refused non-local WebSocket ${args[0]}`);
        return Reflect.construct(target, args);
      },
    });
    // THE COMMIT PROBE: React calls the DevTools hook on every commit, production builds included. A fiber "rendered"
    // when it is new or carries PerformedWork (DevTools' didFiberRender); a subtree whose child pointer is unchanged
    // bailed out whole and is not walked. GameScreen = the innermost fiber holding the onSubmitWord prop.
    const COMP = new Set([0, 1, 11, 14, 15]);
    const c = { on: false, commits: 0, gs: 0, rendered: 0 };
    window.__churn = c;
    const isGs = (f) => f && f.memoizedProps && typeof f.memoizedProps === 'object' && 'onSubmitWord' in f.memoizedProps;
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      renderers: new Map(),
      inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; },
      onScheduleFiberRoot() {},
      onCommitFiberUnmount() {},
      onPostCommitFiberRoot() {},
      checkDCE() {},
      onCommitFiberRoot(_id, root) {
        if (!c.on) return;
        c.commits += 1;
        const stack = [root.current.child];
        while (stack.length) {
          let f = stack.pop();
          for (; f; f = f.sibling) {
            const prev = f.alternate;
            const did = !prev || (COMP.has(f.tag) && (f.flags & 1) === 1);
            if (did && COMP.has(f.tag)) {
              c.rendered += 1;
              if (isGs(f) && !isGs(f.child)) c.gs += 1;
            }
            if (!prev || f.child !== prev.child) stack.push(f.child);
          }
        }
      },
    };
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
  page.on('websocket', (ws) => ws.on('framereceived', (f) => {
    const m = /"type":"([a-z_]+)"/.exec(String(f.payload));
    if (m) page.frames.push(m[1]);
  }));
  return page;
}

async function intoRoom(page, name) {
  const field = page.getByRole('textbox', { name: 'YOUR NAME' });
  const room = page.locator('.room-wrap');
  await Promise.race([field.waitFor({ timeout: 45000 }), room.waitFor({ timeout: 45000 })]);
  if (await field.isVisible()) {
    await field.fill(name);
    await page.getByRole('button', { name: 'CONTINUE' }).click();
  }
  await room.waitFor({ timeout: 45000 });
}

async function twoInRoom(browser, mode) {
  const host = await freshPage(browser, 'A');
  await gotoMenu(host);
  await openCreateRoom(host, mode);
  await intoRoom(host, 'CHURNA');
  const code = (await host.locator('.room-code').getAttribute('aria-label')).replace('Room code ', '').trim();
  const guest = await freshPage(browser, 'B');
  await guest.goto(`/room/${code}`);
  await intoRoom(guest, 'CHURNB');
  await expect(host.locator('.room-player-chip')).toHaveCount(2, { timeout: 20000 });
  await host.locator('.room-start-btn').click();
  for (const p of [host, guest]) {
    await expect(p.locator('.room-wrap')).toHaveCount(0, { timeout: 30000 });
    await expect(p.locator('.game-input').first()).toBeVisible({ timeout: 30000 });
  }
  return { host, guest, code };
}

async function turnOwner(pages) {
  for (const p of pages) if (await p.locator('.game-input:enabled').first().isVisible().catch(() => false)) return p;
  return null;
}

/** One valid word on `me`'s turn; resolves once the turn has passed to `other`. */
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

/** Idle on `page` for IDLE_MS; returns the commit numbers and the WS frames that arrived meanwhile. */
async function idleChurn(page, scene) {
  const from = page.frames.length;
  await page.evaluate(() => { Object.assign(window.__churn, { commits: 0, gs: 0, rendered: 0, on: true }); });
  await page.waitForTimeout(IDLE_MS);
  const c = await page.evaluate(() => { window.__churn.on = false; return { ...window.__churn }; });
  const frames = page.frames.slice(from);
  const msgs = {};
  for (const t of frames) msgs[t] = (msgs[t] || 0) + 1;
  const out = { scene, idleMs: IDLE_MS, commits: c.commits, gameScreenRenders: c.gs, renderedComponents: c.rendered, ratio: c.commits ? +(c.gs / c.commits).toFixed(2) : 0, msgs };
  console.log('CHURN', JSON.stringify(out));
  return out;
}

test('Word Bomb: create, join, both in the game, a word each, the turn passes; idle churn stays low', async ({ browser }) => {
  test.setTimeout(240000);
  const { host, guest, code } = await twoInRoom(browser, 'word-bomb');
  await expect.poll(() => turnOwner([host, guest]), { timeout: 30000 }).not.toBeNull();
  const used = new Set();
  let me = await turnOwner([host, guest]);
  let other = me === host ? guest : host;
  const w1 = await playWord(me, other, used);
  [me, other] = [other, me];
  const w2 = await playWord(me, other, used);
  console.log(`WB room ${code}: ${w1} / ${w2}`);
  const churn = await idleChurn(host, 'word-bomb');
  for (const pg of [host, guest]) await expect(pg.locator('.room-wrap')).toHaveCount(0);
  for (const pg of [host, guest]) expect(pg.errors, 'no page errors, red console errors or key warnings').toEqual([]);
  expect(churn.commits, 'the timer kept App committing while idle').toBeGreaterThanOrEqual(4);
  expect(churn.ratio, 'GameScreen skips the commits that change none of its props').toBeLessThan(0.75);
});

test('Category Blitz: create, join, both in the round, an answer each is judged; idle churn stays low', async ({ browser }) => {
  test.setTimeout(240000);
  const { host, guest, code } = await twoInRoom(browser, 'category-blitz');
  for (const [p, a] of [[host, 'pizza'], [guest, 'banana']]) {
    const from = p.frames.length;
    await p.locator('.game-input').first().fill(a);
    await p.keyboard.press('Enter');
    await expect.poll(() => p.frames.slice(from).includes('answer_result'), { timeout: 10000 }).toBe(true);
  }
  console.log(`BLITZ room ${code}: both answers judged`);
  const churn = await idleChurn(host, 'category-blitz');
  for (const pg of [host, guest]) await expect(pg.locator('.room-wrap')).toHaveCount(0);
  for (const pg of [host, guest]) expect(pg.errors, 'no page errors, red console errors or key warnings').toEqual([]);
  expect(churn.commits, 'the timer kept App committing while idle').toBeGreaterThanOrEqual(4);
  expect(churn.ratio, 'GameScreen skips the commits that change none of its props').toBeLessThan(0.75);
});
