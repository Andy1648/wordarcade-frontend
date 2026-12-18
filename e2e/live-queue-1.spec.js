// LIVE QUEUE 1 (dec12 production sweep): the phone gems + vs the update log, the SAT REWARD multiplier's box, the settings
// group tags (a sticker on the border, on purpose), the fresh PROFILE hint, the phone REBIRTH tile under its chains and
// the phone patch notes list vs its button after COLLECT.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';

const PC = [[1920, 743], [1920, 1080], [1366, 768], [1366, 625]];
const s2 = (page, extra = () => {}) => page.addInitScript(extra);
const boot = async (page, w, h, opts = {}) => {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page, opts);
  await s2(page, () => {
    localStorage.removeItem('taw.season2.off');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.s2.gems', JSON.stringify({ v: 1, bal: 450, mig: 1 }));
  });
};
const box = (page, sel) => page.evaluate((s) => {
  const e = [...document.querySelectorAll(s)].find((x) => x.offsetParent || x.getClientRects().length);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height };
}, sel);

test.describe('phone menu', () => {
  test('the gems + target never runs into the update log button', async ({ page }) => {
    await boot(page, 390, 844);
    await page.goto('/?portal=1&payments=1');
    await menuReady(page);
    const plus = await box(page, '.gems-plus');
    const news = await box(page, '[data-nav="news"]');
    expect(plus, 'the + shows with payments on').not.toBeNull();
    expect(plus.r, 'the + ends before NEWS starts').toBeLessThanOrEqual(news.l);
    expect((await layoutDefects(page)).overlaps).toEqual([]);
  });

  test('the locked REBIRTH tile: label and gate number read above the chains', async ({ page }) => {
    await boot(page, 390, 844);
    await page.goto('/?portal=1');
    await menuReady(page);
    const tile = page.locator('.hp-m-rail .kb-rwrap.is-locked').filter({ has: page.locator('[data-nav="rebirth"]') });
    await expect(tile).toBeVisible();
    for (const sel of ['.kb-rlabel', '.kb-rval']) {
      const top = await tile.locator(sel).evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!hit && (el === hit || el.contains(hit));
      });
      expect(top, `${sel} is not covered by the chains`).toBe(true);
    }
    const chains = await tile.locator('.kb-chains').boundingBox();
    const val = await tile.locator('.kb-rval').boundingBox();
    expect(chains.x + chains.width, 'the chains stay left of the gate number').toBeLessThanOrEqual(val.x + 1);
  });

  test('patch notes: the list ends above the button', async ({ page }) => {
    test.setTimeout(90000);
    await boot(page, 390, 844, { patchNotes: true });
    await page.goto('/?portal=1');
    await menuReady(page);
    const pn = page.getByTestId('patch-notes');
    await pn.waitFor({ timeout: 20000 }).catch(async () => { await page.locator('[data-nav="news"]:visible').first().click(); await pn.waitFor(); });
    // dec18: after COLLECT the popup closes itself, so the list is held against the button as it opens (same box, same size)
    const btn = page.getByTestId('patch-notes-collect');
    await expect(btn).toBeVisible();
    await page.waitForTimeout(600);
    const list = await box(page, '.pn-scroll');
    const b = await box(page, '[data-testid="patch-notes-collect"]');
    expect(list.b, 'the scrolling list stops above the button').toBeLessThanOrEqual(b.t);
    expect(b.b).toBeLessThanOrEqual(844);
  });
});

for (const [w, h] of PC) {
  test(`SAT REWARD: the multiplier stays inside its box at ${w}x${h}`, async ({ page }) => {
    await boot(page, w, h);
    await page.goto('/sat-rush/play');
    await page.locator('.sr-mult').first().waitFor();
    await page.waitForTimeout(600);
    const d = await layoutDefects(page);
    expect(d.spills.filter((s) => /sr-mult|sr-reward/.test(s))).toEqual([]);
    // the poster's MENU tab sits clear of the fixed WORDS TO EARN pill in the top-right corner
    const pill = await box(page, '.wins-hud');
    const exit = await box(page, '.sr-hud-exit');
    if (pill && exit) {
      const hit = exit.l < pill.r && exit.r > pill.l && exit.t < pill.b && exit.b > pill.t;
      expect(hit, `MENU ${JSON.stringify(exit)} vs pill ${JSON.stringify(pill)}`).toBe(false);
    }
  });

  test(`fresh PROFILE: the claim-a-name hint is a headline at ${w}x${h}`, async ({ page }) => {
    await boot(page, w, h);
    await page.goto('/?portal=1');
    await menuReady(page);
    await page.locator('[data-nav="profile"]:visible').first().click();
    const hint = page.locator('.pf-hint');
    await expect(hint).toBeVisible();
    const fs = await hint.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(fs, 'not a 16px caption').toBeGreaterThanOrEqual(20);
    const d = await layoutDefects(page);
    expect([...d.overlaps, ...d.spills, ...d.offscreen]).toEqual([]);
  });
}

for (const [w, h] of [[1920, 743], [1366, 625], [390, 844]]) {
  test(`SETTINGS: the group tags straddle their border on purpose, nothing else spills at ${w}x${h}`, async ({ page }) => {
    await boot(page, w, h);
    await page.goto('/?portal=1');
    await menuReady(page);
    await page.locator('[data-nav="settings"]:visible').first().click();
    await expect(page.locator('.sp-group-title').first()).toBeVisible();
    await expect(page.locator('.sp-group-title[data-straddle]').first()).toBeVisible();
    const d = await layoutDefects(page);
    expect([...d.overlaps, ...d.spills]).toEqual([]);
  });
}
