// e2e/gears-pass.spec.js (dec12 gears pass) — GEARS on PC and phone with a rich save (every gear, all rarities ×9):
//   - the SEALED roll reveal fits a short screen: its LEGENDARY+ word ran off the top at 1366x625 (the canister was sized
//     by half the height only) — the whole stage is on screen, and its ✕ is the kit close (804), not a hand-made box;
//   - the GEAR SHEET's card on a phone is drawn at 0.88: its substat lines rendered at 12.3px — now ≥ 13px ON SCREEN
//     (font × the card's scale), from the INDEX and from YOUR GEAR;
//   - a perk line breaks evenly (no lone "MIN").
// The reel's passing cells keep their size (the 828 reel pool is untouched).
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady } from './support/menu.js';

process.env.SHOT_FONTS = '1';
const SHOTS = process.env.SHOTS;
const SECRET = 'a7'.repeat(24);
const TID = '2b6f5a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b';
const core = fs.readFileSync('src/progress/markRollsCore.js', 'utf8');
const ALL = [...new Set(core.match(/'mk-[a-z0-9-]+'/g))].map((x) => x.slice(1, -1));

async function boot(page, w, h, rich, pin) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  const me = { id: 'me', username: 'GEARME', level: rich ? 80 : 3, rebirths: rich ? 12 : 0, lifetime_words: 100 };
  await mockBoard(page, [], { caps: true, econ: true, boardEcon: true, season2: true, shared: { rows: [me], secrets: new Map([[SECRET, 'me']]), saves: new Map() } }).catch(() => {});
  let spent = false;
  await page.route('**/rpc/lb_tickets', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tickets: spent ? [] : [{ id: TID, tier: 'legendary', state: 'owned', source: 'streak' }], streak: null }) }));
  await page.route('**/rpc/lb_ticket_roll', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, ticket: TID, tier: 'legendary', pick: { mark: 'mk-eclipse', tier: 'mythic', shiny: false } }) }));
  await page.route('**/rpc/lb_ticket_claim', (r) => { spent = true; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, ticket: TID }) }); });
  const marks = {};
  if (rich) ALL.forEach((id, i) => { marks[id] = { n: 9, first: 1 + i }; });
  await page.addInitScript(({ marks, rich, secret }) => {
    if (sessionStorage.getItem('gs.seeded')) return;
    sessionStorage.setItem('gs.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    const set = {
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.lb.profile': JSON.stringify({ id: 'me', username: 'GEARME' }), 'taw.lb.secret': secret,
      'taw.s2.xp': JSON.stringify(rich ? { lv: 87, f: 0.6, rc: 12, v: 10 } : { lv: 3, f: 0.1, rc: 0, v: 10 }), 'taw.s2.rebirths': rich ? '12' : '0',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: rich ? 9_840_250 : 0, peak: 60, streak: 3, mig: 1 }),
      'taw.markRolls': JSON.stringify({ v: 3, rolls: rich ? 9600 : 0, sinceEpic: 3, sinceLegendary: 59, everEpic: rich, starter: true, marks, milestones: [] }),
    };
    if (rich) { set['taw.permanentMarks'] = JSON.stringify(Object.keys(marks)); set['taw.mark'] = 'mk-singularity'; }
    for (const [k, v] of Object.entries(set)) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  }, { marks, rich, secret: SECRET });
  if (pin) await page.addInitScript((r) => { const real = Math.random; Math.random = () => (window.__rollRng ? r : real()); }, pin);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  page.setDefaultTimeout(15_000);
}


/** on-screen px of every card text line inside `root` (font-size × the card's transform scale) */
const cardText = (page, root) => page.evaluate((root) => [...document.querySelectorAll(`${root} .mc-sub:not(.is-none):not(.is-q), ${root} .mc-hero:not(.is-ach) .mc-kind`)]
  .filter((x) => x.offsetHeight > 0)
  .map((x) => ({ t: x.textContent, px: parseFloat(getComputedStyle(x).fontSize) * (parseFloat(getComputedStyle(x.closest('.mc')).getPropertyValue('--mc-s')) || 1) }))
  .filter((r) => r.px < 12.95), root);

for (const [w, h] of [[1920, 743], [1366, 625], [390, 844]]) {
  test(`${w}x${h}: the sealed reveal is all on screen with the kit ✕`, async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page, w, h, true);
    await page.locator('[data-nav="gears"]:visible').first().click();
    await page.getByTestId('roll-ticket').click({ timeout: 20_000 });
    const s = page.getByTestId('sealed-roll');
    await s.waitFor();
    await page.getByTestId('sealed-roll-open').click();
    await page.getByTestId('sealed-roll-done').waitFor({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${w}x${h}-sealed-landed.png` });
    const st = await page.evaluate(() => {
      const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right }; };
      return { floor: box('.srr-floor'), stage: box('.srr-stage'), done: box('[data-testid="sealed-roll-done"]'), vh: innerHeight, vw: innerWidth };
    });
    expect(st.floor.t, `the floor word is on screen (${JSON.stringify(st)})`).toBeGreaterThanOrEqual(0);
    expect(st.done.b, 'NICE is on screen').toBeLessThanOrEqual(st.vh);
    await expect(s.getByTestId('sealed-roll-close'), 'the kit ✕ (804)').toHaveClass(/kb--close/);
  });

  test(`${w}x${h}: the gear sheet's card text is at least 13px on screen; perk lines break evenly`, async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page, w, h, true);
    await page.locator('[data-nav="gears"]:visible').first().click();
    await page.locator('[data-testid="roll-index"]').click();
    await page.locator('.mx-tile').first().click();
    await page.locator('.mx-sheet').waitFor();
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${w}x${h}-index-sheet.png` });
    expect(await cardText(page, '.mx-sheet'), 'INDEX sheet: card text under 13px').toEqual([]);
    // YOUR GEAR: a SECRET with a perk
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await page.locator('.menu-mark').first().click();
    await page.locator('[data-testid="equip-screen"] .mx-tile').nth(2).click({ timeout: 20_000 });
    await page.locator('.mx-sheet').waitFor();
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${w}x${h}-equip-sheet.png` });
    expect(await cardText(page, '.mx-sheet'), 'YOUR GEAR sheet: card text under 13px').toEqual([]);
    const wrap = await page.locator('.mx-perk-line').first().evaluate((el) => getComputedStyle(el).textWrap || getComputedStyle(el).textWrapStyle);
    expect(wrap).toContain('balance');
  });
}
