// e2e/sat-run-it-back.spec.js — SAT RUSH's results "New case" replays the run's OWN mode + CASE SETUP (dec16 second-game loop:
// it used to reopen the mode picker AND case setup every time, two taps and ~2 s before the 3-2-1). Now:
//   - LINEUP: New case → the 3-2-1 → a fresh board, never the picker or the setup (every animation frame is checked);
//   - the same difficulty + length as the run just played;
//   - "Change setup" (a quiet ink link) still opens the mode picker for anyone who wants it;
//   - BRIEFING: New case → a fresh study deck (the study screen is mandatory), never the picker or the setup.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';

async function giveUpToResults(page) {
  await expect
    .poll(
      async () => {
        if (await page.locator('.sr-respage').isVisible()) return true;
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
        await page.keyboard.press('x'); // skip the re-encode teaching beat
        await page.waitForTimeout(250);
        return page.locator('.sr-respage').isVisible();
      },
      { timeout: 45000, intervals: [400] }
    )
    .toBe(true);
}

const film = (page) => page.evaluate(() => {
  const f = (window.__rb = { seen: new Set(), on: true });
  const tick = () => {
    if (!f.on) return;
    if (document.querySelector('.sr-modecards')) f.seen.add('picker');
    if (document.querySelector('.sr-setup-opts')) f.seen.add('setup');
    if (document.querySelector('.sr-count:not([aria-hidden="true"])')) f.seen.add('count');
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const filmed = (page) => page.evaluate(() => { window.__rb.on = false; return [...window.__rb.seen].sort(); });

for (const vp of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`LINEUP @${vp.width}: New case runs the same setup straight into the 3-2-1; Change setup opens the picker`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(vp);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await installBackendMock(page);
    await page.goto('/sat-rush/play');
    await expect(page.locator('.sr-slots')).toBeVisible({ timeout: 20000 });
    await giveUpToResults(page);
    const spec = await page.evaluate(() => JSON.parse(localStorage.getItem('wa_satrush_lexicon') || 'null')?.setup || null);

    const again = page.locator('.sr-respage [data-parade-again]');
    await again.scrollIntoViewIfNeeded();
    await film(page);
    await again.click();
    await expect(page.locator('.sr-slots > *').first()).toBeVisible({ timeout: 15000 });
    expect(await filmed(page), 'the 3-2-1, never the picker or the setup').toEqual(['count']);
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('wa_satrush_lexicon') || 'null')?.setup || null);
    if (spec) expect(after, 'the same case setup').toEqual(spec);

    // the second run's results still offer the picker, one quiet link away
    await giveUpToResults(page);
    const change = page.locator('.sr-respage [data-change-setup]');
    await change.scrollIntoViewIfNeeded();
    await expect(change).toBeVisible();
    const box = await change.boundingBox();
    expect(box.height, '44px touch target').toBeGreaterThanOrEqual(44);
    await change.click();
    await expect(page.locator('.sr-modecards')).toBeVisible({ timeout: 10000 });
    expect(errors).toEqual([]);
  });
}

test('BRIEFING: New case deals a fresh study deck, never the picker or the setup', async ({ page }) => {
  test.setTimeout(120_000);
  await installBackendMock(page);
  await page.goto('/sat-rush/play');
  await expect(page.locator('.sr-slots')).toBeVisible({ timeout: 20000 });
  await giveUpToResults(page);
  // switch this player to BRIEFING once, through the link
  await page.locator('.sr-respage [data-change-setup]').click();
  await page.locator('.sr-modecard').filter({ hasText: /BRIEFING/i }).first().click();
  await page.locator('.sr-setup .sr-btn').last().click();
  await expect(page.locator('.sr-brief-page')).toBeVisible({ timeout: 10000 });
  const firstDeck = await page.locator('.sr-brief-card .sr-brief-fill').allInnerTexts();
  await page.getByRole('button', { name: 'Start the run' }).click();
  await giveUpToResults(page);

  await film(page);
  await page.locator('.sr-respage [data-parade-again]').click();
  await expect(page.locator('.sr-brief-page')).toBeVisible({ timeout: 10000 });
  expect(await filmed(page)).toEqual([]);
  const deck = await page.locator('.sr-brief-card .sr-brief-fill').allInnerTexts();
  expect(deck.length, 'the same length').toBe(firstDeck.length);
  expect(deck.join(), 'a fresh deck').not.toBe(firstDeck.join());
});
