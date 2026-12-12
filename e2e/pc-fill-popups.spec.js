// pc-fill-popups.spec.js — dec12 PC fill, round 3 (Andy: every PC screen as clean and full as the menu): the menu's popups
// on a PC window — DAILY CONTRACTS, the DAILY WHEEL (ready + LANDED), PATCH NOTES (+ after COLLECT) and the REBIRTH screen
// (+ after the hold). At 1920×743 / 1920×1080 each is big (it spans the window, or the wheel / notes take most of it), and
// at 1366×625 / 1280×650 nothing is cut: every part sits inside the window, nothing overlaps or spills (support/overlap.js).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';
import { boot as wheelBoot, openWheel } from './support/wheelBoot.js';
import { expectNoLayoutDefects, layoutDefects } from './support/overlap.js';

const SIZES = [[1920, 743], [1920, 1080], [1366, 625], [1280, 650]];

const box = (page, sel) => page.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; });
/** every visible descendant of `sel` sits inside the window (2px slack for the hard shadows' rounding) */
async function allInside(page, sel, label) {
  const out = await page.evaluate((s) => [...document.querySelectorAll(`${s} *`)].filter((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const c = getComputedStyle(el);
    if (c.visibility === 'hidden' || Number(c.opacity) < 0.05 || el.closest('[aria-hidden="true"]')) return false;
    return r.left < -2 || r.top < -2 || r.right > innerWidth + 2 || r.bottom > innerHeight + 2;
  }).map((el) => String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className)), sel);
  expect(out, `${label}: everything inside the window`).toEqual([]);
}
const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations()
  .filter((a) => { const t = a.effect && a.effect.getTiming(); return t && t.iterations !== Infinity; })
  .map((a) => a.finished.catch(() => 0))));
const noFx = (page) => page.route('**/umami.is/**', (r) => r.abort());

for (const [w, h] of SIZES) {
  const big = w >= 1500;

  test(`@${w}x${h} DAILY CONTRACTS fill the window; the DONE stamp stays off the task`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: w, height: h });
    await noFx(page);
    await installBackendMock(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('cx.seeded')) return;
      sessionStorage.setItem('cx.seeded', '1');
      const d = new Date();
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const dayIdx = Math.floor((Date.now() - d.getTimezoneOffset() * 60000) / 86400000);
      localStorage.setItem('taw.xp', JSON.stringify({ lv: 40, into: 0 }));
      localStorage.setItem('taw.streak', JSON.stringify({ count: 999, lastDay: dayIdx - 1, freezes: 0 }));
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
      localStorage.setItem('taw.reveal', 'all');
      localStorage.setItem('taw.contracts', JSON.stringify({ v: 1, day, picks: ['any-double', 'sat-first', 'ch-run20'], prog: { 'any-double': 3, 'ch-run20': 7 }, seen: {}, done: ['any-double'], rerolled: false, sweep: false, kept: true }));
    });
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await page.locator('[data-nav="contracts"]:visible').click();
    await expect(page.getByTestId('contracts-sheet')).toBeVisible();
    await page.waitForTimeout(400);
    await settle(page);
    const s = await box(page, '.cx3-scale');
    expect(s.w / w, 'the contracts stage spans the window').toBeGreaterThan(0.9);
    expect(s.h / h, 'and its height').toBeGreaterThan(0.9);
    await allInside(page, '[data-testid="contracts-sheet"]', 'contracts');
    // the DONE stamp sits on the art, never on the task line under it
    const hit = await page.evaluate(() => {
      const cell = document.querySelector('.cx3-cell.is-done') || document.querySelector('.kstc-anchor').closest('.kstc');
      const a = cell.querySelector('.kstc-anchor .kstamp, .kstc-anchor > *').getBoundingClientRect();
      const t = cell.querySelector('.cx3-task').getBoundingClientRect();
      return a.bottom > t.top + 4 && a.top < t.bottom && a.right > t.left && a.left < t.right;
    });
    expect(hit, 'the DONE stamp stays off the task text').toBe(false);
    // the kit DONE stamp is two printed layers of one word (kst-cl-in, the off-register ink) — that pair is the stamp, not
    // an overlap
    const d = await layoutDefects(page, { scope: '[data-testid="contracts-sheet"]' });
    const own = /^div\.kst-cl-in "DONE" × div\.kst-cl-in "DONE"/;
    expect(d.overlaps.filter((o) => !own.test(o)), `contracts ${w}x${h}: overlaps`).toEqual([]);
    expect(d.spills, `contracts ${w}x${h}: spills`).toEqual([]);
    expect(d.offscreen, `contracts ${w}x${h}: off screen`).toEqual([]);
    expect(d.hscroll).toBe(false);
  });

  test(`@${w}x${h} the DAILY WHEEL is big, ready and LANDED, nothing cut`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await noFx(page);
    await wheelBoot(page, { slot: 2, streak: 4 });
    await openWheel(page);
    await expect(page.locator('.dw')).toBeVisible();
    await settle(page);
    const p = await box(page, '.dw');
    expect(p.h / h, 'the wheel panel takes the window height').toBeGreaterThan(0.8);
    await allInside(page, '.dw-scrim', 'wheel ready');
    await page.getByTestId('wheel-spin').click();
    await expect(page.getByTestId('wheel-result')).toBeVisible({ timeout: 20_000 });
    await settle(page);
    await allInside(page, '.dw-scrim', 'wheel landed');
    const r = await box(page, '[data-testid="wheel-result"]');
    expect(r.h, 'the result card reads big').toBeGreaterThanOrEqual(big ? 90 : 70);
    await expectNoLayoutDefects(expect, page, `wheel landed ${w}x${h}`, { scope: '.dw' });
  });

  test(`@${w}x${h} PATCH NOTES are big and COLLECT stays on screen, before and after`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: w, height: h });
    await noFx(page);
    await installBackendMock(page, { patchNotes: true });
    await page.addInitScript(() => {
      if (sessionStorage.getItem('pn.seeded')) return;
      sessionStorage.setItem('pn.seeded', '1');
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1');
      localStorage.setItem('taw.reveal', 'all');
    });
    await page.goto('/?portal=1&season2=1');
    const pn = page.getByTestId('patch-notes');
    await expect(pn).toBeVisible({ timeout: 15_000 });
    await settle(page);
    const panel = await box(page, '.pn-panel');
    expect(panel.h / h, 'the notes take most of the window height').toBeGreaterThan(big ? 0.75 : 0.85);
    await allInside(page, '[data-testid="patch-notes"]', 'patch notes');
    await page.getByTestId('patch-notes-collect').click();
    await expect(pn).toHaveAttribute('data-phase', 'done', { timeout: 10_000 });
    await settle(page);
    await allInside(page, '[data-testid="patch-notes"]', 'patch notes done');
    await expectNoLayoutDefects(expect, page, `patch notes ${w}x${h}`, { scope: '.pn-panel' });
  });

  test(`@${w}x${h} REBIRTH fills the window, before and after the hold`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: w, height: h });
    await noFx(page);
    const SECRET = 'e'.repeat(48);
    await installBackendMock(page);
    await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; });
    const row = { id: 'me-rb', username: 'Holder', level: 9999, rebirths: 4, lifetime_words: 4000, lifetime_letters: 20000, wins_per_word: 0, econ: 13 };
    await mockBoard(page, [], { caps: true, shared: { rows: [row], secrets: new Map([[SECRET, row.id]]), saves: new Map() }, econ: true, boardEcon: true, rebirth: {}, season2: true });
    await page.addInitScript(({ secret, id }) => {
      if (sessionStorage.getItem('rb.seeded')) return;
      sessionStorage.setItem('rb.seeded', '1');
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1');
      localStorage.setItem('taw.lb.profile', JSON.stringify({ id, username: 'Holder' }));
      localStorage.setItem('taw.lb.secret', secret);
      localStorage.setItem('taw.econ', '12');
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 9999, f: 0, rc: 4, v: 10 }));
      localStorage.setItem('taw.s2.rebirths', '4');
      localStorage.setItem('taw.mastery', JSON.stringify({ 'word-bomb': 30 }));
    }, { secret: SECRET, id: row.id });
    await page.goto('/?portal=1&season2=1');
    await navControl(page, 'rebirth').click();
    await page.locator('.rb2').waitFor();
    await settle(page);
    for (const phase of ['before', 'after']) {
      const s = await box(page, '.rb2-scale');
      expect(s.w / w, `${phase}: the rebirth stage spans the window`).toBeGreaterThan(0.9);
      await allInside(page, '.rb2', `rebirth ${phase}`);
      await expectNoLayoutDefects(expect, page, `rebirth ${phase} ${w}x${h}`, { scope: '.rb2' });
      if (phase === 'before') {
        const b = await page.locator('.rb2-hold').boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(1300);
        await page.mouse.up();
        await expect(page.getByTestId('rb2-now')).toHaveText('R5', { timeout: 10_000 });
        await page.waitForTimeout(500);
        await settle(page);
      }
    }
  });
}
