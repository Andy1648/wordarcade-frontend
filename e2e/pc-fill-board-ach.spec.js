// e2e/pc-fill-board-ach.spec.js — dec12 PC FILL (Andy: every PC screen as clean and full as the menu). The LEADERBOARD and
// ACHIEVEMENTS were a 1366×657 stage centred in the window: at 1920x743 ~190–280px of empty margin each side, at 1920x1080
// / 1366x768 empty bands above and below; the achievement bars had no numbers and the badges sat small in big tiles.
// At every PC / Chromebook size this FAILS on: a tile, legendary, medal row or list off the screen; content that leaves a
// wide empty margin (< 90% of the width, < 85% of the height); an overlap, spill or off-screen text (support/overlap.js);
// an achievement bar without its count, or a count that does not fit its bar; a tile badge under 52px.
// Extreme values: 16-letter and CJK names, LV 9,999, ranks 1 / 100 / 9,999, a 1.23M gem balance, a 989K count.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';
import { expectNoLayoutDefects } from './support/overlap.js';

const SIZES = [[1366, 768], [1920, 743], [1366, 625], [1280, 650], [1920, 1080]];
const SECRET = 'd9'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const r = (id, username, o) => ({ id, username, level: 10, rebirths: 0, stars: 0, lifetime_words: 500, lifetime_letters: 2500, wins_per_word: 10, econ: 13, submitted_at: FUTURE, ...o });
const NAMES = ['WWWWWWWWWWWWWWWW', '最強のタイピング王者です', 'MMMMMMMMMMMMMMMM', '한국어이름최고다', 'xX_sniper_Xx_99', '打字大师中文名字很长'];

/** n rows ranked by rebirths then level; the six extreme names lead at R99 / LV 9,999. (An R9,998 save hangs the menu
 *  before the board opens — far past any real save, ~R53 — so the extremes stop at what a player can reach.) */
function board(n) {
  return Array.from({ length: n }, (_, i) => r(`p${i}`, i < NAMES.length ? NAMES[i] : `player${String(i).padStart(5, '0')}`, {
    rebirths: i < NAMES.length ? 99 - i : 60,
    level: i < NAMES.length ? 9999 - i : 9000 - i,
    lifetime_words: 9876543 - i,
  }));
}

async function openBoard(page, [w, h], { rows, meRank }) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (rt) => rt.abort());
  await installBackendMock(page);
  await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; });
  const above = rows[meRank - 2];
  const me = { rebirths: above.rebirths, level: above.level - 1, lifetime_words: above.lifetime_words };
  const shared = { rows: [...rows, r('me', 'NOBUFFNOBUFFNOBU', me)], secrets: new Map([[SECRET, 'me']]), saves: new Map() };
  await mockBoard(page, [], { caps: true, shared, econ: true, boardEcon: true, weekly: true, rebirth: { delayMs: 0 }, season2: true });
  await page.addInitScript(({ secret, me }) => {
    if (sessionStorage.getItem('pcf.seeded')) return;
    sessionStorage.setItem('pcf.seeded', '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'me', username: 'NOBUFFNOBUFFNOBU' }));
    localStorage.setItem('taw.lb.secret', secret);
    localStorage.setItem('taw.econ', '12');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: me.level, f: 0.1, rc: me.rebirths, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', String(me.rebirths));
  }, { secret: SECRET, me });
  await page.goto('/?portal=1&season2=1');
  await navControl(page, 'leaderboard').click();
  const lb = page.locator('.lb2');
  await lb.waitFor({ state: 'visible' });
  await expect(lb.locator('.lb2-col--1')).toHaveAttribute('data-id', 'p0', { timeout: 15_000 });
  await expect(lb.locator('.lb2-row.is-me, .lb2-col.is-me').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  return lb;
}

/** The board's left column and list: on screen, and spanning the window. */
function boardBoxes(page) {
  return page.evaluate(() => {
    const box = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
    return { top3: box('.lb2-top3'), climb: box('.lb2-climb'), list: box('.lb2-list'), head: box('.lb2-head'), W: innerWidth, H: innerHeight };
  });
}
function expectBoardFills(g, label) {
  for (const k of ['top3', 'climb', 'list', 'head']) {
    const b = g[k];
    expect(b, `${label}: ${k} is there`).not.toBeNull();
    expect(b.l, `${label}: ${k} left edge on screen`).toBeGreaterThanOrEqual(-0.5);
    expect(b.r, `${label}: ${k} right edge on screen`).toBeLessThanOrEqual(g.W + 0.5);
    expect(b.t, `${label}: ${k} top on screen`).toBeGreaterThanOrEqual(-0.5);
    expect(b.b, `${label}: ${k} bottom on screen`).toBeLessThanOrEqual(g.H + 0.5);
  }
  expect((g.list.r - g.top3.l) / g.W, `${label}: the board spans the width`).toBeGreaterThan(0.9);
  expect(Math.max(g.list.b, g.climb.b) / g.H, `${label}: the board runs to the foot`).toBeGreaterThan(0.85);
  expect(g.top3.r, `${label}: the medal rows stop before the list`).toBeLessThanOrEqual(g.list.l);
}

for (const vp of SIZES) {
  const s = `${vp[0]}x${vp[1]}`;
  test(`${s}: the LEADERBOARD fills the window — you on the podium, long + CJK names, LV 9,999`, async ({ page }) => {
    test.setTimeout(60_000);
    const lb = await openBoard(page, vp, { rows: board(60), meRank: 2 });
    await expect(lb.locator('.lb2-col--2')).toHaveClass(/is-me/);
    expectBoardFills(await boardBoxes(page), s);
    await expectNoLayoutDefects(expect, page, `board ${s}`, { scope: '.lb2' });
  });
}

for (const vp of [[1920, 743], [1366, 625]]) {
  for (const meRank of [100, 9999]) {
    const s = `${vp[0]}x${vp[1]}`;
    test(`${s}: the LEADERBOARD fills the window at rank #${meRank}`, async ({ page }) => {
      test.setTimeout(90_000);
      const lb = await openBoard(page, vp, { rows: board(10_000), meRank });
      await expect(lb.locator('.lb2-row.is-me .lb2-rk')).toHaveText(meRank.toLocaleString('en-US'));
      expectBoardFills(await boardBoxes(page), `${s} #${meRank}`);
      await expectNoLayoutDefects(expect, page, `board ${s} #${meRank}`, { scope: '.lb2' });
    });
  }
}

async function openAch(page, [w, h]) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (rt) => rt.abort());
  await installBackendMock(page);
  await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; });
  const row = { id: 'me-pcf', username: 'Claimer', level: 1, rebirths: 0, lifetime_words: 0, lifetime_letters: 0, wins_per_word: 0, econ: 12 };
  await mockBoard(page, [], { caps: true, shared: { rows: [row], secrets: new Map([[SECRET, row.id]]), saves: new Map() }, econ: true, boardEcon: true, rebirth: { delayMs: 0 }, season2: true });
  await page.addInitScript(({ secret, id }) => {
    if (sessionStorage.getItem('pcfa.seeded')) return;
    sessionStorage.setItem('pcfa.seeded', '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id, username: 'Claimer' }));
    localStorage.setItem('taw.lb.secret', secret);
    localStorage.setItem('taw.econ', '12');
    // TYPE WORDS ready at 988K, BEAT BOTS 4,200 / 5,000 (III claimed), FIND GEARS maxed, the rest under way
    localStorage.setItem('taw.s2.count', JSON.stringify({ words: 988654, bots: 4200, epic: 2, mp: 1, chain: 2, reb: 1, power: 1, marks: Array.from({ length: 28 }, (_, i) => `m${i}`) }));
    localStorage.setItem('taw.s2.ach', JSON.stringify({ bots: 4, index: 3 }));
    localStorage.setItem('taw.s2.gems', JSON.stringify({ bal: 1234567 }));
  }, { secret: SECRET, id: row.id });
  await page.goto('/?portal=1&season2=1');
  await page.locator('.homepage-nav-btn.is-ach').click();
  const ach = page.locator('.av3-overlay');
  await ach.waitFor({ state: 'visible' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600); // the tiles' finite rise
  return ach;
}

for (const vp of SIZES) {
  const s = `${vp[0]}x${vp[1]}`;
  test(`${s}: ACHIEVEMENTS fill the window — numbered bars, big badges, every legendary on screen`, async ({ page }) => {
    const ach = await openAch(page, vp);
    await expect(ach.locator('.av3-cell')).toHaveCount(8);
    const g = await page.evaluate(() => {
      const rect = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; };
      const all = (s) => [...document.querySelectorAll(s)].map(rect);
      return {
        W: innerWidth,
        H: innerHeight,
        boxes: [...all('.av3-cell'), ...all('.av3-lg-item'), ...all('.av3-hero'), ...all('.av3-gems .kp-body'), ...all('.av3-back')],
        hero: rect(document.querySelector('.av3-hero')),
        gems: rect(document.querySelector('.av3-gems .kp-body')),
        lgBottom: Math.max(...all('.av3-lg-item').map((b) => b.b)),
        badges: all('.av3-cell .av3-badge--small').map((b) => b.w),
        bars: [...document.querySelectorAll('.av3-cell:not(.is-max) .av3-bar')].map((b) => {
          const n = b.querySelector('.av3-bar-n');
          return { text: n ? n.textContent : '', fits: !!n && n.scrollWidth <= b.clientWidth + 1 };
        }),
      };
    });
    for (const b of g.boxes) {
      expect(b.l, `${s}: on screen (left)`).toBeGreaterThanOrEqual(-0.5);
      expect(b.r, `${s}: on screen (right)`).toBeLessThanOrEqual(g.W + 0.5);
      expect(b.t, `${s}: on screen (top)`).toBeGreaterThanOrEqual(-0.5);
      expect(b.b, `${s}: on screen (bottom) — LEGENDARIES were cut at 743`).toBeLessThanOrEqual(g.H + 0.5);
    }
    expect((g.gems.r - g.hero.l) / g.W, `${s}: the screen spans the width`).toBeGreaterThan(0.9);
    expect(g.lgBottom / g.H, `${s}: LEGENDARIES sit at the foot`).toBeGreaterThan(0.85);
    for (const w of g.badges) expect(w, `${s}: a tile badge is too small`).toBeGreaterThanOrEqual(52);
    expect(g.bars.length, 'the tiles that are not ready show a bar').toBeGreaterThan(0);
    for (const b of g.bars) {
      expect(b.text, `${s}: a bar prints its count`).toMatch(/\d/);
      expect(b.fits, `${s}: "${b.text}" fits its bar`).toBe(true);
    }
    await expect(ach.locator('[data-ach="bots"] .av3-bar-n')).toHaveText('4,200 / 5,000');
    // TYPE WORDS at 988K of 100 is READY: the hero reads 100 / 100, never a count past its goal
    await expect(ach.locator('.av3-hero')).toHaveAttribute('data-hero', 'type');
    await expect(ach.locator('.av3-hero .av3-have')).toHaveText('100');
    await expect(ach.locator('.av3-hero .av3-hero-prize')).toBeVisible();
    await expectNoLayoutDefects(expect, page, `achievements ${s}`, { scope: '.av3-overlay' });
    // MASTERY: the road on screen too
    await ach.getByRole('tab', { name: 'MASTERY' }).click();
    await expect(ach.getByTestId('mastery-panel')).toBeVisible();
    await page.waitForTimeout(500);
    await expectNoLayoutDefects(expect, page, `mastery ${s}`, { scope: '.av3-overlay' });
  });
}
