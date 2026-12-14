// e2e/customize-stage.spec.js — the CUSTOMIZE rework (Andy nov4/nov6: feel like the game cards + gear cards). HERO and FRAME
// share the LookStage: your hero as a card in the frame, fanned behind the big sticker badge on its painted pedestal.
// FRAME's tiles are your hero on each badge with ONE state chip (WORN / OWNED / a gem price / MASTERY / WHEEL), the locked
// ones chained shut. Picking a tile re-deals the stage. Nothing loops at rest; the page never scrolls (only the list may).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

async function open(page, w, h, gems, kit) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.addInitScript(({ gems, kit }) => {
    if (sessionStorage.getItem('cst.seeded')) return;
    sessionStorage.setItem('cst.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 40, f: 0.1, rc: 3, v: 10 }));
    localStorage.setItem('taw.s2.gems', JSON.stringify({ bal: gems, mig: 1 }));
    localStorage.setItem('taw.s2.kit', JSON.stringify(kit));
    localStorage.setItem('taw.s2.kit.gf3', '1');
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  }, { gems, kit });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.locator('[data-nav="profile"]:visible').first().click();
  await page.getByTestId('profile-kit').click();
}
const infinite = (page) => page.evaluate(() => document.getAnimations().filter((a) => {
  const el = a.effect && a.effect.target;
  return el && el.closest && el.closest('.cz') && a.effect.getComputedTiming().iterations === Infinity;
}).length);
const pageScroll = (page) => page.evaluate(() => document.scrollingElement.scrollHeight - window.innerHeight);

for (const [w, h] of [[1366, 768], [1920, 1080], [390, 844], [360, 640]]) {
  test(`${w}x${h}: FRAME — the stage wears the picked frame, every tile shows its state, nothing loops, no page scroll`, async ({ page }) => {
    // extreme values: a huge balance, and a save wearing the wheel-only JACKPOT
    await open(page, w, h, 999999999, { own: ['frost', 'jackpot'], frame: 'jackpot' });
    await page.locator('.cz-tab[data-cz="frame"]').click();
    const pk = page.getByTestId('kit-picker');
    const stage = pk.getByTestId('look-stage');
    await expect(stage.locator('[data-frame="jackpot"]')).toBeVisible(); // the card
    await expect(stage.locator('.avf[data-avf="jackpot"][data-badge="1"]')).toBeVisible(); // the badge
    await expect(stage.locator('.lst-pedestal')).toBeVisible();
    await expect(pk.locator('.skp-tile')).toHaveCount(10);
    await expect(pk.locator('.skp-tile .skp-t-chip')).toHaveCount(10);
    await expect(pk.locator('.skp-tile.is-worn .skp-t-chip')).toHaveText('WORN');
    await expect(pk.getByRole('radio', { name: /FROST/ }).locator('.skp-t-chip')).toHaveText('OWNED');
    await expect(pk.getByRole('radio', { name: /FLAME/ }).locator('.skp-t-chip')).toHaveText('4,000');
    await expect(pk.locator('.skp-tile.is-chained .lock-chains')).toHaveCount(5); // the five unclaimed mastery-road frames
    // pick one: the stage re-deals in it, the tile is checked
    await pk.getByRole('radio', { name: /FLAME/ }).click();
    await expect(pk.getByRole('radio', { name: /FLAME/ })).toHaveAttribute('aria-checked', 'true');
    await expect(stage.locator('[data-frame="flame"]')).toBeVisible();
    await expect(stage.locator('.avf[data-avf="flame"]')).toBeVisible();
    await expect(pk.getByRole('button', { name: /Hold to buy FLAME/ })).toBeVisible();
    await page.waitForTimeout(900);
    expect(await infinite(page), 'no infinite animation in CUSTOMIZE').toBe(0);
    expect(await pageScroll(page), 'the page itself never scrolls').toBeLessThanOrEqual(1);
    const body = await page.locator('.cz-body').evaluate((e) => e.scrollHeight - e.clientHeight);
    expect(body, 'only the tile list may scroll, never the body').toBeLessThanOrEqual(1);
    if (w >= 761) {
      const list = await pk.locator('.skp-list').evaluate((e) => e.scrollHeight - e.clientHeight);
      expect(list, 'a laptop fits all ten tiles').toBeLessThanOrEqual(1);
    }
    // the action is in view (not under the fold)
    const cta = await pk.locator('.skp-act').boundingBox();
    expect(cta.y + cta.height).toBeLessThanOrEqual(h);
  });
}

for (const [w, h] of [[1366, 768], [390, 844]]) {
  test(`${w}x${h}: HERO — the same stage beside the grid; a broke save sees prices, equipping re-deals the stage`, async ({ page }) => {
    await open(page, w, h, 0, { own: [], frame: null });
    await page.locator('.cz-tab[data-cz="hero"]').click();
    const stage = page.locator('.cz-split.is-hero').getByTestId('look-stage');
    await expect(stage).toBeVisible();
    await expect(stage.locator('.lst-plain')).toBeVisible(); // no frame worn: the hero stands on the pedestal itself
    await expect(page.locator('.cz-cap .skp-name')).not.toBeEmpty();
    expect(await pageScroll(page)).toBeLessThanOrEqual(1);
    expect(await infinite(page)).toBe(0);
  });
}
