// e2e/social-screens.spec.js — the multiplayer SOCIAL screens at 1920x743 / 1366x625 / 390x844 / 360x640 (dec13 sweep).
// Mocked socket, no prod. The menu's OPEN ROOMS (0 / 1 / 7), the JOIN ROOM list (0 / 1 / 30 rooms: long + CJK names,
// full rooms, live games), JOIN by code refused (bad code / full / started), the room lobby as a GUEST (2 / 8 players) and
// WATCHING a Word Bomb game. Every screen: the page never scrolls, no control leaves the window, no text under 13px in
// the checked parts, and every visible row's action owns its own tap. The four fixes this pass made:
//   * a WATCHER's header on a phone (SPECTATING + N WATCHING + sound + LEAVE) ran LEAVE off the card / the window,
//   * the in-game LEAVE was a 32px-tall target on a PC (its hit area now reaches 44px; the drawing is unchanged),
//   * a 20-character host name in the JOIN ROOM list scaled to ~9px on a 360 phone (it wraps now, full size),
//   * a join POPPED the waiting mascot into the room's flow for 600ms, shoving the roster down and back on a phone.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const SHOTS = process.env.SOCIAL_SHOTS || '';
const SIZES = [[1920, 743], [1366, 625], [390, 844], [360, 640]];
const HOSTS = ['GLOWWORM', 'A VERY LONG HOSTNAME', 'ZED', 'caffeinatedowl68', 'MR SPELLING BEE CHMP', '龍之谷の王様プレイヤー', 'Q', 'XX_NOSCOPE_420XX'];
const MODES = ['word-bomb', 'category-blitz', 'word-race', 'word-bomb', 'oddball'];
const rooms = (n) => Array.from({ length: n }, (_, i) => {
  const live = i % 3 === 0;
  const full = i % 5 === 1;
  return {
    code: `R${String(i).padStart(4, '0')}`, gameType: MODES[i % 5], playerCount: live || full ? 8 : 1 + (i % 7), maxPlayers: 8,
    status: live ? 'playing' : 'waiting', hostName: HOSTS[i % 8], ...(i % 2 ? { hostHero: 'mecha' } : {}), spectators: live ? i % 4 : 0,
    ...(live ? { canSpectate: i % 9 !== 0, watch: i % 9 === 0 ? 'unsupported' : 'open' } : {}), ...(!live && i === 4 ? { startsInMs: 11000 } : {}),
  };
});
const NAMES = ['GLOWWORM', 'NITROHORNET37', '龍之谷の王様プレイヤー', 'MIA', 'SUPERCALIFRAGILI', '김민준최고수', 'ZED', 'XX_NOSCOPE_420XX'];

/** what's wrong on screen: page scroll, controls outside the window, tiny drawn text in `textSel` */
const problems = (page, textSel) => page.evaluate((textSel) => {
  const out = [];
  const doc = document.scrollingElement;
  if (doc.scrollHeight > innerHeight + 1 || doc.scrollWidth > innerWidth + 1) out.push(`page scrolls ${doc.scrollWidth}x${doc.scrollHeight}`);
  const shown = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && Number(s.opacity) > 0.05; };
  // a control is judged where its scroller lets it show (a row scrolled out of a list is not "off screen")
  const clip = (e) => { let b = e.getBoundingClientRect(); b = { l: b.left, t: b.top, r: b.right, bt: b.bottom };
    for (let a = e.parentElement; a; a = a.parentElement) { const s = getComputedStyle(a); if (!/(auto|scroll)/.test(s.overflowY + s.overflowX)) continue;
      const q = a.getBoundingClientRect(); b = { l: Math.max(b.l, q.left), t: Math.max(b.t, q.top), r: Math.min(b.r, q.right), bt: Math.min(b.bt, q.bottom) }; }
    return b.r - b.l > 1 && b.bt - b.t > 1 ? b : null; };
  for (const e of document.querySelectorAll('#root button, #root input')) {
    if (!shown(e)) continue;
    const b = clip(e);
    if (b && (b.l < -1 || b.t < -1 || b.r > innerWidth + 1 || b.bt > innerHeight + 1)) out.push(`off screen: ${String(e.className).split(' ')[0]} "${e.textContent.trim().slice(0, 16)}"`);
  }
  for (const e of document.querySelectorAll(textSel)) {
    if (!shown(e) || !clip(e)) continue;
    const inner = e.querySelector('.fit-in');
    const k = inner && inner.style.transform ? parseFloat(inner.style.transform.replace('scale(', '')) : 1;
    const px = parseFloat(getComputedStyle(inner || e).fontSize) * k;
    if (px < 12.95) out.push(`tiny: ${String(e.className).split(' ')[0]} "${e.textContent.trim().slice(0, 16)}" ${px.toFixed(1)}px`);
  }
  return out;
}, textSel);

/** the visible rows of the JOIN ROOM list whose action a tap would miss */
const deadRows = (page) => page.evaluate(() => {
  const list = document.querySelector('[data-testid="browser-list"]');
  const L = list.getBoundingClientRect();
  return [...list.querySelectorAll('[data-testid="browser-room-row"]')].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= L.top && b.bottom <= L.bottom; }).flatMap((r) => {
    const a = (r.querySelector('.browser-row-status') || r).getBoundingClientRect();
    return [[a.left + 4, a.top + a.height / 2], [a.right - 4, a.top + a.height / 2]].filter(([x, y]) => !r.contains(document.elementFromPoint(x, y))).map(() => r.dataset.code);
  });
});

for (const [w, h] of SIZES) {
  const phone = w < 480;
  const tag = `${w}x${h}`;
  async function boot(browser) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    const page = await ctx.newPage();
    const mock = await installBackendMock(page);
    await page.addInitScript(() => {
      try {
        for (const k of ['taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems', 'taw.seenGameSpotlight', 'taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1');
        localStorage.setItem('wa_playername', 'NITROHORNET37');
        localStorage.setItem('wa_has_played', '1');
      } catch { /* storage blocked */ }
      window.__TAW_LUCKY = 'off';
      window.__TAW_RARE_POP = 'off';
    });
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    return { ctx, page, mock };
  }
  const settle = async (page) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400); };
  const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${tag}-${name}.png` }); } };

  test(`${tag}: open rooms, the JOIN ROOM list (0/1/30) and refused joins fit, every row tappable`, async ({ browser }) => {
    test.setTimeout(180000);
    const { ctx, page, mock } = await boot(browser);
    await mock.waitForSent('list_public_rooms', 10000);
    for (const n of [0, 1, 7]) {
      mock.pushToClient({ type: 'public_rooms', payload: { rooms: rooms(n) } });
      await settle(page);
      expect(await problems(page, '.menu-rooms *:not(:has(*))'), `menu rooms ${n}`).toEqual([]);
      await shot(page, `menu-rooms-${n}`);
    }
    const chip = page.getByTestId('menu-rooms-chip');
    await ((await chip.isVisible()) ? chip : page.getByTestId('menu-rooms-more')).click();
    await page.locator('.browser-wrap').waitFor();
    for (const n of [0, 1, 30]) {
      mock.pushToClient({ type: 'public_rooms', payload: { rooms: rooms(n) } });
      await expect(page.getByTestId('browser-room-row')).toHaveCount(n);
      await settle(page);
      expect(await problems(page, '.browser-row-host, .browser-row-game, .browser-row-status, .browser-row-state, .browser-group-head'), `list ${n}`).toEqual([]);
      if (n) expect(await deadRows(page), `list ${n}: dead taps`).toEqual([]);
      await shot(page, `browse-${n}`);
    }
    // the bottom of 30 rooms: still every visible action owns its tap (nothing parked over the list's end)
    await page.getByTestId('browser-list').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await settle(page);
    expect(await deadRows(page), 'list end: dead taps').toEqual([]);
    expect(await problems(page, '.browser-row-host'), 'list end').toEqual([]);
    await shot(page, 'browse-30-end');
    // JOIN by code, refused by the server: the reason shows, in the window, in plain words
    for (const [k, raw, says] of [['bad', 'No room found with that code.', /GHOSTED/], ['full', 'That room is full.', /PACKED/], ['started', 'That game has already started.', /TOO LATE/]]) {
      await page.locator('.browser-code-input').fill('ZZZZZ');
      await page.locator('.browser-code-join-btn').click();
      mock.pushToClient({ type: 'error', payload: { message: raw, context: 'join_room' } });
      const err = page.locator('.browser-error');
      await expect(err).toContainText(says);
      const b = await err.boundingBox();
      expect(b.y + b.height, `${k}: the reason is on screen`).toBeLessThanOrEqual(h);
      expect(await problems(page, '.browser-error'), `join ${k}`).toEqual([]);
      await shot(page, `join-${k}`);
    }
    await ctx.close();
  });

  test(`${tag}: the room as a GUEST (2 / 8 players) fits, and a join does not shove the roster`, async ({ browser }) => {
    const { ctx, page, mock } = await boot(browser);
    const roster = (n) => NAMES.slice(0, n).map((name, i) => ({ id: i === 1 ? 'e2e-player' : `p${i}`, name, lives: 3, ...(i % 2 ? { hero: 'mecha' } : {}) }));
    const push = (n) => mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: 'p0', difficultyKey: 'chill', isPublic: true, players: roster(n) } });
    mock.pushToClient({ type: 'room_joined', payload: { code: 'ABCD', playerId: 'e2e-player' } });
    push(2);
    await page.locator('.room-wrap').waitFor();
    await settle(page);
    expect(await problems(page, '.room-player-name, .room-section-label, .room-difficulty-readonly, .room-waiting-msg'), 'guest 2').toEqual([]);
    await shot(page, 'lobby-guest-2');
    const firstSeat = page.locator('.room-players-list > .room-player-slot').first();
    for (const n of [3, 4, 5, 6, 7, 8]) {
      push(n);
      await expect(page.locator('.room-players-list > .room-player-slot:not(.room-seat-open)')).toHaveCount(n);
      // mid-pop the roster already sits where it rests once the pop is over. (Not vs the 2-player room: a full room on a
      // PC slims its seats at the 5th player and the roster settles 8px lower — a layout change, not the pop.)
      const mid = (await firstSeat.boundingBox()).y;
      await page.waitForTimeout(900);
      expect(Math.abs((await firstSeat.boundingBox()).y - mid), `join ${n}: roster shoved`).toBeLessThanOrEqual(1);
    }
    await settle(page);
    const full = await page.evaluate(() => {
      const L = document.querySelector('.room-players-list').getBoundingClientRect();
      return [...document.querySelectorAll('.room-players-list > .room-player-slot')].filter((e) => { const b = e.getBoundingClientRect(); return b.top >= L.top - 1 && b.bottom <= L.bottom + 1; }).length;
    });
    expect(full, 'guest 8: at least two full seats in view').toBeGreaterThanOrEqual(2);
    expect(await problems(page, '.room-player-name, .room-section-label, .room-difficulty-readonly, .room-waiting-msg'), 'guest 8').toEqual([]);
    await shot(page, 'lobby-guest-8');
    await ctx.close();
  });

  test(`${tag}: WATCHING Word Bomb — the header cluster stays in the card, LEAVE is a 44px target`, async ({ browser }) => {
    const { ctx, page, mock } = await boot(browser);
    const players = NAMES.map((name, i) => ({ id: `p${i}`, name, lives: 3, isHost: i === 0 }));
    mock.pushToClient({ type: 'room_spectating', payload: { code: 'WXYZ' } });
    mock.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', gameType: 'word-bomb', hostId: 'p0', difficultyKey: 'chill', players, watchers: 3 } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb', difficultyKey: 'chill', spectator: true, watchOnly: true } });
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players, combo: 'ing', timerSeconds: 20, maxLives: 3, usedWords: ['SINGING', 'BREATHTAKING'] } });
    await page.getByTestId('watch-chip').waitFor({ timeout: 20000 });
    await settle(page);
    const hdr = await page.evaluate(() => {
      const card = document.querySelector('.game-header').getBoundingClientRect();
      const leave = document.querySelector('.game-leave-btn').getBoundingClientRect();
      const outside = [...document.querySelectorAll('.game-header-actions > *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < card.left - 3 || r.right > card.right + 3 || r.right > innerWidth); }).map((e) => String(e.className).split(' ')[0]);
      // the hit area: a tap 1px inside a 44px band centred on the drawn button lands on LEAVE
      const cy = leave.top + leave.height / 2;
      const hit = [cy - 21, cy + 21].every((y) => { const t = document.elementFromPoint(leave.left + leave.width / 2, y); return t && t.closest('.game-leave-btn'); });
      return { outside, hit };
    });
    expect(hdr.outside, 'header cluster inside the card').toEqual([]);
    expect(hdr.hit, 'LEAVE answers a tap across 44px').toBe(true);
    expect(await problems(page, '.game-watch-pill, .watch-count'), 'watch').toEqual([]);
    await shot(page, 'watch-wb');
    await ctx.close();
  });
}
