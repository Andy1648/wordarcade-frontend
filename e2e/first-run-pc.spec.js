// e2e/first-run-pc.spec.js — a brand-new visitor's first steps at PC sizes (dec12, Andy: every PC screen as clean as the
// menu). The Dec 12 menu fills the screen, so the rows above and below the tour's targets are all cards: step 1's caption
// (TYPE ANYTHING = XP) printed on the cards' art, step 2's (PLAY GAMES = WINS) on the CHAIN / FUSE unlock plaques — or,
// at 1920x743, across the level bar. And the first-roll tip shrank to its 18px floor in the short band above ROLL.
// At each size this FAILS on: a tour caption over its target, over any text or control of the menu, or off the screen;
// the first-roll tip under 26px or over the reel.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const SIZES = [[1920, 743], [1366, 768], [1366, 625], [1920, 1080], [1280, 650]];

// the caption's box against the ring, the screen, and every visible text box / control in the menu
const captionDefects = (page) => page.evaluate(() => {
  const cap = document.querySelector('.spotlight-caption');
  const hole = document.querySelector('.spotlight-hole');
  if (!cap || !hole) return ['no caption'];
  const c = cap.getBoundingClientRect();
  const out = [];
  if (getComputedStyle(cap).visibility === 'hidden') out.push('caption hidden');
  if (c.left < 0 || c.top < 0 || c.right > innerWidth || c.bottom > innerHeight) out.push('caption off screen');
  const hit = (b, tol = 2) => Math.min(c.right, b.right) - Math.max(c.left, b.left) > tol && Math.min(c.bottom, b.bottom) - Math.max(c.top, b.top) > tol;
  if (hit(hole.getBoundingClientRect())) out.push('caption on its target');
  const root = document.querySelector('.homepage-stage');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.textContent.trim() || cap.contains(t.parentElement)) continue;
    if (t.parentElement.checkVisibility && !t.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = document.createRange();
    r.selectNodeContents(t);
    for (const b of r.getClientRects()) if (b.width > 0 && hit(b)) { out.push(`caption on "${t.textContent.trim().slice(0, 20)}"`); break; }
  }
  for (const el of root.querySelectorAll('button, [role="button"]')) {
    const b = el.getBoundingClientRect();
    if (b.width > 0 && hit(b)) out.push(`caption on a control: ${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20)}`);
  }
  return [...new Set(out)];
});

for (const [w, h] of SIZES) {
  test(`${w}x${h}: the first-run tour's captions sit clear of their targets and of the menu`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/umami.is/**', (r) => r.abort());
    await installBackendMock(page);
    await page.goto('/?portal=1'); // a fresh context: no storage, so the tour runs
    await menuReady(page);
    // step 1 — TYPE ANYTHING = XP, on the level bar
    await expect(page.locator('.spotlight-caption')).toContainText('TYPE ANYTHING', { timeout: 15_000 });
    await page.waitForTimeout(800); // the caption's pop
    expect(await captionDefects(page), 'step 1').toEqual([]);
    // step 2 — PLAY GAMES = WINS, on the WORD BOMB card
    await page.keyboard.press('a');
    await expect(page.locator('.spotlight-caption')).toContainText('PLAY GAMES', { timeout: 15_000 });
    await page.waitForTimeout(800);
    expect(await captionDefects(page), 'step 2').toEqual([]);
  });

  test(`${w}x${h}: the first-roll tip reads big and stays off the reel`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/umami.is/**', (r) => r.abort());
    await installBackendMock(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('r.seeded')) return;
      sessionStorage.setItem('r.seeded', '1');
      localStorage.setItem('taw.seenMenu', '1');
      localStorage.setItem('taw.seenMenuSpotlight', '1');
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 10, f: 0.1, rc: 0, v: 10 }));
      for (const k of ['init', 'gems', 'power', 'gears', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    });
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await page.locator('.hp-nav.is-gears').first().click();
    const line = page.locator('.ut-line');
    await expect(line).toContainText('TAP ROLL', { timeout: 15_000 });
    await page.waitForTimeout(600);
    const m = await line.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const reel = [...document.querySelectorAll('.rs-reel')].find((n) => n.getBoundingClientRect().width > 0).getBoundingClientRect();
      const roll = document.querySelector('.rs-roll').getBoundingClientRect();
      return { px: parseFloat(getComputedStyle(el).fontSize), overReel: r.top < reel.bottom - 1, overRoll: r.bottom > roll.top + 1, inside: r.left >= 0 && r.right <= innerWidth };
    });
    expect(m, JSON.stringify(m)).toMatchObject({ overReel: false, overRoll: false, inside: true });
    expect(m.px, 'the tip\'s font size').toBeGreaterThanOrEqual(26);
  });
}
