// e2e/first-key-audio.spec.js (dec16, perf/first-key-audio) — the FIRST KEY of a visit does no audio setup.
// A repeat visitor (no splash) lands on the menu, and their first gesture is often the first key: it used to build the
// music's AudioContext + <audio> element + analyser graph inside that keydown — 89–452 ms of handler at 6x CPU, between
// the key and its paint (39–161 ms in this build's own 8-run probe) — and the music start then wrote two custom properties on <html> (a whole-document restyle).
// Now the menu builds it all in an idle slot (the element with preload 'none', so the download still starts on the
// gesture) and the gesture only resumes + plays. This holds:
//  * nothing audio is BUILT by the first key: no AudioContext, no <audio>, no MediaElementSource;
//  * the music listener's own handler time on that key stays bounded at 6x CPU;
//  * the track is not fetched before the gesture (WHEN the music starts is unchanged), and the key still starts it;
//  * nothing writes --flash-color / --beat-intensity on <html> (every reader falls back to the same values).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuMark } from './support/menu.js';
import { MODES, SEED } from './support/kbModes.js';

// the music listener on the first key, at 6x CPU. Main measured 39–161 ms (median 66) over 8 runs, this branch 3–52 ms:
// what is left is not audio (load + play are <= 4 ms) but a GC / scheduler slice now and then, so the bound is loose —
// the build counts above are the exact guard.
const HANDLER_BUDGET_MS = 75;

function instrument() {
  window.__fk = { ctx: 0, audio: 0, source: 0, music: [] };
  const AC = window.AudioContext;
  if (AC) {
    const W = function (...a) { window.__fk.ctx += 1; return new AC(...a); };
    W.prototype = AC.prototype;
    window.AudioContext = W;
    const ms = AC.prototype.createMediaElementSource;
    AC.prototype.createMediaElementSource = function (...a) { window.__fk.source += 1; return ms.apply(this, a); };
  }
  const OA = window.Audio;
  window.__waAudios = [];
  const PA = function (...a) { window.__fk.audio += 1; const el = new OA(...a); window.__waAudios.push(el); return el; };
  PA.prototype = OA.prototype;
  window.Audio = PA;
  // time the App's one-shot music listener (the only keydown listener that names both touchstart and setVolume)
  const add = EventTarget.prototype.addEventListener;
  const rem = EventTarget.prototype.removeEventListener;
  const wrapped = new WeakMap();
  EventTarget.prototype.addEventListener = function (type, fn, opt) {
    if (type === 'keydown' && typeof fn === 'function' && /touchstart/.test(String(fn)) && /setVolume/.test(String(fn))) {
      let w = wrapped.get(fn);
      if (!w) {
        w = function (e) { const t = performance.now(); try { return fn.call(this, e); } finally { window.__fk.music.push(performance.now() - t); } };
        wrapped.set(fn, w);
      }
      return add.call(this, type, w, opt);
    }
    return add.call(this, type, fn, opt);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, opt) { return rem.call(this, type, (fn && wrapped.get(fn)) || fn, opt); };
  // any write of the two beat vars on <html>
  window.__fk.rootVars = 0;
  const sp = CSSStyleDeclaration.prototype.setProperty;
  CSSStyleDeclaration.prototype.setProperty = function (name, ...a) {
    if ((name === '--flash-color' || name === '--beat-intensity') && this === document.documentElement.style) window.__fk.rootVars += 1;
    return sp.call(this, name, ...a);
  };
}

test('the first key of a repeat visit builds no audio: the menu primed it at idle', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('wa_last_seen', String(Date.now())); // a repeat visitor: no splash
      localStorage.setItem('taw.seenMenuSpotlight', '1'); // no first-run tour on the key (it has its own cost)
      localStorage.setItem('taw.seenMenu', '1');
    } catch { /* storage blocked: the boot would show it */ }
  });
  await page.addInitScript(instrument);
  const mp3 = [];
  page.on('request', (r) => { if (/firecracker\.mp3/.test(r.url())) mp3.push(r.url()); });
  await installBackendMock(page);
  await page.goto('/');
  await expect(menuMark(page)).toBeVisible();
  await expect(page.locator('.splash-screen')).toHaveCount(0);

  // the idle prime: one shared context + the element + its graph, before any gesture — and no download yet
  await expect.poll(() => page.evaluate(() => window.__fk.source), { timeout: 15_000 }).toBe(1);
  await page.waitForTimeout(300);
  // (navigator.userActivation.hasBeenActive already reads true under Playwright before any input, so it is not checked)
  const primed = await page.evaluate(() => ({ ...window.__fk, music: undefined }));
  expect(primed.ctx, 'one AudioContext for the music + the sound effects').toBe(1);
  expect(primed.audio, 'the music element').toBe(1);
  expect(mp3, 'the track is not fetched before the gesture').toEqual([]);
  expect(await page.evaluate(() => window.__waAudios[0].paused)).toBe(true);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.keyboard.press('a');
  await page.waitForTimeout(400);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  const after = await page.evaluate(() => window.__fk);
  expect(after.ctx, 'the first key built an AudioContext').toBe(primed.ctx);
  expect(after.audio, 'the first key built an <audio>').toBe(primed.audio);
  expect(after.source, 'the first key built the analyser graph').toBe(primed.source);
  expect(after.music.length, 'the music listener ran on the first key').toBe(1);
  console.log(`[first-key-audio] music listener ${after.music[0].toFixed(1)} ms at 6x CPU`);
  expect(after.music[0], `the music listener took ${after.music[0].toFixed(1)} ms on the first key`).toBeLessThan(HANDLER_BUDGET_MS);
  expect(after.rootVars, '--flash-color / --beat-intensity written on <html>').toBe(0);

  // the key still starts the music: the download begins now, and the element plays
  await expect.poll(() => mp3.length, { timeout: 10_000 }).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => !window.__waAudios[0].paused), { timeout: 10_000 }).toBe(true);
});

// THE GAME SCREENS (dec16, the 1366 Chromebook profile at 4x): a visitor whose FIRST gesture is a key in a game — a room
// game reached with no click (a /word-bomb/play deep link, a game started for them) or a cold /sat-rush/play — used to
// build the AudioContext + <audio> + graph inside that keydown too (main: 9–17 ms of the music listener at 4x, up to
// 12.5 ms of it the AudioContext). The idle prime lives in App's music hook, so it runs under every screen.
const GAMES = [
  ['word bomb', async (page, mock) => { await MODES['word bomb'].go(page, mock); await page.locator('.game-input').focus(); }],
  ['blitz', async (page, mock) => { await MODES.blitz.go(page, mock); await page.locator('.game-input').focus(); }],
  ['sat rush', async (page) => { await page.goto('/sat-rush/play'); await page.locator('.sr-app').waitFor({ timeout: 20_000 }); }],
];
for (const [name, go] of GAMES) {
  test(`${name}: the first key in the game builds no audio either`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); localStorage.setItem('wa_last_seen', String(Date.now())); }, SEED);
    await page.addInitScript(instrument);
    const mock = await installBackendMock(page);
    await go(page, mock);
    await expect.poll(() => page.evaluate(() => window.__fk.source), { timeout: 15_000 }).toBe(1);
    const primed = await page.evaluate(() => ({ ...window.__fk, music: undefined }));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.keyboard.press('s');
    await page.waitForTimeout(400);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const after = await page.evaluate(() => window.__fk);
    expect(after.music.length, 'the music listener ran on the first key').toBe(1);
    expect(after.ctx, 'the first key built an AudioContext').toBe(primed.ctx);
    expect(after.audio, 'the first key built an <audio>').toBe(primed.audio);
    expect(after.source, 'the first key built the analyser graph').toBe(primed.source);
    console.log(`[first-key-audio] ${name}: music listener ${after.music[0].toFixed(1)} ms at 4x CPU`);
    await expect.poll(() => page.evaluate(() => !window.__waAudios[0].paused), { timeout: 10_000 }).toBe(true);
  });
}
