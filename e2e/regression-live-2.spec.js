// e2e/regression-live-2.spec.js — the dec15 regression pass, part 2: the modes regression-live.spec.js does not cover,
// against a REAL local backend. FRENCH RUSH CLASS ROOM (a teacher + two students from the ?class= link play a team race
// to its winner) and SPECTATE (a public Word Bomb game is listed as SPECTATE, a second browser watches it read-only,
// LEAVE goes back to the menu). ODDBALL rooms have their own live spec (oddball-room-live.spec.js, sizes OB_A / OB_B).
// At 1366x768 + 390x844 and at 1093x614 + 1920x1080, on every screen of every browser: no overlapping text / controls,
// no text under 13px, no control cut by the window, no sideways scroll, no page error, no red console error.
//
// OPT-IN (needs a running LOCAL backend + a build pointed at it, so the normal suite skips it):
//   (backend)  cd chain-reaction-backend && PORT=3911 node server.js
//   (frontend) VITE_BACKEND_WS_URL=ws://localhost:3911 npx vite build && npx vite preview --port 4173
//   LIVE_BASE=http://localhost:4173 npx playwright test e2e/regression-live-2.spec.js --workers=1
//   REG_SHOTS=<dir> saves every step's picture; REG_PAIR=1366x768+390x844 runs one size pair.
// The page REFUSES any WebSocket that isn't localhost, so a build that points at the live backend fails loudly.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openCreateRoom, openJoinList } from './support/liveMenu.js';
import { layoutDefects } from './support/overlap.js';
import { smallAndClipped } from './support/fitScan.js';
import { RUSH_LANGS, re } from './support/rushMenu.js';

const BASE = process.env.LIVE_BASE || '';
const SHOTS = process.env.REG_SHOTS || '';
test.skip(!BASE, 'live check: set LIVE_BASE to a build pointed at a running LOCAL backend (see header)');
if (BASE && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE)) throw new Error(`regression-live-2: LIVE_BASE must be local, got ${BASE}`);

const BLOCK = /posthog\.com|googlesyndication|googletagmanager|google-analytics|sentry\.io|vercel-insights|\/_vercel\/insights/;
const NOISE = /Failed to load resource|net::ERR_|posthog|adsbygoogle|sentry/i;
const KEY_WARN = /unique "key"|same key|Encountered two children/i;
const size = (s) => { const [width, height] = s.split('x').map(Number); return { width, height }; };
const PAIRS = (process.env.REG_PAIR ? [process.env.REG_PAIR] : ['1366x768+390x844', '1093x614+1920x1080']).map((p) => p.split('+').map(size));
const FR = RUSH_LANGS.fr;
const FR_WORDS = JSON.parse(readFileSync(new URL('../src/data/frenchRush/words.json', import.meta.url), 'utf8'));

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
        if (!/^wss?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(String(args[0]))) throw new Error(`regression-live-2: refused non-local WebSocket ${args[0]}`);
        return Reflect.construct(target, args);
      },
    });
  });
  const page = await ctx.newPage();
  page.tag = `${tag}@${viewport.width}`;
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(`pageerror: ${e}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' && !NOISE.test(t)) page.errors.push(`console: ${t}`);
    else if (KEY_WARN.test(t)) page.errors.push(`key warning: ${t}`);
  });
  return page;
}

/** One screen's check on one page: findings are SOFT (the run goes on and the report lists them all). */
async function audit(page, mode, step) {
  await page.waitForTimeout(400);
  const tag = `${mode} ${page.tag} ${step}`;
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${mode}-${page.tag}-${step}.png`) }).catch(() => {});
  const d = await layoutDefects(page).catch((e) => ({ overlaps: [`audit failed: ${e}`], spills: [], offscreen: [], hscroll: false }));
  const f = await smallAndClipped(page, 'body', 13).catch(() => ({ tiny: [], clipped: [] }));
  // a display word's own letters (wobble-letter × wobble-letter) touch by design: tight kerning, not a collision
  const LETTERS = /^span\.wobble-letter "[^"]*" × span\.wobble-letter /;
  // the LANGUAGE RUSH HUD strip is skewed −6°: neighbouring cells' boxes cross by tan 6° × the strip height (5px at 44, 8px at 74), by design
  const SKEW = /^\S*sr-hud-\S* .* × \S*sr-hud-\S* .*\((\d+)x(\d+)\)$/;
  const skewed = (o) => { const m = SKEW.exec(o); return !!m && Number(m[1]) <= Math.ceil(Number(m[2]) * 0.106) + 1; };
  const found = {
    overlaps: d.overlaps.filter((o) => !LETTERS.test(o) && !skewed(o)), offscreen: d.offscreen, hscroll: d.hscroll, tiny: f.tiny, clipped: f.clipped, errors: page.errors.splice(0),
  };
  const bad = Object.entries(found).filter(([, v]) => (Array.isArray(v) ? v.length : v));
  if (bad.length) console.log('FIND', tag, JSON.stringify(Object.fromEntries(bad)));
  for (const [k, v] of bad) expect.soft(v, `${tag}: ${k}`).toEqual(Array.isArray(v) ? [] : false);
}

/** A student answers the word on screen: the right word, or a wrong choice that is still standing. */
async function answer(page, right) {
  const gloss = page.locator('.sr-field--gloss.in .sr-gloss');
  await expect(gloss).toBeVisible({ timeout: 20000 });
  const text = (await gloss.innerText()).trim();
  const words = FR_WORDS.filter((r) => r.gloss === text).map((r) => r.word);
  expect(words.length, `a word meaning "${text}"`).toBeGreaterThan(0);
  await page.evaluate(({ words, right }) => {
    const btns = [...document.querySelectorAll('.sr-suspect-btn:not(:disabled)')];
    const name = (b) => (b.getAttribute('aria-label') || '').replace(/^\d+: /, '');
    const b = right ? btns.find((x) => words.includes(name(x))) : btns.find((x) => !words.includes(name(x)));
    b.click();
  }, { words, right });
  await expect(page.locator('.sr-reencode')).toBeVisible();
}

for (const pair of PAIRS) {
  const name = pair.map((v) => `${v.width}x${v.height}`).join(' + ');

  test(`FRENCH RUSH CLASS ROOM @ ${name}: a teacher + two students from the link race to a winner`, async ({ browser }) => {
    test.setTimeout(360000);
    const teacher = await freshPage(browser, 'T', pair[0]);
    await teacher.goto('/french-rush');
    await teacher.getByRole('button', { name: re(FR.menu.create) }).click();
    await teacher.getByRole('radio', { name: /^PICK IT$/ }).click();
    await teacher.getByRole('radio', { name: /^10$/ }).click();
    await audit(teacher, 'class', '0setup');
    await teacher.locator('.sr-btn.fr-go').click();
    const code = (await teacher.locator('.fr-class-code').innerText()).trim();
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    const students = [];
    for (const [who, vp] of [['Ana', pair[1]], ['Ben', { width: 390, height: 844 }]]) {
      const p = await freshPage(browser, who, vp);
      await p.goto(`/french-rush?class=${code}&tap=1`);
      await p.locator('#fr-class-join input').nth(1).waitFor({ timeout: 20000 }); // past the REJOINS intro
      await audit(p, 'class', '1join');
      await p.locator('#fr-class-join input').nth(1).fill(who);
      await p.locator('button[form="fr-class-join"]').click();
      await expect(p.locator('.fr-race-yours, .fr-class-wait').first()).toBeVisible({ timeout: 20000 });
      students.push(p);
    }
    await expect(teacher.locator('.fr-lane, .fr-class-student').first()).toBeVisible({ timeout: 20000 });
    await audit(teacher, 'class', '2lobby');
    for (const p of students) await audit(p, 'class', '2lobby');
    await teacher.getByRole('button', { name: /^Start/ }).click();
    for (let i = 0; i < 10; i += 1) {
      await answer(students[0], true);
      await answer(students[1], i !== 1 && i !== 2);
      const next = teacher.getByRole('button', { name: /^(Next word|Finish)/ });
      await expect(next).toBeVisible({ timeout: 20000 });
      if (i === 3) {
        await teacher.waitForTimeout(1200);
        for (const p of [teacher, ...students]) await audit(p, 'class', '3run');
      }
      await next.click();
    }
    await expect(teacher.locator('.fr-race-win')).toBeVisible({ timeout: 20000 });
    await teacher.waitForTimeout(1700);
    for (const p of [teacher, ...students]) {
      await expect(p.locator('.fr-race-win')).toBeVisible({ timeout: 20000 });
      await audit(p, 'class', '4winner');
    }
  });

  test(`SPECTATE @ ${name}: a live public Word Bomb game is listed, watched read-only, and left`, async ({ browser }) => {
    test.setTimeout(300000);
    // the viewer waits on the JOIN list first (a cold second browser must not miss the moment)
    const viewer = await freshPage(browser, 'V', pair[1]);
    await viewer.goto('/?portal=1');
    const host = await freshPage(browser, 'H', pair[0]);
    await host.goto('/?portal=1');
    await openCreateRoom(host, 'word-bomb');
    const field = host.getByRole('textbox', { name: 'YOUR NAME' });
    await Promise.race([field.waitFor({ timeout: 45000 }), host.locator('.room-wrap').waitFor({ timeout: 45000 })]);
    if (await field.isVisible()) {
      await field.fill('REGHOST');
      await host.getByRole('button', { name: /PUBLIC/ }).click();
      await host.getByRole('button', { name: 'CONTINUE' }).click();
    }
    await host.locator('.room-wrap').waitFor({ timeout: 45000 });
    await host.getByRole('button', { name: /ADD BOT OPPONENT/ }).click();
    await host.getByRole('button', { name: /^EASY/ }).click();
    await expect.poll(() => host.locator('.room-player-chip').count(), { timeout: 20000 }).toBeGreaterThanOrEqual(2);
    const code = (await host.locator('.room-code').getAttribute('aria-label')).replace('Room code ', '').trim();
    await audit(host, 'watch', '0lobby');
    const start = host.locator('.room-start-btn');
    if (await start.isEnabled().catch(() => false)) await start.click().catch(() => {});
    await expect(host.locator('.room-wrap')).toHaveCount(0, { timeout: 45000 });

    await openJoinList(viewer, 'word-bomb');
    const live = viewer.locator(`[data-testid="browser-room-row"][data-code="${code}"]`);
    await expect(live).toHaveAttribute('data-status', 'playing', { timeout: 30000 });
    await expect(live.locator('.browser-row-status')).toHaveText('SPECTATE');
    await audit(viewer, 'watch', '1list');
    await live.click();
    await expect(viewer.getByTestId('watch-bar')).toBeInViewport({ timeout: 20000 });
    await expect(viewer.locator('.game-input')).toHaveCount(0);
    await viewer.waitForTimeout(1500);
    await audit(viewer, 'watch', '2watching');
    await audit(host, 'watch', '2playing');
    // the board keeps moving for the watcher
    const snap = () => viewer.locator('.wb-top').innerText().catch(() => '');
    const first = await snap();
    await expect.poll(snap, { timeout: 60000, intervals: [1500] }).not.toBe(first);
    await audit(viewer, 'watch', '3moved');
    await viewer.locator('.game-leave-btn').first().click();
    await expect(viewer.locator('.game-leave-btn')).toHaveCount(0, { timeout: 15000 });
    await audit(viewer, 'watch', '4left');
    await expect(host.locator('.room-wrap')).toHaveCount(0);
  });
}
