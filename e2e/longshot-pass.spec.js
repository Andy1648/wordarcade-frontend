// e2e/longshot-pass.spec.js — LONGSHOT, every screen a player meets, at 1920x743 / 1366x625 / 1093x614 / 390x844 (dec13 pass):
// solo (title, typing, mid-flight, the landing card, the day's results, the endless run's end) and a room from mocked odd_*
// frames (lobby with 2 and 8 seats — 16-letter names, a bot —, the 3-2-1, typing, the flight, the landing card, the standings,
// and a watcher's flight + end). In every one: nothing scrolls, no text under 13px, every button 44px+ and on screen, none of
// LONGSHOT's boxes on another (oddballOverlaps), zero infinite animations, no page error. From 1280 wide the standings list
// beside the flight holds a whole 16-letter name (it cut them to ten at 190px). And the world's rAF loop reads no layout: during
// a flight of 8, zero getBoundingClientRect / offset* / client* / getComputedStyle calls run inside a frame callback.
// SHOTS=<dir> saves every screen (the contact sheet).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { oddballOverlaps } from './support/oddballOverlaps.js';
import { STATES, SEED } from './support/longshotStates.js';

const OUT = process.env.SHOTS || '';
test.describe.configure({ timeout: 120_000 });

for (const [w, h] of [[1920, 743], [1366, 625], [1093, 614], [390, 844]]) {
  for (const [name, go] of Object.entries(STATES)) {
    test(`LONGSHOT ${name} ${w}x${h}: fits, readable, kit buttons, nothing on anything, nothing looping`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const mock = await installBackendMock(page);
      await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
      await go(page, mock);
      if (OUT) await page.screenshot({ path: `${OUT}/${name}-${w}x${h}.png` });
      const r = await page.evaluate(() => {
        const d = document.scrollingElement;
        const shown = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0.05 && !e.closest('[aria-hidden=true]');
        const small = [...document.querySelectorAll('.ob-root *')]
          .filter((e) => shown(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
          .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 13)
          .map((e) => `${e.className}: ${e.textContent.trim().slice(0, 16)} ${getComputedStyle(e).fontSize}`);
        const buttons = [...document.querySelectorAll('.ob-root button')].filter(shown).map((b) => {
          const q = b.getBoundingClientRect();
          const why = [];
          if (q.height < 43.5) why.push(`${Math.round(q.height)}px tall`);
          if (q.left < -1 || q.top < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1) why.push('off screen');
          if (b.scrollWidth > b.clientWidth + 1) why.push('label cut');
          return why.length ? `${(b.getAttribute('aria-label') || b.textContent).trim().slice(0, 18)}: ${why.join(', ')}` : '';
        }).filter(Boolean);
        const cutNames = [...document.querySelectorAll('.ob-vs b')].filter(shown).filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent);
        const loops = document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity).map((a) => a.animationName || 'waapi');
        return { scroll: [d.scrollWidth - innerWidth, d.scrollHeight - innerHeight].map((x) => Math.max(0, x)), small, buttons, cutNames, loops };
      });
      expect(r.scroll, 'nothing scrolls').toEqual([0, 0]);
      expect(r.small, 'no text under 13px').toEqual([]);
      expect(r.buttons, 'every button whole, 44px+, on screen').toEqual([]);
      expect(await page.evaluate(oddballOverlaps), 'none of the boxes on another').toEqual([]);
      expect(r.loops, 'zero infinite animations').toEqual([]);
      if (w >= 1280) expect(r.cutNames, 'whole names in the standings list').toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}

test('LONGSHOT: the world reads no layout inside its rAF loop during a flight of 8', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 625 });
  const mock = await installBackendMock(page);
  await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
  await page.addInitScript(() => {
    let inFrame = 0;
    const tally = { frames: 0, reads: [] };
    window.__rafTally = tally;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { inFrame += 1; tally.frames += 1; try { cb(t); } finally { inFrame -= 1; } });
    const note = (what) => { if (inFrame && tally.on) tally.reads.push(`${what}\n${(new Error().stack || '').split('\n').slice(2, 5).join('\n')}`); };
    const wrapFn = (proto, k) => { const f = proto[k]; proto[k] = function (...a) { note(k); return f.apply(this, a); }; };
    wrapFn(Element.prototype, 'getBoundingClientRect');
    wrapFn(Element.prototype, 'getClientRects');
    const gcs = window.getComputedStyle;
    window.getComputedStyle = (...a) => { note('getComputedStyle'); return gcs(...a); };
    for (const [proto, keys] of [[HTMLElement.prototype, ['offsetWidth', 'offsetHeight', 'offsetLeft', 'offsetTop']], [Element.prototype, ['clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight']]]) {
      for (const k of keys) {
        const dsc = Object.getOwnPropertyDescriptor(proto, k);
        Object.defineProperty(proto, k, { ...dsc, get() { note(k); return dsc.get.call(this); } });
      }
    }
  });
  await STATES['room-play-8'](page, mock);
  await page.evaluate(() => { window.__rafTally.on = true; window.__rafTally.frames = 0; });
  // the launch: eight heroes fired at once, the camera following
  mock.pushToClient({ type: 'odd_locked', payload: { ids: [] } });
  const players = (await page.evaluate(() => [...document.querySelectorAll('.ob-vs li')].length));
  expect(players).toBe(8);
  mock.pushToClient({ type: 'odd_launch', payload: { serverNow: Date.now(), shots: ['e2e-player', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'].map((id, i) => ({ id, answer: 'nigeria', points: 20 + i * 9, pct: 30, gain: 200 + i * 90, ms: 2600, bonk: false })) } });
  await page.waitForTimeout(2500);
  const t = await page.evaluate(() => ({ frames: window.__rafTally.frames, reads: window.__rafTally.reads.slice(0, 5) }));
  expect(t.frames, 'the flight ran frames (else this guards nothing)').toBeGreaterThan(30);
  expect(t.reads, 'layout reads inside a frame callback').toEqual([]);
});
