// e2e/fallback-font.spec.js — THE APP WITH ITS WEBFONTS GONE (dec14 fallback sweep). Google Fonts fail for CI (the suite
// blocks them) and for any player behind a filter, so every Bungee / Space Mono word lays out in a SYSTEM font with other
// widths. This spec forces a WIDE fallback — every Google family mapped by @font-face local() to Verdana Bold / Verdana
// (DejaVu Sans on Linux, where Verdana is absent): the widest common fallback, ~10% wider than Bungee and up to 70% wider
// than Space Mono — and runs the overlap scan (support/overlap.js) on the menu, the mode dialogs, the game HUDs, the
// results, the shop, the board and a profile at 1366x625 and 390x844. It holds the four fallback-only defects the sweep found:
//   * the menu title's three stacked faces (and LayeredWord's four) walked apart: the self-hosted Shade extrude kept
//     its metrics while the faces above it fell back — lib/shadeCheck.js sets html[data-shade-off] and Shade steps aside;
//   * "CATEGORY BLITZ" ran under the dialog's ✕ — the title is a FitText box that stops short of it;
//   * "GAME OVER" broke inside a word ("GAME OVE / R") — the letters of a word share one no-wrap box;
//   * a 16-letter name ran over the profile's rank plate — FitText's floor + a clip at the box.
// Two more that showed with the real fonts too are fixed and held (dec14 follow-up): the GAME OVER letters touching at
// a wobble extreme (a per-letter margin) and CHAIN's "/ WORD" out of its pay plate at 390 (tighter phone gaps + wrap).
// The real-font look is unchanged (the sweep diffed both: the title never scales in Bungee, Shade stays on).
import { test, expect } from '@playwright/test';
import { SCREENS } from './support/screens.js';
import { layoutDefects } from './support/overlap.js';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';

const BOLD = "local('Verdana Bold'),local('Verdana-Bold'),local('DejaVu Sans Bold'),local('DejaVuSans-Bold')";
const REG = "local('Verdana'),local('DejaVu Sans'),local('DejaVuSans')";
const FALLBACK_CSS = ['Bungee', 'Bungee Inline', 'Bungee Outline', 'Bangers', 'Dela Gothic One'].map((f) => `@font-face{font-family:'${f}';src:${BOLD};}`).join('')
  + `@font-face{font-family:'Space Mono';font-weight:400;src:${REG};}@font-face{font-family:'Space Mono';font-weight:700;src:${BOLD};}`;

// (dec14 follow-up: the two defects this used to skip because the real fonts had them too — the wobbling GAME OVER
// letters touching, CHAIN's "/ WORD" spilling 5px out of its pay plate at 390 — are fixed; nothing is skipped.)

const FUTURE = Date.now() + 3_600_000;
const LONG = 'WWMMWWMMWWMMWWMM';
const ROWS = Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, username: i % 2 ? LONG : `PLAYER_${i}_XYZQW`, level: 900 - i * 10, rebirths: 9 - Math.floor(i / 5), stars: 0, lifetime_words: 5000 - i, lifetime_letters: 25000, wins_per_word: 10, econ: 13, submitted_at: FUTURE }));
const SHOW = { gear1: 'mk-kraken', gear2: 'mk-hydra', base_wins: 1900000, wins_per_word: 51300000, gears_found: 99, gears_total: 127, power: 16, bio: 'typing since the flash days. word bomb main, blitz enjoyer' };
async function bootBoard(page) {
  await installBackendMock(page);
  await mockBoard(page, [], { caps: true, shared: { rows: [...ROWS, { ...ROWS[0], id: 'me', username: 'WWMMWWMMWWMMWWM9' }], secrets: new Map([['f7'.repeat(24), 'me']]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
  await page.route('**/rest/v1/profile_showcase*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ profile_id: 'r3', ...SHOW }]) }));
  await page.addInitScript(() => {
    if (sessionStorage.getItem('ff.seeded')) return;
    sessionStorage.setItem('ff.seeded', '1');
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.econ', '12');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 835, f: 0.1, rc: 9, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', '9');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'me', username: 'WWMMWWMMWWMMWWM9' }));
    localStorage.setItem('taw.lb.secret', 'f7'.repeat(24));
    window.__TAW_NO_ACHIEVEMENT_GRANT = true; window.__TAW_NO_CONTRACTS = true; window.__TAW_NO_AUTONAME = true;
  });
  await page.goto('/?portal=1&season2=1');
  await navControl(page, 'leaderboard').click();
  await page.locator('.lb2').waitFor({ state: 'visible' });
  await page.waitForTimeout(2500);
}
const PICK = ['menu', 'dialog-word-bomb', 'dialog-category-blitz', 'dialog-chain', 'shop', 'stats', 'lobby', 'room', 'ingame-word-bomb',
  'ingame-category-blitz', 'ingame-chain', 'gameover-word-bomb', 'gameover-category-blitz', 'gameover-chain', 'sat-briefing'];
const ALL = [
  ...PICK.map((n) => SCREENS.find((s) => s.name === n)),
  { name: 'board', root: '.lb2', nav: bootBoard },
  { name: 'profile', root: '[data-testid="profile-card"]', nav: async (page) => { await bootBoard(page); const r = page.locator('.lb2-row[data-id="r3"]'); await r.scrollIntoViewIfNeeded(); await r.click(); await page.getByTestId('profile-card').waitFor({ state: 'visible' }); await page.waitForTimeout(1200); } },
];

for (const vp of [{ width: 1366, height: 625 }, { width: 390, height: 844 }]) {
  for (const s of ALL) {
    test(`fallback font @ ${vp.width}x${vp.height}: ${s.name} — nothing overlaps, spills or runs off`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(vp);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.addInitScript((css) => {
        const add = () => { const st = document.createElement('style'); st.textContent = css; (document.head || document.documentElement).appendChild(st); };
        if (document.documentElement) add(); else document.addEventListener('readystatechange', add, { once: true });
      }, FALLBACK_CSS);
      await s.nav(page);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const d = await layoutDefects(page, { scope: s.root });
            expect.soft(d.overlaps, `${s.name}: overlapping text / controls`).toEqual([]);
      expect.soft(d.spills, `${s.name}: text spilling out of its card`).toEqual([]);
      expect.soft(d.offscreen, `${s.name}: text past the viewport`).toEqual([]);
      expect(d.hscroll, `${s.name}: the page scrolls sideways`).toBe(false);

      if (s.name === 'menu' && vp.width > 600) { // the stacked .homepage-logo is the desktop menu's
        // the Bungee faces fell back, the self-hosted Shade did not: the extrude steps aside, the faces left stay in register
        await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-shade-off'))).toBe(true);
        const t = await page.evaluate(() => {
          const f = (c) => document.querySelector(`.homepage-logo .hp-face.${c}`);
          const w = (e) => e.getBoundingClientRect();
          return { shade: getComputedStyle(f('is-c')).display, dw: Math.abs(w(f('is-a')).width - w(f('is-b')).width) };
        });
        expect(t.shade, 'the Shade extrude is hidden under a fallback').toBe('none');
        expect(t.dw, 'the two faces left are the same width (in register)').toBeLessThan(2);
      }
      if (s.name === 'gameover-category-blitz' || s.name === 'gameover-word-bomb') {
        // a word never breaks inside itself: every letter of a word on one line
        // (each letter wobbles ±3°, so compare centres against half a line, not exact tops)
        const split = await page.evaluate(() => [...document.querySelectorAll('.wobble-word')].filter((w) => {
          const r = [...w.querySelectorAll('.wobble-letter')].map((l) => l.getBoundingClientRect());
          const c = r.map((b) => b.top + b.height / 2);
          return Math.max(...c) - Math.min(...c) > r[0].height / 2;
        }).map((w) => w.textContent));
        expect(split, 'a GAME OVER word broke across lines').toEqual([]);
        // and its letters never touch at ANY wobble frame: pose every neighbour pair at the extremes (±3°, leaning in
        // and leaning apart) and measure the gap
        const touch = await page.evaluate(() => {
          const out = [];
          for (const w of document.querySelectorAll('.wobble-word')) {
            const ls = [...w.querySelectorAll('.wobble-letter')];
            for (const l of ls) l.style.animation = 'none';
            for (let i = 1; i < ls.length; i++) {
              for (const [ra, rb] of [[3, -3], [-3, 3], [3, 3], [-3, -3]]) {
                ls[i - 1].style.transform = `rotate(${ra}deg)`; ls[i].style.transform = `rotate(${rb}deg)`;
                const gap = ls[i].getBoundingClientRect().left - ls[i - 1].getBoundingClientRect().right;
                if (gap < 0) out.push(`${ls[i - 1].textContent}${ls[i].textContent} at ${ra}/${rb}: ${gap.toFixed(1)}px`);
              }
              ls[i - 1].style.transform = ''; ls[i].style.transform = '';
            }
            for (const l of ls) l.style.animation = '';
          }
          return out;
        });
        expect(touch, 'GAME OVER letters touch at a wobble extreme').toEqual([]);
      }
      if (s.name === 'profile') {
        const m = await page.evaluate(() => {
          const name = document.querySelector('[data-testid="profile-card"] .pc-name');
          const plate = document.querySelector('[data-testid="profile-card"] .pc-plate');
          return { nameR: name.getBoundingClientRect().right, plateL: plate ? plate.getBoundingClientRect().left : Infinity, top: name.getBoundingClientRect().top, plateT: plate ? plate.getBoundingClientRect().top : 0, clip: getComputedStyle(name).overflowX };
        });
        if (Math.abs(m.top - m.plateT) < 30) expect(m.nameR, 'the name runs over the rank plate').toBeLessThanOrEqual(m.plateL + 1);
        expect(m.clip, 'past its floor the name is cut at its box').toBe('clip');
      }
    });
  }
}
