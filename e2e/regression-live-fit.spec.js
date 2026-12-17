// e2e/regression-live-fit.spec.js — the CLAUDE.md REGRESSION CHECKLIST as two browser contexts against a REAL local backend
// (dec15, after a day of WB / room / results merges). For WORD BOMB, CATEGORY BLITZ and WORD RACE, at 1366x768 + 390x844
// and at 1093x614 + 1920x1080: A creates a room, B JOINS BY CODE (the mode dialog's JOIN WITH CODE), A starts, both are
// in the game (no freeze, no kick to the waiting screen), a word each, the turn passes (WB), a REJECT is shown, the game
// ends, REMATCH takes both into the next game. At every step on both pages: no overlapping text / controls, no text under
// 13px, no control cut by the window, no page error, no red console error, no React key warning.
//
// OPT-IN (needs a running LOCAL backend + a build pointed at it, so the normal suite skips it):
//   (backend)  cd chain-reaction-backend && PORT=3911 node server.js
//   (frontend) VITE_BACKEND_WS_URL=ws://localhost:3911 npx vite build      (build into dist/: vite preview serves dist/)
//              npx vite preview --port 4173
//   LIVE_BASE=http://localhost:4173 npx playwright test e2e/regression-live-fit.spec.js --workers=1
//   REG_SHOTS=<dir> saves every step's picture; REG_PAIR=1366x768+390x844 runs one size pair.
// The page REFUSES any WebSocket that isn't localhost, so a build that points at the live backend fails loudly.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openCreateRoom, modeButton } from './support/liveMenu.js';
import { layoutDefects } from './support/overlap.js';
import { smallAndClipped } from './support/fitScan.js';

const BASE = process.env.LIVE_BASE || '';
const SHOTS = process.env.REG_SHOTS || '';
test.skip(!BASE, 'live check: set LIVE_BASE to a build pointed at a running LOCAL backend (see header)');
if (BASE && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE)) throw new Error(`regression-live: LIVE_BASE must be local, got ${BASE}`);

const WORDS = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8')
  .split(/\s+/).map((w) => w.trim().toLowerCase()).filter((w) => /^[a-z]{4,9}$/.test(w));
const BLOCK = /posthog\.com|googlesyndication|googletagmanager|google-analytics|sentry\.io|vercel-insights|\/_vercel\/insights/;
const NOISE = /Failed to load resource|net::ERR_|posthog|adsbygoogle|sentry/i;
const KEY_WARN = /unique "key"|same key|Encountered two children/i;
const size = (s) => { const [width, height] = s.split('x').map(Number); return { width, height }; };
const PAIRS = (process.env.REG_PAIR ? [process.env.REG_PAIR] : ['1366x768+390x844', '1093x614+1920x1080']).map((p) => p.split('+').map(size));

async function freshPage(browser, tag, viewport) {
  const phone = viewport.width < 600;
  // storageState: a REAL visitor's empty save (the config seeds taw.season2.off for the mocked suite: season 1)
  const ctx = await browser.newContext({ baseURL: BASE, viewport, isMobile: phone, hasTouch: phone, storageState: { cookies: [], origins: [] } });
  await ctx.route(BLOCK, (route) => route.abort());
  await ctx.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('reg.seeded')) {
        sessionStorage.setItem('reg.seeded', '1');
        localStorage.setItem('taw.seenMenu', '1');
        localStorage.setItem('taw.seenMenuSpotlight', '1');
        localStorage.setItem('taw.seenGameSpotlight', '1');
        for (const k of ['taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
      }
    } catch { /* storage blocked */ }
    window.__TAW_NO_AUTONAME = true;
    // NEVER PRODUCTION: refuse any socket that isn't this machine (dec12 incident)
    const RealWS = window.WebSocket;
    window.WebSocket = new Proxy(RealWS, {
      construct(target, args) {
        if (!/^wss?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(String(args[0]))) throw new Error(`regression-live: refused non-local WebSocket ${args[0]}`);
        return Reflect.construct(target, args);
      },
    });
  });
  const page = await ctx.newPage();
  page.tag = `${tag}@${viewport.width}`;
  page.errors = [];
  page.frames = [];
  page.on('pageerror', (e) => page.errors.push(`pageerror: ${e}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' && !NOISE.test(t)) page.errors.push(`console: ${t}`);
    else if (KEY_WARN.test(t)) page.errors.push(`key warning: ${t}`);
  });
  page.on('websocket', (ws) => ws.on('framereceived', (f) => {
    const s = String(f.payload);
    const m = /"type":"([a-z_]+)"/.exec(s);
    if (m) page.frames.push({ type: m[1], s });
  }));
  return page;
}

/** One screen's check on one page: findings are SOFT (the run goes on and the report lists them all). */
async function audit(page, mode, step) {
  await page.waitForTimeout(350);
  const tag = `${mode} ${page.tag} ${step}`;
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${mode}-${page.tag}-${step}.png`) }).catch(() => {});
  const d = await layoutDefects(page).catch((e) => ({ overlaps: [`audit failed: ${e}`], spills: [], offscreen: [], hscroll: false }));
  const f = await smallAndClipped(page, 'body', 13).catch(() => ({ tiny: [], clipped: [] }));
  // a display word's own letters (wobble-letter × wobble-letter) touch by design: tight kerning, not a collision
  const LETTERS = /^span\.wobble-letter "[^"]*" × span\.wobble-letter /;
  const found = {
    overlaps: d.overlaps.filter((o) => !LETTERS.test(o)), offscreen: d.offscreen, hscroll: d.hscroll, tiny: f.tiny, clipped: f.clipped, errors: page.errors.splice(0),
  };
  const bad = Object.entries(found).filter(([, v]) => (Array.isArray(v) ? v.length : v));
  if (bad.length) console.log('FIND', tag, JSON.stringify(Object.fromEntries(bad)));
  for (const [k, v] of bad) expect.soft(v, `${tag}: ${k}`).toEqual(Array.isArray(v) ? [] : false);
}

// WORD RACE has its own lobby (WordRaceLobby.jsx): .wr-lobby / .wr-code / .wr-roster / START = .wr-btn-go
const LOBBY = (mode) => (mode === 'word-race'
  ? { room: '.wr-lobby', code: '.wr-code', chip: '.wr-roster li:not(.is-open)', start: '.wr-btn-go' }
  : { room: '.room-wrap', code: '.room-code', chip: '.room-player-chip', start: '.room-start-btn' });

async function intoRoom(page, name, mode) {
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

/** A creates, B joins BY CODE, A starts: both in the game. */
async function twoInGame(browser, mode, [va, vb]) {
  // B waits on the JOIN screen FIRST: an empty private lobby fills with bots and auto-starts within ~10 s, so a
  // cold second browser booting after the room exists can land as a late joiner instead of the 2nd seat.
  const b = await freshPage(browser, 'B', vb);
  await b.goto('/?portal=1');
  await modeButton(b, mode).click();
  await b.locator('.mode-dialog-btn-join:visible').first().click();
  await b.locator('.browser-wrap').waitFor();
  await b.locator('#browser-name-input').fill('REGGUEST');
  const a = await freshPage(browser, 'A', va);
  await a.goto('/?portal=1');
  await openCreateRoom(a, mode);
  await intoRoom(a, 'REGHOST', mode);
  const L = LOBBY(mode);
  const code = (await a.locator(L.code).getAttribute('aria-label')).replace('Room code ', '').trim();
  await b.locator('.browser-code-input').fill(code);
  await b.locator('.browser-code-input').press('Enter');
  await b.locator(L.room).waitFor({ timeout: 20000 });
  await expect(a.locator(L.chip).filter({ hasText: 'REGGUEST' })).toHaveCount(1, { timeout: 20000 });
  for (const p of [a, b]) await audit(p, mode, '1lobby');
  await a.locator(L.start).click();
  for (const p of [a, b]) await expect(p.locator(L.room), `${p.tag} left the waiting screen`).toHaveCount(0, { timeout: 30000 });
  return { a, b, code };
}

const sawFrame = (p, from, type, re) => p.frames.slice(from).some((f) => f.type === type && (!re || re.test(f.s)));
const owner = async (pages) => {
  for (const p of pages) if (await p.locator('.game-input:enabled').first().isVisible().catch(() => false)) return p;
  return null;
};

async function wbWord(me, other, used) {
  for (let i = 0; i < 6; i += 1) {
    const combo = ((await me.locator('.wbl-combo').first().textContent().catch(() => '')) || '').trim().toLowerCase();
    const word = WORDS.find((w) => w.includes(combo) && !used.has(w));
    if (!combo || !word) throw new Error(`no word for combo "${combo}"`);
    used.add(word);
    await me.locator('.game-input').first().fill(word);
    await me.locator('.game-input').first().press('Enter');
    if (await other.locator('.game-input:enabled').first().waitFor({ timeout: 6000 }).then(() => true, () => false)) return word;
  }
  throw new Error('no word was accepted in 6 tries');
}

async function gameOverAndRematch(a, b, mode, overSel, timeout) {
  for (const p of [a, b]) await p.locator(overSel).first().waitFor({ timeout });
  await a.waitForTimeout(2500); // the results parade lands
  for (const p of [a, b]) await audit(p, mode, '6over');
  const again = a.locator('.game-over-rematch:visible, [data-parade-again]:visible').or(a.getByRole('button', { name: /^(REMATCH|PLAY AGAIN|RACE AGAIN)/ })).first();
  await again.click();
  const againB = b.locator('.game-over-rematch:visible, [data-parade-again]:visible').or(b.getByRole('button', { name: /^(REMATCH|PLAY AGAIN|RACE AGAIN)/ })).first();
  if (await againB.isVisible().catch(() => false)) await againB.click().catch(() => {});
  for (const p of [a, b]) await expect(p.locator(overSel), `${p.tag}: REMATCH leaves the results`).toHaveCount(0, { timeout: 30000 });
  await a.waitForTimeout(1500);
  for (const p of [a, b]) await audit(p, mode, '7rematch');
}

for (const pair of PAIRS) {
  const name = pair.map((v) => `${v.width}x${v.height}`).join(' + ');

  test(`WORD BOMB @ ${name}: create, join by code, start, a turn each, a reject, game over, rematch`, async ({ browser }) => {
    test.setTimeout(420000);
    const { a, b } = await twoInGame(browser, 'word-bomb', pair);
    await expect.poll(() => owner([a, b]), { timeout: 30000 }).not.toBeNull();
    for (const p of [a, b]) await audit(p, 'wb', '2turn');
    let me = await owner([a, b]);
    let other = me === a ? b : a;
    // the REJECT: too short, the client's own same-frame toast
    await me.locator('.game-input').first().fill('zq');
    await me.locator('.game-input').first().press('Enter');
    await expect(me.locator('.game-toast').first(), `${me.tag}: the reject toast`).toBeVisible({ timeout: 3000 });
    await audit(me, 'wb', '3reject');
    const used = new Set();
    await wbWord(me, other, used);
    await audit(other, 'wb', '4passed');
    [me, other] = [other, me];
    await wbWord(me, other, used);
    await audit(other, 'wb', '5passed');
    // nobody types again: the bomb takes the lives down to a winner
    await gameOverAndRematch(a, b, 'wb', '.game-over-overlay', 300000);
  });

  test(`CATEGORY BLITZ @ ${name}: create, join by code, start, an answer each, a reject, game over, rematch`, async ({ browser }) => {
    test.setTimeout(600000);
    const { a, b } = await twoInGame(browser, 'category-blitz', pair);
    for (const p of [a, b]) await p.locator('.game-input').first().waitFor({ timeout: 30000 });
    for (const p of [a, b]) await audit(p, 'blitz', '2round');
    for (const [p, ans] of [[a, 'pizza'], [b, 'banana']]) {
      const from = p.frames.length;
      await p.locator('.game-input').first().fill(ans);
      await p.locator('.game-input').first().press('Enter');
      await expect.poll(() => sawFrame(p, from, 'answer_result'), { timeout: 10000 }).toBe(true);
    }
    for (const p of [a, b]) await audit(p, 'blitz', '4answered');
    const from = a.frames.length;
    await a.locator('.game-input').first().fill('zqxjvkw');
    await a.locator('.game-input').first().press('Enter');
    await expect.poll(() => sawFrame(a, from, 'answer_result', /"accepted":false|"valid":false|"ok":false/), { timeout: 10000 }).toBe(true);
    await audit(a, 'blitz', '3reject');
    await gameOverAndRematch(a, b, 'blitz', '.game-over-overlay', 540000);
  });

  test(`WORD RACE @ ${name}: create, join by code, start, a word each, a reject, the finish, rematch`, async ({ browser }) => {
    test.setTimeout(420000);
    const { a, b } = await twoInGame(browser, 'word-race', pair);
    for (const p of [a, b]) await p.locator('.wr-input').waitFor({ timeout: 30000 });
    const target = async (p) => {
      const t = ((await p.locator('.wr-sr').first().textContent({ timeout: 15000 }).catch(() => '')) || '').trim();
      const m = /^Type the word (\S+)$/.exec(t);
      if (m) return m[1].toLowerCase();
      const f = /containing (\S+)$/.exec(t);
      return f ? WORDS.find((w) => w.includes(f[1].toLowerCase())) : null;
    };
    await expect.poll(() => target(a), { timeout: 20000 }).toBeTruthy();
    for (const p of [a, b]) await audit(p, 'race', '2go');
    // the REJECT: a word that is not the one asked for
    const fromR = a.frames.length;
    await a.locator('.wr-input').fill('zqxjvkw');
    await a.locator('.wr-input').press('Enter');
    await expect.poll(() => sawFrame(a, fromR, 'race_word_result', /"accepted":false/) || a.locator('.wr-shake-0, .wr-shake-1').count().then((n) => n > 0), { timeout: 8000 }).toBeTruthy();
    await audit(a, 'race', '3reject');
    await a.locator('.wr-input').fill('');
    // a word each, then A races to the finish
    for (const p of [b, a]) {
      const w = await target(p);
      const from = p.frames.length;
      await p.locator('.wr-input').fill(w);
      await p.locator('.wr-input').press('Enter');
      await expect.poll(() => sawFrame(p, from, 'race_word_result', /"accepted":true/), { timeout: 8000 }).toBe(true);
    }
    for (const p of [a, b]) await audit(p, 'race', '4typed');
    let finished = false;
    for (let i = 0; i < 60; i += 1) {
      if (await a.locator('.wr-over-why, .wr-hero-done').first().isVisible().catch(() => false)) break;
      if (await a.locator('.wr-input').isDisabled().catch(() => true)) break; // finished: waiting on the field
      const w = await target(a);
      if (!w) break;
      if (!(await a.locator('.wr-input').fill(w, { timeout: 3000 }).then(() => true, () => false))) break;
      await a.locator('.wr-input').press('Enter', { timeout: 3000 }).catch(() => {});
      await a.waitForTimeout(250);
    }
    if (await a.locator('.wr-hero-done').isVisible().catch(() => false)) { finished = true; await audit(a, 'race', '5finished'); }
    else finished = await a.locator('.wr-over-why').isVisible().catch(() => false); // the field finished too: straight to the results
    expect.soft(finished, 'A reached the finish').toBe(true);
    await gameOverAndRematch(a, b, 'race', '.wr-over-why', 240000);
  });
}
