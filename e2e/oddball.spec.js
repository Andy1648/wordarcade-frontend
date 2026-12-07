// e2e/oddball.spec.js
//
// ODDBALL (dec6, replaced MINER): name the answer nobody else will. The link opens STRAIGHT into play (no lobby, no
// dialog), every answer gets a rarity REVEAL, six prompts end on the results card with a spoiler-free SHARE, and the
// retired /miner + /daily links land here.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { dailyLists, dayNumberFor } from '../src/oddball/engine.js';
import { listSlug } from '../src/oddball/slug.js';

const list = (name) => JSON.parse(readFileSync(new URL(`../src/oddball/lists/${listSlug(name)}.json`, import.meta.url), 'utf8'));
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test("ODDBALL: instant start, a rarity reveal per answer, TODAY'S 6 ends on a shareable score", async ({ page, context }) => {
  test.setTimeout(90_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await installBackendMock(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/oddball');
  const root = page.getByTestId('oddball');
  await expect(root).toHaveAttribute('data-phase', 'play', { timeout: 20000 });
  await expect(page.getByTestId('oddball-input')).toBeFocused();

  const names = dailyLists(dayNumberFor(todayKey()));
  for (let i = 0; i < names.length; i++) {
    const L = list(names[i]);
    await expect(page.getByTestId('oddball-ask')).not.toHaveText('…');
    // a nonsense answer is refused and the prompt stays up
    if (i === 0) {
      await page.getByTestId('oddball-input').fill('zzqxv');
      await page.keyboard.press('Enter');
      await expect(root).toHaveAttribute('data-phase', 'play');
    }
    // the first prompt: the best-known answer (COMMON); the rest: the deepest canon answer (a rare tier)
    const answer = i === 0 ? L.d[0] : L.d[L.n - 1];
    await page.getByTestId('oddball-input').fill(answer);
    await page.keyboard.press('Enter');
    const reveal = page.getByTestId('oddball-reveal');
    await expect(reveal).toBeVisible();
    const tier = await reveal.getAttribute('data-tier');
    if (i === 0) expect(tier).toBe('common');
    else expect(['legendary', 'oddball']).toContain(tier);
    await reveal.click(); // a tap skips the reveal
  }

  await expect(root).toHaveAttribute('data-phase', 'results', { timeout: 15000 });
  await expect(page.getByTestId('oddball-total')).toContainText('/600');
  await page.getByRole('button', { name: 'SHARE', exact: true }).click();
  await expect(page.locator('.ob-share-note')).toBeVisible();
  // a finished day stays finished on reload (one go per day)
  await page.reload();
  await expect(page.getByTestId('oddball')).toHaveAttribute('data-phase', 'results', { timeout: 20000 });
  // ENDLESS is always there after the daily
  await page.getByRole('button', { name: 'PLAY ENDLESS' }).click();
  await expect(page.getByTestId('oddball')).toHaveAttribute('data-mode', 'endless');
  await expect(page.getByTestId('oddball-input')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const path of ['/miner', '/miner/play', '/daily']) {
  test(`ODDBALL: the retired ${path} link opens ODDBALL`, async ({ page }) => {
    await installBackendMock(page);
    await page.goto(path);
    await expect(page.getByTestId('oddball')).toBeVisible({ timeout: 20000 });
  });
}
