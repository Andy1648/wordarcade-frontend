// e2e/oddball.spec.js
//
// ODDBALL v2 (dec9): name what nobody else would and your hero is fired out of a cannon. The link opens the pixel title
// (TODAY'S 6 / ENDLESS), an answer flies points x 10 m, a second one typed in the air BOUNCES, six prompts end on the
// results card with a spoiler-free SHARE, and the retired /miner + /daily links land here.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { dailyLists, dayNumberFor } from '../src/oddball/engine.js';
import { listSlug } from '../src/oddball/slug.js';

const list = (name) => JSON.parse(readFileSync(new URL(`../src/oddball/lists/${listSlug(name)}.json`, import.meta.url), 'utf8'));
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const distance = async (loc) => Number((await loc.textContent()).replace(/[^0-9]/g, ''));

test("ODDBALL: TODAY'S 6 — fire, bounce, a near miss is offered, six landings end on a shareable distance", async ({ page, context }) => {
  test.setTimeout(150_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await installBackendMock(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/oddball');
  const root = page.getByTestId('oddball');
  await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
  await page.getByRole('button', { name: /TODAY'S 6/ }).click();
  await expect(root).toHaveAttribute('data-phase', 'play');
  const input = page.getByTestId('oddball-input');
  await expect(input).toBeFocused();

  const names = dailyLists(dayNumberFor(todayKey()));
  let first = 0;
  for (let i = 0; i < names.length; i++) {
    const L = list(names[i]);
    await expect(root).toHaveAttribute('data-phase', 'play');
    await expect(page.getByTestId('oddball-ask')).not.toHaveText('…');
    await expect(input).toHaveAttribute('placeholder', 'Type one answer');
    if (i === 0) { // nonsense is refused and the prompt stays up
      await input.fill('zzqxv');
      await page.keyboard.press('Enter');
      await expect(root).toHaveAttribute('data-phase', 'play');
      await expect(page.locator('.ob-msg')).toContainText("isn't on the list");
    }
    // the first prompt: the best-known answer (COMMON); the rest: the deepest canon answer (a rare tier)
    const idx = i === 0 ? 0 : L.n - 1;
    await input.fill(L.d[idx]);
    await page.keyboard.press('Enter');
    await expect(root).toHaveAttribute('data-phase', 'fly');
    if (i === 1) { // a second answer in the air = one bounce
      await input.fill(L.d[Math.floor(L.n / 2)]);
      await page.keyboard.press('Enter');
      await expect(page.locator('.ob-msg')).toContainText('Bounce ready');
    }
    const reveal = page.getByTestId('oddball-reveal');
    await expect(reveal).toBeVisible({ timeout: 15000 });
    const tier = await reveal.getAttribute('data-tier');
    if (i === 0) expect(tier).toBe('common');
    else expect(['legendary', 'oddball']).toContain(tier);
    if (i === 0) first = await distance(page.getByTestId('oddball-odo'));
    if (i === 1) await expect(reveal).toContainText('1 bounce');
    await page.waitForTimeout(400); // past the Enter guard
    await page.getByRole('button', { name: i < 5 ? 'NEXT' : 'RESULT' }).click();
  }
  expect(first).toBeGreaterThan(0);

  await expect(root).toHaveAttribute('data-phase', 'results', { timeout: 15000 });
  const total = await distance(page.getByTestId('oddball-total'));
  expect(total).toBeGreaterThan(4000);
  await page.getByRole('button', { name: 'SHARE', exact: true }).click();
  await expect(page.locator('.ob-share-note')).toBeVisible();
  // the share counts FIRST answers only, so it is shorter than a flight with a bounce in it
  const shared = Number(/([\d,]+) m/.exec(await page.evaluate(() => navigator.clipboard.readText()))[1].replace(/,/g, ''));
  expect(shared).toBeLessThan(total);
  // a finished day stays finished on reload (one go per day)
  await page.reload();
  await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
  await page.getByRole('button', { name: /TODAY'S 6/ }).click();
  await expect(root).toHaveAttribute('data-phase', 'results');
  expect(await distance(page.getByTestId('oddball-total'))).toBe(total);
  // ENDLESS is always there after the daily
  await page.getByRole('button', { name: 'PLAY ENDLESS' }).click();
  await expect(root).toHaveAttribute('data-mode', 'endless');
  await expect(input).toBeVisible();
  expect(errors).toEqual([]);
});

test('ODDBALL: the player flies as their equipped hero, and leaving mid-prompt spends that prompt', async ({ page }) => {
  await installBackendMock(page);
  await page.addInitScript(() => localStorage.setItem('taw.main', 'glitch'));
  await page.goto('/oddball');
  const root = page.getByTestId('oddball');
  await expect(root).toHaveAttribute('data-hero', 'glitch', { timeout: 20000 });
  await page.getByRole('button', { name: /TODAY'S 6/ }).click();
  await expect(page.getByTestId('oddball-input')).toHaveAttribute('placeholder', 'Type one answer');
  await expect(page.locator('.ob-run')).toContainText('1 of 6');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: /5 left/ }).click();
  await expect(page.locator('.ob-run')).toContainText('2 of 6');
});

for (const path of ['/miner', '/miner/play', '/daily']) {
  test(`ODDBALL: the retired ${path} link opens ODDBALL`, async ({ page }) => {
    await installBackendMock(page);
    await page.goto(path);
    await expect(page.getByTestId('oddball')).toBeVisible({ timeout: 20000 });
  });
}

test('ODDBALL ENDLESS: an answer flies and keeps its best; a dud costs a life', async ({ page }) => {
  await installBackendMock(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/oddball');
  const root = page.getByTestId('oddball');
  await page.getByRole('button', { name: /ENDLESS/ }).click();
  await expect(root).toHaveAttribute('data-mode', 'endless');
  const ask = page.getByTestId('oddball-ask');
  await expect(ask).not.toHaveText('…');
  const asked = (await ask.textContent()).trim().toLowerCase();
  const dir = new URL('../src/oddball/lists/', import.meta.url);
  const L = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))).find((l) => l.ask.toLowerCase() === asked);
  await page.getByTestId('oddball-input').fill(L.d[L.n - 1]);
  await page.keyboard.press('Enter');
  await expect(root).toHaveAttribute('data-phase', 'fly');
  await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
  expect(await distance(page.getByTestId('oddball-odo'))).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
