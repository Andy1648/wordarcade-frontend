// e2e/sat-results-wins.spec.js — THE RESULTS SHOW THE WINS THE RUN BANKED (dec26). A completed SAT case has no word on the
// page, so its results view carries no `cleared` count; the page used to read that drop as a NEW run and zero its WINS
// ledger, so a clean 10/10 case printed "no wins earned — capture 3 to start the bounty" while the HUD had banked hundreds.
// The per-run ledger now resets on a real run start (view.runId). Both ways a run ends are checked, at a human pace: the
// results line's WINS equal the last amount the HUD pill banked (its aria-label, recorded as it changes), and are > 0.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { revealMode, satSetupGo } from './support/menu.js';

const J = JSON.parse(readFileSync(new URL('../src/data/satRush/words.json', import.meta.url), 'utf8'));
const norm = (s) => s.replace(/[“”]/g, '').replace(/_+|–+/g, '|').replace(/\s+/g, ' ').trim();
const ANSWER = new Map((Array.isArray(J) ? J : J.words).map((r) => [norm(r.context), r.word]));
const ctxOf = (page) => page.locator('.sr-sentence').first().evaluate((el) => { const c = el.cloneNode(true); const b = c.querySelector('.sr-blank'); if (b) b.textContent = '___'; return c.textContent; }).catch(() => '');
const num = (s) => Number(String(s || '').replace(/[^0-9]/g, '')) || 0;
const THINK = 1800; // ms reading the card
const KEY = 110; // ms per key

async function boot(page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await installBackendMock(page);
  // the HUD pill's exact banked amount, every time it changes ("N wins so far")
  await page.addInitScript(() => {
    window.__banked = [];
    new MutationObserver(() => {
      const p = document.querySelector('.wins-hud:not(.wins-hud--gate)');
      const v = p && p.getAttribute('aria-label');
      if (v && v !== window.__banked[window.__banked.length - 1]) window.__banked.push(v);
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label'] });
  });
  await page.goto('/?satRush=1&portal=1&season2=1');
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: /LINEUP/ }).click();
  await page.locator('.sr-setup-opt', { hasText: /^10$/ }).click();
  await satSetupGo(page);
  await page.locator('.sr-card').waitFor();
}
// the next live card (the verdict stamp has cleared and a known sentence is up), or null once the results are on
async function nextCard(page) {
  await expect.poll(async () => {
    if (await page.locator('.sr-winsline').count()) return 'over';
    if (await page.locator('.sr-stamp').count()) return '';
    const c = await ctxOf(page);
    return c && ANSWER.has(norm(c)) ? 'card' : '';
  }, { timeout: 45000 }).not.toBe('');
  return (await page.locator('.sr-winsline').count()) ? null : ctxOf(page);
}

async function resultsMatchHud(page) {
  await expect(page.locator('.sr-winsline')).toBeVisible({ timeout: 30000 });
  if (process.env.SHOT) { await page.waitForTimeout(4500); await page.screenshot({ path: `${process.env.SHOT}-${test.info().title.slice(2, 7)}.png` }); }
  const banked = await page.evaluate(() => window.__banked);
  const last = num(banked[banked.length - 1]);
  expect(last, `the HUD banked wins: ${JSON.stringify(banked)}`).toBeGreaterThan(0);
  await expect(page.locator('.sr-winsline')).toHaveAttribute('aria-label', new RegExp(`^${last.toLocaleString('en-US').replace(/,/g, ',?')} wins earned$`));
  await expect(page.locator('.sr-winsline')).not.toContainText('no wins earned');
}

test('a clean 10/10 case: the results print the WINS the HUD banked', async ({ page }) => {
  test.setTimeout(150000);
  await boot(page);
  let c = await nextCard(page);
  while (c) {
    await page.waitForTimeout(THINK);
    await page.keyboard.type(ANSWER.get(norm(c)), { delay: KEY });
    await expect(page.locator('.sr-stamp.capture')).toBeAttached({ timeout: 10000 });
    c = await nextCard(page);
  }
  await expect(page.locator('.sr-casefile-top').first()).toBeVisible();
  await resultsMatchHud(page);
});

test('a run that ends on lives: the results print the WINS the HUD banked', async ({ page }) => {
  test.setTimeout(150000);
  await boot(page);
  let c = await nextCard(page);
  for (let i = 0; c; i++) {
    await page.waitForTimeout(THINK);
    const ans = ANSWER.get(norm(c));
    if (i < 4) { // past the 3-word gate
      await page.keyboard.type(ans, { delay: KEY });
      await expect(page.locator('.sr-stamp.capture')).toBeAttached({ timeout: 10000 });
    } else {
      // a miss: pick a wrong suspect (the game's own wrong-answer path — a life, the word comes back)
      await page.locator('.sr-suspect-btn:not([disabled])').filter({ hasNotText: new RegExp(`^\\s*\\d?\\s*${ans}\\s*$`, 'i') }).first().click();
      await expect(page.locator('.sr-stamp.escape')).toBeAttached({ timeout: 10000 });
      await page.waitForTimeout(400);
      if (!(await page.locator('.sr-winsline').count())) await page.keyboard.press('Enter'); // leave the miss card
    }
    c = await nextCard(page);
  }
  await expect(page.locator('.sr-lives').first()).toHaveCount(0).catch(() => {}); // (the results page has no HUD)
  await resultsMatchHud(page);
});
