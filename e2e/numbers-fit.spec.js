// e2e/numbers-fit.spec.js — NO CUT-OFF NUMBERS (Andy nov9: "some numbers are cut off (such as ranking)"). Extreme values on every menu
// screen at 360x640 / 390x844 / 1366x768 — rank #12,345, 9,999,999 gems, 98.8B wins, LV 4,321 / R87, a 20-letter name — and no number
// is clipped, ellipsized, cut by a box or painted under a neighbour: the rank tag reads whole over the next tile, and the XP bar's
// level plate and next-level plate never overlap or clip their digits. The rebirth UNLOCKS row is a sideways list (it may swipe).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';

const OUT = process.env.NUM_SHOTS;
const SECRET = 'e7'.repeat(24);
const row = (id, username, o) => ({ id, username, level: 9999, rebirths: 999, stars: 0, lifetime_words: 9999999, lifetime_letters: 99999999, wins_per_word: 99999, econ: 13, submitted_at: Date.now() + 3600000, ...o });
const NAMES = ['XXX_SPEEDDEMON_XXX', 'NOBUFFCOOKIES', 'MMMMMMMMMMMMMMMMMMMM', 'WWWWWWWWWWWWWWWW', 'QUEEN_OF_WORDSS', 'ZED'];
const ROWS = Array.from({ length: 60 }, (_, i) => row(`r${i}`, `${NAMES[i % NAMES.length]}${i}`.slice(0, 20), { level: 9999 - i, rebirths: 999 - i }));

const SCREENS = {
  menu: async (p) => { await p.waitForTimeout(3500); },
  leaderboard: async (p) => { await navControl(p, 'leaderboard').click(); await p.locator('.lb2').waitFor(); await p.waitForTimeout(1200); },
  profile: async (p) => { await p.locator('[data-nav="profile"]:visible').first().click(); await p.getByTestId('profile-kit').waitFor(); },
  stats: async (p) => { await navControl(p, 'stats').click(); await p.locator('.st2').waitFor(); },
  shop: async (p) => { await navControl(p, 'shop').click(); await p.locator('.sp2').waitFor(); },
  rebirth: async (p) => { await navControl(p, 'rebirth').click(); await p.locator('.rb2').waitFor(); },
};

for (const [w, h] of [[360, 640], [390, 844], [1366, 768]]) {
  for (const [name, go] of Object.entries(SCREENS)) {
    test(`${name} ${w}`, async ({ page }) => {
      test.setTimeout(60000);
      await page.setViewportSize({ width: w, height: h });
      await installBackendMock(page);
      await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; });
      const me = row('me', 'MMMMMMMMMMMMMMMMMMMM', { level: 4321, rebirths: 87 });
      await mockBoard(page, [], { caps: true, shared: { rows: [...ROWS, me], secrets: new Map([[SECRET, 'me']]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
      // my place: #12,345 (the board view answers the rank lookup)
      await page.route(/lb\.e2e\.invalid\/.*select=rank&id=eq\.me/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ rank: 12345 }]) }));
      await page.addInitScript((secret) => {
        if (sessionStorage.getItem('np.seeded')) return;
        sessionStorage.setItem('np.seeded', '1');
        for (const [k, v] of Object.entries({
          'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.tut.markRolls': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
          'taw.lb.profile': JSON.stringify({ id: 'me', username: 'MMMMMMMMMMMMMMMMMMMM' }), 'taw.lb.secret': secret, 'taw.econ': '12',
          'taw.s2.xp': JSON.stringify({ lv: 4321, f: 0.42, rc: 87, v: 10 }), 'taw.s2.rebirths': '87', 'taw.s2.wins': '98765432109',
          'taw.s2.gems': JSON.stringify({ v: 1, bal: 9999999, peak: 60, streak: 999, mig: 1 }), 'taw.lb.lastRank': '12345',
          'taw.s2.welcome': JSON.stringify({ st: 'done' }), 'taw.seen.patch': '2026-12-31',
        })) localStorage.setItem(k, v);
      }, SECRET);
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
      await page.waitForTimeout(600);
      await go(page);
      await page.waitForTimeout(700);
      if (OUT) await page.screenshot({ path: `${OUT}/${name}-${w}.png` });
      const bad = await page.evaluate((screen) => {
        const out = [];
        const vis = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && el.getClientRects().length; };
        for (const el of document.querySelectorAll('body *')) {
          if (!vis(el) || el.closest('.rb2-track-list, .game-card-ribbon')) continue; // (the corner ribbon is a diagonal band cropped by its card on purpose; its words sit inside)
          const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('');
          if (!own || !/\d/.test(own) && own.length < 6) continue;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          if (r.width < 4) continue;
          const tag = `${String(el.className).split(' ')[0] || el.tagName} "${own.slice(0, 24)}"`;
          if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) { out.push(`ELLIPSIS ${tag}`); continue; }
          if (/(hidden|clip)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) { out.push(`CLIP ${tag} ${el.scrollWidth}>${el.clientWidth}`); continue; }
          // clipped by an ancestor that hides overflow
          let a = el.parentElement;
          while (a && a !== document.body) {
            const as = getComputedStyle(a);
            if (/(hidden|clip)/.test(as.overflowX) || /(hidden|clip)/.test(as.overflowY)) {
              const ar = a.getBoundingClientRect();
              if (r.right > ar.right + 2 || r.left < ar.left - 2) { out.push(`CUT-BY ${String(a.className).split(' ')[0]} ${tag}`); }
              break;
            }
            a = a.parentElement;
          }
          if (r.right > innerWidth + 1 || r.left < -1) out.push(`OFFSCREEN ${tag}`);
        }
        // the rank tag is never painted under its neighbour (a hit test at its right end lands on the tag)
        for (const t of screen === 'menu' ? document.querySelectorAll('.kb-itag') : []) { // (a popup screen covers the menu tiles)
          if (!vis(t)) continue;
          const r = t.getBoundingClientRect();
          const hit = document.elementFromPoint(r.right - 6, r.top + r.height / 2);
          if (hit && !t.contains(hit) && r.right < innerWidth) out.push(`UNDER ${t.textContent}`);
        }
        // the XP bar: the level plate and the next-level plate never overlap, and their digits fit them
        for (const k of document.querySelectorAll('.kx.is-lvin')) {
          if (!vis(k)) continue;
          const a = k.querySelector('.kx-lvplate');
          const g = k.querySelector('.kx-goal');
          if (a && g && a.getBoundingClientRect().right > g.getBoundingClientRect().left + 1) out.push('XP PLATES OVERLAP');
          for (const p of [a, g]) if (p && p.scrollWidth > p.clientWidth + 1) out.push(`XP PLATE CLIPS ${p.textContent}`);
        }
        return [...new Set(out)];
      }, name);
      expect(bad, `${name} ${w}: no number is cut off`).toEqual([]);
    });
  }
}
