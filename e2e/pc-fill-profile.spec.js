// pc-fill-profile.spec.js — dec12 PC fill (Andy: every PC screen as clean and full as the menu; hero-art saw the profile use
// about a third of the window at 1920x743). On a PC window the PROFILE card IS the screen: it spans the window, the hero
// stands big, nothing in it scrolls, nothing overlaps or spills — with a 20-letter name, 9,999 hours and a long bio.
// CUSTOMIZE takes the same frame. The phone layout is held by profile-fit / no-scroll / signin-prompts.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { expectNoLayoutDefects } from './support/overlap.js';

const SIZES = [[1366, 768], [1920, 743], [1366, 625], [1280, 650], [1920, 1080], [1440, 900]];
const HEROES = ['glitch', 'hex', 'dud', 'lexi', 'shh', 'sizzle', 'quill', 'jinx', 'salty', 'buzz', 'zip', 'boo', 'mecha', 'nova', 'drake', 'magma', 'facet', 'riot-elite', 'glitch-elite', 'hype-elite', 'brawl-elite', 'hex-elite'];

async function open(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  await page.addInitScript((heroes) => {
    if (sessionStorage.getItem('pf.seeded')) return;
    sessionStorage.setItem('pf.seeded', '1');
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.tut.markRolls', 'taw.rollsOn', 'taw.marksRevealed']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 9999, f: 0.1, rc: 53, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', '53');
    localStorage.setItem('taw.s2.heroes', JSON.stringify(heroes));
    localStorage.setItem('taw.s2.playsec', String(9999 * 3600 + 17 * 60));
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'e2e-pf', username: 'WWWWWWWWWWWWWWWW' }));
    localStorage.setItem('taw.bio', 'typing since the flash days. word bomb main, blitz enjoyer, will out-type you at 3am');
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  }, HEROES);
  await page.goto('/?portal=1');
  await menuReady(page);
  await page.locator('[data-nav="profile"]:visible').first().click();
  const pf = page.getByTestId('profile-popup');
  await expect(pf).toBeVisible();
  await pf.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => 0)))); // the 300 ms pop-in, however slow the box
  return pf;
}

/** the card spans the window, sits inside it, and nothing in it scrolls (CUSTOMIZE's own list may) */
async function fills(pf, w, h, { listMayScroll = false } = {}) {
  const r = await pf.evaluate((card, mayScroll) => {
    const b = card.getBoundingClientRect();
    const scrollers = [card, ...card.querySelectorAll('*')]
      .filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)
      .filter((el) => !(mayScroll && el.closest('.cz-body, .cz-list, .skp-list')))
      .map((el) => String(el.className));
    const out = [...card.querySelectorAll('*')].filter((el) => {
      const c = el.getBoundingClientRect();
      return c.width > 0 && c.height > 0 && !el.closest('.cz-body') && (c.left < b.left - 2 || c.right > b.right + 2 || c.top < b.top - 2 || c.bottom > b.bottom + 2);
    }).map((el) => String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className));
    return { l: b.left, t: b.top, r: b.right, btm: b.bottom, w: b.width, h: b.height, scrollers, out };
  }, listMayScroll);
  expect(r.l).toBeGreaterThanOrEqual(0);
  expect(r.t).toBeGreaterThanOrEqual(0);
  expect(r.r).toBeLessThanOrEqual(w);
  expect(r.btm).toBeLessThanOrEqual(h);
  expect(r.w / w, 'the card spans the window').toBeGreaterThan(0.9);
  expect(r.h / h, 'the card spans the height').toBeGreaterThan(0.9);
  expect(r.scrollers, 'nothing scrolls').toEqual([]);
  expect(r.out, 'nothing spills out of the card').toEqual([]);
}

for (const [w, h] of SIZES) {
  test(`@${w}x${h} PROFILE fills the PC window; CUSTOMIZE too`, async ({ page }) => {
    test.setTimeout(60_000);
    const pf = await open(page, w, h);
    await fills(pf, w, h);
    // the hero is the big thing: its stage is at least 38% of the window's height
    const hs = await pf.locator('.pf-left .hs').boundingBox();
    expect(hs.height / h, 'the hero stands big').toBeGreaterThan(0.38);
    // the right column uses the card's width: the medallions spread past half of it
    const [m0, m2] = await Promise.all([pf.getByTestId('profile-medal-time').boundingBox(), pf.getByTestId('profile-medal-rebirths').boundingBox()]);
    expect((m2.x + m2.width - m0.x) / w, 'the medallions spread').toBeGreaterThan(0.4);
    await expectNoLayoutDefects(expect, page, `profile ${w}x${h}`, { scope: '[data-testid="profile-popup"]' });

    await pf.getByTestId('profile-kit').click();
    await expect(pf).toHaveClass(/is-customize/);
    await page.waitForTimeout(400);
    await fills(pf, w, h, { listMayScroll: true });
  });
}
