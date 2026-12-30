// e2e/offline-note-fit.spec.js — the menu's OFFLINE note (dec29) lives IN the menu's layout and covers nothing.
// It used to be a position:fixed pill App.jsx mounted bottom-centre over the menu, with its own coordinates (the
// orphan-fixed-UI trap CLAUDE.md names): offline it lay on the mode cards / the phone's rail. Now, at every size:
//   • offline, the note is on screen, readable (≥ 13px), and overlaps no card, button or nav item;
//   • online, it renders nothing — the menu neither scrolls nor shifts compared with before it existed.
import { test, expect } from '@playwright/test';
import { installBackendMock, freezeAnimations } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';

const SIZES = [[1920, 1080], [1366, 768], [390, 844], [360, 640]];
const SHOTS = process.env.OFFLINE_SHOTS || '';

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(String(e)));
  await installBackendMock(page);
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    window.__TAW_LUCKY = 'off';
    window.__TAW_RARE_POP = 'off';
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.waitForTimeout(1200);
}

/** Every visible interactive / card element's box, so "covers nothing" is checked by geometry, not by a list. */
const targets = (page) => page.evaluate(() => {
  const sel = 'button, a[href], [role="button"], input, .hp-card, .mode-card, .hp-m-row, .kb-rwrap, .hp-gear';
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.closest('[data-testid="offline-note"]')) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    out.push({ name: (el.getAttribute('aria-label') || el.textContent || el.className || '').toString().trim().slice(0, 40), x: r.left, y: r.top, w: r.width, h: r.height });
  }
  return out;
});

for (const [w, h] of SIZES) {
  const at = `${w}x${h}`;
  test(`${at} offline: the OFFLINE note sits in the menu's layout and covers no card, button or nav item`, async ({ page, context }) => {
    await boot(page, w, h);
    const before = await page.evaluate(() => ({ sh: document.scrollingElement.scrollHeight, ih: innerHeight }));
    await context.setOffline(true);
    const note = page.getByTestId('offline-note').locator('visible=true').first();
    await expect(note).toBeVisible();
    await expect(note).toContainText('OFFLINE');
    await expect(note).toContainText(/WORD BOMB/);
    await page.waitForTimeout(400);
    await freezeAnimations(page);
    // in the layout, not an orphan fixed pill
    expect(await note.evaluate((el) => { for (let n = el; n && !n.classList.contains('app-viewport'); n = n.parentElement) if (getComputedStyle(n).position === 'fixed') return n.className || n.tagName; return null; }),
      'no position:fixed between the note and the app viewport').toBeNull();
    const nb = await note.boundingBox();
    expect(nb.x).toBeGreaterThanOrEqual(0);
    expect(nb.y).toBeGreaterThanOrEqual(0);
    expect(nb.x + nb.width).toBeLessThanOrEqual(w + 1);
    expect(nb.y + nb.height, 'the note is inside the viewport').toBeLessThanOrEqual(h + 1);
    const sizes = await note.evaluate((el) => [...el.querySelectorAll('*')].concat(el).map((n) => parseFloat(getComputedStyle(n).fontSize) * (n.getBoundingClientRect().height / (n.offsetHeight || 1))));
    expect(Math.min(...sizes), 'note text ≥ 13px as rendered').toBeGreaterThanOrEqual(12.9);
    const hits = (await targets(page)).filter((t) => t.x < nb.x + nb.width - 1 && nb.x < t.x + t.w - 1 && t.y < nb.y + nb.height - 1 && nb.y < t.y + t.h - 1);
    expect(hits, 'nothing interactive under the note').toEqual([]);
    const d = await layoutDefects(page);
    expect(d.overlaps, 'no overlaps offline').toEqual([]);
    expect(d.spills, 'no spills offline').toEqual([]);
    expect(d.hscroll, 'no sideways scroll').toBe(false);
    const after = await page.evaluate(() => document.scrollingElement.scrollHeight);
    expect(after, 'offline adds no page scroll').toBeLessThanOrEqual(Math.max(before.sh, before.ih) + 1);
    expect(page.errs).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/offline-${at}.png` });
    await context.setOffline(false);
    await expect(page.getByTestId('offline-note')).toHaveCount(0);
  });
}

// dec29: ≥ 1200 the note shares the right column with the bottom-aligned boost dock. Under the room list, three running
// boosts stacked their timers over it; in the list's slot it reaches no lower than the list does online.
for (const [w, h] of [[1280, 610], [1366, 625], [1366, 768], [1920, 743], [1920, 1080]]) {
  test(`${w}x${h} offline with three boosts running: no boost timer touches the OFFLINE note`, async ({ page, context }) => {
    await page.addInitScript(() => {
      const T = Date.now();
      localStorage.setItem('taw.boost', JSON.stringify({ mult: 10, until: T + 280000 }));
      localStorage.setItem('taw.s2.boost2', JSON.stringify({ mult: 3, until: T + 200000 }));
      localStorage.setItem('taw.frenzyUntil', String(T + 150000));
    });
    await boot(page, w, h);
    const tiles = () => page.evaluate(() => [...document.querySelectorAll('.bd-tile')].map((t) => t.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height })));
    await expect.poll(async () => (await tiles()).length, { timeout: 10000 }).toBe(3);
    await context.setOffline(true);
    const note = page.getByTestId('offline-note').locator('visible=true').first();
    await expect(note).toBeVisible();
    await page.waitForTimeout(400);
    await freezeAnimations(page);
    const nb = await note.boundingBox();
    const hits = (await tiles()).filter((t) => t.x < nb.x + nb.width - 1 && nb.x < t.x + t.w - 1 && t.y < nb.y + nb.height - 1 && nb.y < t.y + t.h - 1);
    expect(hits, 'no boost timer on the note').toEqual([]);
    expect(page.errs).toEqual([]);
    await context.setOffline(false);
  });
}
