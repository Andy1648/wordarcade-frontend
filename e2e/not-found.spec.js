// NOT FOUND (dec12 live sweep #12): an address no route owns gets the house NOT FOUND view with PLAY / MENU instead of
// the whole arcade; every real route still boots what it always did.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { layoutDefects } from './support/overlap.js';

const SIZES = [[1920, 743], [1920, 1080], [1366, 768], [1366, 625], [390, 844]];
const SHOTS = process.env.NF_SHOTS;

for (const [w, h] of SIZES) {
  test(`an unknown path shows NOT FOUND, centred, big and clean at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await page.goto('/this-is-not-a-page');
    const nf = page.getByTestId('not-found');
    await expect(nf).toBeVisible();
    await page.waitForTimeout(700); // the one-shot entrance
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/not-found-${w}x${h}.png` });
    await expect(page.locator('.nf-title')).toHaveText('NOT FOUND');
    await expect(page.locator('.nf-path')).toHaveText('/this-is-not-a-page');
    const card = await page.locator('.nf-card').boundingBox();
    expect(Math.abs(card.x + card.width / 2 - w / 2), 'centred across').toBeLessThanOrEqual(2);
    expect(Math.abs(card.y + card.height / 2 - h / 2), 'centred down').toBeLessThanOrEqual(2);
    expect(await page.locator('.nf-title').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(40);
    for (const id of ['not-found-play', 'not-found-menu']) {
      const b = await page.getByTestId(id).boundingBox();
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.y + b.height).toBeLessThanOrEqual(h);
    }
    await expect(page.getByTestId('not-found-play')).toHaveAttribute('href', '/word-bomb/play');
    await expect(page.getByTestId('not-found-menu')).toHaveAttribute('href', '/');
    const d = await layoutDefects(page);
    expect([...d.overlaps, ...d.spills, ...d.offscreen]).toEqual([]);
    expect(d.hscroll).toBe(false);
    expect(await page.locator('meta[name="robots"][content="noindex"]').count()).toBe(1);
    // nothing of the arcade booted under it
    expect(await page.locator('.homepage-stage, .splash').count()).toBe(0);
  });
}

test('MENU goes home to the arcade', async ({ page }) => {
  await installBackendMock(page);
  await page.goto('/wrod-bomb');
  await page.getByTestId('not-found-menu').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('not-found')).toHaveCount(0);
  await expect(page.locator('#root > *').first()).toBeVisible();
});

for (const path of ['/', '/?portal=1', '/?paid=1', '/?join=ABCDE', '/sat-rush/play', '/chain/play/', '/fuse/play', '/longshot', '/longshot/play',
  '/longshot?s=share', '/race/play?vs=XAVI&t=41200&n=25', '/room/WXYZ?ref=share', '/french-rush', '/french-rush?class=K7P2QX', '/spanish-rush',
  '/word-bomb/play?ref=share', '/miner', '/oddball/play', '/daily?s=share', '/daily-blitz', '/run',
  // the fail-safe: an unknown path that carries a query or a hash boots the arcade
  '/some-typo?ref=share', '/some-typo?utm_source=reddit', '/some-typo#x']) {
  test(`a real route never shows NOT FOUND: ${path}`, async ({ page }) => {
    await installBackendMock(page);
    await page.goto(path);
    await expect(page.locator('#root > *').first()).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(500);
    await expect(page.getByTestId('not-found')).toHaveCount(0);
  });
}
