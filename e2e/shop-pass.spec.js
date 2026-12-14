// e2e/shop-pass.spec.js (dec12 shop pass) — the UPGRADES shop at 1920x743, 1366x625 and 390x844, with a rich save and an
// empty one: every shelf (BOOSTS, COSMETICS hero / frame / pop style, PACKS), a hero's preview, the buy-gems sheet and the
// states after a buy (boost, POWER, pop style, hero, frame). Payments are stubbed; nothing leaves localhost.
//  - no text under 13px, no control cut by its box or the window; on a PC, no two things overlapping (the phone's header
//    is sticky and opaque — content scrolls under it by design)
//  - a hero's preview on the PC shelf fits with no scroll (its stage was sized by the window, not the shelf: it ran off
//    the bottom at 1920x743, the VERSIONS row at 1366x625)
//  - Esc on a hero's preview goes BACK to the hero list (it closed the whole shop) and focus lands on that hero's card
//  - PACKS and FRAME fit the PC shelf with no scroll
//  - one way back (804): no hand-made back / ✕ buttons left in the shop — the preview's BACK is the kit hull
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockGsi } from './support/gsiMock.js';
import { menuReady, navControl } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';
import { smallAndClipped } from './support/fitScan.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

// the real Bungee (the fallback font hides overflow and mis-sizes FitText) — let Google Fonts through on THIS spec's pages
// only: setting process.env.SHOT_FONTS at module scope leaked into every CI worker (the runner loads all specs) and
// moved text in ~80 unrelated fit gates
const realFonts = (page) => page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.continue());
const SHOTS = process.env.SHOTS;
const SIZES = [[1920, 743], [1366, 625], [390, 844]];
const SAVES = {
  rich: { gems: 250000, wins: 9e12, lv: 80, rb: 6, own: ['mk-hydra', 'mk-kraken'] },
  empty: { gems: 0, wins: 0, lv: 3, rb: 0, own: [] },
};

async function boot(page, w, h, s) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  await realFonts(page);
  await page.route('**/api/checkout', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"url":"/"}' }));
  await page.route('**/rest/v1/rpc/pay_gems_pending', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: [], spent_cents: 0, cap_cents: 2000, flagged: false, profile: true }) }));
  await page.route('**/rest/v1/rpc/pay_first_buy_open', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'true' }));
  await mockGsi(page);
  await page.addInitScript((s) => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    if (sessionStorage.getItem('ss.seeded')) return;
    sessionStorage.setItem('ss.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    const set = (k, v) => localStorage.setItem(k, v);
    set('taw.seenMenu', '1'); set('taw.seenMenuSpotlight', '1'); set('taw.seen.patch', s.patch); set('wa_has_played', '1');
    set('taw.s2.heroes.gf4', '1'); set('taw.s2.heroes.gf', '1');
    set('taw.auth', JSON.stringify({ access: 'e2e-access-token', refresh: 'r', exp: Date.now() + 3600000, email: 'shop@example.com' }));
    set('taw.lb.secret', 'e'.repeat(48)); set('taw.lb.profile', JSON.stringify({ id: 'p-1', username: 'SHOPTEST' }));
    set('taw.s2.xp', JSON.stringify({ lv: s.lv, f: 0.3, rc: s.rb, v: 10 })); set('taw.s2.rebirths', String(s.rb));
    set('taw.s2.wins', String(s.wins)); set('taw.s2.gems', JSON.stringify({ bal: s.gems, mig: 1 }));
    if (s.own.length) { set('taw.rollsOn', '1'); set('taw.permanentMarks', JSON.stringify(s.own)); }
  }, { ...s, patch: PATCH_ID });
  await page.goto('/?portal=1&season2=1&payments=1');
  await menuReady(page);
  await page.evaluate(() => document.fonts.ready);
}

async function holdOn(page, sel, ms = 1600) {
  const b = page.locator(sel).first();
  await b.scrollIntoViewIfNeeded();
  const box = await b.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up();
}


async function check(page, w, tag, root = '.sp2') {
  await page.waitForTimeout(700);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}.png` });
  const m = await smallAndClipped(page, root, 13);
  expect.soft(m.tiny, `${tag}: text under 13px`).toEqual([]);
  expect.soft(m.clipped, `${tag}: cut controls`).toEqual([]);
  if (w >= 1000) {
    const d = await layoutDefects(page, { scope: root });
    expect.soft(d.overlaps, `${tag}: overlaps`).toEqual([]);
  }
  // one way back / one close (804): no hand-made ‹ / ✕ button anywhere in the shop
  const odd = await page.evaluate((root) => [...document.querySelectorAll(`${root} button`)].filter((b) => /^\s*[‹✕×]/.test(b.textContent) && !b.closest('.kb--back, .kb--close') && !b.classList.contains('hpv-arrow')).map((b) => b.className), root);
  expect.soft(odd, `${tag}: hand-made back / close buttons`).toEqual([]);
}

for (const [w, h] of SIZES) for (const [sv, s] of Object.entries(SAVES)) {
  test(`${w}x${h} ${sv} save: every shelf, the preview, the buy-gems sheet and the after-buy states fit`, async ({ page }) => {
    test.setTimeout(150_000);
    page.setDefaultTimeout(10_000);
    const T = (n) => `${w}x${h}-${sv}-${n}`;
    await boot(page, w, h, s);
    await navControl(page, 'shop').click();
    await page.locator('.sp2').waitFor();
    await check(page, w, T('boosts'));
    if (sv === 'rich') {
      await page.locator('.sp2-cell.is-boost button').first().click();
      await check(page, w, T('boost-bought'));
      await holdOn(page, '.sp2-buy');
      await check(page, w, T('power-bought'));
    }
    await page.locator('.sp2-tab[data-shelf="cosmetics"]').click();
    await page.getByTestId('customize').waitFor();
    await check(page, w, T('pop'));
    if (sv === 'rich') {
      await page.locator('.sp2-look-buy:not([disabled])').first().click();
      await check(page, w, T('pop-bought'));
    }
    await page.locator('.cz-tab[data-cz="hero"]').click();
    await check(page, w, T('hero'));
    await page.locator('.hp2-grid .hp2-act.is-price').first().click();
    await page.locator('.hpv-buy').waitFor();
    await check(page, w, T('preview'));
    await expect(page.locator('.hpv .hpv-top .kb--back'), 'the preview goes BACK with the kit hull').toBeVisible();
    if (w >= 1000) {
      const body = await page.locator('.sp2-shelf-cz .cz-body').evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
      expect(body.sh, `the preview fits the shelf with no scroll (${JSON.stringify(body)})`).toBeLessThanOrEqual(body.ch + 1);
    }
    if (sv === 'rich') {
      await holdOn(page, '.hpv-buy [role="button"], .hpv-buy button');
      await check(page, w, T('hero-bought'));
      await page.keyboard.press('Escape');
    }
    if (await page.locator('.hpv-top .kb--back').isVisible()) await page.locator('.hpv-top .kb--back').click();
    await page.locator('.cz-tab[data-cz="frame"]').click();
    await page.locator('.skp-grid button[aria-checked="false"]').nth(1).click();
    await check(page, w, T('frame'));
    if (w >= 1000) {
      const sh = await page.locator('.sp2-shelf-cz .cz-body').evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
      expect(sh.sh, `FRAME fits the shelf with no scroll (${JSON.stringify(sh)})`).toBeLessThanOrEqual(sh.ch + 1);
    }
    if (sv === 'rich') {
      await holdOn(page, '.skp-act [role="button"], .skp-act button');
      await check(page, w, T('frame-bought'));
    }
    await page.locator('.sp2-tab[data-shelf="packs"]').click();
    await page.locator('.sp2-shelf-packs .pk-card').first().waitFor(); // the lazy shelf has landed, not just its box
    await check(page, w, T('packs'));
    if (w >= 1000) {
      // PACKS fits the PC shelf: both cards, the monthly limit and the refund line, no scroll (dec12 pass 2: 1366x625 scrolled)
      const sh = await page.locator('.sp2-shelf-packs').evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
      expect(sh.sh, `PACKS fits the shelf with no scroll (${JSON.stringify(sh)})`).toBeLessThanOrEqual(sh.ch + 1);
    }
    await page.locator('[data-testid="gems-plus"]:visible').first().click();
    await page.getByTestId('buy-gems').waitFor();
    await check(page, w, T('buy-gems'), '[data-testid="buy-gems"]');
  });
}

for (const [w, h] of [[1920, 743], [1366, 625]]) {
  test(`${w}x${h}: Esc on a hero preview goes back to the hero list with focus on that hero; a second Esc closes the shop`, async ({ page }) => {
    await boot(page, w, h, SAVES.empty);
    await navControl(page, 'shop').click();
    await page.locator('.sp2-tab[data-shelf="cosmetics"]').click();
    await page.locator('.cz-tab[data-cz="hero"]').click();
    const card = page.locator('.hp2-grid .hc').nth(1);
    const id = await card.getAttribute('data-hero');
    await card.focus();
    await page.keyboard.press('Enter');
    await page.locator('.hpv-buy').waitFor();
    await page.keyboard.press('Escape');
    await expect(page.locator('.hpv'), 'the preview closed').toHaveCount(0);
    await expect(page.locator('.sp2'), 'the shop stays open').toBeVisible();
    await expect(page.locator('.hp2-grid'), 'back on the hero list').toBeVisible();
    await expect(page.locator(`.hp2-grid [data-hero="${id}"]`), 'focus is back on the hero you opened').toBeFocused();
    // arrows step to the next hero: Esc returns to THAT one
    await page.keyboard.press('Enter');
    await page.locator('.hpv-buy').waitFor();
    await page.keyboard.press('ArrowRight');
    const shown = await page.locator('.hpv-name').textContent();
    await page.keyboard.press('Escape');
    await expect(page.locator('.hp2-grid .hc:focus')).toHaveCount(1);
    expect((await page.locator('.hp2-grid .hc:focus').getAttribute('aria-label')).toUpperCase()).toContain(shown.trim().toUpperCase());
    await page.keyboard.press('Escape');
    await expect(page.locator('.sp2'), 'Esc on the list still closes the shop').toHaveCount(0);
  });
}
