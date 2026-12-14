// dec12 (838's follow-up): ESCAPE on a hero's PREVIEW on the shop's COSMETICS shelf goes back to the hero grid — it used to
// close the WHOLE shop. A second Escape (on the grid) still closes the shop, as before.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, navControl } from './support/menu.js';

for (const [w, h] of [[1366, 768], [390, 844]]) {
  test(`${w}x${h}: Escape on the shop's hero preview returns to the hero grid; a second Escape closes the shop`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/umami.is/**', (r) => r.abort());
    await installBackendMock(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('esc.seeded')) return;
      sessionStorage.setItem('esc.seeded', '1');
      for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
      localStorage.setItem('taw.seenMenu', '1');
      localStorage.setItem('taw.seenMenuSpotlight', '1');
      localStorage.setItem('taw.s2.gems', JSON.stringify({ bal: 500, mig: 1 }));
      window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    });
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await navControl(page, 'shop').click();
    const shop = page.locator('.sp2');
    await shop.waitFor();
    await page.locator('.sp2-tab[data-shelf="cosmetics"]').click();
    await page.locator('.cz-tab[data-cz="hero"]').click();
    const grid = page.locator('.sp2-shelf-cz .hc');
    await grid.nth(1).click(); // a hero you don't own opens its preview
    const preview = page.getByTestId('hero-preview');
    await expect(preview).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
    await expect(shop).toBeVisible();
    await expect(grid.first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(shop).toHaveCount(0);
  });
}
