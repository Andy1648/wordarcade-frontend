// e2e/back-close-consistency.spec.js — ONE way back, ONE close (dec12 back/close sweep). Every screen used to draw its
// own: ‹ MENU on a yellow tab, ← MENU in a dark box, ← BACK in a cyan hairline, ← LEAVE in red, CLOSE in pink, ✕ …
// Now:
//   - BACK TO MENU / BACK / ROLL = the kit arrow hull (KitBackButton, .kb--back), one size: 56px tall on a PC, 48px on
//     a phone (≥44px), 184:76 — and on a BIG screen it grows with the window (dec18: 79px at 1920x1080, capped at 84);
//   - LEAVE (the room) = the same hull in red (.kb--back-leave);
//   - CLOSE A POPUP = the pink ✕ square (KitCloseButton, .kb--close), 52px (44px on a phone; 73px at 1920x1080, capped at 78).
// Size = the DRAWN size (dec15 sweep 2: a screen that scales its whole stage passes the factor as --kb-stage and the control
// divides by it — the lobby's back drew 71px tall and the room's LEAVE 36px at 1093x614 before). For every top-level screen at
// 1366x625, 1920x743, 1093x614 and 390x844: its control is that component, drawn at exactly that size, fully on screen, and
// overlapping nothing else in its header (no button, tab, heading or input of its own screen). The way back is the hull
// labelled with where it goes (MENU / ROLL; LEAVE for the room), in the top-left; a popup's ✕ is in its top-right.
// Esc does what the control does: every menu screen and popup closes on it, CREATE and JOIN included (room: Esc never leaves).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode, isPhoneMenu } from './support/menu.js';

const SIZES = [[1366, 625], [1920, 743], [1093, 614], [390, 844], [1920, 1080]];

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  const mock = await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => {
    if (sessionStorage.getItem('bcc')) return; sessionStorage.setItem('bcc', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    for (const [k, v] of Object.entries({
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.reveal': 'all', 'taw.seen.patch': '2026-12-31', 'taw.s2.welcome': JSON.stringify({ st: 'done' }),
      'taw.s2.xp': JSON.stringify({ lv: 87, f: 0.6, rc: 12, v: 10 }), 'taw.s2.rebirths': '12',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: 184250, peak: 60, streak: 3, mig: 1 }),
      'taw.lb.profile': JSON.stringify({ id: 'e2e-player', username: 'BETTERTHANANDYXX' }),
    })) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.evaluate(() => document.fonts.ready);
  return mock;
}

const nav = (id) => async (page) => { await page.locator(`[data-nav="${id}"]:visible`).first().click(); };
const SCREENS = [
  { name: 'UPGRADES', kind: 'back', open: nav('shop') },
  { name: 'GEARS', kind: 'back', open: nav('gears') },
  { name: 'INDEX', kind: 'back', open: async (page) => { await nav('gears')(page); await page.locator('[data-testid="roll-index"]').click(); } },
  { name: 'REBIRTH', kind: 'back', open: nav('rebirth') },
  { name: 'STATS', kind: 'back', open: nav('stats') },
  { name: 'ACHIEVEMENTS', kind: 'back', open: nav('achievements') },
  { name: 'CONTRACTS', kind: 'back', open: nav('contracts') },
  { name: 'LEADERBOARD', kind: 'back', open: nav('leaderboard') },
  { name: 'SETTINGS', kind: 'close', open: nav('settings') },
  { name: 'PROFILE', kind: 'close', open: nav('profile') },
  { name: 'MODE DIALOG', kind: 'close', open: async (page) => { await (await revealMode(page, 'word-bomb')).click(); } },
  { name: 'CREATE (name)', kind: 'back', open: async (page) => { await (await revealMode(page, 'word-bomb')).click(); await page.locator('.mode-dialog-btn-create').click(); } },
  { name: 'JOIN (rooms)', kind: 'back', open: async (page) => { await (await revealMode(page, 'word-bomb')).click(); await page.locator('.mode-dialog-btn-join').click(); } },
  {
    name: 'ROOM', kind: 'leave', open: async (page, mock) => {
      await (await revealMode(page, 'word-bomb')).click();
      await page.locator('.mode-dialog-btn-create').click();
      await page.locator('#player-name-input').fill('WordWizard99');
      await page.locator('.lobby-continue-btn').click();
      await mock.waitForSent('create_room');
      mock.pushToClient({ type: 'room_update', payload: { code: 'ABCDE', gameType: 'word-bomb', hostId: 'e2e-player', difficultyKey: 'chill', players: [{ id: 'e2e-player', name: 'WordWizard99', lives: 3 }, { id: 'p1', name: 'FRIEND1', lives: 3 }] } });
      await page.locator('.room-box').waitFor({ state: 'visible' });
    },
  },
  { name: 'MODE CHAIN', kind: 'close', open: async (page) => { await (await revealMode(page, 'chain')).click(); } },
  { name: 'DAILY WHEEL', kind: 'close', open: async (page) => { await nav('shop')(page); await page.getByTestId('daily-spin-card').click(); } },
  {
    name: 'CREDITS', kind: 'back', open: async (page) => {
      const link = page.locator(isPhoneMenu(page) ? '.hp-m-credits' : '.homepage-credits-link');
      if (await link.filter({ visible: true }).count()) { await link.filter({ visible: true }).first().click(); return; }
      await nav('settings')(page);
      await page.locator('.sp-credits').click();
    },
  },
];

const SEL = { back: '.kb--back:not(.kb--back-leave)', leave: '.kb--back.kb--back-leave', close: '.kb--close' };

for (const [w, h] of SIZES) {
  const phone = w <= 560;
  // BIG SCREENS (dec18): past 1366x768 the hull grows with the window like the screens around it — 56 by the smaller of
  // the width / height ratios (KitButton.css: clamp(56px, min(4.1vw, 7.29vh), 84px)); 1920x743 is height-bound, so 56
  const backH = phone ? 48 : Math.min(84, Math.max(56, Math.min(w * 0.041, h * 0.0729)));
  const closeS = phone ? 44 : Math.min(78, Math.max(52, Math.min(w * 0.03807, h * 0.06771))); // the ✕ grows the same way (52 → 73 at 1920x1080)
  for (const s of SCREENS) {
    test(`${w}x${h} ${s.name}: the house ${s.kind} control, one size, on screen, clear of its header`, async ({ page }) => {
      test.setTimeout(60_000);
      const mock = await boot(page, w, h);
      await s.open(page, mock);
      await page.waitForTimeout(1200);
      await page.locator('.ovsk-overlay').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
      const ctl = page.locator(SEL[s.kind]).filter({ visible: true }).last();
      await expect(ctl, `${s.name} draws the house ${s.kind} control`).toBeVisible();
      await page.waitForTimeout(400); // entrance one-shots settle
      // and under a loaded CI box the dialog's entrance scale can still be running: wait until no finite animation is
      // (the ✕ measured 49.9 of 52 mid-scale at 1920x743 with 2 workers)
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming?.().iterations === Infinity), null, { timeout: 5000 }).catch(() => {});
      if (process.env.BCC_SHOTS) await page.screenshot({ path: `${process.env.BCC_SHOTS}/${s.name.replace(/\W+/g, '-').toLowerCase()}-${w}x${h}.png` });
      const m = await ctl.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const root = el.closest('[role="dialog"], .lobby-wrap, .browser-wrap, .credits-wrap, .room-wrap') || document.body;
        const hits = [];
        for (const o of root.querySelectorAll('button, a, input, h1, h2, h3, [role="tab"], [class$="-title"]')) {
          if (o === el || o.contains(el) || el.contains(o)) continue;
          const c = getComputedStyle(o);
          if (c.visibility === 'hidden' || c.display === 'none' || Number(c.opacity) < 0.05) continue;
          // a heading is its TEXT (its box ∩ its text range), not its grid cell — a centred title's box can span the header
          let q = o.getBoundingClientRect();
          if (q.width < 3 || q.height < 3) continue; // visually hidden (screen-reader text)
          if (/^H[1-3]$/.test(o.tagName) || /-title\b/.test(String(o.className))) { const g = document.createRange(); g.selectNodeContents(o); const k = g.getBoundingClientRect(); q = { left: Math.max(q.left, k.left), right: Math.min(q.right, k.right), top: Math.max(q.top, k.top), bottom: Math.min(q.bottom, k.bottom), width: 9, height: 9 }; }
          if (!q.width || !q.height) continue;
          const ox = Math.min(r.right, q.right) - Math.max(r.left, q.left);
          const oy = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
          if (ox > 2 && oy > 2) hits.push(`${o.tagName.toLowerCase()}.${String(o.className).split(' ')[0]} "${(o.textContent || '').trim().slice(0, 20)}"`);
        }
        const pr = (el.closest('[role="dialog"], .lobby-box, .browser-box, .credits-box, .room-box') || document.body).getBoundingClientRect();
        const cr = (r.top - pr.top < pr.bottom - r.bottom ? 'top' : 'bottom') + '-' + (r.left - pr.left < pr.right - r.right ? 'left' : 'right');
        const label = (el.textContent || '').replace(/\s+/g, ' ').trim().toUpperCase();
        return { w: el.offsetWidth, h: el.offsetHeight, rw: r.width, rh: r.height, l: r.left, t: r.top, r: r.right, b: r.bottom, hits, cr, label };
      });
      if (s.kind === 'close') {
        expect(Math.abs(m.rw - closeS), `${s.name} ✕ drawn width ${m.rw.toFixed(1)}`).toBeLessThan(1.5);
        expect(Math.abs(m.rh - closeS), `${s.name} ✕ drawn height ${m.rh.toFixed(1)}`).toBeLessThan(1.5);
        expect(m.cr, `${s.name} ✕ sits in its panel's top-right (${m.cr})`).toBe('top-right');
      } else {
        // + the hull's width × sin 0.5°: the lobby / room box LEANS 0.5°, and its bounding rect counts that (dec18: a 79px
        // hull's rect reads 80.4 tall at 1920x1080; at 56px the lean stays inside the old 1.5)
        expect(Math.abs(m.rh - backH), `${s.name} back drawn height ${m.rh.toFixed(1)}`).toBeLessThan(1.5 + (backH * 184 / 76) * 0.0088);
        expect(Math.abs(m.rw - backH * 184 / 76), `${s.name} back drawn width ${m.rw.toFixed(1)}`).toBeLessThan(2);
        if (s.kind === 'back') expect(m.cr, `${s.name} back sits in its screen's top-left (${m.cr})`).toBe('top-left');
        expect(m.label, `${s.name}: the hull names where it goes`).toMatch(s.kind === 'leave' ? /^LEAVE$/ : /^(MENU|ROLL)$/);
      }
      expect(Math.min(m.rw, m.rh), `${s.name} drawn ≥ 44px`).toBeGreaterThanOrEqual(43.5);
      expect(m.l >= -1 && m.t >= -1 && m.r <= w + 1 && m.b <= h + 1, `${s.name} on screen (${Math.round(m.l)},${Math.round(m.t)} → ${Math.round(m.r)},${Math.round(m.b)})`).toBe(true);
      expect(m.hits, `${s.name}: nothing under the ${s.kind} control`).toEqual([]);
    });
  }
}

// Esc does what the control does (dec15 sweep 2): on every menu screen and popup it closes back to the menu (or the screen
// under the popup). CREATE and JOIN used to ignore it.
const visibleRoot = (page) => page.evaluate(() => [...document.querySelectorAll('.kb--back, .kb--close')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden'; }).map((e) => e.className).join('|'));
for (const s of SCREENS.filter((x) => x.kind !== 'leave' && x.name !== 'INDEX')) {
  test(`1366x625 ${s.name}: Esc closes it like its ${s.kind} control`, async ({ page }) => {
    test.setTimeout(60_000);
    const mock = await boot(page, 1366, 625);
    await s.open(page, mock);
    await page.waitForTimeout(1200);
    await page.locator('.ovsk-overlay').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
    // a lazy screen can still be loading on a busy box: wait for its control to draw, then read it
    await expect.poll(() => visibleRoot(page), { message: `${s.name} is open`, timeout: 15000 }).not.toBe('');
    await page.waitForTimeout(300);
    const before = await visibleRoot(page);
    await page.keyboard.press('Escape');
    await expect.poll(() => visibleRoot(page), { message: `${s.name}: Esc closed it`, timeout: 4000 }).not.toBe(before);
  });
}
