// e2e/contract-toast-hold.spec.js — A TOAST NEVER COVERS A CHOICE (dec25). At 1366x768 the DAILY CONTRACT toast's
// right-edge spot sits on SAT RUSH's SUSPECTS (and CHAIN / FUSE's typing field), and it slid in right after a capture.
// Those runs now HOLD it (progress/contracts/playHold.js — like CATEGORY BLITZ's round hold): nothing toasts while the
// run is live; a run left mid-way plays the held CONTRACT DONE as it ends (a finished case shows it in its parade).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { revealMode, satSetupGo } from './support/menu.js';
import { MODES } from './support/hiddenTabSolo.js';

const J = JSON.parse(readFileSync(new URL('../src/data/satRush/words.json', import.meta.url), 'utf8'));
const norm = (s) => s.replace(/[“”]/g, '').replace(/_+|–+/g, '|').replace(/\s+/g, ' ').trim();
const ANSWER = new Map((Array.isArray(J) ? J : J.words).map((r) => [norm(r.context), r.word]));
const answer = async (page) =>
  ANSWER.get(norm(await page.locator('.sr-sentence').evaluate((el) => {
    const c = el.cloneNode(true);
    c.querySelector('.sr-blank').textContent = '___';
    return c.textContent;
  })));

// today's contracts: SAT's FIRST-CLUE CAPTURE finishes on the first word typed at once
async function pinSatFirst(page) {
  await page.addInitScript(() => {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem('taw.contracts', JSON.stringify({ v: 1, day, picks: ['sat-first', 'sat-words', 'ch-long8'], prog: {}, seen: {}, done: [], rerolled: false, sweep: false, kept: false }));
  });
}

test('SAT RUSH: a contract finished mid-run does not toast over the SUSPECTS; leaving the run plays it', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await pinSatFirst(page);
  await installBackendMock(page);
  await page.goto('/?satRush=1&portal=1');
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: /LINEUP/ }).click();
  await satSetupGo(page);
  await page.locator('.sr-card').waitFor();
  await expect(page.locator('html')).toHaveAttribute('data-play-live', '1');
  await page.keyboard.type(await answer(page), { delay: 10 });
  await expect(page.locator('.sr-stamp.capture')).toBeAttached();
  // the contract is done (its gems are paid) — but no toast slides in while the run is live
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('taw.contracts')).done.length)).toBeGreaterThan(0);
  await page.waitForTimeout(700);
  if (process.env.CT_SHOT) await page.screenshot({ path: `${process.env.CT_SHOT}-capture.png` });
  await page.waitForTimeout(1800);
  await expect(page.locator('.cxt')).toHaveCount(0);
  // the way out: the run ends, and the held CONTRACT DONE plays now
  await page.getByRole('button', { name: 'Exit to menu' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-play-live', /.*/);
  await expect(page.locator('.cxt').first()).toBeVisible({ timeout: 5000 });
  if (process.env.CT_SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.CT_SHOT}-exit.png` }); }
});

for (const name of ['CHAIN', 'FUSE']) {
  test(`${name}: the run holds the toasts while it is live`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1366, height: 768 });
    const mock = await installBackendMock(page);
    await MODES[name].start.call(MODES[name], page, mock);
    await expect(page.locator('html')).toHaveAttribute('data-play-live', '1');
  });
}
