// e2e/settings-fit.spec.js — SETTINGS, CREDITS and the PATCH NOTES popup on a PC (dec12 fit sweep, round 6): the
// sheet, its muted state, the credits screen and the patch notes fit 1920x743 and 1366x625 with nothing on top of anything,
// nothing cut and nothing tiny. Muted reads once (the old sheet said MUTED and OFF side by side), and neither of the
// sheet's two columns ends in a hole the other one doesn't have. SHOTS=<dir> saves the pictures.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { PATCH_ID, PATCH_SEEN_KEY } from '../src/components/patchNotes/patchSeen.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });

const settled = (page) => page.waitForFunction(() => document.getAnimations().every((a) => {
  const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming();
  return a.playState !== 'running' || !t || t.iterations === Infinity;
}), null, { timeout: 6000 }).catch(() => {});
const snap = async (page, tag, rootSel) => {
  await page.waitForTimeout(400);
  await settled(page);
  if (OUT) await page.screenshot({ path: `${OUT}/${tag}.png` });
  expect(await page.evaluate(fitProblems, { rootSel, skip: [] }), tag).toEqual([]);
};

// google: production builds have SIGN IN WITH GOOGLE on (a taller SAVE CODE); a build without it is the other shape
for (const [w, h, google] of [[1920, 743, true], [1366, 625, true], [1920, 743, false], [1366, 625, false]]) {
  const sz = `${w}x${h}${google ? '' : '-nogoogle'}`;
  test(`SETTINGS, CREDITS, PATCH NOTES ${sz}: fit, muted reads once, no hole in a column`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page, { patchNotes: true });
    await page.addInitScript(([seenKey, patchId, google]) => {
      if (sessionStorage.getItem('sf.seeded')) return;
      sessionStorage.setItem('sf.seeded', '1');
      localStorage.setItem('taw.reveal', 'all');
      localStorage.setItem('taw.seenMenu', '1');
      localStorage.setItem('taw.seenMenuSpotlight', '1');
      // the PATCH NOTES are measured by the no-Google runs; here they are already seen (dec14: opened late, they sat
      // over SETTINGS when its tap landed — a 2.5 s wait is not a promise the popup has had its turn)
      if (google) localStorage.setItem(seenKey, patchId);
      window.__TAW_NO_CONTRACTS = true;
    }, [PATCH_SEEN_KEY, PATCH_ID, google]);
    await page.goto(`/?portal=1&season2=1${google ? '&google=1' : ''}`);

    // THE PATCH NOTES (a returning player meets them once; with Google on, the sign-in nudge may take the menu's moment first)
    const pn = page.getByTestId('patch-notes');
    if (!google) {
      await expect(pn).toBeVisible({ timeout: 30_000 });
      await snap(page, `patch-notes-${sz}`, '[data-testid="patch-notes"]');
      await page.getByTestId('patch-notes-close').click();
      await expect(pn).toHaveCount(0);
    } else {
      await page.locator('[data-nav="settings"]:visible').first().waitFor({ timeout: 20_000 });
      await page.waitForTimeout(2500);
      await expect(pn, 'seen patch notes never open').toHaveCount(0);
      await page.keyboard.press('Escape');
    }

    // SETTINGS
    await page.locator('[data-nav="settings"]:visible').first().click();
    const sheet = page.locator('.sp-sheet');
    await sheet.waitFor({ state: 'visible' });
    await snap(page, `settings-${sz}`, '.sp-sheet');
    // no hole inside a column: two groups of one column sit a normal gap apart (the old right column had ~230px of
    // nothing between SAVE CODE and the DANGER ZONE)
    const hole = await sheet.evaluate((el) => Math.round(Math.max(0, ...[...el.querySelectorAll('.sp > .sp-col')].map((c) => {
      const kids = [...c.children].filter((k) => k.offsetParent).map((k) => k.getBoundingClientRect());
      return Math.max(0, ...kids.slice(1).map((r, i) => r.top - kids[i].bottom));
    }))));
    expect(hole, `settings-${sz}: ${hole}px of nothing inside a column`).toBeLessThanOrEqual(60);
    // muted reads ONCE
    const mute = page.getByRole('switch', { name: 'Mute sound' });
    if ((await mute.getAttribute('aria-checked')) !== 'true') await mute.click();
    await expect(mute).toHaveAttribute('aria-checked', 'true');
    await snap(page, `settings-muted-${sz}`, '.sp-sheet');
    const said = await sheet.locator('.sp-row--vol').evaluate((row) => [...row.querySelectorAll('*')]
      .filter((e) => e.offsetParent && e.children.length === 0 && /^(MUTED|OFF)$/.test(e.textContent.trim())).map((e) => e.textContent.trim()));
    expect(said, `settings-${sz}: the volume row says muted once`).toHaveLength(1);

    // CREDITS (from the sheet's title bar)
    await sheet.getByRole('button', { name: 'CREDITS' }).click();
    await page.locator('.credits-box').waitFor({ timeout: 15_000 });
    await snap(page, `credits-${sz}`, '.credits-wrap');
  });
}
