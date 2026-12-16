// e2e/oddball-room-live.spec.js — ODDBALL in a room against a REAL backend, two browsers (a laptop and a phone). This IS
// the two-device check for the Tier-1 odd_* wire: one prompt on both screens, nobody's answer readable before the launch,
// the same answer is a BONK on both, a bounce, NEXT from both skips the wait, six prompts with no host click, the same
// standings everywhere, REMATCH, and leaving. No page errors, no console errors, nothing scrolls.
//
// OPT-IN (a running backend + a build pointed at it, so the normal suite skips it):
//   PORT=3911 node server.js                                                                (chain-reaction-backend)
//   VITE_BACKEND_WS_URL=ws://localhost:3911 npx vite build --outDir dist-live && npx vite preview --outDir dist-live --port 4498
//   LIVE_BASE=http://localhost:4498 npx playwright test e2e/oddball-room-live.spec.js
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listSlug } from '../src/oddball/slug.js';
import { oddballOverlaps } from './support/oddballOverlaps.js';
import { oddballFit } from './support/oddballFit.js';

const BASE = process.env.LIVE_BASE || '';
const SHOTS = process.env.OB_SHOTS || '';
const REDUCE = !!process.env.OB_REDUCE; // OB_REDUCE=1: both browsers ask for reduced motion, and nothing in the game may animate
const size = (name, w, h) => { const [a, b] = (process.env[name] || `${w}x${h}`).split('x').map(Number); return { width: a, height: b }; };
test.skip(!BASE, 'live check: set LIVE_BASE to a build pointed at a running backend (see header)');
/** A prompt's ranked answers, best known first. */
const ranked = (name) => { const l = JSON.parse(readFileSync(new URL(`../src/oddball/lists/${listSlug(name)}.json`, import.meta.url), 'utf8')); return l.d.slice(0, l.n); };
const NOISE = /Failed to load resource|net::ERR_|posthog|adsbygoogle|sentry|supabase|lb\.e2e|www\.google\.com/i; // the ad frame logs its own CSP line

const errors = [];
const clear = async (pages, step) => {
  await pages[0].waitForTimeout(400);
  for (const p of pages) {
    expect(await p.evaluate(oddballOverlaps), `${tag(p)} ${step}`).toEqual([]);
    expect.soft(await p.evaluate(oddballFit), `${tag(p)} ${step}: fit`).toEqual([]); // 13px+, 44px buttons, whole labels, no scroll
    if (REDUCE) expect.soft(await p.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running' && x.effect && x.effect.target && x.effect.target.closest && x.effect.target.closest('.ob-root')).length), `${tag(p)} ${step}: animating under reduce motion`).toBe(0);
  }
};
async function freshPage(browser, name, viewport, hero) {
  const phone = viewport.width < 700;
  const ctx = await browser.newContext({ baseURL: BASE, viewport, isMobile: phone, hasTouch: phone, reducedMotion: REDUCE ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(([n, h]) => {
    try {
      localStorage.setItem('taw.reveal', 'all');
      localStorage.setItem('taw.seenGameSpotlight', '1');
      localStorage.setItem('wa_playername', n);
      localStorage.setItem('taw.playerName', n);
      localStorage.setItem('taw.main', h);
      localStorage.setItem('taw.s2.heroes', JSON.stringify([h]));
    } catch { /* storage blocked */ }
    window.__TAW_NO_AUTONAME = true;
  }, [name, hero]);
  // LOCAL BACKEND ONLY (dec12 incident: a build with no backend URL opened rooms on the LIVE server): any WebSocket to a host
  // that is not this machine throws, so a wrong build fails loudly instead of playing on production
  await ctx.addInitScript(() => {
    const Real = window.WebSocket;
    window.WebSocket = function (url, ...rest) {
      if (!/^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(String(url) + '/')) throw new Error(`refused a non-local WebSocket: ${url}`);
      return new Real(url, ...rest);
    };
    window.WebSocket.prototype = Real.prototype;
    Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  return page;
}
const tag = (p) => `${p.viewportSize().width}`;
async function shot(page, name) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `room-${tag(page)}-${name}.png`) });
  expect.soft(await page.evaluate(oddballFit), `${tag(page)} ${name}: fit`).toEqual([]); // 13px+, 44px buttons, whole labels
}
const phase = (p, x, n) => p.locator(`[data-testid=oddball-room][data-phase=${x}]${n ? `[data-round="${n}"]` : ''}`).waitFor({ timeout: 30000 });
const say = async (p, word) => { await p.getByTestId('oddball-input').fill(word); await p.getByTestId('oddball-input').press('Enter'); };
const overflow = (p) => p.evaluate(() => [document.scrollingElement.scrollHeight - innerHeight, document.scrollingElement.scrollWidth - innerWidth].map((x) => Math.max(0, x)));

test('two browsers play one ODDBALL room to the end, rematch, and one leaves', async ({ browser }) => {
  test.setTimeout(240000);
  const a = await freshPage(browser, 'ANNA', size('OB_A', 1366, 768), 'riot');
  const b = await freshPage(browser, 'BO', size('OB_B', 390, 844), 'glitch');
  const both = [a, b];

  await a.goto('/longshot');
  await a.getByRole('button', { name: /^ROOM/ }).click();
  await shot(a, '0browse');
  await a.getByTestId('browser-create-mode').click();
  await a.getByTestId('oddball-lobby').waitFor();
  const code = (await a.getByTestId('oddball-code').textContent()).trim();
  expect(code).toMatch(/^[A-Z0-9]{5}$/);
  await a.waitForTimeout(700);
  await shot(a, '1alone');
  await b.goto(`/?join=${code}`);
  await b.getByTestId('oddball-lobby').waitFor({ timeout: 30000 });
  await expect(b.getByTestId('oddball-wait')).toHaveText('Waiting for ANNA to start');
  await b.getByRole('button', { name: 'Hi!' }).click();
  await expect(a.locator('.ob-heard')).toHaveText('BO: Hi!');
  await a.waitForTimeout(700);
  await shot(a, '2lobby');
  await shot(b, '2lobby');
  for (const p of both) expect(await overflow(p)).toEqual([0, 0]);
  await a.getByRole('button', { name: /^START/ }).click();
  await Promise.all(both.map((p) => phase(p, 'wait')));
  await shot(a, '3count');

  // PROMPT 1: one prompt, secret answers, the bounce
  await Promise.all(both.map((p) => phase(p, 'play', 1)));
  const promptOf = (p) => p.getByTestId('oddball-ask').getAttribute('data-prompt');
  let list = ranked(await promptOf(a));
  expect(await promptOf(b)).toBe(await promptOf(a));
  const rare = list[Math.floor(list.length * 0.9)];
  await say(a, 'zzqqxx');
  await expect(a.locator('.ob-msg')).toContainText("isn't on the list");
  await say(a, rare);
  await expect(a.locator('.ob-msg')).toContainText('is in. Waiting for BO');
  await expect(a.getByTestId('oddball-go')).toHaveCount(0); // in: nothing left to press
  expect((await b.locator('body').innerText()).toLowerCase()).not.toContain(rare.toLowerCase());
  await a.waitForTimeout(500);
  await shot(a, '4locked');
  await shot(b, '4ask');
  await say(b, list[0]);
  await Promise.all(both.map((p) => phase(p, 'fly', 1)));
  await expect(a.getByTestId('oddball-go')).toHaveText('SKIP');
  await a.getByTestId('oddball-input').fill(list[2]);
  await expect(a.getByTestId('oddball-go')).toHaveText('BOUNCE');
  await shot(a, '5fly');
  await a.getByTestId('oddball-go').click(); // before any more pictures: a flight is only a few seconds long
  await expect(a.locator('.ob-msg')).toContainText('bounces on landing');
  await shot(b, '5fly');
  await b.getByTestId('oddball-go').click(); // SKIP: only B's own view comes down
  await phase(b, 'reveal', 1);
  await expect(b.locator('.ob-msg')).toHaveText('The others are still in the air');
  await Promise.all(both.map((p) => expect(p.getByTestId('oddball-go')).toHaveText(/NEXT \d/, { timeout: 15000 })));
  await expect(a.getByTestId('oddball-reveal')).toContainText('bounced it further');
  await a.waitForTimeout(600);
  await shot(a, '6land');
  await shot(b, '6land');
  const boards = () => Promise.all(both.map((p) => p.getByTestId('oddball-standings').locator('u').allTextContents()));
  let [x, y] = await boards();
  expect(x).toEqual(y);
  await a.keyboard.press('Enter');
  await expect(a.locator('.ob-msg')).toHaveText('Waiting for BO');
  await b.getByTestId('oddball-go').click();

  // PROMPT 2: the same answer, BONK on both
  await Promise.all(both.map((p) => phase(p, 'play', 2)));
  list = ranked(await promptOf(a));
  const same = list[Math.floor(list.length * 0.5)];
  await say(a, same);
  await say(b, same);
  await Promise.all(both.map((p) => phase(p, 'fly', 2)));
  await a.waitForTimeout(2300);
  await shot(a, '7bonk');
  for (const [p, who] of [[a, 'BO'], [b, 'ANNA']]) {
    await p.locator('[data-testid=oddball-reveal][data-bonk="1"]').waitFor({ timeout: 15000 });
    await expect(p.getByTestId('oddball-reveal')).toContainText(`${who} said it too. Half distance!`);
  }
  await shot(b, '7bonk');

  // PROMPTS 3-6: nobody presses NEXT for 3 (it goes by itself); blanks are fine
  for (let n = 3; n <= 6; n += 1) {
    if (n > 3) for (const p of both) { await expect(p.getByTestId('oddball-go')).toHaveText(/NEXT \d/, { timeout: 15000 }); await p.waitForTimeout(550); await p.getByTestId('oddball-go').click(); }
    await Promise.all(both.map((p) => phase(p, 'play', n)));
    if (n === 4) {
      list = ranked(await promptOf(a));
      await say(a, list[Math.floor(list.length * 0.7)]);
    } else await a.getByTestId('oddball-go').click();
    await b.getByTestId('oddball-go').click();
  }
  await expect(a.getByTestId('oddball-go')).toHaveText(/RESULT \d/, { timeout: 15000 });
  await Promise.all(both.map((p) => p.getByTestId('oddball-room-over').waitFor({ timeout: 20000 })));
  const ends = await Promise.all(both.map((p) => p.locator('.ob-rows .ob-row > em').allTextContents()));
  expect(ends[0]).toEqual(ends[1]);
  await expect(a.locator('.ob-end-k').first()).toHaveText('You win!');
  await expect(b.locator('.ob-end-k').first()).toHaveText('You came 2nd');
  await a.waitForTimeout(500);
  await shot(a, '8end');
  await shot(b, '8end');
  await b.locator('.ob-row').first().click();
  await b.waitForTimeout(600); // the press squash settles
  await shot(b, '9open');
  for (const p of both) expect(await overflow(p)).toEqual([0, 0]);

  // REMATCH: the host's press takes both straight into the next game; then one leaves
  await a.getByRole('button', { name: 'REMATCH' }).click();
  await Promise.all(both.map((p) => phase(p, 'play', 1)));
  await b.getByRole('button', { name: 'Leave the room' }).click();
  await expect(b.getByText('The others keep playing.')).toBeVisible();
  await shot(b, '10leave');
  await b.getByRole('button', { name: 'LEAVE', exact: true }).click();
  await expect(a.locator('.ob-end-k').first()).toHaveText('Everybody else left', { timeout: 15000 });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('alone in the room: bots fill in, a third browser watches, GO PUBLIC lists it', async ({ browser }) => {
  test.setTimeout(120000);
  const a = await freshPage(browser, 'ANNA', size('OB_A', 1366, 768), 'riot');
  const w = await freshPage(browser, 'WATCHER', size('OB_B', 390, 844), 'hype');
  await a.goto('/longshot');
  await a.getByRole('button', { name: /^ROOM/ }).click();
  await a.getByTestId('browser-create-mode').click();
  await a.getByRole('button', { name: /^GO PUBLIC/ }).click();
  await expect(a.locator('.ob-heard')).toHaveText('Anybody can join this room');
  const code = (await a.getByTestId('oddball-code').textContent()).trim();
  await a.getByRole('button', { name: '+ BOT' }).click();
  await expect(a.locator('.ob-seats li')).toHaveCount(3);
  for (let i = 0; i < 5; i += 1) { await a.waitForTimeout(250); await a.getByRole('button', { name: '+ BOT' }).click(); }
  await expect(a.locator('.ob-seats li')).toHaveCount(8); // seven seated + the + BOT button
  await shot(a, 'b1lobby');
  await a.getByRole('button', { name: /^START/ }).click();
  await phase(a, 'play', 1);
  await w.goto('/longshot');
  await w.getByRole('button', { name: /^ROOM/ }).click();
  const row = w.locator(`[data-testid=browser-room-row][data-code="${code}"]`);
  await row.waitFor({ timeout: 20000 });
  await shot(w, 'b2browse');
  await row.click();
  await w.getByTestId('watch-bar').waitFor({ timeout: 20000 });
  await expect(w.getByTestId('oddball-input')).toHaveCount(0);
  await clear([a, w], 'ask');
  const list = ranked(await a.getByTestId('oddball-ask').getAttribute('data-prompt'));
  await say(a, list[Math.floor(list.length * 0.8)]);
  await Promise.all([a, w].map((p) => phase(p, 'fly', 1)));
  await a.waitForTimeout(1600);
  await clear([a, w], 'in the air');
  await shot(a, 'b3fly');
  await shot(w, 'b3watch');
  await Promise.all([a, w].map((p) => phase(p, 'reveal', 1)));
  await a.waitForTimeout(900);
  await clear([a, w], 'landed');
  await shot(a, 'b4land');
  await shot(w, 'b4watch');
  for (const p of [a, w]) expect(await overflow(p)).toEqual([0, 0]);
  expect(errors, errors.join('\n')).toEqual([]);
});
