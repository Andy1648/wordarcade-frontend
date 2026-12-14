// e2e/small-laptops.spec.js (dec14 sweeps) — the two laptop sizes the earlier sweeps had missed: a 1093x614 Chromebook
// and a 1280x720 laptop. GEARS: the roll screen, with a rich save and a LEGENDARY+ ticket waiting:
//   - the reel's cards and the result line stay INSIDE the reel panel's frame (1093x614: the CSS 187px cards ran up over
//     INDEX / EQUIPPED / gems — the height fit ran only at >= 1200px wide; 1280x720: the fit measured before the ticket
//     offer landed and grew the controls, so the band ran 8px over the panel's top and the result line 10px past its bottom);
//   - OPEN LEGENDARY+ ROLL stays in its column (1093: nowrap ~410px in a ~330px column, over ROLL);
//   - nothing on the screen overlaps, leaves the window or reads under 13px.
// UPGRADES: the boosts shelf is the whole 4 × 2 in one view (1093: 3 columns hung the last row under the panel;
//   1280: OVERDRIVE's deal gem made it scroll 7px) and every card's name sits whole in its band (1093: SEALED ROLL
//   ellipsized, OVERDRIVE ran under the sash).
// DAILY CONTRACTS: the stage is scaled to the window, so text is checked as DRAWN (font-size × the scale) — 1093 drew
//   TODAY / the streak rule / NEW CONTRACTS IN / the tier tags at 11–12px.
// (Wheel, profile, customize, leaderboard, rebirth and buy-gems were swept at both sizes too, and were clean.)
// THE REST OF THE APP (outside games + shop), real fonts: the splash gate, the menu in every theme, the four mode
//   dialogs, name entry, the room at 2 and 8 players, join by code, the menu's OPEN ROOMS + the public rooms list (15
//   rooms, 20-char hosts), settings (+ its reset confirm), credits and the update log — no overlaps / spills / controls
//   off the window, no page scroll, no text DRAWN under 13px (FitText's scale counted). The OPEN ROOMS host line was
//   FitText-scaled to 11.7px for a 20-char host (also at 1366); it wraps now, as its CSS always said.
// SHOTS=<dir> saves the pictures.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady } from './support/menu.js';
import { fitProblems } from './support/fitProblems.js';
import { layoutDefects } from './support/overlap.js';
import { smallAndClipped } from './support/fitScan.js';
import { THEME_IDS } from './support/screens.js';

const SECRET = 'a7'.repeat(24);
const TID = '2b6f5a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b';
const core = fs.readFileSync('src/progress/markRollsCore.js', 'utf8');
const ALL = [...new Set(core.match(/'mk-[a-z0-9-]+'/g))].map((x) => x.slice(1, -1));

async function boot(page, w, h, rich) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  const me = { id: 'me', username: 'GEARME', level: rich ? 80 : 3, rebirths: rich ? 12 : 0, lifetime_words: 100 };
  await mockBoard(page, [], { caps: true, econ: true, boardEcon: true, season2: true, shared: { rows: [me], secrets: new Map([[SECRET, 'me']]), saves: new Map() } }).catch(() => {});
  let spent = false;
  await page.route('**/rpc/lb_tickets', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tickets: spent ? [] : [{ id: TID, tier: 'legendary', state: 'owned', source: 'streak' }], streak: null }) }));
  await page.route('**/rpc/lb_ticket_roll', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, ticket: TID, tier: 'legendary', pick: { mark: 'mk-eclipse', tier: 'mythic', shiny: false } }) }));
  await page.route('**/rpc/lb_ticket_claim', (r) => { spent = true; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, ticket: TID }) }); });
  const marks = {};
  if (rich) ALL.forEach((id, i) => { marks[id] = { n: 9, first: 1 + i }; });
  await page.addInitScript(({ marks, rich, secret }) => {
    if (sessionStorage.getItem('gs.seeded')) return;
    sessionStorage.setItem('gs.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    const set = {
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.lb.profile': JSON.stringify({ id: 'me', username: 'GEARME' }), 'taw.lb.secret': secret,
      'taw.s2.xp': JSON.stringify(rich ? { lv: 87, f: 0.6, rc: 12, v: 10 } : { lv: 3, f: 0.1, rc: 0, v: 10 }), 'taw.s2.rebirths': rich ? '12' : '0',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: rich ? 9_840_250 : 0, peak: 60, streak: 3, mig: 1 }),
      'taw.markRolls': JSON.stringify({ v: 3, rolls: rich ? 9600 : 0, sinceEpic: 3, sinceLegendary: 59, everEpic: rich, starter: true, marks, milestones: [] }),
    };
    if (rich) { set['taw.permanentMarks'] = JSON.stringify(Object.keys(marks)); set['taw.mark'] = 'mk-singularity'; }
    for (const [k, v] of Object.entries(set)) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  }, { marks, rich, secret: SECRET });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  page.setDefaultTimeout(15_000);
}

const SH = process.env.SHOTS;
for (const [w, h] of [[1093, 614], [1280, 720]]) {
  test(`${w}x${h}: the reel and its result line sit inside the panel; the ticket stays off ROLL; nothing overlaps`, async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page, w, h, true);
    await page.locator('[data-nav="gears"]:visible').first().click();
    await page.locator('.rs-roll').waitFor({ timeout: 40_000 });
    await page.getByTestId('roll-ticket').waitFor({ timeout: 20_000 });
    await page.waitForTimeout(1200);
    if (SH) await page.screenshot({ path: `${SH}/${w}x${h}-roll.png` });
    const m = await page.evaluate(() => {
      const st = document.querySelector('.rs-stage');
      const s = st.getBoundingClientRect();
      const bw = parseFloat(getComputedStyle(st).borderTopWidth);
      const cells = [...document.querySelectorAll('.rs-cell')].map((c) => c.getBoundingClientRect()).filter((r) => r.width);
      const slot = document.querySelector('.rs-result-slot').getBoundingClientRect();
      const roll = document.querySelector('.rs-roll').getBoundingClientRect();
      const tk = document.querySelector('[data-testid="roll-ticket"]').getBoundingClientRect();
      const top = document.querySelector('.rs-top').getBoundingClientRect();
      return { inTop: s.top + bw, inBot: s.bottom - bw, cTop: Math.min(...cells.map((r) => r.top)), cBot: Math.max(...cells.map((r) => r.bottom)), slotBot: slot.bottom, barBot: top.bottom,
        overlap: Math.max(0, Math.min(roll.right, tk.right) - Math.max(roll.left, tk.left)) * Math.max(0, Math.min(roll.bottom, tk.bottom) - Math.max(roll.top, tk.top)), tkR: tk.right, vw: innerWidth };
    });
    expect(m.cTop, `the reel's cards start under the panel's top frame (${JSON.stringify(m)})`).toBeGreaterThanOrEqual(m.inTop - 1);
    expect(m.cTop, 'the cards never reach up over the top bar').toBeGreaterThan(m.barBot);
    expect(m.cBot, 'the cards end above the panel bottom').toBeLessThanOrEqual(m.inBot + 1);
    expect(m.slotBot, 'the result line stays inside the panel').toBeLessThanOrEqual(m.inBot + 1);
    expect(m.overlap, 'OPEN … ROLL does not lie on ROLL').toBe(0);
    expect(m.tkR, 'the ticket button stays on screen').toBeLessThanOrEqual(m.vw);
    const probs = await page.evaluate(fitProblems, { rootSel: '.rs-overlay', minFont: 13 });
    expect(probs).toEqual([]);
  });
}

for (const [w, h] of [[1093, 614], [1280, 720]]) {
  test(`${w}x${h}: UPGRADES — the boosts shelf fits whole, no scroll, every name whole in its band`, async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page, w, h, true);
    await page.locator('[data-nav="shop"]:visible').first().click();
    await page.locator('.sp2-grid .sp2-card').first().waitFor();
    await page.waitForTimeout(900);
    if (SH) await page.screenshot({ path: `${SH}/${w}x${h}-shop.png` });
    const m = await page.evaluate(() => {
      const g = document.querySelector('.sp2-grid');
      const names = [...document.querySelectorAll('.sp2-grid .sp2-name')].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => `${n.textContent} ${n.scrollWidth}>${n.clientWidth}`);
      return { sh: g.scrollHeight, ch: g.clientHeight, names };
    });
    expect(m.sh, 'the shelf does not scroll').toBeLessThanOrEqual(m.ch + 1);
    expect(m.names, 'no card name is cut').toEqual([]);
    expect(await page.evaluate(fitProblems, { rootSel: '.sp2', minFont: 13 })).toEqual([]);
  });

  test(`${w}x${h}: DAILY CONTRACTS — every line draws at 13px or more; nothing overlaps or scrolls`, async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page, w, h, true);
    await page.locator('[data-nav="contracts"]:visible').first().click();
    const sheet = page.getByTestId('contracts-sheet');
    await sheet.waitFor();
    await page.waitForTimeout(1200);
    if (SH) await page.screenshot({ path: `${SH}/${w}x${h}-contracts.png` });
    const small = await page.evaluate(() => {
      const scr = document.querySelector('.cx3-screen');
      const k = parseFloat(getComputedStyle(scr).getPropertyValue('--cx-k')) || 1;
      const out = [];
      for (const el of scr.querySelectorAll('*')) {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const px = parseFloat(getComputedStyle(el).fontSize) * k;
        if (px < 12.95) out.push(`${el.className || el.tagName} "${el.textContent.trim().slice(0, 20)}" ${px.toFixed(1)}px`);
      }
      return out;
    });
    expect(small, 'text drawn under 13px').toEqual([]);
    const sc = await page.evaluate(() => document.scrollingElement.scrollHeight - innerHeight);
    expect(sc, 'the page does not scroll').toBeLessThanOrEqual(1);
  });
}

// ---- THE REST OF THE APP ----
const host = (i) => ['GLOWWORM', 'A VERY LONG HOSTNAME', 'ZED', 'caffeinatedowl68', 'MR SPELLING BEE CHMP', 'Q'][i % 6];
const rooms15 = () => Array.from({ length: 15 }, (_, i) => {
  const live = i % 3 === 0;
  return { code: `R${String(i).padStart(4, '0')}`, gameType: ['word-bomb', 'category-blitz', 'word-race', 'word-bomb'][i % 4], playerCount: live ? 8 : 1 + (i % 7), maxPlayers: 8,
    status: live ? 'playing' : 'waiting', hostName: host(i), spectators: live ? i % 4 : 0, ...(live ? { canSpectate: true, watch: 'open' } : {}) };
});
const roster = (n) => Array.from({ length: n }, (_, i) => ({ id: i ? `p${i}` : 'e2e-player', name: i ? ['XX_NOSCOPE_420XX', 'BETTERTHANANDYXX', 'MIA', 'SUPERCALIFRAGILI', 'ZED', 'caffeinatedowl68', 'Q'][i - 1] : 'WordWizard99', lives: 3 }));

async function bootApp(page, w, h, { lv = 40, theme = null, url = '/?portal=1&season2=1' } = {}) {
  await page.setViewportSize({ width: w, height: h });
  const mock = await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue()); // Bungee is wider than the fallback
  await page.addInitScript(({ lv, theme }) => {
    try {
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.rollsOn', 'taw.marksRevealed']) localStorage.setItem(k, '1');
      for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier', 'pv10']) localStorage.setItem(`taw.tut.${k}`, '1');
      localStorage.setItem('taw.seen.patch', '2026-10-22'); // patchNotes/patchSeen.js PATCH_ID
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv, f: 0.1, rc: 0, v: 10 }));
      if (theme) localStorage.setItem('taw.theme', theme);
    } catch { /* storage blocked */ }
  }, { lv, theme });
  await page.goto(url);
  if (url.includes('portal')) await menuReady(page);
  return mock;
}

async function fits(page, label, root, { list = null } = {}) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity), null, { timeout: 6000 }).catch(() => {});
  if (SH) await page.screenshot({ path: `${SH}/${label}.png` });
  const d = await layoutDefects(page, { scope: root });
  expect.soft({ overlaps: d.overlaps, spills: d.spills, offscreen: d.offscreen }, `${label}: layout`).toEqual({ overlaps: [], spills: [], offscreen: [] });
  const m = await smallAndClipped(page, root, 13);
  expect.soft(m.tiny, `${label}: text drawn under 13px`).toEqual([]);
  // a row scrolled out of a LIST is "cut" by the list on purpose
  expect.soft(m.clipped.filter((c) => !list || !c.includes(list)), `${label}: controls cut`).toEqual([]);
  const sc = await page.evaluate(() => document.scrollingElement.scrollHeight - innerHeight);
  expect.soft(sc, `${label}: the page does not scroll`).toBeLessThanOrEqual(1);
}

for (const [w, h] of [[1093, 614], [1280, 720]]) {
  const T = `${w}x${h}`;
  test(`${T}: the splash gate and the menu in every theme fit`, async ({ page }) => {
    test.setTimeout(150_000);
    await bootApp(page, w, h, { url: '/?season2=1' });
    await page.locator('.splash-screen').waitFor({ state: 'visible' });
    await fits(page, `${T}-splash`, '.splash-screen');
    for (const theme of THEME_IDS) {
      await page.evaluate((t) => localStorage.setItem('taw.theme', t), theme);
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
      await fits(page, `${T}-menu-${theme}`, '.homepage-wrap');
    }
  });

  test(`${T}: the four mode dialogs fit`, async ({ page }) => {
    test.setTimeout(150_000);
    await bootApp(page, w, h, { lv: 60 });
    for (const g of ['word-bomb', 'category-blitz', 'chain', 'fuse']) {
      await page.locator(`.game-card-magnet[data-game="${g}"] .game-card`).first().click();
      await page.locator('.mode-dialog-shell').waitFor({ state: 'visible' });
      await fits(page, `${T}-dialog-${g}`, '.mode-dialog-shell');
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
    }
  });

  test(`${T}: name entry, the room at 2 and 8 players, join by code`, async ({ page }) => {
    test.setTimeout(150_000);
    const mock = await bootApp(page, w, h);
    await page.locator('.game-card-magnet[data-game="word-bomb"] .game-card').first().click();
    await page.locator('.mode-dialog-btn-create').click();
    await page.locator('.lobby-box').waitFor({ state: 'visible' });
    await fits(page, `${T}-name`, '.lobby-wrap');
    await page.locator('#player-name-input').fill('WordWizard99');
    await page.locator('.lobby-continue-btn').click();
    await mock.waitForSent('create_room');
    for (const n of [2, 8]) {
      mock.pushToClient({ type: 'room_update', payload: { code: 'ABCDE', gameType: 'word-bomb', hostId: 'e2e-player', difficultyKey: 'chill', players: roster(n) } });
      await page.locator('.room-box').waitFor({ state: 'visible' });
      await fits(page, `${T}-room${n}`, '.room-wrap');
    }
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await page.locator('.game-card-magnet[data-game="word-bomb"] .game-card').first().click();
    await page.locator('.mode-dialog-btn-join').click();
    await page.locator('.browser-box').waitFor({ state: 'visible' });
    await fits(page, `${T}-join`, '.browser-wrap');
  });

  test(`${T}: OPEN ROOMS on the menu + the public rooms list (15 rooms, 20-char hosts)`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => { try { localStorage.setItem('wa_playername', 'TESTER'); } catch { /* blocked */ } });
    const mock = await bootApp(page, w, h);
    await mock.waitForSent('list_public_rooms', 10000);
    mock.pushToClient({ type: 'public_rooms', payload: { rooms: rooms15() } });
    // the OPEN ROOMS panel owns the right column from 1200px; under it the menu shows an "N OPEN" chip
    await page.getByTestId('menu-room-row').or(page.getByTestId('menu-rooms-chip')).first().waitFor();
    await fits(page, `${T}-menu-rooms`, '.homepage-wrap');
    const chip = page.getByTestId('menu-rooms-chip');
    if (await chip.isVisible()) await chip.click(); else await page.getByTestId('menu-rooms-more').click();
    mock.pushToClient({ type: 'public_rooms', payload: { rooms: rooms15() } });
    await page.getByTestId('browser-room-row').first().waitFor();
    await fits(page, `${T}-public-rooms`, '.browser-wrap', { list: 'browser-list' });
  });

  test(`${T}: settings (+ reset confirm), credits and the update log fit`, async ({ page }) => {
    test.setTimeout(150_000);
    await bootApp(page, w, h);
    await page.locator('[data-nav="settings"]:visible').first().click();
    await page.locator('.sp-sheet').waitFor({ state: 'visible' });
    await fits(page, `${T}-settings`, '.sp-sheet');
    await page.getByTestId('sp-reset-open').click();
    await page.getByTestId('sp-reset-yes').waitFor({ state: 'visible' });
    await fits(page, `${T}-settings-reset`, '.sp-sheet');
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await page.locator('[data-nav="settings"]:visible').first().click();
    await page.locator('.sp-credits').click();
    await page.locator('.credits-wrap').waitFor({ state: 'visible' });
    await fits(page, `${T}-credits`, '.credits-wrap');
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await page.locator('[data-nav="news"]').first().click();
    await page.getByTestId('patch-notes').waitFor({ state: 'visible' });
    await fits(page, `${T}-news`, '[data-testid="patch-notes"]');
  });
}
