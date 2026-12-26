// e2e/one-tap-live.spec.js — ONE-TAP ROUNDS against a REAL local backend (dec26, addictiveness audit #1).
// Three paths, each from a fresh save to the FIRST ACCEPTED word, in two browser contexts at once:
//   A. the WORD BOMB mode card's PLAY VS BOT (the big PLAY button's own handler)
//   B. the CATEGORY BLITZ mode card's PLAY VS BOT (the /category-blitz/play deep link's frames)
//   C. CREATE ROOM alone in a WORD BOMB room → PLAY SOLO (add_bot, then start_game once the bot is seated)
// Every WebSocket goes through routeWebSocket and anything that is not localhost is CLOSED.
//
// OPT-IN (a local backend + a build pointed at it):
//   cd chain-reaction-backend && PORT=3012 HOUSE_ROOMS=0 FAKE_DICTIONARY=1 ANTHROPIC_API_KEY= node server.js
//   VITE_BACKEND_WS_URL=ws://localhost:3012 npx vite build && npx vite preview --port 4299
//   LIVE_BASE=http://localhost:4299 BACKEND_DIR=../chain-reaction-backend npx playwright test e2e/one-tap-live.spec.js --workers=1
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { menuReady } from './support/menu.js';
import { modeButton } from './support/liveMenu.js';

const BASE = process.env.LIVE_BASE || '';
test.skip(!BASE, 'live check: set LIVE_BASE to a local build pointed at a local backend (see header)');
const LOCAL = /^(https?|wss?):\/\/(localhost|127\.0\.0\.1)[:/]/;
test.skip(!!BASE && !LOCAL.test(BASE), 'LIVE_BASE must be localhost: this spec never runs against a deployed site');

const BLOCK = /posthog\.com|googlesyndication|googletagmanager|google-analytics|sentry\.io|vercel-insights|\/_vercel\/insights|umami|supabase\.co|cloudflareinsights/;
const typeOf = (m) => { try { return JSON.parse(m).type; } catch { return '?'; } };

// Blitz answers come from the backend's own lists (list-only judging), so the test types a real list member
function blitzAnswer(category) {
  const req = createRequire(import.meta.url);
  const lists = req(path.resolve(process.env.BACKEND_DIR || '../chain-reaction-backend', 'blitzLists.js'));
  const l = lists.listFor(category);
  const keys = l && l.keys ? [...l.keys] : [];
  return keys.find((k) => /^[a-z]{3,10}$/.test(k)) || keys[0];
}

async function player(browser, viewport) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport, reducedMotion: 'reduce' });
  await ctx.route(BLOCK, (r) => r.abort());
  const log = [];
  await ctx.routeWebSocket(() => true, (ws) => {
    if (!LOCAL.test(ws.url())) { ws.close(); return; } // the guard: no frame ever leaves this machine
    const server = ws.connectToServer();
    ws.onMessage((m) => { log.push({ dir: 'out', t: typeOf(m), m }); server.send(m); });
    server.onMessage((m) => { log.push({ dir: 'in', t: typeOf(m), m }); ws.send(m); });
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
  page.on('pageerror', (e) => page.errors.push(String(e)));
  return { page, log, ctx };
}

const outTypes = (log) => log.filter((f) => f.dir === 'out').map((f) => f.t);

const fragmentOf = async (page) => ((await page.evaluate(() => document.body.innerText)).match(/TYPE A WORD CONTAINING\s+([A-Z]+)/i) || [])[1];

async function firstWordBomb(p) {
  const input = p.page.locator('input[placeholder*="TYPE A WORD" i]:not([disabled])').first();
  await input.waitFor({ timeout: 30000 });
  await expect.poll(() => fragmentOf(p.page), { timeout: 10000 }).toBeTruthy();
  const frag = (await fragmentOf(p.page)).toLowerCase();
  await input.fill(`${frag}zle`); // FAKE_DICTIONARY accepts any alphabetic word containing the fragment
  await input.press('Enter');
  await expect.poll(() => p.log.filter((f) => f.dir === 'in' && f.t === 'word_result').map((f) => f.m).join('\n'), { timeout: 10000 }).toMatch(/"accepted":true/);
}

async function firstBlitz(p) {
  const start = p.log.find((f) => f.dir === 'in' && f.t === 'round_start');
  const category = JSON.parse(start.m).payload.category;
  const answer = blitzAnswer(category);
  expect(answer, `a list answer for "${category}"`).toBeTruthy();
  const input = p.page.getByRole('textbox', { name: 'Type an answer for the category' });
  await expect(input).toBeEnabled({ timeout: 30000 });
  await input.fill(answer);
  await input.press('Enter');
  await expect.poll(() => p.log.filter((f) => f.dir === 'in' && f.t === 'answer_result').map((f) => f.m).join('\n'), { timeout: 10000 }).toMatch(/"accepted":true/);
}

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`${viewport.width}: WB card + Blitz card PLAY VS BOT reach the first accepted answer (two contexts)`, async ({ browser }) => {
    const a = await player(browser, viewport);
    const b = await player(browser, viewport);
    await Promise.all([a.page.goto('/?portal=1&season2=1'), b.page.goto('/?portal=1&season2=1')]);
    await Promise.all([menuReady(a.page), menuReady(b.page)]);
    await Promise.all([modeButton(a.page, 'word-bomb').click(), modeButton(b.page, 'category-blitz').click()]);
    await Promise.all([a.page.locator('.mode-dialog-btn-solo:visible', { hasText: 'PLAY VS BOT' }).click(), b.page.locator('.mode-dialog-btn-solo:visible', { hasText: 'PLAY VS BOT' }).click()]);
    await expect.poll(() => a.log.some((f) => f.t === 'game_started'), { timeout: 30000 }).toBe(true);
    await expect.poll(() => b.log.some((f) => f.t === 'round_start'), { timeout: 30000 }).toBe(true);
    // the exact sequences: WB = the big PLAY button's, Blitz = the deep link's — no name screen, no room steps
    const seqA = outTypes(a.log).filter((t) => /create_room|set_game_type|set_difficulty|set_packs|add_bot|start_game/.test(t));
    const seqB = outTypes(b.log).filter((t) => /create_room|set_game_type|set_difficulty|set_packs|add_bot|start_game/.test(t));
    expect(seqA).toEqual(['create_room', 'set_game_type', 'set_difficulty', 'add_bot', 'start_game']);
    expect(seqB).toEqual(['create_room', 'set_game_type', 'set_packs', 'add_bot', 'start_game']);
    await Promise.all([firstWordBomb(a), firstBlitz(b)]);
    expect([...a.page.errors, ...b.page.errors]).toEqual([]);
    await a.ctx.close(); await b.ctx.close();
  });

  test(`${viewport.width}: alone in a WORD BOMB room, PLAY SOLO reaches the first accepted word`, async ({ browser }) => {
    const a = await player(browser, viewport);
    await a.page.goto('/?portal=1&season2=1');
    await menuReady(a.page);
    await modeButton(a.page, 'word-bomb').click();
    await a.page.locator('.mode-dialog-btn-create:visible').click();
    const field = a.page.getByRole('textbox', { name: 'YOUR NAME' });
    const room = a.page.locator('.room-wrap');
    await Promise.race([field.waitFor({ timeout: 30000 }), room.waitFor({ timeout: 30000 })]);
    if (await field.isVisible()) { await field.fill('SOLOTEST'); await a.page.getByRole('button', { name: /^CONTINUE$/ }).click(); }
    const solo = a.page.getByTestId('room-play-solo');
    await expect(solo).toHaveText(/PLAY SOLO/);
    await expect(solo).toBeEnabled();
    await solo.click();
    await expect.poll(() => a.log.some((f) => f.t === 'game_started'), { timeout: 30000 }).toBe(true);
    const after = outTypes(a.log).slice(outTypes(a.log).indexOf('add_bot'));
    expect(after.filter((t) => /add_bot|start_game/.test(t))).toEqual(['add_bot', 'start_game']);
    await firstWordBomb(a);
    expect(a.page.errors).toEqual([]);
    await a.ctx.close();
  });
}
