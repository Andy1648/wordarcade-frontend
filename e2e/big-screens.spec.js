// e2e/big-screens.spec.js — BIG SCREENS READ FILLED (dec14, Andy: "space filled, bigger content", at 1920x1080 and
// 2560x1440, 100% zoom). Each key panel's INK (the box around every visible text / image it draws) must span at least 60% of
// the window's width: the menu, the WORD BOMB and BLITZ mode dialogs, the room at 2 and 8 players, the shop, GEARS, the
// profile, the leaderboard and the three results cards (WORD BOMB, BLITZ, CHAIN). Before this pass the BLITZ dialog used 44%
// of a 1920 screen, the WORD BOMB dialog 44% of a 2560 one, the CHAIN run-over card 31%. Overlay cards also stay inside the
// window, and the BLITZ results title never breaks inside GAME OVER (at 2560 it read GAME OV / ER).
// ROUND 2 (dec14, "width % alone hides how empty some screens are"): the ink must also span at least 55% of the HEIGHT —
// the room was a small cluster with ~40% of the height empty, the BLITZ results a short band (54%). An 8-player BLITZ card
// (the tallest) must still sit inside the window with its title inside the card.
import { expect, test } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, navControl } from './support/menu.js';
import { bootRoom, ME, SCREENS } from './support/screens.js';
import { INGAME } from './support/ingameBoards.js';
import { fitProblems } from './support/fitProblems.js';

// dec14 round 4 (laptop fill): the two most common PC windows too - there the content takes >= 60% each way
// dec15 round 5 (Chromebook fill): 1280x720 and 1093x614 as well
const SIZES = [[1093, 614], [1280, 720], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440]];
const MIN_W = 0.6;
const minH = (w) => (w < 1800 ? 0.6 : 0.55);
const S = Object.fromEntries(SCREENS.map((s) => [s.name, s]));
const roster = (n) => Array.from({ length: n }, (_, i) => ({ id: i ? `p${i}` : 'e2e-player', name: i ? `FRIEND${i}` : 'WordWizard99', lives: 3 }));

// a season-2 save past every first-visit moment (tutorials, patch notes) with a real balance
const seed = (page) => page.addInitScript(() => {
  if (sessionStorage.getItem('bigscr')) return;
  sessionStorage.setItem('bigscr', '1');
  for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.rollsOn', 'taw.marksRevealed']) localStorage.setItem(k, '1');
  for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier', 'pv10']) localStorage.setItem(`taw.tut.${k}`, '1');
  localStorage.setItem('taw.seen.patch', '2026-10-22');
  localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 60, f: 0.1, rc: 0, v: 10 }));
  localStorage.setItem('taw.s2.gems', JSON.stringify({ v: 1, bal: 12000, peak: 60, streak: 3, mig: 1 }));
});
const menu = async (page) => {
  await seed(page);
  const mock = await installBackendMock(page);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  return mock;
};
const dialog = (id) => async (page) => {
  await menu(page);
  await page.locator(`.game-card-magnet[data-game="${id}"] .game-card`).first().click();
  await page.locator('.mode-dialog-shell').waitFor();
};
const room = (n) => async (page) => {
  const mock = await menu(page);
  await page.locator('.game-card-magnet[data-game="word-bomb"] .game-card').first().click();
  await page.locator('.mode-dialog-btn-create').click();
  await page.locator('#player-name-input').fill('WordWizard99');
  await page.locator('.lobby-continue-btn').click();
  await mock.waitForSent('create_room');
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCDE', gameType: 'word-bomb', hostId: 'e2e-player', difficultyKey: 'chill', players: roster(n) } });
  await page.locator('.room-box').waitFor();
};
const blitz8 = async (page) => {
  await seed(page);
  const P = Array.from({ length: 8 }, (_, i) => ({ id: i ? `p${i}` : ME, name: i ? `PLAYERNUMBER${i}X` : 'YOU', isHost: !i }));
  const m = await bootRoom(page, 'category-blitz', P);
  await page.waitForTimeout(80);
  m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  await page.waitForTimeout(80);
  m.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 60, category: 'FRUITS', categoryId: 'fruits', rerollsRemaining: 1 } });
  await page.waitForTimeout(60);
  m.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: P.map((p, i) => ({ id: p.id, name: p.name, score: 90 - i * 10 })) } });
  await page.locator('.cb-over-card').waitFor();
};
const fromScreens = (name) => async (page) => { await seed(page); await S[name].nav(page); };

const PANELS = [
  { name: 'menu', root: '.homepage-wrap', nav: menu },
  { name: 'word-bomb dialog', root: '.mode-dialog-shell', overlay: true, nav: dialog('word-bomb') },
  { name: 'blitz dialog', root: '.mode-dialog-shell', overlay: true, nav: dialog('category-blitz') },
  { name: 'room, 2 players', root: '.room-box', nav: room(2) },
  { name: 'room, 8 players', root: '.room-box', nav: room(8) },
  { name: 'shop', root: '.sp2', nav: async (page) => { await menu(page); await navControl(page, 'shop').click(); await page.locator('.sp2').waitFor(); } },
  { name: 'gears', root: '.rs-overlay', nav: async (page) => { await menu(page); await page.locator('[data-nav="gears"]:visible').first().click(); await page.locator('.rs-roll').waitFor({ timeout: 40000 }); } },
  { name: 'profile', root: '[data-testid="profile-popup"]', nav: async (page) => { await menu(page); await page.locator('[data-nav="profile"]:visible').first().click(); await page.getByTestId('profile-popup').waitFor(); } },
  { name: 'leaderboard', root: '.lb2', nav: async (page) => { await menu(page); await navControl(page, 'leaderboard').click(); await page.locator('.lb2').waitFor(); } },
  { name: 'word-bomb results', root: S['gameover-word-bomb'].root, nav: fromScreens('gameover-word-bomb') },
  { name: 'blitz results', root: '.cb-over-card', overlay: true, nav: fromScreens('gameover-category-blitz') },
  { name: 'blitz results, 8 players', root: '.cb-over-card', overlay: true, nav: blitz8 },
  { name: 'chain results', root: S['gameover-chain'].root, overlay: true, nav: fromScreens('gameover-chain') },
];

// the INK box: every visible leaf that draws text or an image inside the root (an empty frame doesn't count as filled)
const ink = (root) => {
  const R = document.querySelector(root);
  if (!R) return null;
  let l = Infinity; let r = -Infinity; let t = Infinity; let b2 = -Infinity;
  for (const el of R.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) continue;
    const leaf = el.tagName === 'IMG' || el.tagName === 'svg' || [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!leaf) continue;
    const q = el.getBoundingClientRect();
    if (q.width < 2 || q.height < 2 || q.right < 0 || q.left > innerWidth) continue;
    l = Math.min(l, Math.max(0, q.left));
    r = Math.max(r, Math.min(innerWidth, q.right));
    t = Math.min(t, Math.max(0, q.top));
    b2 = Math.max(b2, Math.min(innerHeight, q.bottom));
  }
  const b = R.getBoundingClientRect();
  return { frac: (r - l) / innerWidth, fracH: (b2 - t) / innerHeight, box: { l: b.left, t: b.top, r: b.right, b: b.bottom }, vw: innerWidth, vh: innerHeight };
};

for (const [w, h] of SIZES) {
  test.describe(`${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    for (const p of PANELS) {
      // Andy oct21: under the big-screen tiers the BLITZ pack picker stays the ordinary 660px card (blitz-pack-picker-fit)
      if (p.name === 'blitz dialog' && w < 1800) continue;
      test(`${p.name} fills at least 60% of the width and 55% of the height`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.route('**/umami.is/**', (r) => r.abort());
        await p.nav(page);
        await page.waitForTimeout(900); // the open fades + the fit hooks' rAF settle
        const m = await page.evaluate(ink, p.root);
        expect(m, `${p.root} on screen`).not.toBeNull();
        expect(m.frac, `${p.name}: ink spans ${(m.frac * 100).toFixed(0)}% of ${w}px`).toBeGreaterThanOrEqual(MIN_W);
        // a 2-player BLITZ results list is two rows: under the laptop tier its height is content, not room (a 1.2x zoom
        // pushed the 8-player card off the top at 1093x614 and onto TOP SCORE at 1280x720) - the width still has to fill
        const contentTall = p.name === 'blitz results' && w < 1340;
        if (!contentTall) expect(m.fracH, `${p.name}: ink spans ${(m.fracH * 100).toFixed(0)}% of ${h}px`).toBeGreaterThanOrEqual(minH(w));
        if (p.overlay) {
          expect(m.box.l, `${p.name} inside the left edge`).toBeGreaterThanOrEqual(-2);
          expect(m.box.t, `${p.name} inside the top edge`).toBeGreaterThanOrEqual(-2);
          expect(m.box.r, `${p.name} inside the right edge`).toBeLessThanOrEqual(m.vw + 2);
          expect(m.box.b, `${p.name} inside the bottom edge`).toBeLessThanOrEqual(m.vh + 2);
        }
        if (p.name.startsWith('blitz results')) {
          const inside = await page.locator('.cb-over-card').evaluate((card) => {
            const c = card.getBoundingClientRect();
            const t = card.querySelector('.cb-go-main .game-over-title').getBoundingClientRect();
            return t.left >= c.left - 1 && t.right <= c.right + 1;
          });
          expect(inside, 'GAME OVER inside the card').toBe(true);
          const lines = await page.locator('.cb-go-main .game-over-title').evaluate((t) => t.offsetHeight / parseFloat(getComputedStyle(t).fontSize)); // both in the card's own (unzoomed) px
          expect(lines, 'GAME OVER reads on one line').toBeLessThan(1.6);
        }
      });
    }
  });
}

// IN-GAME (dec14 round 3): every board MID-ROUND — WORD BOMB and BLITZ at 2 and 8 players, CHAIN, FUSE, WORD RACE, SAT RUSH,
// LONGSHOT — fills the screen the same way (at 1920x1080 CHAIN sat in a band across 51% of the height, WORD RACE in a 1600px
// box), and the bigger board still has nothing on anything, nothing cut, nothing under 13px (support/fitProblems.js).
// The SAT HUD's slanted cells overlap by their boxes only, and its REWARD numeral's line box runs past the poster frame
// (game-fit.spec.js RUSH_SKIP).
// Word Bomb's live word is one span per letter, kerned into each other on purpose (e2e/wb-text-overlap.spec.js owns it).
const WB_SKIP = ['.wbl .g'];
const INGAME_SKIP = { 'sat rush': ['.sr-hud-sound', '.sr-mult'], 'word bomb, 2 players': WB_SKIP, 'word bomb, 8 players': WB_SKIP };
for (const [w, h] of SIZES) {
  test.describe(`${w}x${h} in game`, () => {
    test.use({ viewport: { width: w, height: h } });
    for (const g of INGAME) {
      test(`${g.name}: the board fills the screen, nothing overlaps, nothing under 13px`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.route('**/umami.is/**', (r) => r.abort());
        await g.nav(page);
        await page.waitForTimeout(900);
        await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 4000 }).catch(() => {});
        const m = await page.evaluate(ink, g.root);
        expect(m, `${g.root} on screen`).not.toBeNull();
        expect(m.frac, `${g.name}: ink spans ${(m.frac * 100).toFixed(0)}% of ${w}px`).toBeGreaterThanOrEqual(MIN_W);
        expect(m.fracH, `${g.name}: ink spans ${(m.fracH * 100).toFixed(0)}% of ${h}px`).toBeGreaterThanOrEqual(minH(w));
        // under 1340 a long seat name (MAXIMUMOVERDRIVE) still fits-to-width below 13px - the 2-player label between its seat and
        // the bomb, the 8-player plate; seat-names-fit.spec.js owns those floors (plates >= 11px)
        const seatNames = w < 1340 && g.name.startsWith('word bomb') ? ['.wb-seat .game-player-name-text'] : [];
        expect(await page.evaluate(fitProblems, { rootSel: g.root, skip: [...(INGAME_SKIP[g.name] || []), ...seatNames], minFont: 13 }), g.name).toEqual([]);
      });
    }
  });
}
