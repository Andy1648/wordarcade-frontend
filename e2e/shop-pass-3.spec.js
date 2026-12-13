// dec12 SHOP PASS 3 — boosts with SOLD OUT + the deal, PACKS, BUY GEMS (first buy) and the purchase return:
//  - 1920x743: the boosts shelf fits its panel with no stray scrollbar (a tilted card overhung its cell ~7px)
//  - a phone's SOLD OUT stamp reads ≥13px (it drew at 12.5px)
//  - PAYMENT RECEIVED (?paid=1) and CHECKOUT CANCELLED (?paid=0) use the house KitButton and read ≥13px; COLLECT closes it
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockGsi } from './support/gsiMock.js';
import { menuReady, navControl } from './support/menu.js';
import { smallAndClipped } from './support/fitScan.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

async function boot(page, w, h, { query = '', soldOut = false, paid = false } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  let n = 0;
  await page.route('**/rest/v1/rpc/pay_gems_pending', (r) => { n += 1; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: paid && n >= 2 ? [{ id: 41, delta: 1700, reason: 'purchase' }] : [], spent_cents: 0, cap_cents: 2000, flagged: false, profile: true }) }); });
  await page.route('**/rest/v1/rpc/pay_first_buy_open', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'true' }));
  await page.route('**/rest/v1/rpc/pay_gems_ack', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '1' }));
  await mockGsi(page);
  await page.addInitScript(({ patch, soldOut }) => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    if (sessionStorage.getItem('sp3.seeded')) return;
    sessionStorage.setItem('sp3.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    const set = (k, v) => localStorage.setItem(k, v);
    set('taw.seenMenu', '1'); set('taw.seenMenuSpotlight', '1'); set('taw.seen.patch', patch); set('wa_has_played', '1');
    set('taw.auth', JSON.stringify({ access: 'e2e-access-token', refresh: 'r', exp: Date.now() + 3600000, email: 'shop@example.com' }));
    set('taw.lb.secret', 'e'.repeat(48)); set('taw.lb.profile', JSON.stringify({ id: 'p-1', username: 'SHOPTEST' }));
    set('taw.s2.xp', JSON.stringify({ lv: 80, f: 0.3, rc: 2, v: 10 })); set('taw.s2.gems', JSON.stringify({ bal: 250000, mig: 1 }));
    const d = new Date();
    set('taw.s2.drop', JSON.stringify({ day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, claimed: true, tier: 'rare' }));
    if (soldOut) set('taw.s2.stock', JSON.stringify({ w: Math.floor(Date.now() / 3600000), left: { xp25: 0, luck2: 0, epicroll: 0 } }));
  }, { patch: PATCH_ID, soldOut });
  await page.goto(`/?portal=1&season2=1&payments=1${query}`);
  await menuReady(page);
}
const settle = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity), null, { timeout: 6000 }).catch(() => {});

test('1920x743: the boosts shelf fits with no stray scrollbar', async ({ page }) => {
  await boot(page, 1920, 743, { soldOut: true });
  await navControl(page, 'shop').click();
  const grid = page.locator('.sp2-grid');
  await grid.waitFor();
  await settle(page);
  expect(await grid.evaluate((g) => g.scrollHeight - g.clientHeight)).toBeLessThanOrEqual(1);
});

test('390x844: the SOLD OUT stamp reads ≥13px', async ({ page }) => {
  await boot(page, 390, 844, { soldOut: true });
  await navControl(page, 'shop').click();
  await page.locator('.kst-sold-band').first().waitFor();
  await page.locator('.kst-sold-band').first().scrollIntoViewIfNeeded();
  await settle(page);
  expect((await smallAndClipped(page, '.sp2-grid', 13)).tiny).toEqual([]);
});

for (const [w, h] of [[1366, 625], [390, 844]]) {
  test(`${w}x${h}: PAYMENT RECEIVED — kit COLLECT, ≥13px, COLLECT closes it`, async ({ page }) => {
    await boot(page, w, h, { query: '&paid=1', paid: true });
    const la = page.getByTestId('link-arrival');
    await page.getByTestId('link-arrival-plate').waitFor({ timeout: 15_000 });
    await settle(page);
    await expect(page.getByTestId('link-arrival-go')).toHaveClass(/\bkb\b/);
    expect((await smallAndClipped(page, '[data-testid="link-arrival"]', 13)).tiny).toEqual([]);
    await page.getByTestId('link-arrival-go').click();
    await expect(la).toHaveCount(0);
  });
  test(`${w}x${h}: CHECKOUT CANCELLED — both buttons kit, ≥13px`, async ({ page }) => {
    await boot(page, w, h, { query: '&paid=0' });
    await page.getByTestId('link-arrival').waitFor({ timeout: 15_000 });
    await settle(page);
    await expect(page.getByTestId('link-arrival-go')).toHaveClass(/\bkb\b/);
    await expect(page.getByTestId('link-arrival-menu')).toHaveClass(/\bkb\b/);
    expect((await smallAndClipped(page, '[data-testid="link-arrival"]', 13)).tiny).toEqual([]);
  });
}
