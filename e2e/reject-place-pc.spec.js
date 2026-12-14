// e2e/reject-place-pc.spec.js — ONE PLACE FOR "NO" ON A PC (dec12 fit sweep, round 11; Word Bomb set it in wb-typing-fit).
// In every typing mode a refused answer's line sits JUST ABOVE the field, sized to its words (not a screen-wide bar), and never
// on the prompt / combo / category or the timer. BLITZ, CHAIN, FUSE, WORD RACE and LONGSHOT at 1920x743, 1366x625, 1920x1080 and
// 1366x768. Phones keep their own layouts (phone-keyboard / keyboard-type-fit hold those). SHOTS=<dir> saves the pictures.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { MODES, SEED } from './support/kbModes.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });

// per mode: the refused line, what it must never cover, and how to get refused
const CASES = {
  blitz: { line: '.game-toast.rejected', keep: ['.cb-category-display', '.game-timer-row'], refuse: async (page, mock) => {
    await page.locator('.game-input').fill('zzzq');
    await page.locator('.game-input').press('Enter');
    mock.pushToClient({ type: 'answer_result', payload: { accepted: false, answer: 'ZZZQ', reason: 'not_in_list' } });
  } },
  chain: { line: '.solo-reason', keep: ['.solo-hero'], refuse: async (page) => { await page.locator('.solo-input').fill('qzxvq'); await page.locator('.solo-input').press('Enter'); } },
  fuse: { line: '.solo-reason', keep: ['.solo-hero'], refuse: async (page) => { await page.locator('.solo-input').fill('qzxvq'); await page.locator('.solo-input').press('Enter'); } },
  'word race': { line: '.wr-toast.is-reject', keep: ['.wr-typeword', '.wr-clock'], refuse: async (page) => { await page.locator('.wr-input').pressSequentially('zzzz'); await page.locator('.wr-input').press('Enter'); } },
  oddball: { line: '.ob-msg.is-bad', keep: ['[data-testid="oddball-ask"]', '.ob-clock'], refuse: async (page) => { await page.locator('.ob-input').fill('qzxvq'); await page.locator('.ob-input').press('Enter'); } },
};

for (const [w, h] of [[1920, 743], [1366, 625], [1920, 1080], [1366, 768]]) {
  for (const [name, c] of Object.entries(CASES)) {
    const m = MODES[name];
    test(`${name} ${w}x${h}: the refused line sits just above the field, its own size, off the prompt and the timer`, async ({ page }) => {
      test.setTimeout(75_000);
      await page.setViewportSize({ width: w, height: h });
      const mock = await installBackendMock(page);
      await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
      await m.go(page, mock);
      await page.waitForTimeout(m.settle);
      await page.locator(m.input).first().focus();
      const line = page.locator(c.line).first();
      // under a loaded box the first Enter can land before the field takes words: refuse again until the line answers
      await expect(async () => {
        await c.refuse(page, mock);
        await expect(line).toHaveText(/\S/, { timeout: 1500 });
      }).toPass({ timeout: 15_000 });
      await page.waitForTimeout(250); // the shake / sill one-shot
      if (OUT) await page.screenshot({ path: `${OUT}/${name.replace(' ', '-')}-${w}x${h}.png` });
      const r = await page.evaluate(({ line: ls, input, keep }) => {
        const box = (e) => { const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; };
        const one = (s) => [...document.querySelectorAll(s)].find((e) => e.getBoundingClientRect().height > 0);
        const L = one(ls);
        const range = document.createRange();
        range.selectNodeContents(L);
        const ink = range.getBoundingClientRect();
        return { line: box(L), ink: { w: ink.width }, field: box(one(input)), keep: keep.map((s) => { const e = one(s); return { s, b: e && box(e) }; }) };
      }, { line: c.line, input: m.input, keep: c.keep });
      const hit = (a, b) => a && b && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2;
      const f = r.field;
      const L = r.line;
      expect.soft(L.b, `the line ends above the field (line bottom ${Math.round(L.b)}, field top ${Math.round(f.t)})`).toBeLessThanOrEqual(f.t + 1);
      expect.soft(f.t - L.b, 'the line is JUST above the field, not across the screen from it').toBeLessThanOrEqual(36);
      expect.soft(Math.abs((L.l + L.r) / 2 - (f.l + f.r) / 2), 'the line is centred over the field').toBeLessThanOrEqual(Math.max(40, (f.r - f.l) * 0.25));
      expect.soft(L.r - L.l, `the line is sized to its words (${Math.round(L.r - L.l)}px box, ${Math.round(r.ink.w)}px of text)`).toBeLessThanOrEqual(r.ink.w + 120);
      expect.soft(L.t >= 0 && L.b <= h && L.l >= 0 && L.r <= w, 'the line is on screen').toBe(true);
      for (const k of r.keep) {
        expect.soft(k.b, `${k.s} is on screen`).not.toBeNull();
        expect.soft(hit(L, k.b), `the line is not on ${k.s}`).toBe(false);
      }
    });
  }
}
