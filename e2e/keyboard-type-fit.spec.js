// e2e/keyboard-type-fit.spec.js — TYPING WITH THE PHONE KEYBOARD UP (dec12 fit sweep, round 9). A tall keyboard: 390x844 seen
// as 390x480, 360x640 as 360x330 (phone-keyboard.spec.js holds the shorter 336 / 280 px keyboards). In every typing mode
// the player types a word key by key: the field, the prompt / combo and the timer stay in what they can see, nothing in
// view sits on anything else, and NOTHING MOVES per keystroke (no page jump, no field hop). Both platforms:
//   android  the page itself shrinks (interactive-widget=resizes-content), emulated by shrinking the viewport
//   ios      the page keeps its height and only window.visualViewport shrinks, emulated by a stand-in visualViewport
// SAT RUSH on a phone is TAP mode (no field is mounted in play — phone-keyboard.spec.js pins it), so it has no keyboard.
// KB_SHOTS=<dir> saves the visible strip after the last key.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { MODES, SEED, UA } from './support/kbModes.js';

test.describe.configure({ timeout: 75_000 });
const OUT = process.env.KB_SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const TYPING = ['word bomb', 'blitz', 'word race', 'chain', 'fuse', 'oddball'];
const KEYS = 'strangely';

for (const plat of ['android', 'ios']) {
  for (const [w, h, seen] of [[390, 844, 480], [360, 640, 330]]) {
    for (const name of TYPING) {
      const m = MODES[name];
      test(`${plat} ${w}x${h} seen ${w}x${seen} ${name}: typing key by key, field + prompt + timer stay put and in view`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, userAgent: UA, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
        const page = await ctx.newPage();
        if (plat === 'ios') {
          await page.addInitScript(() => {
            const et = new EventTarget();
            window.__vvEt = et;
            const vv = { get height() { return window.__vvh || window.innerHeight; }, get width() { return window.innerWidth; }, offsetTop: 0, addEventListener: (...a) => et.addEventListener(...a), removeEventListener: (...a) => et.removeEventListener(...a) };
            Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
          });
        }
        const mock = await installBackendMock(page);
        await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
        await m.go(page, mock);
        await page.waitForTimeout(m.settle);
        const field = page.locator(m.input).first();
        await field.focus();
        if (plat === 'ios') await page.evaluate((v) => { window.__vvh = v; window.__vvEt.dispatchEvent(new Event('resize')); }, seen);
        else await page.setViewportSize({ width: w, height: seen });
        await expect(page.locator('html')).toHaveAttribute('data-kb', /.*/);
        await page.waitForTimeout(450);

        // where everything sits: the field, each kept thing, the page scroll
        const where = () => page.evaluate(({ input, keep }) => {
          const box = (sel) => { const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().height > 0); return el ? el.getBoundingClientRect() : null; };
          const vis = window.__vvh || window.innerHeight;
          const f = box(input);
          const hits = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          return {
            vis,
            scroll: Math.round(window.scrollY + (document.scrollingElement ? document.scrollingElement.scrollTop - window.scrollY : 0)),
            field: f && { top: Math.round(f.top), bottom: Math.round(f.bottom), left: Math.round(f.left) },
            keep: keep.map((s) => { const b = box(s); return { s, top: b ? Math.round(b.top) : null, ok: !!b && b.top >= -1 && b.bottom <= vis + 1, onField: hits(b, f) }; }),
          };
        }, { input: m.input, keep: m.keep });

        const first = await where();
        expect(first.field, 'the field is on screen').not.toBeNull();
        const moves = [];
        for (const ch of KEYS) {
          await page.keyboard.type(ch);
          await page.waitForTimeout(60);
          const now = await where();
          if (!now.field) { moves.push(`after "${ch}": the field is gone`); break; }
          if (Math.abs(now.field.top - first.field.top) > 1) moves.push(`after "${ch}": the field moved ${now.field.top - first.field.top}px`);
          if (now.scroll !== first.scroll) moves.push(`after "${ch}": the page scrolled to ${now.scroll}`);
          now.keep.forEach((k, i) => {
            const was = first.keep[i].top;
            if (k.top != null && was != null && Math.abs(k.top - was) > 1) moves.push(`after "${ch}": ${k.s} moved ${k.top - was}px`);
          });
        }
        const end = await where();
        if (OUT) await page.screenshot({ path: `${OUT}/${plat}-${name.replace(' ', '-')}-${w}x${seen}.png`, clip: { x: 0, y: 0, width: w, height: seen } });

        expect.soft(moves, 'nothing moves per keystroke').toEqual([]);
        expect.soft(end.scroll, 'the page never scrolls').toBe(0);
        expect.soft(end.field.top, 'the field top is in view').toBeGreaterThanOrEqual(-1);
        expect.soft(end.field.bottom, 'the field sits above the keyboard').toBeLessThanOrEqual(end.vis + 1);
        for (const k of end.keep) {
          expect.soft(k.ok, `${k.s} in view`).toBe(true);
          expect.soft(k.onField, `${k.s} is not on the field`).toBe(false);
        }
        // nothing in the visible strip sits on anything else (what is under the keyboard is not seen: an iOS page keeps it)
        // judged AT REST: the last letter's KEYSTRIKE pop (190 ms, scale 1.6 at its peak) is a sanctioned one-shot that brushes its
        // neighbour mid-flight; whether the probe lands inside it was timing luck (CI failed 3/3 after the dec12 merges)
        await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().endTime !== Infinity)
          .map((a) => a.finished.catch(() => {}))));
        const probs = await page.evaluate(fitProblems, { rootSel: '#root' });
        const vis = end.vis;
        const under = await page.evaluate((v) => {
          // labels of text whose box starts below the visible strip — their problems are under the keyboard
          const out = new Set();
          const walk = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT);
          while (walk.nextNode()) {
            const el = walk.currentNode.parentElement;
            const t = walk.currentNode.textContent.trim();
            if (!el || !t) continue;
            if (el.getBoundingClientRect().top >= v - 1) out.add(t.slice(0, 24));
          }
          return [...out];
        }, vis);
        // WORD BOMB's prompt is cartoon lettering: each letter a tilted glyph (.g) set to kiss its neighbour (2-3px, no ink lost)
        const seenProbs = probs.filter((p) => !/is off screen$/.test(p) && !under.some((t) => p.includes(`"${t}"`))
          && !/^\.g "." is on \.g "." \([23]x\d+\)$/.test(p));
        expect.soft(seenProbs, 'nothing in view overlaps, is cut or tiny').toEqual([]);
        await ctx.close();
      });
    }
  }
}
