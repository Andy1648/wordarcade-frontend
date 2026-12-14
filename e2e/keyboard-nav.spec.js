// e2e/keyboard-nav.spec.js — THE KEYBOARD-ONLY CONTRACT (dec14 audit: Chromebook players tab around, no mouse).
//
// Every overlay a player can open is opened the way a keyboard player opens it (focus the control, press Enter),
// and then:
//   1. focus is INSIDE it;
//   2. 24 Tabs never leave it (the locked preview, claims, contracts, profile, news and the daily wheel all used to
//      walk onto menu buttons hidden under their scrim — a focus ring nobody can see);
//   3. Escape closes it;
//   4. focus comes BACK to the control that opened it (the mode dialog used to drop it on <body>).
// Plus: the house focus ring is a flat outline on every menu stop; the join-code slots show it; the typing field takes
// focus when a round starts; the Word Bomb results card keeps Tab off the board under it; SAT CASE SETUP backs out on
// Escape; a spotlight tip ends on Tab instead of letting focus wander under the dim.
// Runs SEASON 2 (what typeaword.com serves). In-game typing keys are not touched by any of this.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode } from './support/menu.js';
import { boot as wheelBoot, openWheel } from './support/wheelBoot.js';

test.use({ viewport: { width: 1366, height: 768 } });

const ME = 'e2e-player'; // backendMock's connected id

async function bootS2(page, { level = 40, extra = '' } = {}) {
  await installBackendMock(page);
  await page.addInitScript((lv) => {
    try {
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv, f: 0.2, rc: 0, v: 10 }));
      localStorage.setItem('taw.s2.wins', '50000');
      localStorage.setItem('taw.reveal', 'all');
      for (const k of ['gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier', 'init']) localStorage.setItem(`taw.tut.${k}`, '1');
    } catch { /* ignore */ }
  }, level);
  await page.goto(`/?portal=1&season2=1${extra}`);
  await menuReady(page);
  await page.waitForTimeout(400);
}

/** The keyboard way in: put focus on the control and press Enter. Marks it so the return can be checked. */
async function openByKey(page, control) {
  await control.evaluate((el) => {
    document.querySelectorAll('[data-kb-opener]').forEach((e) => e.removeAttribute('data-kb-opener'));
    el.setAttribute('data-kb-opener', '1');
  });
  await control.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
}

/** The top open modal (the last visible aria-modal dialog), tagged data-kb-root. */
async function markTopDialog(page) {
  return page.evaluate(() => {
    document.querySelectorAll('[data-kb-root]').forEach((e) => e.removeAttribute('data-kb-root'));
    const ds = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].filter((e) => e.getClientRects().length);
    const d = ds[ds.length - 1];
    if (!d) return null;
    d.setAttribute('data-kb-root', '1');
    return d.getAttribute('aria-label') || d.className;
  });
}

const focusIn = (page, sel) => page.evaluate((s) => {
  const r = document.querySelector(s);
  return !!r && r.contains(document.activeElement);
}, sel);

/** 24 Tabs (and 6 Shift+Tabs) — every one must land inside root. Returns the stops it visited. */
async function expectTabStaysIn(page, sel) {
  const stops = new Set();
  for (let i = 0; i < 24; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate((s) => {
      const r = document.querySelector(s);
      const a = document.activeElement;
      return { inside: !!r && r.contains(a), d: a ? `${a.tagName}.${typeof a.className === 'string' ? a.className.split(' ')[0] : ''}` : 'none' };
    }, sel);
    expect(at.inside, `Tab #${i + 1} left the dialog for ${at.d}`).toBe(true);
    stops.add(at.d);
  }
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await focusIn(page, sel), `Shift+Tab #${i + 1} left the dialog`).toBe(true);
  }
  return stops;
}

async function expectEscapeReturns(page, sel) {
  await page.keyboard.press('Escape');
  await expect(page.locator(sel)).toHaveCount(0, { timeout: 4000 });
  await expect.poll(() => page.evaluate(() => !!document.activeElement && document.activeElement.matches('[data-kb-opener]')),
    { timeout: 3000, message: 'focus did not come back to the control that opened the dialog' }).toBe(true);
}

// ---- 1. every menu overlay: in, trapped, Escape, back ----
const OVERLAYS = [
  { name: 'mode dialog (WORD BOMB)', open: async (page) => revealMode(page, 'word-bomb') },
  { name: 'locked preview', level: 1, open: async (page) => page.locator('.game-card.locked').first() },
  { name: 'UPGRADES', open: async (page) => page.locator('[data-nav="shop"]:visible').first() },
  { name: 'STATS', open: async (page) => page.locator('[data-nav="stats"]:visible').first() },
  { name: 'REBIRTH', open: async (page) => page.locator('[data-nav="rebirth"]:visible').first() },
  { name: 'LEADERBOARD', open: async (page) => page.locator('[data-nav="leaderboard"]:visible').first() },
  { name: 'ACHIEVEMENTS', open: async (page) => page.locator('[data-nav="achievements"]:visible').first() },
  { name: 'PROFILE', open: async (page) => page.locator('[data-nav="profile"]:visible').first() },
  { name: 'DAILY CONTRACTS', open: async (page) => page.locator('[data-nav="contracts"]:visible, .hp-daily:visible').first() },
  { name: 'NEWS', open: async (page) => page.locator('[data-nav="news"]:visible').first() },
  { name: 'SETTINGS', open: async (page) => page.locator('[data-nav="settings"]:visible').first() },
];

for (const o of OVERLAYS) {
  test(`${o.name}: focus inside, Tab trapped, Escape closes, focus returns`, async ({ page }) => {
    await bootS2(page, { level: o.level ?? 40 });
    await openByKey(page, await o.open(page));
    const label = await markTopDialog(page);
    expect(label, `${o.name} did not open a modal dialog`).toBeTruthy();
    await expect.poll(() => focusIn(page, '[data-kb-root]'), { message: 'focus did not move into the dialog' }).toBe(true);
    const stops = await expectTabStaysIn(page, '[data-kb-root]');
    expect(stops.size).toBeGreaterThan(0);
    await expectEscapeReturns(page, '[data-kb-root]');
  });
}

test('DAILY WHEEL: Tab stays on the wheel, Escape closes back to UPGRADES', async ({ page }) => {
  await wheelBoot(page);
  await openWheel(page);
  const wheel = page.getByTestId('daily-wheel');
  await expect(wheel.getByTestId('wheel-spin')).toBeVisible();
  await expect.poll(() => focusIn(page, '[data-testid="daily-wheel"]')).toBe(true);
  await expectTabStaysIn(page, '[data-testid="daily-wheel"]');
  await page.keyboard.press('Escape');
  await expect(wheel).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement !== document.body), 'focus fell to <body>').toBe(true);
});

test('CREDITS: BACK takes focus, Tab stays on the page, Escape goes back', async ({ page }) => {
  await bootS2(page);
  const link = page.locator('.homepage-credits-link:visible, .hp-m-credits:visible').first();
  await link.focus();
  await page.keyboard.press('Enter');
  await page.locator('.credits-wrap').waitFor();
  await expect.poll(() => focusIn(page, '.credits-wrap')).toBe(true);
  await expectTabStaysIn(page, '.credits-wrap');
  await page.keyboard.press('Escape');
  await expect(page.locator('.credits-wrap')).toHaveCount(0);
  await menuReady(page);
});

// ---- 2. the ring: every menu Tab stop shows a flat, visible outline (no glow) ----
test('menu: every Tab stop wears a visible flat focus ring and is not hidden under anything', async ({ page }) => {
  await bootS2(page);
  const seen = new Set();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const cx = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
      const cy = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
      const hit = document.elementFromPoint(cx, cy);
      return {
        d: `${el.tagName}.${typeof el.className === 'string' ? el.className.split(' ').slice(0, 2).join('.') : ''} ${el.getAttribute('aria-label') || ''}`.slice(0, 80),
        style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) || 0, color: cs.outlineColor,
        onTop: !!hit && (el.contains(hit) || hit.contains(el)),
        inView: r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight,
      };
    });
    if (!f) continue;
    seen.add(f.d);
    expect(f.style, `${f.d}: no focus outline`).toBe('solid');
    expect(f.width, `${f.d}: outline too thin`).toBeGreaterThanOrEqual(2);
    expect(f.color, `${f.d}: transparent outline`).not.toMatch(/rgba\(.*,\s*0\)$|transparent/);
    expect(f.inView && f.onTop, `${f.d}: focused but hidden`).toBe(true);
  }
  expect(seen.size).toBeGreaterThan(8);
});

test('JOIN BY CODE: the invisible code field shows the ring on its slots', async ({ page }) => {
  await bootS2(page);
  await openByKey(page, await revealMode(page, 'word-bomb'));
  const join = page.locator('.mode-dialog-btn-join');
  await join.focus();
  await page.keyboard.press('Enter');
  await page.locator('.browser-wrap').waitFor();
  const input = page.locator('.browser-code-input');
  for (let i = 0; i < 12 && !(await input.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  const ring = await page.locator('.browser-code-slots').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
  });
  expect(ring.style).toBe('solid');
  expect(ring.width).toBeGreaterThanOrEqual(2);
});

// ---- 3. rounds: the typing field takes focus at GO; the results card keeps Tab off the board ----
async function bootRoomAsMe(page, gameType, players) {
  const mock = await installBackendMock(page);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType, hostId: ME, difficultyKey: 'chill', players } });
  await page.locator('.room-wrap').waitFor();
  return mock;
}
const wbPl = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }];
const cbPl = [{ id: ME, name: 'YOU', isHost: true }, { id: 'p2', name: 'RIVAL' }];

test('WORD BOMB: the typing field has focus once the 3-2-1 ends', async ({ page }) => {
  const m = await bootRoomAsMe(page, 'word-bomb', wbPl);
  m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(80);
  m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: wbPl, combo: 'at', usedWords: [], timerSeconds: 30 } });
  await expect(page.locator('.game-input')).toBeFocused({ timeout: 8000 });
});

test('CATEGORY BLITZ: the typing field has focus once the 3-2-1 ends', async ({ page }) => {
  const m = await bootRoomAsMe(page, 'category-blitz', cbPl);
  m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  await page.waitForTimeout(80);
  m.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 60, category: 'FRUITS', categoryId: 'fruits', rerollsRemaining: 1 } });
  await expect(page.locator('.game-input')).toBeFocused({ timeout: 8000 });
});

test('WORD BOMB results: Tab never lands on the board hidden under the card', async ({ page }) => {
  const m = await bootRoomAsMe(page, 'word-bomb', wbPl);
  m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(80);
  m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: wbPl, combo: 'at', usedWords: [], timerSeconds: 30 } });
  await page.waitForTimeout(200);
  m.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
  await page.locator('.game-over-overlay').waitFor();
  await page.waitForTimeout(800);
  let landed = 0;
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab');
    const where = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return 'body';
      if (a.closest('.game-over-overlay')) return 'card';
      if (a.closest('.game-stage')) return 'board';
      return 'other';
    });
    expect(where, 'Tab reached a control under the results card').not.toBe('board');
    if (where === 'card') landed += 1;
  }
  expect(landed, 'no results-card control was reachable').toBeGreaterThan(0);
});

// ---- 4. SAT RUSH CASE SETUP: Escape backs out to the mode pick ----
test('SAT RUSH CASE SETUP: Escape goes back to the mode pick', async ({ page }) => {
  await bootS2(page, { extra: '&satRush=1' });
  await openByKey(page, await revealMode(page, 'sat-rush'));
  const brief = page.getByRole('button', { name: /BRIEFING/ });
  await brief.focus();
  await page.keyboard.press('Enter');
  await page.locator('.sr-setup').waitFor();
  await page.keyboard.press('Escape');
  await expect(page.locator('.sr-setup')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /BRIEFING/ })).toBeVisible();
});

// ---- 5. a spotlight tip ends on Tab (the dim covers every other control) ----
test('GEARS first-visit tip: Tab ends the tip, then Tab stays on the ROLL screen and Escape closes it', async ({ page }) => {
  await installBackendMock(page);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 40, f: 0.2, rc: 0, v: 10 }));
      localStorage.setItem('taw.reveal', 'all');
      for (const k of ['gems', 'power', 'board', 'keyTier', 'init']) localStorage.setItem(`taw.tut.${k}`, '1');
    } catch { /* ignore */ }
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await openByKey(page, page.locator('[data-nav="gears"]:visible').first());
  const tip = page.locator('.ut-overlay');
  if (await tip.isVisible().catch(() => false)) {
    await page.keyboard.press('Tab');
    await expect(tip).toHaveCount(0, { timeout: 3000 });
  }
  const label = await markTopDialog(page);
  expect(label).toBeTruthy();
  await expectTabStaysIn(page, '[data-kb-root]');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-kb-root]')).toHaveCount(0, { timeout: 4000 });
});
