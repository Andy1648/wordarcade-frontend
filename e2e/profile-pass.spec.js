// e2e/profile-pass.spec.js (dec12 profile pass) — a rich save (every gear ×9, 22 heroes, LV 835 R9, a long bio, 311 h
// played) on PC (1920x743, 1366x625) and phone (390x844):
//   - the GEARS reel cards' stat lines render at least 13px on screen (they were 11–12px; the 828 reel pool is untouched);
//   - STATS: a gear's name on its chip never shrinks under 13px (SINGULARITY was 12px) and a two-word one wraps;
//   - ALL TIME (STATS ▸ MORE): its ✕ is the kit close (804) and on a PC the panel fills the window (it was a 460px
//     column scrolling ~4000px), the same width on both tabs;
//   - PROFILE on a phone fits with no scroll and TIME PLAYED reads ≥ 13px ("311h", was "311h 17m" squeezed to 12px).
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';

process.env.SHOT_FONTS = '1';
const SHOTS = process.env.SHOTS;
const SECRET = 'c3'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const core = fs.readFileSync('src/progress/markRollsCore.js', 'utf8');
const ALLMK = [...new Set(core.match(/'mk-[a-z0-9-]+'/g))].map((x) => x.slice(1, -1));
const ach = fs.readFileSync('src/progress/achievements.js', 'utf8');
const ALLACH = [...new Set([...ach.matchAll(/\{ id: '([a-z0-9-]+)', cat:/g)].map((m) => m[1]))];
const HEROES = ['glitch', 'hex', 'dud', 'lexi', 'shh', 'sizzle', 'quill', 'jinx', 'salty', 'buzz', 'zip', 'boo', 'mecha', 'nova', 'drake', 'magma', 'facet', 'riot-elite', 'glitch-elite', 'hype-elite', 'brawl-elite', 'hex-elite'];
const ROWS = Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, username: i % 2 ? `WWMMWWMMWWMMWW${i}` : `PLAYER_${i}_XYZ`, level: 900 - i * 10, rebirths: 9 - Math.floor(i / 5), stars: 0, lifetime_words: 5000 - i, lifetime_letters: 25000, wins_per_word: 10, econ: 13, submitted_at: FUTURE }));
const SHOW = { gear1: 'mk-kraken', gear2: 'mk-hydra', base_wins: 1900000, wins_per_word: 51300000, gears_found: 99, gears_total: 127, power: 16, bio: 'typing since the flash days. word bomb main, blitz enjoyer, will out-type you at 3am no cap' };

async function boot(page, w, h, rich, gear = 'mk-singularity') {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  const me = { id: 'me', username: rich ? 'WWMMWWMMWWMMWWM9' : 'NEWBIE', level: rich ? 835 : 3, rebirths: rich ? 9 : 0, stars: 0, lifetime_words: 4000, lifetime_letters: 20000, wins_per_word: 10, econ: 13, submitted_at: FUTURE };
  await mockBoard(page, [], { caps: true, econ: true, boardEcon: true, weekly: true, season2: true, shared: { rows: [...ROWS.map((r) => ({ ...r })), me], secrets: new Map([[SECRET, 'me']]), saves: new Map() } });
  await page.route('**/rest/v1/profile_showcase*', (route) => {
    const q = decodeURIComponent(new URL(route.request().url()).search);
    const ids = (q.match(/profile_id=(?:eq\.([^&]+)|in\.\(([^)]*)\))/) || []).slice(1).filter(Boolean).join(',').split(',').filter((id) => id && (rich || id !== 'me'));
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ids.map((profile_id) => ({ profile_id, ...SHOW }))) });
  });
  const marks = {};
  if (rich) ALLMK.forEach((id, i) => { marks[id] = { n: 9, first: 1 + i }; });
  await page.addInitScript(({ marks, rich, secret, heroes, achs, name, gear }) => {
    if (sessionStorage.getItem('ps.seeded')) return;
    sessionStorage.setItem('ps.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    const set = {
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seen.patch': '2026-12-31', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.lb.profile': JSON.stringify({ id: 'me', username: name }), 'taw.lb.secret': secret,
      'taw.s2.xp': JSON.stringify(rich ? { lv: 835, f: 0.6, rc: 9, v: 10 } : { lv: 3, f: 0.1, rc: 0, v: 10 }), 'taw.s2.rebirths': rich ? '9' : '0',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: rich ? 9_840_250 : 0, peak: 60, streak: 3, mig: 1 }),
      'taw.markRolls': JSON.stringify({ v: 3, rolls: rich ? 9600 : 0, sinceEpic: 3, sinceLegendary: 59, everEpic: rich, starter: true, marks, milestones: [] }),
    };
    if (rich) Object.assign(set, {
      'taw.permanentMarks': JSON.stringify(Object.keys(marks)), 'taw.mark': gear,
      'taw.s2.heroes': JSON.stringify(heroes), 'taw.s2.playsec': String(311 * 3600 + 17 * 60),
      'taw.bio': 'typing since the flash days. word bomb main, blitz enjoyer, will out-type you at 3am',
      'taw.achievements': JSON.stringify(achs.slice(0, Math.floor(achs.length * 0.7))),
      'wa_words': JSON.stringify({ total: 148_230, byMode: {} }),
      'taw.mastery': JSON.stringify({ 'word-bomb': 9000, blitz: 7000, chain: 5000, fuse: 3000, sat: 2000 }),
      'taw.records': JSON.stringify({ v: 1, longestCombo: 148, longestStreak: 212, rarest: { word: 'SESQUIPEDALIANISM', band: 'mythic', mult: 40 }, obscure: 12_400, lucky: 913, maxLevel: 999, firstPlayed: Date.now() - 400 * 864e5, sessions: 4120 }),
      'taw.wins': '98765432100',
    });
    for (const [k, v] of Object.entries(set)) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true; window.__TAW_NO_CONTRACTS = true; window.__TAW_NO_AUTONAME = true;
  }, { marks, rich, secret: SECRET, heroes: HEROES, achs: ALLACH, name: me.username, gear });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  page.setDefaultTimeout(12_000);
}


/** on-screen px of each text node's font: computed size × every ancestor's scale (transform matrix / --mc-s card scale) */
const renderedPx = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((x) => x.getBoundingClientRect().width > 0)
  .map((x) => {
    let k = 1;
    for (let a = x; a; a = a.parentElement) {
      const t = getComputedStyle(a).transform;
      if (t && t !== 'none') { const m = new DOMMatrix(t); k *= Math.hypot(m.a, m.b); }
    }
    return { t: x.textContent.trim().slice(0, 20), px: +(parseFloat(getComputedStyle(x).fontSize) * k).toFixed(1) };
  }), sel);

for (const [w, h] of [[1920, 743], [1366, 625], [390, 844]]) {
  const sz = `${w}x${h}`;
  test(`${sz}: the GEARS reel cards' stat lines are at least 13px`, async ({ page }) => {
    await boot(page, w, h, true);
    await page.locator('[data-nav="gears"]:visible').first().click();
    await page.locator('.rs-roll').waitFor({ timeout: 40_000 });
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity), null, { timeout: 8000 }).catch(() => {});
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${sz}-reel.png` });
    // the cards in the window (the pool keeps off-window ones too)
    const px = await page.evaluate(() => {
      const win = document.querySelector('.rs-win');
      const wr = win.getBoundingClientRect();
      return [...document.querySelectorAll('.rs-cell .mc-sub:not(.is-none):not(.is-q), .rs-cell .mc-hero:not(.is-ach) .mc-kind')].filter((x) => {
        const r = x.getBoundingClientRect();
        return r.width > 0 && r.left >= Math.max(0, wr.left) && r.right <= Math.min(innerWidth, wr.right);
      }).map((x) => {
        const t = getComputedStyle(x.closest('.mc-face')).transform; // the card face is drawn at 180 and scaled
        const k = t && t !== 'none' ? new DOMMatrix(t).a : 1;
        return { t: x.textContent.slice(0, 18), px: +(parseFloat(getComputedStyle(x).fontSize) * k).toFixed(2) };
      });
    });
    expect(px.length, 'reel cards on screen').toBeGreaterThan(2);
    expect(px.filter((r) => r.px < 12.95), 'reel card text under 13px').toEqual([]);
  });

  test(`${sz}: STATS chips + ALL TIME`, async ({ page }) => {
    await boot(page, w, h, true, 'mk-gumball');
    await navControl(page, 'stats').click();
    await page.locator('.st2-head').waitFor();
    await page.waitForTimeout(800);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${sz}-stats.png` });
    const tags = await renderedPx(page, '.st2-chip-tag .fit-in');
    expect(tags.length).toBeGreaterThan(2);
    expect(tags.filter((r) => r.px < 12.95), 'chip tags under 13px').toEqual([]);
    await page.locator('.st2-life-k').click();
    await page.locator('.stats-tabs').waitFor();
    await page.waitForTimeout(500);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${sz}-alltime.png` });
    await expect(page.locator('.stats-close'), 'the kit ✕ (804)').toHaveClass(/kb--close/);
    const pw = () => page.locator('.stats-panel').evaluate((el) => el.getBoundingClientRect().width / innerWidth);
    const first = await pw();
    if (w >= 1100) expect(first, 'ALL TIME fills the PC window').toBeGreaterThan(0.6);
    await page.locator('.stats-tab').nth(1).click();
    await page.waitForTimeout(300);
    expect(Math.abs((await pw()) - first), 'the panel keeps its width across tabs').toBeLessThan(0.01);
  });
}

test('390x844: PROFILE fits a full account with no scroll; TIME PLAYED reads 13px+', async ({ page }) => {
  await boot(page, 390, 844, true);
  await page.locator('[data-nav="profile"]:visible').first().click();
  const pf = page.getByTestId('profile-popup');
  await pf.waitFor();
  await page.waitForTimeout(700);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/390x844-profile.png` });
  const scroll = await pf.evaluate((el) => [el, ...el.querySelectorAll('*')].filter((n) => /(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1).map((n) => `${n.className} ${n.scrollHeight}>${n.clientHeight}`));
  expect(scroll, 'profile scrolls').toEqual([]);
  const t = await renderedPx(page, '[data-testid="profile-medal-time"] .fit-in');
  expect(t[0].px, `TIME PLAYED "${t[0].t}"`).toBeGreaterThanOrEqual(12.95);
});
