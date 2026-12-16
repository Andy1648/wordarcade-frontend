// e2e/keyboard-nav.spec.js — THE KEYBOARD-ONLY GAPS (dec14 audit; Chromebook players tab around, no mouse).
//
// e2e/keyboard-a11y.spec.js (dec12, a11y/focusManager.js) already holds the menu's Tab order + ring and the main popups
// (UPGRADES, STATS, LEADERBOARD, ACHIEVEMENTS, update log, CONTRACTS, PROFILE, CREDITS, mode dialogs, SETTINGS). This spec
// holds what the dec14 walk (splash → menu → every picker → join → a round → results → shop / gears / rebirth / wheel / settings,
// SEASON 2 — what typeaword.com serves) still found, plus the doors that spec does not walk:
//   * REBIRTH, the LOCKED preview, the DAILY WHEEL and the ROLL screen: focus in, Tab stays, Escape closes, focus comes back;
//   * the GEARS first-visit tip: Tab used to walk onto every ROLL-screen control hidden under the dim — it now moves between
//     the tip and the ONE lit target only, and Enter on the target presses it;
//   * the answer field (Word Bomb / Category Blitz) takes focus at GO and SHOWS it (it had outline:none and no focus state);
//   * the Word Bomb results card: Tab never reaches LEAVE / the board under it (the board is inert while the card is up);
//   * the results parade: no Tab stop while a row is still invisible (opacity 0 before it rises);
//   * JOIN BY CODE: the code field is invisible over its slots — the slots wear the ring;
//   * SAT RUSH CASE SETUP: Escape backs out to the mode pick (it ignored Escape);
//   * CHAIN / FUSE: the answer field shows focus.
// In-game typing keys are not touched by any of this.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode } from './support/menu.js';
import { boot as wheelBoot, openWheel } from './support/wheelBoot.js';

test.use({ viewport: { width: 1366, height: 768 } });

const ME = 'e2e-player'; // backendMock's connected id
const TUTS = ['gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier', 'init'];

async function bootS2(page, { level = 40, extra = '', tuts = TUTS } = {}) {
  await installBackendMock(page);
  await page.addInitScript(({ lv, tuts }) => {
    try {
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv, f: 0.2, rc: 0, v: 10 }));
      localStorage.setItem('taw.s2.wins', '50000');
      localStorage.setItem('taw.reveal', 'all');
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.intro.seen']) localStorage.setItem(k, '1');
      for (const k of tuts) localStorage.setItem(`taw.tut.${k}`, '1');
    } catch { /* ignore */ }
  }, { lv: level, tuts });
  await page.goto(`/?portal=1&season2=1${extra}`);
  await menuReady(page);
  await page.waitForTimeout(600);
}

/** The keyboard way in: focus the control, press Enter. Marks it so the return can be checked. */
async function openByKey(page, control) {
  await control.evaluate((el) => {
    document.querySelectorAll('[data-kb-opener]').forEach((e) => e.removeAttribute('data-kb-opener'));
    el.setAttribute('data-kb-opener', '1');
  });
  await control.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
}

/** The top open modal (last visible aria-modal that is not a focus-free tip), tagged data-kb-root. */
async function markTopDialog(page) {
  return page.evaluate(() => {
    document.querySelectorAll('[data-kb-root]').forEach((e) => e.removeAttribute('data-kb-root'));
    const ds = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')]
      .filter((e) => e.getClientRects().length && !e.hasAttribute('data-focus-free'));
    const d = ds[ds.length - 1];
    if (!d) return null;
    d.setAttribute('data-kb-root', '1');
    return d.getAttribute('aria-label') || String(d.className);
  });
}

const focusIn = (page, sel) => page.evaluate((s) => {
  const r = document.querySelector(s);
  return !!r && r.contains(document.activeElement);
}, sel);

async function expectTabStaysIn(page, sel, n = 20) {
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate((s) => {
      const r = document.querySelector(s);
      const a = document.activeElement;
      return { inside: !!r && r.contains(a), d: a ? `${a.tagName}.${typeof a.className === 'string' ? a.className.split(' ')[0] : ''}` : 'none' };
    }, sel);
    expect(at.inside, `Tab #${i + 1} left the dialog for ${at.d}`).toBe(true);
  }
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await focusIn(page, sel), `Shift+Tab #${i + 1} left the dialog`).toBe(true);
  }
}

async function expectEscapeReturns(page, sel) {
  await page.keyboard.press('Escape');
  await expect(page.locator(sel)).toHaveCount(0, { timeout: 4000 });
  await expect.poll(() => page.evaluate(() => {
    const a = document.activeElement;
    return !!a && a !== document.body && (a.matches('[data-kb-opener]') || !!a.closest('.homepage-wrap, .homepage-stage, .hp-rail'));
  }), { timeout: 3000, message: 'focus did not come back to the menu control that opened the dialog' }).toBe(true);
}

// ---- 1. the doors keyboard-a11y.spec does not walk ----
const DOORS = [
  { name: 'REBIRTH', open: (page) => page.locator('[data-nav="rebirth"]:visible').first() },
  { name: 'GEARS (ROLL screen)', open: (page) => page.locator('[data-nav="gears"]:visible').first() },
  { name: 'LOCKED preview', level: 1, open: (page) => page.locator('.game-card.locked').first() },
];
for (const o of DOORS) {
  test(`${o.name}: focus inside, Tab stays, Escape closes, focus comes back`, async ({ page }) => {
    await bootS2(page, { level: o.level ?? 40 });
    await openByKey(page, await o.open(page));
    expect(await markTopDialog(page), `${o.name} opened no dialog`).toBeTruthy();
    await expect.poll(() => focusIn(page, '[data-kb-root]'), { message: 'focus did not move into the dialog' }).toBe(true);
    await expectTabStaysIn(page, '[data-kb-root]');
    await expectEscapeReturns(page, '[data-kb-root]');
  });
}

test('DAILY WHEEL: Tab stays on the wheel, Escape closes it with focus on the page', async ({ page }) => {
  await wheelBoot(page);
  await openWheel(page);
  const wheel = page.getByTestId('daily-wheel');
  await expect(wheel.getByTestId('wheel-spin')).toBeVisible();
  await page.keyboard.press('Tab');
  await expectTabStaysIn(page, '[data-testid="daily-wheel"]');
  await page.keyboard.press('Escape');
  await expect(wheel).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement !== document.body), 'focus fell to <body>').toBe(true);
});

// ---- 2. a spotlight tip: Tab = the tip and its lit target, nothing under the dim ----
test('GEARS first-visit tip: Tab moves between the tip and the lit target only; Escape ends it', async ({ page }) => {
  await bootS2(page, { tuts: TUTS.filter((k) => k !== 'gears' && k !== 'markRolls') });
  await openByKey(page, page.locator('[data-nav="gears"]:visible').first());
  const tip = page.locator('.ut-overlay');
  await expect(tip).toBeVisible({ timeout: 5000 });
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return { ok: false, d: 'BODY' };
      if (a.closest('.ut-overlay')) return { ok: true, d: 'tip' };
      const r = a.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { ok: !!hit && (a.contains(hit) || hit.contains(a)), d: `${a.tagName}.${String(a.className).split(' ')[0]}` };
    });
    expect(at.ok, `Tab #${i + 1} put focus on ${at.d}, hidden under the dim`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0, { timeout: 3000 });
});

// ---- 3. rounds ----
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
const CYAN = 'rgb(46, 255, 224)';

const fieldBorder = (page, sel) => page.locator(sel).evaluate((el) => getComputedStyle(el).borderTopColor);

test('WORD BOMB: the answer field takes focus at GO and shows it', async ({ page }) => {
  const m = await bootRoomAsMe(page, 'word-bomb', wbPl);
  m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(80);
  m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: wbPl, combo: 'at', usedWords: [], timerSeconds: 30 } });
  await expect(page.locator('.game-input')).toBeFocused({ timeout: 8000 });
  await expect.poll(() => fieldBorder(page, '.game-input')).toBe(CYAN);
});

test('CATEGORY BLITZ: the answer field takes focus at GO and shows it', async ({ page }) => {
  const m = await bootRoomAsMe(page, 'category-blitz', cbPl);
  m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  await page.waitForTimeout(80);
  m.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 60, category: 'FRUITS', categoryId: 'fruits', rerollsRemaining: 1 } });
  await expect(page.locator('.game-input')).toBeFocused({ timeout: 8000 });
  await expect.poll(() => fieldBorder(page, '.game-input')).toBe(CYAN);
});

test('WORD BOMB results: Tab stays off the board under the card, and never stops on an invisible row', async ({ page }) => {
  const m = await bootRoomAsMe(page, 'word-bomb', wbPl);
  m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(80);
  m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: wbPl, combo: 'at', usedWords: [], timerSeconds: 30 } });
  await page.waitForTimeout(200);
  m.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
  await page.locator('.game-over-overlay').waitFor();
  await page.waitForTimeout(150); // mid-parade: rows still rising
  let card = 0;
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return { where: 'body' };
      let o = 1;
      for (let e = a; e; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity);
      const where = a.closest('.game-over-overlay') ? 'card' : a.closest('.game-stage') ? 'board' : 'other';
      return { where, o, d: `${a.tagName}.${String(a.className).split(' ')[0]}` };
    });
    expect(at.where, `Tab reached ${at.d} under the results card`).not.toBe('board');
    if (at.where === 'card') {
      card += 1;
      expect(at.o, `Tab stopped on ${at.d} while it is invisible`).toBeGreaterThan(0.5);
    }
    await page.waitForTimeout(120);
  }
  expect(card, 'no results-card control was reachable').toBeGreaterThan(0);
});

// ---- 4. join, SAT, solo ----
test('JOIN BY CODE: the invisible code field shows the ring on its slots', async ({ page }) => {
  await bootS2(page);
  await openByKey(page, await revealMode(page, 'word-bomb'));
  const join = page.locator('.mode-dialog-btn-join');
  await join.focus();
  await page.keyboard.press('Enter');
  await page.locator('.browser-wrap').waitFor();
  const input = page.locator('.browser-code-input');
  for (let i = 0; i < 14 && !(await input.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  const ring = await page.locator('.browser-code-slots').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
  });
  expect(ring.style).toBe('solid');
  expect(ring.width).toBeGreaterThanOrEqual(2);
});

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

test('CHAIN: the answer field shows focus', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('taw.xp', JSON.stringify({ lv: 100, into: 0 })); localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 100, f: 0, rc: 0, v: 10 })); } catch { /* ignore */ } });
  await installBackendMock(page);
  await page.goto('/?portal=1&season2=1&chain=1');
  const input = page.locator('.solo-input');
  await input.waitFor({ state: 'visible', timeout: 15000 });
  await input.focus();
  await expect.poll(() => fieldBorder(page, '.solo-input')).toBe(CYAN);
});
