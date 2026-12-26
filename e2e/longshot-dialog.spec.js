// LONGSHOT opens the same mode dialog as every mode (Andy dec25: "has no game card and seems like a whole diff game"):
// the card no longer drops you on LONGSHOT's own title screen. The dialog's picks go straight in, and leaving goes back
// to the menu. A /longshot deep link keeps its title screen (oddball.spec.js).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, modeEntry } from './support/menu.js';

for (const [w, h] of [[1366, 768], [390, 844]]) {
  test(`LONGSHOT ${w}x${h}: the card opens the mode dialog, ENDLESS goes straight in, leaving goes to the menu`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await page.goto('/?portal=1&reveal=all');
    await menuReady(page);
    await modeEntry(page, 'oddball').click();
    const dialog = page.locator('.mode-dialog-shell');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-choice]')).toHaveText([/TODAY'S 6/, /ENDLESS/, /ROOM/]);
    await dialog.locator('[data-choice="endless"]').click();
    const root = page.getByTestId('oddball');
    await expect(root).toHaveAttribute('data-phase', 'play', { timeout: 20000 });
    await expect(root).toHaveAttribute('data-mode', 'endless');
    await expect(page.locator('.ob-title')).toHaveCount(0);
    await page.getByRole('button', { name: 'Pause or leave' }).click();
    await page.getByRole('button', { name: 'LEAVE', exact: true }).click();
    await menuReady(page);
    await expect(root).toHaveCount(0);
  });
}

test("LONGSHOT: TODAY'S 6 from the dialog opens the first prompt", async ({ page }) => {
  await installBackendMock(page);
  await page.goto('/?portal=1&reveal=all');
  await menuReady(page);
  await modeEntry(page, 'oddball').click();
  await page.locator('.mode-dialog-shell [data-choice="daily"]').click();
  const root = page.getByTestId('oddball');
  await expect(root).toHaveAttribute('data-phase', 'play', { timeout: 20000 });
  await expect(page.locator('.ob-pips')).toHaveAttribute('aria-label', 'Prompt 1 of 6');
});
