// e2e/failure-states-render.spec.js — the FAILURE states that empty-states.spec.js does not force (dec12): no internet on
// the menu, the server never answering CREATE / JOIN, a 30 s cold backend, and a screen whose code can't download
// offline. Each is forced with offline emulation or the socket mock (never a production write) at two PC sizes and a
// phone, and must be: on screen, readable (≥ 13px), the house's own words (no raw browser text), and over nothing else.
//   • OFFLINE NOTE — IN the menu's layout (OfflineNote.jsx), not a fixed pill: it used to lie on the CHAIN / FUSE cards
//     on PC and on the UPGRADES / GEARS rail on the phone.
//   • CONNECT LABEL — "WAKING THE SERVER…" stays INSIDE its CREATE / JOIN button (it ran out of the PC CREATE button,
//     clipped at "WAKING THE SERU", and out of the phone's narrow JOIN), and says NO INTERNET when offline.
//   • OFFLINE SCREEN — a screen that can't load offline says YOU'RE OFFLINE, not THIS SCREEN BROKE, and keeps GO BACK.
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu, freezeAnimations } from './support/backendMock.js';
import { modeEntry, menuReady } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';

const SIZES = [[1920, 743], [1366, 625], [390, 844]];
const RELOAD_FLAG = 'taw.chunkReload'; // src/lib/chunkReload.js RELOAD_FLAG_KEY
const WS = /onrender\.com/;
const SHOTS = process.env.FAIL_SHOTS || '';

/** Every visible text inside `sel`: its rendered size (zoom / scale included) and its font. */
const textIn = (page, sel) => page.evaluate((s) => {
  const root = document.querySelector(s);
  if (!root) return null;
  const out = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent.trim();
    const el = n.parentElement;
    if (!t || el.closest('[aria-hidden="true"]')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    const k = el.offsetHeight ? r.height / el.offsetHeight : 1;
    const cs = getComputedStyle(el);
    out.push({ t: t.slice(0, 24), px: parseFloat(cs.fontSize) * Math.min(1, k), font: cs.fontFamily });
  }
  return out;
}, sel);

/** `inner` sits wholly inside `outer` (1px slack). */
const inside = (page, inner, outer) => page.evaluate(([i, o]) => {
  const a = document.querySelector(i); const b = a && a.closest(o);
  if (!a || !b) return 'missing';
  const r = a.getBoundingClientRect(); const q = b.getBoundingClientRect();
  return r.left >= q.left - 1 && r.right <= q.right + 1 && r.top >= q.top - 1 && r.bottom <= q.bottom + 1 ? 'ok' : `${Math.round(r.left)}-${Math.round(r.right)} in ${Math.round(q.left)}-${Math.round(q.right)}`;
}, [inner, outer]);

async function readable(page, sel) {
  const texts = await textIn(page, sel);
  expect(texts, `${sel} rendered`).not.toBeNull();
  for (const x of texts) {
    expect(x.px, `"${x.t}" size`).toBeGreaterThanOrEqual(12.9);
    expect(x.font, `"${x.t}" is a house font`).toMatch(/Bungee|Space Mono/);
  }
}

for (const [W, H] of SIZES) {
  const shot = (page, tag) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${tag}-${W}x${H}.png` }) : null);

  test(`${W}x${H}: OFFLINE — the note sits in the menu's layout, over nothing`, async ({ page, context }) => {
    await page.setViewportSize({ width: W, height: H });
    await installBackendMock(page);
    await gotoMenu(page);
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    const note = page.locator('[data-testid="offline-note"]:visible');
    await expect(note).toHaveCount(1);
    await expect(note).toContainText('WORD BOMB');
    expect(await note.evaluate((el) => getComputedStyle(el).position)).not.toBe('fixed');
    await readable(page, '[data-testid="offline-note"]:not([hidden])');
    const box = await note.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(W + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(H + 1);
    const { overlaps } = await layoutDefects(page);
    expect(overlaps.filter((o) => /OFFLINE/.test(o)), 'the note covers nothing').toEqual([]);
    if (W < 481) { // the phone: the note takes room from the mode rows, never a row (WORD RACE fell below the fold)
      expect(await page.evaluate(() => { const e = document.querySelector('.hp-m-modes'); return e.scrollHeight - e.clientHeight; }), 'all five mode rows still fit').toBeLessThanOrEqual(1);
      const row = await page.locator('.hp-m-row').first().boundingBox();
      expect(row.height, 'a mode row stays a big touch target').toBeGreaterThanOrEqual(44);
    }
    await shot(page, 'offline-menu');
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(note).toHaveCount(0);
  });

  for (const [act, btn] of [['CREATE', '.mode-dialog-btn-create'], ['JOIN', '.mode-dialog-btn-join']]) {
    test(`${W}x${H}: server never answers ${act} — WAKING THE SERVER stays inside its button`, async ({ page }) => {
      await page.setViewportSize({ width: W, height: H });
      await installBackendMock(page, { openDelayMs: 60000 });
      await page.goto('/?portal=1&coldstart=300'); // Homepage's test seam: the cold-start copy after 300 ms, not 4 s
      await menuReady(page);
      await freezeAnimations(page);
      await modeEntry(page, 'word-bomb').first().click();
      await page.locator(btn).click();
      await expect(page.locator(`${btn} .connecting-main`)).toHaveText(/WAKING THE SERVER/, { timeout: 8000 });
      expect(await inside(page, `${btn} .connecting-main`, '.mode-dialog-btn')).toBe('ok');
      expect(await inside(page, `${btn} .connecting-sub`, '.mode-dialog-btn')).toBe('ok');
      await readable(page, `${btn} .connecting`);
      await expect(page.locator('.mode-dialog-close, .kb--close').first(), 'a way out').toBeVisible();
      await shot(page, `cold-${act.toLowerCase()}`);
    });
  }

  test(`${W}x${H}: CREATE with no internet says so (not WAKING THE SERVER)`, async ({ page, context }) => {
    await page.setViewportSize({ width: W, height: H });
    await installBackendMock(page, { openDelayMs: 60000 });
    await gotoMenu(page);
    await modeEntry(page, 'word-bomb').first().click();
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.locator('.mode-dialog-btn-create').click();
    // (merged with main's connect GIVE UP: offline, the wait is skipped and the dialog says NO INTERNET in place of CREATE / JOIN)
    await expect(page.locator('.mode-dialog-gaveup .mdg-title')).toHaveText('NO INTERNET');
    expect(await inside(page, '.mode-dialog-gaveup .mdg-line', '.mode-dialog-gaveup')).toBe('ok');
    await readable(page, '.mode-dialog-gaveup');
    await shot(page, 'offline-create');
  });

  test(`${W}x${H}: a screen that can't load offline says YOU'RE OFFLINE, with GO BACK`, async ({ page, context }) => {
    await page.setViewportSize({ width: W, height: H });
    await installBackendMock(page);
    await gotoMenu(page);
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.locator('[data-nav="profile"]:visible').first().click();
    const panel = page.locator('.screen-boundary');
    await expect(panel).toBeVisible({ timeout: 10000 });
    await expect(panel.locator('.sb-title')).toHaveText('YOU’RE OFFLINE');
    await readable(page, '.screen-boundary .sb-panel');
    await expect(panel.locator('.sb-back')).toHaveText(/GO BACK/);
    await shot(page, 'offline-screen');
    // GO BACK closes the overlay: the menu stays (it used to reload — offline, the browser's own error page)
    await panel.locator('.sb-back').click();
    await expect(panel).toHaveCount(0);
    expect(page.url()).not.toMatch(/^chrome-error/);
    await expect(page.locator('[data-nav="profile"]:visible').first()).toBeVisible();
    // dec14: BACK ONLINE, Chrome may keep that failed download failed for the page's life, so the screen can fail again
    // like a stale build. It must say what happened — CONNECTION BACK, with its reload — never NEW VERSION READY.
    // The app's one guarded reload is marked spent first (chunkReload.js's flag), so a failed reopen shows the boundary
    // instead of reloading straight away.
    await page.evaluate((k) => sessionStorage.setItem(k, '1'), RELOAD_FLAG);
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.locator('[data-nav="profile"]:visible').first().click();
    await expect(panel.or(page.locator('[role="dialog"]')).first()).toBeVisible({ timeout: 10000 });
    if (await panel.count()) {
      await expect(panel.locator('.sb-title')).toHaveText('CONNECTION BACK');
      await expect(panel.locator('.sb-back')).toHaveText(/RELOAD/);
      await readable(page, '.screen-boundary .sb-panel');
      await shot(page, 'connection-back');
    }
  });
}
