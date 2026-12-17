// e2e/lang-run-it-back.spec.js — the LANGUAGE RUSHES' results "again" replays the run's own language + mode + setup (dec16, parity
// with SAT #951): no mode picker, no CASE SETUP, straight into the run (the language rushes have no 3-2-1 — caseBeat is SAT only).
// "Change setup" — in the rush's own language — is the quiet link back to the picker, on the same row, 44px tall.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { RUSH_LANGS, re } from './support/rushMenu.js';

const PATHS = { fr: '/french-rush', zh: '/chinese-rush' };

async function giveUpToResults(page) {
  await expect
    .poll(
      async () => {
        if (await page.locator('.sr-respage').isVisible()) return true;
        await page.keyboard.press('Escape'); // SHOW ANSWER
        await page.waitForTimeout(200);
        await page.keyboard.press('Enter'); // CONTINUE on the review card
        await page.waitForTimeout(200);
        return page.locator('.sr-respage').isVisible();
      },
      { timeout: 60000, intervals: [300] }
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

for (const [lang, vp] of [['fr', { width: 1366, height: 768 }], ['fr', { width: 390, height: 844 }], ['zh', { width: 390, height: 844 }]]) {
  test(`${lang} @${vp.width}: again replays the same setup straight into the run; Change setup (in ${lang}) opens the picker`, async ({ page }) => {
    test.setTimeout(150_000);
    const M = RUSH_LANGS[lang].menu;
    await page.setViewportSize(vp);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await installBackendMock(page);
    await page.goto(`${PATHS[lang]}?mode=lineup&level=easy&n=10&pace=self`);
    await page.getByRole('button', { name: re(M.start) }).click();
    await giveUpToResults(page);

    const again = page.locator('.sr-respage [data-parade-again]');
    await expect(again).toHaveText(M.results.again);
    const change = page.locator('.sr-respage [data-change-setup]');
    await expect(change).toHaveText(RUSH_LANGS[lang].menu.results.changeSetup);
    // the results rows rise in (finite transforms): a mid-flight frame put the two centres ~4.1px apart - measure the layout
    await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running' || x.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 5000 }).catch(() => {});
    const [a, c] = [await again.boundingBox(), await change.boundingBox()];
    expect(Math.abs(a.y + a.height / 2 - (c.y + c.height / 2)), 'one row').toBeLessThan(4);
    expect(c.height, '44px touch target').toBeGreaterThanOrEqual(44);

    await film(page);
    await again.click();
    await expect(page.locator('.sr-field--gloss.in, .sr-slots > *').first()).toBeVisible({ timeout: 15000 });
    expect(await filmed(page), 'never the picker or the setup (and no 3-2-1 in a language rush)').toEqual([]);

    await giveUpToResults(page);
    await page.locator('.sr-respage [data-change-setup]').click();
    await expect(page.locator('.sr-modecards')).toBeVisible({ timeout: 10000 });
    expect(errors).toEqual([]);
  });
}
