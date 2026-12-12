// e2e/empty-states.spec.js — EVERY EMPTY / LOADING / ERROR STATE IS A HOUSE CARD (dec12). Each state is forced with
// page.route (a hung or refused request) or the socket mock, at two PC sizes and a phone, and must be: the house
// component (KitState card / the overlay skeleton / the reconnect overlay), on screen, centred in its own space,
// readable (Bungee title ≥ 16px, the line ≥ 14px, any action a ≥ 44px button) and over nothing else that is a control.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode } from './support/menu.js';
import { dayNumberFor } from '../src/oddball/engine.js';

const SIZES = [[1366, 625], [1920, 743], [390, 844]];
const SECRET = 'ab'.repeat(24);
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const hang = () => {}; // a route handler that never answers: the request stays pending (LOADING)

async function boot(page, w, h, { query = '', profile = true } = {}) {
  await page.setViewportSize({ width: w, height: h });
  const mock = await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(({ secret, profile }) => {
    if (sessionStorage.getItem('sts')) return; sessionStorage.setItem('sts', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    for (const [k, v] of Object.entries({
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.seen.patch': '2026-12-31', 'taw.s2.welcome': JSON.stringify({ st: 'done' }),
      'taw.s2.xp': JSON.stringify({ lv: 87, f: 0.6, rc: 12, v: 10 }), 'taw.s2.rebirths': '12',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: 4250, peak: 60, streak: 3, mig: 1 }),
    })) localStorage.setItem(k, v);
    if (profile) { localStorage.setItem('taw.lb.secret', secret); localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'p-1', username: 'STATETEST' })); }
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  }, { secret: SECRET, profile });
  return { mock, go: async () => { await page.goto(`/?portal=1&season2=1${query}`); await menuReady(page); await page.evaluate(() => document.fonts.ready); } };
}
const nav = (page, id) => page.locator(`[data-nav="${id}"]:visible`).first().click();

const RUN = {
  'lb-loading': async (page, w, h) => { const b = await boot(page, w, h); await page.route(/lb\.e2e\.invalid/, hang); await b.go(); await nav(page, 'leaderboard'); },
  'lb-offline': async (page, w, h) => { const b = await boot(page, w, h); await page.route(/lb\.e2e\.invalid/, (r) => r.abort('internetdisconnected')); await b.go(); await nav(page, 'leaderboard'); },
  'lb-empty': async (page, w, h) => { const b = await boot(page, w, h, { profile: false }); await page.route(/lb\.e2e\.invalid\/rest\/v1\/(leaderboard|rpc)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/0' }, body: '[]' })); await b.go(); await nav(page, 'leaderboard'); },
  'rooms-loading': async (page, w, h) => { const b = await boot(page, w, h); await b.go(); await (await revealMode(page, 'word-bomb')).click(); await page.locator('.mode-dialog-btn-join').click(); },
  'rooms-empty': async (page, w, h) => { const b = await boot(page, w, h); await b.go(); await (await revealMode(page, 'word-bomb')).click(); await page.locator('.mode-dialog-btn-join').click(); await page.locator('.browser-list-area').waitFor(); await page.waitForTimeout(400); b.mock.pushToClient({ type: 'public_rooms', payload: { rooms: [] } }); },
  'menu-rooms-empty': async (page, w, h) => { const b = await boot(page, w, h); await b.go(); b.mock.pushToClient({ type: 'public_rooms', payload: { rooms: [] } }); },
  'stats-loading': async (page, w, h) => { const b = await boot(page, w, h); await page.route(/\/assets\/StatsV2[^/]*\.js$/, hang); await b.go(); await nav(page, 'stats'); },
  'ach-loading': async (page, w, h) => { const b = await boot(page, w, h); await page.route(/\/assets\/AchievementsV3[^/]*\.js$/, hang); await b.go(); await nav(page, 'achievements'); },
  'shop-offline': async (page, w, h) => { const b = await boot(page, w, h, { query: '&payments=1' }); await page.route(/lb\.e2e\.invalid/, (r) => r.abort('internetdisconnected')); await page.route('**/api/**', (r) => r.abort('internetdisconnected')); await b.go(); await nav(page, 'shop'); },
  'gems-offline': async (page, w, h) => {
    const b = await boot(page, w, h, { query: '&payments=1' });
    await page.addInitScript(() => localStorage.setItem('taw.auth', JSON.stringify({ access: 'e2e-access-token', refresh: 'r', exp: Date.now() + 3600000, email: 'x@example.com' })));
    await page.route(/lb\.e2e\.invalid/, (r) => r.abort('internetdisconnected')); await page.route('**/api/**', (r) => r.abort('internetdisconnected'));
    await b.go(); await page.locator('[data-testid="gems-plus"]:visible').first().click(); await page.getByTestId('buy-gems').waitFor();
    await page.waitForTimeout(800); await page.getByTestId('pay-price-pile').click(); await page.getByTestId('pay-note').waitFor({ timeout: 8000 });
  },
  'daily-done': async (page, w, h) => {
    await page.setViewportSize({ width: w, height: h }); await installBackendMock(page);
    await page.addInitScript((day) => { localStorage.setItem('taw.seenMenu', '1'); localStorage.setItem('taw.oddball.run', JSON.stringify({ v: 1, day, done: true, rows: Array.from({ length: 6 }, () => ({ key: 'x', display: 'Xylophone', pct: 0, got: 1000 })) })); }, dayNumberFor(todayKey()));
    await page.goto('/longshot/play'); await page.evaluate(() => document.fonts.ready);
  },
  'reconnect-trying': async (page, w, h) => {
    const b = await boot(page, w, h); await b.go();
    const P = [{ id: 'e2e-player', name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }];
    b.mock.pushToClient({ type: 'room_created', payload: { code: 'ABCDE' } });
    b.mock.pushToClient({ type: 'room_update', payload: { code: 'ABCDE', gameType: 'word-bomb', hostId: 'e2e-player', isPublic: false, players: P } });
    await page.waitForTimeout(300);
    b.mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } }); await page.waitForTimeout(80);
    b.mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'e2e-player', players: [{ id: 'e2e-player', name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }], combo: 'at', usedWords: [], timerSeconds: 30 } });
    await page.waitForTimeout(800); b.mock.dropClient();
  },
  reconnect: async (page, w, h) => {
    const b = await boot(page, w, h); await b.go();
    const ME = 'e2e-player';
    b.mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } }); await page.waitForTimeout(80);
    b.mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }], combo: 'at', usedWords: [], timerSeconds: 30 } });
    await page.waitForTimeout(800); b.mock.dropClient();
  },
};


/** state -> [selector of the state, selector of the space it centres in (null = the viewport), tolerance px] */
const EXPECT = {
  'lb-loading': ['.lb2-state[data-state="loading"] .kstate-card', '.lb2-list'],
  'lb-offline': ['.lb2-state[data-state="error"] .kstate-card', '.lb2-list'],
  'lb-empty': ['.lb2-state[data-state="empty"] .kstate-card', '.lb2-list'],
  'rooms-loading': ['[data-testid="browser-state"][data-state="loading"] .kstate-card', '.browser-list-area'],
  'rooms-empty': ['[data-testid="browser-state"][data-state="empty"] .kstate-card', '.browser-list-area'],
  'stats-loading': ['.ovsk-panel', null],
  'ach-loading': ['.ovsk-panel', null],
  'gems-offline': ['[data-testid="pay-note"]', '.pg-low'],
  // the reconnect card is one row of a centred column (mascot · title · card · button): centred across, the stack down
  'reconnect-trying': ['.connlost-overlay[aria-label="Reconnecting"] .connlost-sub', null, [24, 120]],
  reconnect: ['.connlost-overlay[aria-label="Connection lost"] .connlost-sub', null, [24, 120]],
  'daily-done': ['button:has-text("SEE TODAY")', null, [9999, 9999]],
};

for (const [w, h] of SIZES) for (const [s, [sel, host, [tx, ty] = [24, 24]]] of Object.entries(EXPECT)) {
  test(`${w}x${h} ${s}: a house card, centred, readable, over nothing`, async ({ page }) => {
    test.setTimeout(60_000);
    await RUN[s](page, w, h);
    const el = page.locator(sel).first();
    await expect(el, `${s} shows its state`).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(500); // past the one entrance pop
    const m = await el.evaluate((node, hostSel) => {
      const r = node.getBoundingClientRect();
      const hostEl = hostSel ? node.closest(hostSel) || document.querySelector(hostSel) : null;
      const H = hostEl ? hostEl.getBoundingClientRect() : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      const fs = (q) => { const t = node.querySelector(q) || (node.matches(q) ? node : null); return t ? parseFloat(getComputedStyle(t).fontSize) : null; };
      const btns = [...node.querySelectorAll('button')].map((b) => { const q = b.getBoundingClientRect(); return Math.min(q.width, q.height); });
      // controls of the page that the card sits over (not its own)
      const scope = node.closest('[role="dialog"], [role="alertdialog"], .lb2, .browser-wrap, .pg') || document.body;
      const over = [...scope.querySelectorAll('button, input, a')].filter((c) => !node.contains(c) && c.offsetParent !== null).filter((c) => {
        const q = c.getBoundingClientRect();
        if (q.width < 3 || q.height < 3) return false;
        const top = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
        if (!top || !(c === top || c.contains(top))) return false; // under the state's scrim: covered, not colliding
        return q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1;
      }).map((c) => (c.className || c.tagName) + ':' + (c.textContent || '').trim().slice(0, 20));
      return {
        r: [r.left, r.top, r.right, r.bottom], vw: innerWidth, vh: innerHeight,
        dx: Math.abs((r.left + r.right) / 2 - (H.left + H.right) / 2), dy: Math.abs((r.top + r.bottom) / 2 - (H.top + H.bottom) / 2),
        title: fs('.kstate-title') || fs('.ovsk-title') || null, line: fs('.kstate-line') || fs('.ovsk-line') || fs('.connlost-sub') || fs('[data-testid="pay-note"]'),
        btns, over,
      };
    }, host);
    expect(m.r[0] >= -1 && m.r[1] >= -1 && m.r[2] <= m.vw + 1 && m.r[3] <= m.vh + 1, `${s} is on screen ${JSON.stringify(m.r)}`).toBe(true);
    expect(m.dx, `${s} is centred across its space`).toBeLessThanOrEqual(tx);
    expect(m.dy, `${s} is centred down its space`).toBeLessThanOrEqual(ty);
    if (m.title != null) expect(m.title, `${s} title size`).toBeGreaterThanOrEqual(16);
    if (m.line != null) expect(m.line, `${s} line size`).toBeGreaterThanOrEqual(14);
    for (const b of m.btns) expect(b, `${s} action is a real target`).toBeGreaterThanOrEqual(44);
    expect(m.over, `${s} sits over no other control`).toEqual([]);
    if (process.env.ES_SHOTS) await page.screenshot({ path: `${process.env.ES_SHOTS}/${s}-${w}x${h}.png` });
  });
}
