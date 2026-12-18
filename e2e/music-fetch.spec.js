// e2e/music-fetch.spec.js — dec13: the menu music (firecracker.mp3, 1.6 MB) no longer shares the line with a game's first
// round. The first gesture unlocks playback with a generated silent clip; the track attaches when lib/musicGate.js opens
// (no mode preload in flight + an idle slot), and never while the player has the music muted.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, menuMark, revealMode } from './support/menu.js';

const seed = (page, extra = {}) => page.addInitScript((x) => {
  for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
  localStorage.setItem('wa_has_played', '1');
  localStorage.setItem('taw.chain.runs', '9');
  for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v);
  const Orig = window.Audio;
  window.__waAudios = [];
  const Patched = function (...a) { const el = new Orig(...a); window.__waAudios.push(el); return el; };
  Patched.prototype = Orig.prototype;
  window.Audio = Patched;
}, extra);

test('a mode card as the FIRST gesture: its word list finishes before the music starts downloading', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await installBackendMock(page);
  await seed(page);
  // a slow word list, as on a slow link
  await page.route(/\/wordsData-[^/]+\.js$/, async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
  let mp3At = 0;
  let wordsDone = 0;
  page.on('request', (r) => { if (/\/firecracker\.mp3/.test(r.url()) && !mp3At) mp3At = Date.now(); });
  page.on('requestfinished', (r) => { if (/\/wordsData-[^/]+\.js$/.test(r.url()) && !wordsDone) wordsDone = Date.now(); });
  await page.goto('/?portal=1');
  await menuReady(page);
  await (await revealMode(page, 'chain')).first().click(); // the first pointerdown of the visit
  await expect(page.getByRole('button', { name: 'PLAY', exact: true })).toBeVisible();
  await expect.poll(() => wordsDone, { timeout: 15000 }).toBeGreaterThan(0);
  await expect.poll(() => mp3At, { timeout: 15000, message: 'the music still loads' }).toBeGreaterThan(0);
  expect(mp3At, 'the music waited for the mode\'s first-round loads').toBeGreaterThanOrEqual(wordsDone);
});

test('the music still plays the real track after a plain first gesture', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await installBackendMock(page);
  await seed(page);
  await page.goto('/?portal=1');
  await menuReady(page);
  await menuMark(page).click();
  await page.waitForFunction(() => {
    const el = (window.__waAudios || [])[0];
    return !!(el && /\/firecracker\.mp3$/.test(el.currentSrc) && !el.paused && el.currentTime > 0.2 && el.loop);
  }, null, { timeout: 15000 });
});

test('a player with the music muted never downloads the track', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await installBackendMock(page);
  await seed(page, { 'taw.musicMuted': '1' });
  const hits = [];
  page.on('request', (r) => { if (/\.mp3(\?|$)/.test(r.url())) hits.push(r.url()); });
  await page.goto('/?portal=1');
  await menuReady(page);
  await menuMark(page).click();
  await page.waitForTimeout(3000);
  expect(hits).toEqual([]);
});
