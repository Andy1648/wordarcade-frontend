// e2e/fresh-player.spec.js — A BRAND-NEW PLAYER'S SCREENS (dec14). A fresh save (LV3, 0 gems, 0 wins, no gear, no
// name, no games) opens every screen a newcomer can reach, at 1366x768 and 390x844, and each must:
//   - say something (no blank panel: real text on screen),
//   - print no "undefined" / NaN / null / [object …] / Infinity, no "0/0" and no "N TO N" range that reads as nonsense,
//   - offer at least one way forward (a visible, enabled control that is not BACK / MENU / ✕),
//   - and keep the fresh-player copy this pass set: the profile's stopwatch reads NEW (not "0S"), the ALL TIME card's
//     first game is UP NEXT (not "TODAY" before any game), the collection names the way in (not "100 TO 100").
// FRESH_SHOTS=<dir> saves a frame per test (the contact sheet).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady } from './support/menu.js';

const SHOTS = process.env.FRESH_SHOTS;
const SIZES = [[1366, 768], [390, 844]];
// the board a newcomer sees: full, every row above them (they have no row)
const ROWS = Array.from({ length: 60 }, (_, i) => ({
  id: `p${i}`, username: `PLAYER${i + 1}`, level: 400 - i * 3, rebirths: 60 - i, stars: 0, lifetime_words: 5000, lifetime_letters: 20000,
  wins_per_word: 10, econ: 13, submitted_at: new Date(Date.now() + 864e5).toISOString(),
}));

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  const mock = await installBackendMock(page);
  await mockBoard(page, [], {
    caps: true, shared: { rows: ROWS.map((r) => ({ ...r })), secrets: new Map(), saves: new Map() },
    econ: true, boardEcon: true, season2: true, weekly: true, s2Weekly: true,
  });
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => {
    if (sessionStorage.getItem('fresh')) return; sessionStorage.setItem('fresh', '1');
    // past the tutorials and the welcome (they are their own screens), otherwise a zero save: LV3 is where the core
    // menu opens, 0 gems, 0 wins, no gear, no name, no game played
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    for (const [k, v] of Object.entries({
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.seen.patch': '2026-12-31',
      'taw.s2.welcome': JSON.stringify({ st: 'done' }), 'taw.s2.xp': JSON.stringify({ lv: 3, f: 0, rc: 0, v: 10 }),
      'taw.s2.gems': JSON.stringify({ v: 1, bal: 0, peak: 0, streak: 0, mig: 1 }),
    })) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.evaluate(() => document.fonts.ready);
  return mock;
}
const nav = (page, id) => page.locator(`[data-nav="${id}"]:visible`).first().click();
const tab = (page, name) => page.getByRole('tab', { name }).or(page.getByRole('button', { name })).first().click();

/** screen -> [open it, the selector it shows, an optional copy check] */
const SCREENS = {
  profile: [async (p) => nav(p, 'profile'), '[data-testid="profile-popup"]',
    async (p) => expect(p.getByTestId('profile-medal-time')).toContainText('NEW')],
  customize: [async (p) => { await nav(p, 'profile'); await p.getByTestId('profile-kit').click(); }, '[data-testid="profile-popup"].is-customize, [data-testid="profile-popup"]'],
  stats: [async (p) => nav(p, 'stats'), '.st2-life'],
  'stats-all-time': [async (p) => { await nav(p, 'stats'); await p.locator('.st2-life-k').click(); }, '.pc-card',
    async (p) => expect(p.locator('.pc-foot')).toContainText('FIRST GAME: UP NEXT')],
  collection: [async (p) => { await nav(p, 'stats'); await p.locator('.st2-life-k').click(); await tab(p, /COLLECTION/); }, '.coll-total',
    async (p) => expect(p.locator('.coll-milestone-label').first()).toContainText('LAND A WORD IN ANY GAME')],
  gears: [async (p) => nav(p, 'gears'), '.rs-overlay'],
  index: [async (p) => { await nav(p, 'gears'); await p.getByTestId('roll-index').click(); }, '.mx-grid, .marks-overlay'],
  leaderboard: [async (p) => nav(p, 'leaderboard'), '.lb2-row'],
  contracts: [async (p) => nav(p, 'contracts'), '[data-testid="quests-tab"]'],
  quests: [async (p) => { await nav(p, 'contracts'); await p.getByTestId('quests-tab').first().click(); }, '.qs-card, [class*="qs-"]'],
  achievements: [async (p) => nav(p, 'achievements'), '[role="tab"], .ach3, [class*="ach"]'],
  shop: [async (p) => nav(p, 'shop'), '.shop-panel, [aria-label="Upgrades"]'],
  'shop-cosmetics': [async (p) => { await nav(p, 'shop'); await tab(p, /COSMETICS/); }, '.shop-panel, [aria-label="Upgrades"]'],
  news: [async (p) => nav(p, 'news'), '[role="dialog"]'],
  'public-rooms': [async (p, m) => {
    const { joinControl } = await import('./support/menu.js');
    await (await joinControl(p)).click();
    await p.locator('.browser-list-area').waitFor();
    await p.waitForTimeout(400);
    m.pushToClient({ type: 'public_rooms', payload: { rooms: [] } });
  }, '[data-testid="browser-state"][data-state="empty"] .kstate-card'],
};

const ODD = [/\bundefined\b/i, /\bNaN\b/, /\bnull\b/i, /\[object/i, /Infinity/, /(^|\D)0\s*\/\s*0(\D|$)/];
const EXIT = /^(?:←|‹|<|❮)?\s*(?:MENU|BACK|ROLL|PROFILE|CLOSE|✕|×|X)?\s*$/i;

for (const [w, h] of SIZES) for (const [name, [open, sel, copy]] of Object.entries(SCREENS)) {
  test(`${w}x${h} ${name}: says what it is, no odd values, a way forward`, async ({ page }) => {
    const mock = await boot(page, w, h);
    await open(page, mock);
    await page.locator(sel).first().waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(900);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${w}.png` });
    const r = await page.evaluate(() => {
      const vis = (el) => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth; };
      const texts = [];
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const t = n.nodeValue.replace(/\s+/g, ' ').trim();
        if (!t || !n.parentElement || n.parentElement.closest('script,style,svg,[aria-hidden="true"]')) continue;
        if (vis(n.parentElement)) texts.push(t);
      }
      // what's on top: a dialog / overlay if one is open, else the page
      const controls = [...document.querySelectorAll('button, a[href], [role="button"], [role="tab"]')]
        .filter((b) => vis(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !b.closest('[inert],[aria-hidden="true"]'))
        .map((b) => {
          const bb = b.getBoundingClientRect(); const top = document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2);
          return { t: (b.innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim(), top: !!top && (b === top || b.contains(top)) };
        })
        .filter((c) => c.top);
      return { texts, controls };
    });
    const all = r.texts.join(' | ');
    expect(r.texts.length, 'the screen says something').toBeGreaterThan(4);
    for (const re of ODD) expect(r.texts.filter((t) => re.test(t)), `odd value ${re}`).toEqual([]);
    // "N TO N" with the same N on both sides reads as a range, not a count left
    expect(r.texts.filter((t) => { const m = /(\d[\d,]*)\s+TO\s+(\d[\d,]*)/i.exec(t); return m && m[1] === m[2]; }), 'N TO N').toEqual([]);
    const forward = r.controls.filter((c) => c.t && !EXIT.test(c.t));
    expect(forward.length, `a way forward on ${name} (controls: ${r.controls.map((c) => c.t).join(', ')}; text: ${all.slice(0, 300)})`).toBeGreaterThan(0);
    if (copy) await copy(page);
  });
}
