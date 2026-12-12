// e2e/link-arrival-live.spec.js — the TIER 1 regression gate for LinkArrival (PR 822), against a REAL backend.
// Two browser contexts: A creates a Word Bomb room; B is a cold visitor who opens the invite link, sees JOINING ROOM
// (never the bare menu), and lands in the room; A starts; BOTH enter the game (no freeze, no kick back to waiting);
// each plays one valid word and the turn passes. Repeated with /?join=CODE, then a cold WORD RACE challenge link.
// Zero page errors, zero red console errors, zero React key warnings on every page.
//
// OPT-IN (needs a running backend + a build pointed at it):
//   (backend)  cd chain-reaction-backend && PORT=3101 node server.js
//   (frontend) VITE_BACKEND_WS_URL=ws://localhost:3101 npx vite build --outDir dist-live
//              npx vite preview --outDir dist-live --port 4196
//   LIVE_BASE=http://localhost:4196 npx playwright test e2e/link-arrival-live.spec.js --workers=1
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { menuReady } from './support/menu.js';

const BASE = process.env.LIVE_BASE || '';
const SHOTS = process.env.LA_LIVE_SHOTS || '';
test.skip(!BASE, 'live check: set LIVE_BASE to a build pointed at a running backend (see header)');

const WORDS = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8')
  .split(/\s+/).map((w) => w.trim().toLowerCase()).filter((w) => /^[a-z]{4,9}$/.test(w));
const BLOCK = /posthog\.com|googlesyndication|googletagmanager|google-analytics|sentry\.io|vercel-insights|\/_vercel\/insights/;
const NOISE = /Failed to load resource|net::ERR_|posthog|adsbygoogle|sentry/i;
const KEY_WARN = /unique "key"|same key|Encountered two children/i;

async function freshPage(browser, tag, { cold = false } = {}) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1366, height: 768 } });
  await ctx.route(BLOCK, (route) => route.abort());
  await ctx.addInitScript(({ cold }) => {
    try {
      if (!sessionStorage.getItem('la.seeded')) {
        sessionStorage.setItem('la.seeded', '1');
        if (!cold) {
          localStorage.setItem('taw.seenMenu', '1');
          localStorage.setItem('taw.seenMenuSpotlight', '1');
          localStorage.setItem('taw.seenGameSpotlight', '1');
          localStorage.setItem('taw.xp', JSON.stringify({ lv: 40, into: 0 })); // the full card grid (as join-screens-fit)
          for (const k of ['taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
        }
      }
    } catch { /* storage blocked */ }
    window.__TAW_NO_AUTONAME = true;
    // THE FLASH PROBE: the arrival screen was seen; the menu was ever on screen with nothing over it
    window.__la = { seen: [], bareMenu: 0 };
    setInterval(() => {
      const la = document.querySelector('[data-testid="link-arrival"]');
      if (la) { const t = la.querySelector('.la-title'); const s = t && t.textContent; if (s && !window.__la.seen.includes(s)) window.__la.seen.push(s); }
      const menu = document.querySelector('.homepage-stage');
      if (menu && menu.getClientRects().length && !la) window.__la.bareMenu += 1;
    }, 30);
  }, { cold });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(`${tag} pageerror: ${e}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' && !NOISE.test(t)) page.errors.push(`${tag} console: ${t}`);
    else if (KEY_WARN.test(t)) page.errors.push(`${tag} key warning: ${t}`);
  });
  return page;
}
const probe = (page) => page.evaluate(() => window.__la);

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

async function hostRoom(browser) {
  const host = await freshPage(browser, 'A');
  await host.goto('/?portal=1&season2=1');
  await menuReady(host);
  await host.getByRole('button', { name: 'WORD BOMB', exact: true }).click(); // the menu's mode list
  await host.getByRole('button', { name: 'CREATE ROOM', exact: true }).click();
  await nameAndGo(host, 'LAHOST');
  const code = (await host.locator('.room-code').getAttribute('aria-label')).replace('Room code ', '').trim();
  return { host, code };
}

// whose turn: the page whose input is live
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

async function playBothTurns(a, b) {
  // both are in the game (no kick back to the waiting room)
  for (const p of [a, b]) {
    await expect(p.locator('.room-wrap')).toHaveCount(0, { timeout: 30000 });
    await expect(p.locator('.game-input').first()).toBeVisible({ timeout: 30000 });
  }
  await expect.poll(() => turnOwner([a, b]), { timeout: 30000 }).not.toBeNull();
  const used = new Set();
  let me = await turnOwner([a, b]);
  let other = me === a ? b : a;
  const w1 = await playWord(me, other, used);
  [me, other] = [other, me];
  const w2 = await playWord(me, other, used);
  return [w1, w2];
}

for (const [tag, path] of [['invite-path', (c) => `/room/${c}?ref=share`], ['invite-query', (c) => `/?join=${c}`]]) {
  test(`${tag}: B cold-opens the invite, sees JOINING ROOM, lands in A's room; Word Bomb starts for both; a word each`, async ({ browser }) => {
    test.setTimeout(240000);
    const { host, code } = await hostRoom(browser);
    const guest = await freshPage(browser, 'B', { cold: true });
    await guest.goto(path(code));
    await nameAndGo(guest, 'LAGUEST');
    await expect(host.locator('.room-player-chip')).toHaveCount(2, { timeout: 20000 });
    const p = await probe(guest);
    expect(p.seen, 'B saw the arrival screen').toContain('JOINING ROOM');
    expect(p.bareMenu, 'B never saw the bare menu').toBe(0);
    await expect(guest.getByTestId('link-arrival')).toHaveCount(0);
    if (SHOTS) await guest.screenshot({ path: `${SHOTS}/${tag}-B-room.png` });

    await host.locator('.room-start-btn').click();
    const words = await playBothTurns(host, guest);
    if (SHOTS) await guest.screenshot({ path: `${SHOTS}/${tag}-B-game.png` });
    // still in the game after the two turns
    for (const pg of [host, guest]) await expect(pg.locator('.room-wrap')).toHaveCount(0);
    console.log(`${tag}: room ${code}, words ${words.join(' / ')}`);
    for (const pg of [host, guest]) expect(pg.errors, 'no page errors, red console errors or key warnings').toEqual([]);
  });
}

test('race challenge: B cold-opens /race/play?vs=…, sees the challenge, reaches the race', async ({ browser }) => {
  test.setTimeout(180000);
  const guest = await freshPage(browser, 'B', { cold: true });
  await guest.goto('/race/play?vs=XAVI&t=41200&n=25');
  await expect(guest.locator('.wr-root, .wr-lobby').first()).toBeVisible({ timeout: 60000 });
  const p = await probe(guest);
  expect(p.seen).toContain('XAVI CHALLENGED YOU');
  expect(p.bareMenu).toBe(0);
  await expect(guest.getByTestId('link-arrival')).toHaveCount(0);
  if (SHOTS) await guest.screenshot({ path: `${SHOTS}/race-B.png` });
  expect(guest.errors).toEqual([]);
});
