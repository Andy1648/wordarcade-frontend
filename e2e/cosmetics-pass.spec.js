// dec12 COSMETICS PASS — PROFILE ▸ CUSTOMIZE (HERO / versions / FRAME / POP STYLE) with an owned-everything save:
//  - CUSTOMIZE's back is the kit back, and the head row stays 44px (the hero preview never scrolls on a laptop)
//  - a phone's hero preview (a two-word ELITE version included) fits with no scroll, its pose art never cut by the stage
//  - no card name under 13px: ROCKSTAR RIOT / MVP HYPE on small cards show the member's name, LIGHTNING on a frame tile
//  - a phone profile wearing a FRAME fits with no scroll
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { smallAndClipped } from './support/fitScan.js';

const cast = fs.readFileSync('src/cast/cast.js', 'utf8');
const HEROES = [...new Set([...cast.matchAll(/id: '([a-z0-9-]+)'/g)].map((m) => m[1]))];
const FRAMES = [...fs.readFileSync('src/cast/kit.js', 'utf8').matchAll(/F\('([a-z-]+)'/g)].map((m) => m[1]);

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(({ heroes, frames }) => {
    if (sessionStorage.getItem('cp.seeded')) return;
    sessionStorage.setItem('cp.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    const set = {
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seen.patch': '2026-12-31',
      'taw.s2.xp': JSON.stringify({ lv: 835, f: 0.4, rc: 9, v: 10 }), 'taw.s2.rebirths': '9',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: 9_840_250, peak: 60, streak: 3, mig: 1 }),
      'taw.lb.profile': JSON.stringify({ id: 'e2e-cp', username: 'WWMMWWMMWWMMWWM9' }),
      'taw.s2.heroes': JSON.stringify(heroes), 'taw.main': 'riot', 'taw.s2.kit': JSON.stringify({ own: frames, frame: 'arcade' }),
      'taw.bio': 'typing since the flash days. word bomb main, blitz enjoyer, will out-type you at 3am',
    };
    for (const [k, v] of Object.entries(set)) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true; window.__TAW_NO_CONTRACTS = true; window.__TAW_NO_AUTONAME = true;
  }, { heroes: HEROES, frames: FRAMES });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
}
const settle = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity), null, { timeout: 6000 }).catch(() => {});
const ROOT = '[data-testid="profile-popup"]';
const overflowOf = (page, sel) => page.locator(sel).first().evaluate((el) => el.scrollHeight - el.clientHeight);
// how far any pose art pokes out of the preview stage (the stage clips it)
const stageCut = (page) => page.evaluate(() => {
  const S = document.querySelector('.hpv-stage').getBoundingClientRect();
  return Math.max(0, ...[...document.querySelectorAll('.hpv-stage .hpv-hero')].map((el) => { const r = el.getBoundingClientRect(); return Math.max(S.top - r.top, r.bottom - S.bottom); }));
});
async function openCustomize(page) {
  await page.locator('[data-nav="profile"]:visible').first().click();
  const pf = page.getByTestId('profile-popup');
  await pf.waitFor();
  return pf;
}

test('laptop: the kit back keeps the head row 44px — the hero preview fits with no scroll', async ({ page }) => {
  await boot(page, 1366, 625);
  const pf = await openCustomize(page);
  await pf.getByTestId('profile-kit').click();
  const back = pf.locator('.pf-back');
  await expect(back).toHaveClass(/kb--back/);
  expect((await back.boundingBox()).height).toBeLessThanOrEqual(45);
  await pf.locator('.hc.is-on').first().click();
  await pf.getByTestId('hero-preview').waitFor();
  await settle(page);
  expect(await overflowOf(page, '.cz-body')).toBeLessThanOrEqual(1);
});

test('phone: hero preview + an ELITE version fit, pose art uncut; names ≥13px; framed profile fits', async ({ page }) => {
  test.setTimeout(60_000);
  await boot(page, 390, 844);
  const pf = await openCustomize(page);
  await settle(page);
  expect(await overflowOf(page, '.pf')).toBeLessThanOrEqual(1);
  await pf.getByTestId('profile-kit').click();
  await pf.locator('.hc').first().waitFor();
  await settle(page);
  expect((await smallAndClipped(page, ROOT, 13)).tiny).toEqual([]);
  await pf.locator('.hc.is-on').first().click();
  await pf.getByTestId('hero-preview').waitFor();
  for (const pose of ['WIN', 'K.O.']) {
    await pf.locator('.hpv-pose', { hasText: pose }).click();
    await settle(page);
    expect(await stageCut(page)).toBeLessThanOrEqual(2);
  }
  expect(await overflowOf(page, '.cz-body')).toBeLessThanOrEqual(1);
  await pf.locator('.hpv-ver').last().click();
  await settle(page);
  expect(await overflowOf(page, '.cz-body')).toBeLessThanOrEqual(1);
  expect(await stageCut(page)).toBeLessThanOrEqual(2);
  // equip the ELITE version: the grid's try-on + cards still read ≥13px
  await pf.locator('.hpv-cta:not(.is-on)').click();
  if (await pf.locator('.hpv-back').isVisible()) await pf.locator('.hpv-back').click(); // equip may close the preview itself
  await pf.locator('.hc').first().waitFor();
  await settle(page);
  expect((await smallAndClipped(page, ROOT, 13)).tiny).toEqual([]);
  await pf.locator('.cz-tab[data-cz="frame"]').click();
  await pf.getByTestId('kit-picker').waitFor();
  await settle(page);
  expect((await smallAndClipped(page, ROOT, 13)).tiny).toEqual([]);
});
