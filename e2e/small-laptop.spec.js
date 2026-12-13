// e2e/small-laptop.spec.js — THE SMALL-LAPTOP BAND (dec12, mission control: "a small-laptop pass at 1280x720, 1024x768
// and 1366x768 at 125% zoom (≈1093x614) … the menu, upgrades, gears, achievements, LB, profile, customize, shop and
// lobby. Tonight's PRs mostly tuned ≥1366 and ≥1500, so check that the in-between band has no overlaps, nothing under
// 13px and no clipped buttons").
//
// 125% browser zoom on a 1366x768 laptop is a 1093x614 CSS viewport — that is what the layout sees, so that is what is
// set here. On every screen, in a lived-in season-2 save (R3, gears, heroes, a board name):
//   - no overlaps / spills / off-screen text, no sideways scroll (support/overlap.js)
//   - nothing under 13px: no visible text run renders below 13px
//   - no clipped button: every visible control is whole on screen and whole inside any clipping ancestor (a control
//     inside a scroller only has to be reachable — inside the scroller's scroll range, not cut sideways)
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl, modeEntry } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

const SHOTS = process.env.SHOTS;
const ONLY = process.env.SL_ONLY ? new RegExp(process.env.SL_ONLY) : null;
const SIZES = [[1280, 720], [1024, 768], [1093, 614]];
const MIN_PX = 13;
const SECRET = 'c4'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const row = (id, username, o) => ({ id, username, level: 10, rebirths: 0, stars: 0, lifetime_words: 500, lifetime_letters: 2500, wins_per_word: 10, econ: 13, submitted_at: FUTURE, ...o });
const TOURS = Object.fromEntries(['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier'].map((k) => [`taw.tut.${k}`, '1']));
const HEROES = ['riot', 'glitch', 'hype', 'brawl', 'hex', 'drake', 'riot-elite'];
const OWN = ['mk-hydra', 'mk-origin', 'mk-singularity', 'mk-kraken', 'mk-leviathan'];

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue()); // real Bungee: the fallback hides overflow
  const rows = [row('a', 'ALPHA', { stars: 1, level: 5 }), row('b', 'BRAVO', { rebirths: 9, level: 900 }), row('c', 'CHARLIE', { rebirths: 7, level: 100 }), row('me', 'NOBUFFCOOKIES', { level: 60, rebirths: 3 })];
  await mockBoard(page, [], { caps: true, shared: { rows, secrets: new Map([[SECRET, 'me']]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
  const marks = {};
  OWN.forEach((id, i) => { marks[id] = { n: 3, first: 1 + i }; });
  await page.addInitScript((seed) => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    if (sessionStorage.getItem('sl.seeded')) return;
    sessionStorage.setItem('sl.seeded', '1');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  }, {
    ...TOURS, 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seen.patch': PATCH_ID, 'taw.s2.heroes.gf4': '1', 'taw.s2.heroes.gf': '1',
    'taw.rollsOn': '1', 'taw.marksRevealed': '1',
    'taw.lb.profile': JSON.stringify({ id: 'me', username: 'NOBUFFCOOKIES' }), 'taw.lb.secret': SECRET, 'taw.econ': '12',
    'taw.s2.xp': JSON.stringify({ lv: 60, f: 0.4, rc: 3, v: 10 }), 'taw.s2.rebirths': '3', 'taw.s2.wins': '250000',
    'taw.s2.gems': JSON.stringify({ bal: 4800, mig: 1 }),
    'taw.markRolls': JSON.stringify({ v: 3, rolls: 999, sinceEpic: 0, sinceLegendary: 0, everEpic: true, starter: true, marks, milestones: [] }),
    'taw.permanentMarks': JSON.stringify(OWN), 'taw.mark': 'mk-leviathan',
    'taw.main': 'drake', 'taw.s2.heroes': JSON.stringify(HEROES),
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.evaluate(() => document.fonts.ready);
}

const SCREENS = [
  { name: 'menu', root: '.homepage-wrap', go: async () => {} },
  { name: 'upgrades', root: '.sp2', go: async (page) => { await navControl(page, 'shop').click(); await page.locator('.sp2').waitFor(); } },
  { name: 'shop', root: '.sp2', go: async (page) => { await navControl(page, 'shop').click(); await page.locator('.sp2-tab[data-shelf="cosmetics"]').click(); await page.getByTestId('shop-cosmetics').waitFor(); } },
  { name: 'gears', root: '.rs-overlay', go: async (page) => { await navControl(page, 'gears').first().click(); await page.locator('.rs-overlay').waitFor(); } },
  // the trophy opens ACHIEVEMENTS v3 (its own overlay)
  { name: 'achievements', root: '.av3-overlay', go: async (page) => { await navControl(page, 'achievements').click(); await page.locator('.av3-overlay').waitFor(); } },
  { name: 'leaderboard', root: '.lb2', go: async (page) => { await navControl(page, 'leaderboard').click(); await page.locator('.lb2').waitFor(); await expect(page.locator('.lb2-col--1')).toHaveAttribute('data-id', /.+/, { timeout: 10_000 }); } },
  { name: 'profile', root: '.pf', go: async (page) => { await page.locator('[data-nav="profile"]:visible').first().click(); await page.getByTestId('profile-kit').waitFor(); } },
  { name: 'customize', root: '.pf.is-customize', go: async (page) => { await page.locator('[data-nav="profile"]:visible').first().click(); await page.getByTestId('profile-kit').click(); await page.getByTestId('customize').waitFor(); } },
  { name: 'lobby', root: '.lobby-wrap', go: async (page) => { await modeEntry(page, 'word-bomb').click(); await page.locator('.mode-dialog-btn-create').click(); await page.locator('.lobby-wrap').waitFor(); } },
];

/** text under MIN_PX + controls cut by the window or by a clipping ancestor */
async function smallAndClipped(page, root) {
  return page.evaluate(({ root, MIN }) => {
    const R = document.querySelector(root);
    if (!R) return { tiny: ['no root'], clipped: [] };
    const shown = (el) => {
      for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
        const c = getComputedStyle(a);
        if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05 || a.getAttribute('aria-hidden') === 'true') return false;
      }
      return true;
    };
    const label = (e) => `${e.tagName.toLowerCase()}.${String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).trim().split(/\s+/).slice(0, 2).join('.')}`;
    const tiny = [];
    const walk = document.createTreeWalker(R, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const p = n.parentElement;
      const t = n.textContent.trim();
      if (!t || !p) continue;
      const r = p.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) continue;
      if (p.closest('.rp-sr, .sr-only, .visually-hidden')) continue;
      if (!shown(p)) continue;
      const fs = parseFloat(getComputedStyle(p).fontSize);
      // the rendered size: a scaled ancestor (FitText, a fit-to-window stage) shrinks the glyphs below the computed size
      let scale = 1;
      for (let a = p; a && a !== document.documentElement; a = a.parentElement) {
        const c = getComputedStyle(a);
        if (c.transform && c.transform !== 'none') { const m = new DOMMatrixReadOnly(c.transform); scale *= Math.hypot(m.a, m.b); }
        if (c.scale && c.scale !== 'none') scale *= parseFloat(c.scale) || 1;
      }
      const px = fs * Math.min(1, scale);
      if (px < MIN - 0.25) tiny.push(`${label(p)} "${t.slice(0, 18)}" ${px.toFixed(1)}px`);
    }
    const clipped = [];
    for (const el of R.querySelectorAll('button, a[href], [role="button"], [role="tab"], input, select')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || !shown(el)) continue;
      let inScroller = false, pastX = false, pastY = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const c = getComputedStyle(a);
        // a scroller that actually scrolls on an axis makes the control reachable on it: ancestors outside it no
        // longer cut that axis (they clip the scroller's box, not the control)
        const scrollY = /(auto|scroll)/.test(c.overflowY) && a.scrollHeight > a.clientHeight + 1;
        const scrollX = /(auto|scroll)/.test(c.overflowX) && a.scrollWidth > a.clientWidth + 1;
        const clipsX = c.overflowX !== 'visible' && !pastX, clipsY = c.overflowY !== 'visible' && !pastY;
        if (scrollY || scrollX) inScroller = true;
        if (clipsX || clipsY) {
          const A = a.getBoundingClientRect();
          const cutX = clipsX && !scrollX && (r.left < A.left - 1 || r.right > A.right + 1);
          const cutY = clipsY && !scrollY && (r.top < A.top - 1 || r.bottom > A.bottom + 1);
          if (cutX || cutY) { clipped.push(`${label(el)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 18)}" cut by ${label(a)} (${Math.round(r.left - A.left)},${Math.round(r.top - A.top)},${Math.round(A.right - r.right)},${Math.round(A.bottom - r.bottom)})`); break; }
        }
        if (scrollX) pastX = true;
        if (scrollY) pastY = true;
      }
      if (!inScroller && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) {
        clipped.push(`${label(el)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 18)}" off the window (${Math.round(r.left)},${Math.round(r.top)}→${Math.round(r.right)},${Math.round(r.bottom)})`);
      }
    }
    return { tiny: [...new Set(tiny)], clipped: [...new Set(clipped)] };
  }, { root, MIN: MIN_PX });
}

for (const [w, h] of SIZES) {
  for (const s of SCREENS) {
    if (ONLY && !ONLY.test(s.name)) continue;
    test(`${w}x${h} ${s.name}: no overlaps, nothing under ${MIN_PX}px, no clipped buttons`, async ({ page }) => {
      test.setTimeout(60_000);
      await boot(page, w, h);
      await s.go(page);
      await page.waitForTimeout(700);
      // measure the REST state: a screen's entrance one-shots (the board's YOUR-row pop scales the tilted row ~0.4% for a
      // beat, poking a corner 1-2px past the scroll box) are finite and settle; infinite loops are ignored
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity), null, { timeout: 8000 }).catch(() => {});
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${s.name}-${w}x${h}.png` });
      const d = await layoutDefects(page, { scope: s.root });
      const m = await smallAndClipped(page, s.root);
      expect.soft(d.overlaps, `${s.name}: overlaps`).toEqual([]);
      expect.soft(d.spills, `${s.name}: spills`).toEqual([]);
      expect.soft(d.offscreen, `${s.name}: off the screen`).toEqual([]);
      expect.soft(d.hscroll, `${s.name}: sideways scroll`).toBe(false);
      expect.soft(m.tiny, `${s.name}: text under ${MIN_PX}px`).toEqual([]);
      expect(m.clipped, `${s.name}: clipped buttons`).toEqual([]);
    });
  }
}
