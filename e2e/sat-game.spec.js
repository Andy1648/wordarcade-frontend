// e2e/sat-game.spec.js — SAT GAME (dec26, ?satgame=1, src/satRush/satJuice.js + satJuiceFx.js bounty / bountyBreak). The two
// per-capture beats CHAIN / FUSE have and SAT lacked, both REAL numbers: the WINS combo as a BOUNTY ×N tag (red, bigger at
// ×1.5 / ×2 / ×2.5 / ×3) and the capture's +N XP. Neither ever prints on a suspect (a choice the player reads / taps next),
// both are gone before the next card is live, and off the flag none of it exists.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { revealMode, satSetupGo } from './support/menu.js';

const J = JSON.parse(readFileSync(new URL('../src/data/satRush/words.json', import.meta.url), 'utf8'));
const norm = (s) => s.replace(/[“”]/g, '').replace(/_+|–+/g, '|').replace(/\s+/g, ' ').trim();
const ANSWER = new Map((Array.isArray(J) ? J : J.words).map((r) => [norm(r.context), r.word]));
const ctxOf = (page) => page.locator('.sr-sentence').first().evaluate((el) => { const c = el.cloneNode(true); const b = c.querySelector('.sr-blank'); if (b) b.textContent = '___'; return c.textContent; }).catch(() => '');

async function boot(page, flag, vp, len = 0) {
  await page.setViewportSize(vp);
  await installBackendMock(page);
  await page.goto(`/?satRush=1&portal=1&season2=1&satgame=${flag}`);
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: /LINEUP/ }).click();
  if (len) await page.locator('.sr-setup-opt', { hasText: new RegExp(`^${len}$`) }).click();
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
// the tag / XP boxes (transforms included) that overlap a suspect button, mid-animation
const onChoices = (page) => page.evaluate(() => {
  const hits = [];
  for (const sel of ['.sj-bounty', '.sj-xp']) {
    const a = document.querySelector(sel).getBoundingClientRect();
    for (const b of document.querySelectorAll('.sr-suspect-btn')) {
      const r = b.getBoundingClientRect();
      if (a.width && r.width && a.left < r.right - 1 && a.right > r.left + 1 && a.top < r.bottom - 1 && a.bottom > r.top + 1) hits.push(`${sel} on ${b.textContent.trim()}`);
    }
  }
  return hits;
});

for (const vp of [{ width: 1366, height: 768 }, { width: 390, height: 844 }, { width: 360, height: 640 }]) {
  test(`${vp.width}x${vp.height}: BOUNTY ×N climbs with captures, +XP pops, neither on a choice`, async ({ page }) => {
    test.setTimeout(90000);
    await boot(page, 1, vp);
    let c = await nextCard(page, '');
    await capture(page, c);
    await expect.poll(() => text(page, '.sj-bounty-word')).toBe('BOUNTY ×1.1');
    await expect.poll(() => text(page, '.sj-xp')).toMatch(/^\+\d+ XP$/); // the XP is the tag's second line
    await page.waitForTimeout(250); // both mid-animation (their peak frames)
    expect(await onChoices(page)).toEqual([]);
    c = await nextCard(page, c);
    // the last capture's tag and XP are gone by the time the next card is live (they never sit on its text)
    await page.waitForTimeout(150);
    expect(await op(page, '.sj-bounty')).toBe(0); // (the +XP prints on it)
    await capture(page, c);
    await expect.poll(() => text(page, '.sj-bounty-word')).toBe('BOUNTY ×1.2');
    await page.waitForTimeout(250);
    expect(await onChoices(page)).toEqual([]);
    // up to the ×1.5 TIER slam (red, bigger) — the widest tag — still off the choices
    for (let i = 3; i <= 5; i++) {
      c = await nextCard(page, c);
      await capture(page, c);
    }
    await expect.poll(() => text(page, '.sj-bounty-word')).toBe('BOUNTY ×1.5!');
    await expect(page.locator('.sj-bounty')).toHaveAttribute('data-tier', '1');
    await page.waitForTimeout(300);
    expect(await onChoices(page)).toEqual([]);
  });
}

// ANY question: a phone re-lays the poster out with every question's length (and the REWARD footer can sit over suspect row
// 3), so the tag + its +XP are checked on 15 straight captures at the smallest phone, each at its peak frame
test('360x640: 15 captures in a row, the BOUNTY tag and its +XP never print on a choice', async ({ page }) => {
  test.setTimeout(150000);
  await boot(page, 1, { width: 360, height: 640 }, 20);
  let c = await nextCard(page, '');
  for (let i = 1; i <= 15; i++) {
    await capture(page, c);
    await expect.poll(() => text(page, '.sj-xp')).toMatch(/^\+\d+ XP$/);
    await page.waitForTimeout(250);
    expect(await onChoices(page), `capture ${i}: ${c}`).toEqual([]);
    if (i < 15) c = await nextCard(page, c);
  }
});

// THE TAP POSTER (a real phone: touch + no hover — the media query tapMode.js reads matches here, so the card is .tap): no
// slot row between the sentence and the choices, so on a short question the tag is CLAMPED above the choice grid. Each size
// is its own test (they run in parallel); 15 taps in a row, every tag at its peak frame, never on a choice or the HUD.
test.describe('tap poster', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const vp of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
    test(`${vp.width}x${vp.height} tap: 15 captures, the BOUNTY tag + its +XP never on a choice or the HUD`, async ({ page }) => {
      test.setTimeout(150000);
      await boot(page, 1, vp, 20);
      await expect(page.locator('.sr-card.tap')).toBeVisible();
      let c = await nextCard(page, '');
      for (let i = 1; i <= 15; i++) {
        await page.waitForTimeout(300); // the card has landed
        await page.locator('.sr-suspect-btn', { hasText: new RegExp(`^\\s*\\d?\\s*${ANSWER.get(norm(c))}\\s*$`, 'i') }).first().tap();
        await expect.poll(() => text(page, '.sj-xp')).toMatch(/^\+\d+ XP$/);
        await page.waitForTimeout(250); // the tag's peak frame
        expect(await onChoices(page), `tap ${i}: ${c}`).toEqual([]);
        const hud = await page.evaluate(() => {
          const a = document.querySelector('.sj-bounty').getBoundingClientRect();
          const h = document.querySelector('.sr-hud').getBoundingClientRect();
          return { overHud: a.top < h.bottom - 1, offScreen: a.top < 0 || a.bottom > innerHeight };
        });
        expect(hud, `tap ${i}: ${c}`).toEqual({ overHud: false, offScreen: false });
        if (i < 15) c = await nextCard(page, c);
      }
    });
  }
});

test('off the flag: no SAT GAME layer at all', async ({ page }) => {
  test.setTimeout(60000);
  await boot(page, 0, { width: 1366, height: 768 });
  const c = await nextCard(page, '');
  await capture(page, c);
  await expect(page.locator('.sr-stamp.capture')).toBeAttached();
  await expect(page.locator('.sj-bounty, .sj-xp')).toHaveCount(0);
});
