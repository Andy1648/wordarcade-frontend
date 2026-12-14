// e2e/tablet-band.spec.js — THE TABLET BAND (dec12, mission control: "the TABLET band, which nobody has checked tonight.
// Sizes: 768x1024, 820x1180 and 1024x1366 portrait, plus 1180x820 and 1366x1024 landscape. Cover the menu, upgrades, gears,
// achievements, LB, shop, customize, join/lobby, the mode dialogs, and one in-game + results for WB, Blitz and SAT. Same
// bar: no overlaps, nothing under 13px, no clipped buttons, no sideways scroll, and sensible fill (not a phone column
// floating in a big screen)").
//
// MENU screens run in a lived-in season-2 save (R3, gears, heroes, a board name) and are judged by support/overlap.js
// (overlaps, spills, off screen, sideways scroll) + a 13px rendered-size floor + a clipped-control check. GAME screens
// (8 players, the 20-character name cap) are judged by support/fitProblems.js at 13px + the same clipped-control check.
// FILL: every screen's content (the union of its visible text, images and controls) must span >= 60% of the window's
// width and >= 50% of its height — a phone-width column centred in a 1024x1366 tablet fails it.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { fitProblems } from './support/fitProblems.js';
import { layoutDefects } from './support/overlap.js';
import { menuReady, navControl, modeEntry, revealMode, satSetupGo } from './support/menu.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.TB_ONLY ? new RegExp(process.env.TB_ONLY) : null;
const SIZES = process.env.TB_SIZES ? process.env.TB_SIZES.split(',').map((x) => x.split('x').map(Number)) : [[768, 1024], [820, 1180], [1024, 1366], [1180, 820], [1366, 1024]];
const MIN = 13;
const MIN_PX = MIN;
const FILL_W = 0.6;
const FILL_H = 0.5;
const SECRET = 'c4'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const row = (id, username, o) => ({ id, username, level: 10, rebirths: 0, stars: 0, lifetime_words: 500, lifetime_letters: 2500, wins_per_word: 10, econ: 13, submitted_at: FUTURE, ...o });
const TOURS = Object.fromEntries(['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier'].map((k) => [`taw.tut.${k}`, '1']));
const HEROES = ['riot', 'glitch', 'hype', 'brawl', 'hex', 'drake', 'riot-elite'];
const OWN = ['mk-hydra', 'mk-origin', 'mk-singularity', 'mk-kraken', 'mk-leviathan'];

async function bootMenu(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue()); // real Bungee: the fallback hides overflow
  const rows = [row('a', 'ALPHA', { stars: 1, level: 5 }), row('b', 'BRAVO', { rebirths: 9, level: 900 }), row('c', 'CHARLIE', { rebirths: 7, level: 100 }), row('me', 'NOBUFFCOOKIES', { level: 60, rebirths: 3 })];
  // a lived-in board: the top 50 the board shows, so its list fills a tall window like the live one
  for (let i = 0; i < 40; i++) rows.push(row(`r${i}`, `PLAYER_${String(i).padStart(2, '0')}_TABLET`, { level: 40 + i, rebirths: i % 4 }));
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

const ACCEPT = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8').split(/\s+/).filter((w) => /^[a-z]+$/.test(w));
const LONG = ACCEPT.filter((w) => w.length >= 15).sort((a, b) => b.length - a.length);
const ME = 'e2e-player';
// the 20-character name cap + the longest lobby-bot personas
const NAMES = ['MAXIMILIAN_THE_GREAT', 'caffeinatedowl68', 'CaffeinatedCloud', 'scarletthistle28', 'catalina_popcorn', 'bashfulboulder11', 'zeppelin_oatmeal', 'MR SPELLING BEE CHMP'];
const PLAYERS = NAMES.map((name, i) => ({ id: i === 0 ? ME : `p${i}`, name, ...(i === 0 ? { isHost: true } : {}) }));

const seed = (page) => page.addInitScript(() => {
  for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
  localStorage.setItem('taw.chain.runs', '9'); localStorage.setItem('taw.fuse.runs', '9');
  try { localStorage.setItem('taw.xp', JSON.stringify({ lv: 100, into: 0 })); } catch { /* ignore */ }
  window.__TAW_NO_CONTRACTS = true;
});
// season 2 is what every visitor gets (progress/season.js SEASON2_LIVE); backendMock opts a page OUT unless the URL says season2=1
async function bootGame(page, w, h, path = '/?portal=1&season2=1') {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  const mock = await installBackendMock(page);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue()); // real Bungee: the fallback hides overflow
  await seed(page);
  await page.goto(path);
  return mock;
}

/** controls cut by the window or by an ancestor that clips without scrolling (a scroller's content is reachable) */
const clippedControls = (page, rootSel) => page.evaluate((rootSel) => {
  const R = document.querySelector(rootSel);
  if (!R) return [`${rootSel} is not on screen`];
  const shown = (el) => {
    for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
      const c = getComputedStyle(a);
      if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05 || a.getAttribute('aria-hidden') === 'true') return false;
    }
    return true;
  };
  const label = (e) => `${e.tagName.toLowerCase()}.${String(e.className || '').trim().split(/\s+/)[0]} "${(e.value || e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 18)}"`;
  const out = [];
  for (const el of R.querySelectorAll('button, a[href], [role="button"], input, select')) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || !shown(el)) continue;
    let inScroller = false, pastX = false, pastY = false, cut = null;
    // a position:fixed box escapes every clipping ancestor that is not its containing block (no transform / filter /
    // perspective / contain on the way up): those ancestors cannot cut it
    let fixed = getComputedStyle(el).position === 'fixed';
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const c = getComputedStyle(a);
      const cb = c.transform !== 'none' || c.filter !== 'none' || c.perspective !== 'none' || /paint|layout|strict|content/.test(c.contain) || /transform|filter/.test(c.willChange);
      if (fixed && !cb) { if (c.position === 'fixed') fixed = true; continue; }
      fixed = c.position === 'fixed';
      const sy = /(auto|scroll)/.test(c.overflowY) && a.scrollHeight > a.clientHeight + 1;
      const sx = /(auto|scroll)/.test(c.overflowX) && a.scrollWidth > a.clientWidth + 1;
      const cx = c.overflowX !== 'visible' && !pastX, cy = c.overflowY !== 'visible' && !pastY;
      if (sx || sy) inScroller = true;
      if (cx || cy) {
        const A = a.getBoundingClientRect();
        if ((cx && !sx && (r.left < A.left - 1 || r.right > A.right + 1)) || (cy && !sy && (r.top < A.top - 1 || r.bottom > A.bottom + 1))) {
          cut = `${label(el)} cut by ${String(a.className || a.tagName).split(/\s+/)[0]} (${Math.round(r.left - A.left)},${Math.round(r.top - A.top)},${Math.round(A.right - r.right)},${Math.round(A.bottom - r.bottom)})`;
          break;
        }
      }
      if (sx) pastX = true;
      if (sy) pastY = true;
    }
    if (cut) out.push(cut);
    else if (!inScroller && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)) out.push(`${label(el)} off the window`);
  }
  return [...new Set(out)];
}, rootSel);

/** how much of the window the screen's content spans: the union box of its visible text, images and controls */
const fillOf = (page, rootSel) => page.evaluate((rootSel) => {
  const R = document.querySelector(rootSel);
  if (!R) return { w: 0, h: 0 };
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  const shown = (el) => { for (let a = el; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a); if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05) return false; } return true; };
  for (const el of R.querySelectorAll('img, svg, button, input, h1, h2, h3, p, li, span, [class*="card"], [class*="panel"], [class*="box"]')) {
    const q = el.getBoundingClientRect();
    if (q.width < 4 || q.height < 4 || q.right < 0 || q.bottom < 0 || q.left > innerWidth || q.top > innerHeight) continue;
    // the fixed corner chrome (settings cog, wallet pills) is not the screen's content
    if (el.closest('.audio-ctrl, .settings-fab, .wins-hud, .wpm-hud, .lstack')) continue;
    if (!shown(el)) continue;
    l = Math.min(l, Math.max(0, q.left)); t = Math.min(t, Math.max(0, q.top)); r = Math.max(r, Math.min(innerWidth, q.right)); b = Math.max(b, Math.min(innerHeight, q.bottom));
  }
  return { w: +((r - l) / innerWidth).toFixed(2), h: +((b - t) / innerHeight).toFixed(2) };
}, rootSel);
// a mode DIALOG is a modal over the menu, not a screen: it has to read as tablet-sized (half the width), not fill the height
const fillFor = (tag) => (/^dialog-/.test(tag) ? [0.45, 0.3] : [FILL_W, FILL_H]);
const expectFill = async (page, tag, rootSel) => {
  const f = await fillOf(page, rootSel);
  const [FW, FH] = fillFor(tag);
  expect.soft(f.w >= FW && f.h >= FH, `${tag}: fills ${Math.round(f.w * 100)}% x ${Math.round(f.h * 100)}% of the window (needs ${FW * 100}% x ${FH * 100}%)`).toBe(true);
};

const snap = async (page, tag, rootSel, skip = []) => {
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(500);
  // the entrances (rows rising, a count-up) finish first: a mid-flight frame is not the layout
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 4000 }).catch(() => {});
  if (OUT) await page.screenshot({ path: `${OUT}/${tag}.png` });
  const fit = (await page.evaluate(fitProblems, { rootSel, skip, minFont: MIN }))
    .filter((x) => !/^\.wobble-letter .* is on \.wobble-letter /.test(x))
    // SAT's 96px REWARD multiplier: fitProblems' "cut" reads the text's LINE box (the font's ascent + descent, 16px past
    // the ink each way at 96px); the glyphs and the element's own box sit inside the poster frame
    .filter((x) => !/^\.sr-mult ".*" is cut by \.sr-cardframe$/.test(x))
    // SAT's CASE FILE is a list in a scrolling page (.sr-respage): a row half past the window's bottom edge is the list
    // continuing, which fitProblems' "off screen" (the row's unclipped box) cannot tell from a spill
    // (dec12: and the word marked in an escaped row's example — .sr-brief-fill, the case file's only one on this page — was
    // missed by that filter: 2 runs in 6 flagged a random word ("whimsical", "lull") whenever an escaped row landed under the
    // fold. Reachable, not spilled: checked below.)
    .filter((x) => !/^\.sr-(casefile|missing|panel)[\w-]* ".*" is off screen$/.test(x))
    .filter((x) => !(rootSel === '.sr-respage' && /^\.sr-brief-fill ".*" is off screen$/.test(x)));
  if (rootSel === '.sr-respage') {
    // every case-file word under the fold is one scroll away: the page's scroller reaches past its bottom
    const unreachable = await page.evaluate(() => {
      const sc = document.scrollingElement;
      let el = document.querySelector('.sr-respage');
      while (el && el !== document.body && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
      const box = el && el !== document.body ? el : sc;
      const reach = (box === sc ? 0 : box.getBoundingClientRect().top) + box.scrollHeight - box.scrollTop;
      return [...document.querySelectorAll('.sr-respage .sr-brief-fill')].filter((m) => m.getBoundingClientRect().bottom > reach + 1).map((m) => m.textContent);
    });
    expect.soft(unreachable, `${tag}: case-file words the page cannot scroll to`).toEqual([]);
  }
  expect.soft(fit, `${tag}: fit`).toEqual([]);
  expect.soft(await clippedControls(page, rootSel), `${tag}: clipped controls`).toEqual([]);
  await expectFill(page, tag, rootSel);
};

const run = (name, fn) => {
  if (ONLY && !ONLY.test(name)) return;
  for (const [w, h] of SIZES) {
    test(`${w}x${h} ${name}`, async ({ page }) => {
      test.setTimeout(150_000);
      await fn(page, w, h, `${w}x${h}`);
    });
  }
};

// ---- MENU SCREENS (a lived-in save) ----
const SCREENS = [
  { name: 'menu', root: '.homepage-wrap', go: async () => {} },
  { name: 'upgrades', root: '.sp2', go: async (page) => { await navControl(page, 'shop').click(); await page.locator('.sp2').waitFor(); } },
  { name: 'shop', root: '.sp2', go: async (page) => { await navControl(page, 'shop').click(); await page.locator('.sp2-tab[data-shelf="cosmetics"]').click(); await page.getByTestId('shop-cosmetics').waitFor(); } },
  { name: 'gears', root: '.rs-overlay', go: async (page) => { await navControl(page, 'gears').first().click(); await page.locator('.rs-overlay').waitFor(); } },
  { name: 'achievements', root: '.av3-overlay', go: async (page) => { await navControl(page, 'achievements').click(); await page.locator('.av3-overlay').waitFor(); } },
  { name: 'leaderboard', root: '.lb2', go: async (page) => { await navControl(page, 'leaderboard').click(); await page.locator('.lb2').waitFor(); await expect(page.locator('.lb2-col--1')).toHaveAttribute('data-id', /.+/, { timeout: 10_000 }); } },
  { name: 'customize', root: '.pf.is-customize', go: async (page) => { await page.locator('[data-nav="profile"]:visible').first().click(); await page.getByTestId('profile-kit').click(); await page.getByTestId('customize').waitFor(); } },
  { name: 'dialog-wb', root: '.mode-dialog-content', go: async (page) => { await modeEntry(page, 'word-bomb').click(); await page.locator('.mode-dialog-content').waitFor({ state: 'visible' }); } },
  { name: 'dialog-blitz', root: '.mode-dialog-content', go: async (page) => { await modeEntry(page, 'category-blitz').click(); await page.locator('.mode-dialog-content').waitFor({ state: 'visible' }); } },
  { name: 'lobby', root: '.lobby-wrap', go: async (page) => { await modeEntry(page, 'word-bomb').click(); await page.locator('.mode-dialog-btn-create').click(); await page.locator('.lobby-wrap').waitFor(); } },
  { name: 'join', root: '.browser-wrap', go: async (page) => { await modeEntry(page, 'word-bomb').click(); await page.locator('.mode-dialog-btn-join').click(); await page.locator('.browser-box').waitFor({ state: 'visible' }); } },
];
for (const s of SCREENS) {
  if (ONLY && !ONLY.test(s.name)) continue;
  for (const [w, h] of SIZES) {
    test(`${w}x${h} ${s.name}`, async ({ page }) => {
      test.setTimeout(60_000);
      await bootMenu(page, w, h);
      await s.go(page);
      // a tablet has no hover: the mouse that clicked the nav must not leave a row in its hover slide (the board's 8px)
      await page.mouse.move(1, 1);
      await page.waitForTimeout(700);
      // measure the REST state: entrance one-shots (the board's YOUR-row pop / climb) are finite and settle
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity), null, { timeout: 8000 }).catch(() => {});
      if (OUT) await page.screenshot({ path: `${OUT}/${s.name}-${w}x${h}.png` });
      const d = await layoutDefects(page, { scope: s.root });
      const m = await smallAndClipped(page, s.root);
      expect.soft(d.overlaps, `${s.name}: overlaps`).toEqual([]);
      expect.soft(d.spills, `${s.name}: spills`).toEqual([]);
      expect.soft(d.offscreen, `${s.name}: off the screen`).toEqual([]);
      expect.soft(d.hscroll, `${s.name}: sideways scroll`).toBe(false);
      expect.soft(m.tiny, `${s.name}: text under ${MIN_PX}px`).toEqual([]);
      expect.soft(m.clipped, `${s.name}: clipped buttons`).toEqual([]);
      await expectFill(page, s.name, s.root);
    });
  }
}

// ---- IN GAME + RESULTS (8 players, long names) ----
// ---- WORD BOMB: 8 seats, the 20-char cap, a live turn → a K.O. (you lose) and a WIN ----
run('WORD BOMB 8 players: board, K.O. and WIN', async (page, w, h, sz) => {
  const mock = await bootGame(page, w, h);
  await menuReady(page);
  const players = PLAYERS.map((p) => ({ ...p, lives: 3, eliminated: false }));
  mock.pushToClient({ type: 'room_update', payload: { code: 'LONGW', gameType: 'word-bomb', hostId: ME, difficultyKey: 'medium', players: PLAYERS } });
  await page.locator('.room-wrap').waitFor();
  await snap(page, `wb-room-${sz}`, '.room-wrap');
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'ing', usedWords: ['singing', 'bringing'], timerSeconds: 20, maxLives: 3 } });
  await page.locator('.wb-seat').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(3500); // past the 3-2-1
  await page.locator('.game-wrap input').first().fill('extraordinarily').catch(() => {});
  await snap(page, `wb-board-${sz}`, '.game-wrap');
  mock.pushToClient({ type: 'game_over', payload: { winnerId: 'p3', players: players.map((p) => ({ ...p, lives: p.id === 'p3' ? 2 : 0, eliminated: p.id !== 'p3' })) } });
  await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  await snap(page, `wb-ko-${sz}`, '.game-over-overlay');
});
run('WORD BOMB 8 players: WIN', async (page, w, h, sz) => {
  const mock = await bootGame(page, w, h);
  await menuReady(page);
  const players = PLAYERS.map((p) => ({ ...p, lives: 3, eliminated: false }));
  mock.pushToClient({ type: 'room_update', payload: { code: 'LONGW', gameType: 'word-bomb', hostId: ME, difficultyKey: 'medium', players: PLAYERS } });
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players, combo: 'ing', usedWords: [], timerSeconds: 20, maxLives: 3 } });
  await page.locator('.wb-seat').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  mock.pushToClient({ type: 'game_over', payload: { winnerId: ME, players: players.map((p) => ({ ...p, lives: p.id === ME ? 3 : 0, eliminated: p.id !== ME })) } });
  await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  await snap(page, `wb-win-${sz}`, '.game-over-overlay');
});

// ---- CATEGORY BLITZ: 8 players' progress → the 8-row results ----
run('CATEGORY BLITZ 8 players: round and results', async (page, w, h, sz) => {
  const mock = await bootGame(page, w, h);
  await menuReady(page);
  mock.pushToClient({ type: 'room_update', payload: { code: 'LONGB', gameType: 'category-blitz', hostId: ME, players: PLAYERS } });
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  mock.pushToClient({ type: 'round_start', payload: { round: 2, totalRounds: 3, timerSeconds: 60, category: 'Things a pirate would refuse to share', categoryId: 'pirate', rerollsRemaining: 1, topN: 376, pack: 'food' } });
  PLAYERS.forEach((p, i) => mock.pushToClient({ type: 'player_progress', payload: { playerId: p.id, answerCount: i * 3 } }));
  await page.locator('.game-wrap').waitFor({ timeout: 15000 });
  await page.waitForTimeout(3500);
  await page.locator('.game-wrap input').first().fill('doubloonsandtreasure').catch(() => {});
  await snap(page, `blitz-round-${sz}`, '.game-wrap');
  const finalScores = PLAYERS.map((p, i) => ({ id: p.id, name: p.name, score: 120 - i * 13 }));
  mock.pushToClient({ type: 'game_over', payload: { winnerId: 'p1', finalScores: [finalScores[1], finalScores[0], ...finalScores.slice(2)] } });
  await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  await snap(page, `blitz-over-${sz}`, '.game-over-overlay');
});

// ---- SAT RUSH: a LINEUP poster → the case file ----
run('SAT RUSH: lineup and case file', async (page, w, h, sz) => {
  await bootGame(page, w, h, '/?satRush=1&portal=1&season2=1');
  await menuReady(page);
  await page.waitForTimeout(400);
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: /LINEUP/ }).click();
  await satSetupGo(page);
  await page.locator('.sr-slots').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(1200);
  await snap(page, `sat-play-${sz}`, '.sr-app, .sat-app, .sr-screen');
  for (let i = 0; i < 60 && !(await page.locator('.sr-respage').isVisible()); i++) {
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    await page.keyboard.press('x'); await page.waitForTimeout(250);
  }
  await page.locator('.sr-respage').waitFor({ timeout: 20000 });
  await snap(page, `sat-over-${sz}`, '.sr-respage');
});

