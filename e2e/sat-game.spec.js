// e2e/sat-game.spec.js — SAT GAME (dec26, ?satgame=1, src/satRush/satJuice.js + satJuiceFx.js bounty / bountyBreak). The two
// per-capture beats CHAIN / FUSE have and SAT lacked, both REAL numbers: the WINS combo as a BOUNTY ×N tag (red, bigger at
// ×1.5 / ×2 / ×2.5 / ×3) and the capture's +N XP. A miss tears a live BOUNTY off, and the combo it shows really broke
// (the run's misses now reset SAT's combo — it used to key on the current word's revenant count and never reset on a plain
// miss). Both are gone before the next card is live; off the flag none of it exists.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { revealMode, satSetupGo } from './support/menu.js';

const J = JSON.parse(readFileSync(new URL('../src/data/satRush/words.json', import.meta.url), 'utf8'));
const norm = (s) => s.replace(/[“”]/g, '').replace(/_+|–+/g, '|').replace(/\s+/g, ' ').trim();
const ANSWER = new Map((Array.isArray(J) ? J : J.words).map((r) => [norm(r.context), r.word]));
const ctxOf = (page) => page.locator('.sr-sentence').first().evaluate((el) => { const c = el.cloneNode(true); const b = c.querySelector('.sr-blank'); if (b) b.textContent = '___'; return c.textContent; }).catch(() => '');

async function boot(page, flag, vp) {
  await page.setViewportSize(vp);
  await installBackendMock(page);
  await page.goto(`/?satRush=1&portal=1&season2=1&satgame=${flag}`);
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: /LINEUP/ }).click();
  await satSetupGo(page);
  await page.locator('.sr-card').waitFor();
}
// wait for a NEW card (its sentence differs from `prev`), return its context
async function nextCard(page, prev) {
  await expect.poll(async () => { const c = await ctxOf(page); return !!c && c !== prev && ANSWER.has(norm(c)); }, { timeout: 15000 }).toBe(true);
  return ctxOf(page);
}
const capture = async (page, ctx) => page.keyboard.type(ANSWER.get(norm(ctx)), { delay: 30 });
const text = (page, sel) => page.locator(sel).textContent();
const op = (page, sel) => page.locator(sel).evaluate((el) => Number(getComputedStyle(el).opacity));

for (const vp of [{ width: 1366, height: 768 }, { width: 390, height: 844 }, { width: 360, height: 640 }]) {
  test(`${vp.width}x${vp.height}: BOUNTY ×N climbs with captures, +XP pops, a miss tears it off and really breaks the combo`, async ({ page }) => {
    test.setTimeout(90000);
    await boot(page, 1, vp);
    let c = await nextCard(page, '');
    await capture(page, c);
    await expect.poll(() => text(page, '.sj-bounty')).toBe('BOUNTY ×1.1');
    await expect.poll(() => text(page, '.sj-xp')).toMatch(/^\+\d+ XP$/);
    c = await nextCard(page, c);
    // the last capture's tag and XP are gone by the time the next card is live (they never sit on its text)
    await page.waitForTimeout(150);
    expect(await op(page, '.sj-bounty')).toBe(0);
    expect(await op(page, '.sj-xp')).toBe(0);
    await capture(page, c);
    await expect.poll(() => text(page, '.sj-bounty')).toBe('BOUNTY ×1.2');
    // a miss (the spam rule): the bounty tears off…
    c = await nextCard(page, c);
    await page.keyboard.type('qqqqqqqqq', { delay: 30 });
    await expect(page.locator('.sr-stamp.escape')).toBeAttached({ timeout: 10000 });
    await expect.poll(() => text(page, '.sj-bounty')).toBe('BOUNTY ×1.2 LOST');
    // …and the combo really reset: the next capture pays ×1.1 again
    await page.keyboard.press('Enter'); // leave the miss card
    c = await nextCard(page, c);
    await capture(page, c);
    await expect.poll(() => text(page, '.sj-bounty')).toBe('BOUNTY ×1.1');
  });
}

test('off the flag: no SAT GAME layer at all', async ({ page }) => {
  test.setTimeout(60000);
  await boot(page, 0, { width: 1366, height: 768 });
  const c = await nextCard(page, '');
  await capture(page, c);
  await expect(page.locator('.sr-stamp.capture')).toBeAttached();
  await expect(page.locator('.sj-bounty, .sj-xp')).toHaveCount(0);
});
