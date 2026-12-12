// e2e/back-close-consistency.spec.js — ONE way back, ONE close (dec12 back/close sweep). Every screen used to draw its
// own: ‹ MENU on a yellow tab, ← MENU in a dark box, ← BACK in a cyan hairline, ← LEAVE in red, CLOSE in pink, ✕ …
// Now:
//   - BACK TO MENU / BACK / ROLL = the kit arrow hull (KitBackButton, .kb--back), one size: 56px tall on a PC, 48px on
//     a phone (≥44px), 184:76;
//   - LEAVE (the room) = the same hull in red (.kb--back-leave);
//   - CLOSE A POPUP = the pink ✕ square (KitCloseButton, .kb--close), 52px (44px on a phone).
// Size = the control's own CSS box (a screen that scales its whole stage scales it with everything else), and drawn
// never under 44px. For every top-level screen at 1366x625, 1920x743 and 390x844: its control is that component, at exactly that size,
// fully on screen, and overlapping nothing else in its header (no button, tab, heading or input of its own screen).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode, isPhoneMenu } from './support/menu.js';

const SIZES = [[1366, 625], [1920, 743], [390, 844]];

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
  const backH = phone ? 48 : 56;
  const closeS = phone ? 44 : 52;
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
        return { w: el.offsetWidth, h: el.offsetHeight, rw: r.width, rh: r.height, l: r.left, t: r.top, r: r.right, b: r.bottom, hits };
      });
      if (s.kind === 'close') {
        expect(Math.round(m.w), `${s.name} ✕ width`).toBe(closeS);
        expect(Math.round(m.h), `${s.name} ✕ height`).toBe(closeS);
      } else {
        expect(Math.round(m.h), `${s.name} back height`).toBe(backH);
        expect(Math.abs(m.w - backH * 184 / 76), `${s.name} back width`).toBeLessThan(1.5);
      }
      expect(Math.min(m.rw, m.rh), `${s.name} drawn ≥ 44px`).toBeGreaterThanOrEqual(43.5);
      expect(m.l >= -1 && m.t >= -1 && m.r <= w + 1 && m.b <= h + 1, `${s.name} on screen (${Math.round(m.l)},${Math.round(m.t)} → ${Math.round(m.r)},${Math.round(m.b)})`).toBe(true);
      expect(m.hits, `${s.name}: nothing under the ${s.kind} control`).toEqual([]);
    });
  }
}
