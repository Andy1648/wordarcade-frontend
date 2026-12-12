// e2e/v2-rooms.spec.js — P9d JOIN ROOM / LOBBY / SETTINGS (claude/mockups/v2/RoomSettings.dc.html; SEASON2-QUEUE 9d):
// "letter tiles for the code, an 8-seat lobby, 5-row settings (REDUCE MOTION, NUMBER STYLE). No JOIN ROOM button on the
// menu (players click a mode)."
//
//   * JOIN ROOM (SEASON2): one tile per code character fills as you type, the next one lit; JOIN counts n/5;
//   * LOBBY (SEASON2): the code as letter tiles; 8 seats (the players + open seats); YOU and YOU ARE HOST; a big START
//     naming the mode; START / LEAVE still send the same messages;
//   * SETTINGS (SEASON2, the top-right cog): trimmed (Andy oct9) to SOUND (MUTE + bars) · MUSIC · REDUCE MOTION + RANK
//     PLATE + SAVE PROGRESS; REDUCE MOTION flips live; a stored NUMBER STYLE / KEYBOARD SOUNDS still applies (no UI);
//   * no JOIN ROOM button on the menu (joining is the mode dialogs' JOIN WITH CODE);
//   * flag OFF: the live lobby / join screen / sound panel are untouched;
//   * the four sizes: no scrollbars, no text < 13 px, every control ≥ 44 px.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, joinControl } from './support/menu.js';
import { expectNoLayoutDefects } from './support/overlap.js';

const ME = 'e2e-player';
const PLAYERS = [
  { id: ME, name: 'ANDY', isHost: true },
  { id: 'p2', name: 'KEYSMASH' },
  { id: 'p3', name: 'LOWERCASE' },
];

async function boot(page, { season2 = true, seed = {}, vp = { width: 1366, height: 657 } } = {}) {
  await page.setViewportSize(vp);
  const mock = await installBackendMock(page);
  await page.addInitScript((seed) => {
    if (sessionStorage.getItem('rm.seeded')) return;
    sessionStorage.setItem('rm.seeded', '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  }, seed);
  await page.goto(`/?portal=1${season2 ? '&season2=1' : ''}`);
  await menuReady(page);
  return mock;
}

async function lobby(page, opts) {
  const mock = await boot(page, opts);
  mock.pushToClient({ type: 'room_update', payload: { code: 'KZRTB', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: PLAYERS } });
  await page.locator('.room-wrap').waitFor({ state: 'visible' });
  return mock;
}

test('JOIN ROOM: the code is letter tiles that fill as you type; JOIN counts n/5', async ({ page }) => {
  await boot(page);
  await (await joinControl(page)).click();
  const wrap = page.locator('.browser-wrap');
  await expect(wrap).toHaveAttribute('data-skin', 'v2');
  const tiles = wrap.locator('.browser-code-slot');
  await expect(tiles).toHaveCount(5);
  await expect(wrap.locator('.browser-code-count')).toHaveText('0/5');
  await wrap.locator('#browser-code-input').fill('kzr');
  await expect(tiles.nth(0)).toHaveText('K');
  await expect(tiles.nth(2)).toHaveText('R');
  await expect(tiles.nth(3)).toHaveClass(/is-next/);
  await expect(wrap.locator('.browser-code-count')).toHaveText('3/5');
  const lit = await tiles.nth(0).evaluate((el) => getComputedStyle(el).backgroundColor);
  const empty = await tiles.nth(4).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(lit).not.toBe(empty);
});

test('LOBBY: code tiles, 8 seats (3 players + 5 open), YOU + YOU ARE HOST, a big START naming the mode that starts the game', async ({ page }) => {
  const mock = await lobby(page);
  const wrap = page.locator('.room-wrap');
  await expect(wrap).toHaveAttribute('data-skin', 'v2');
  await expect(wrap.locator('.room-code')).toHaveAttribute('aria-label', 'Room code KZRTB');
  await expect(wrap.locator('.room-code-tile')).toHaveText(['K', 'Z', 'R', 'T', 'B']);
  await expect(wrap.locator('.room-player-chip')).toHaveCount(3);
  await expect(wrap.locator('.room-seat-open')).toHaveCount(5);
  await expect(wrap.locator('.room-players-label')).toContainText('3/8');
  await expect(wrap.locator('.room-you-badge')).toHaveCount(1);
  await expect(wrap.locator('.room-you-host')).toHaveText('YOU ARE HOST');
  // dec12 PC pass: every seat (player or open) is the same height, and each difficulty reads as exactly two lines
  // ("15S" / "3 LIVES") — it used to wrap to a third
  const seatHeights = await wrap.locator('.room-players-list > *').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(seatHeights).size, `seat heights ${seatHeights}`).toBe(1);
  const descLines = await wrap.locator('.room-difficulty-desc').evaluateAll((els) => els.map((e) => {
    const lh = parseFloat(getComputedStyle(e.querySelector('.room-difficulty-part')).lineHeight) || 16;
    return Math.round(e.getBoundingClientRect().height / lh);
  }));
  for (const n of descLines) expect(n, `difficulty lines ${descLines}`).toBeLessThanOrEqual(2);
  if (process.env.RL_SHOTS) await page.screenshot({ path: `${process.env.RL_SHOTS}/lobby-${page.viewportSize().width}.png` });
  const start = wrap.locator('.room-start-btn');
  await expect(start).toContainText('START');
  await expect(start.locator('.room-start-mode')).toHaveText('WORD BOMB');
  const box = await start.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(70);
  await start.click();
  await mock.waitForSent('start_game');
});

test('SETTINGS (trimmed, Andy oct9; oct14 BEAT SYNC in, RANK PLATE out to the rank menu): SOUND · MUSIC · REDUCE MOTION + BEAT SYNC + SAVE PROGRESS; MUTE + the bars; REDUCE MOTION flips live; a stored NUMBER STYLE / KEYBOARD SOUNDS still applies with no UI', async ({ page }) => {
  // a save that picked FULL numbers and the keyboard clack before those rows were cut
  await boot(page, { seed: { 'taw.s2.wins': '1234567', 'taw.numStyle': 'full', 'taw.clack': JSON.stringify({ enabled: true }) } });
  // oct28: the desktop's named SETTINGS button in the left rail once the DAILY WHEEL is up; the phone rail's cog; top-right before
  const btn = page.locator('[data-nav="settings"]:visible').first();
  await expect(btn).toHaveAttribute('aria-label', /^Settings/);
  await btn.click();
  const panel = page.locator('.sp');
  await expect(panel).toBeVisible();
  // oct28 friendly pass: five labelled groups, the rows inside them
  await expect(panel.locator('.sp-group-title')).toHaveText(['SOUND', 'GAMEPLAY', 'REWARD CODE', 'SAVE CODE', 'DANGER ZONE']);
  await expect(panel.locator('.sp-label')).toHaveText(['VOLUME', 'MUSIC', 'REDUCE MOTION', 'BEAT SYNC']);
  // BEAT SYNC (Andy oct14): its own switch, stored, separate from REDUCE MOTION — OFF by default since oct22
  const bs = panel.getByRole('switch', { name: 'Beat sync' });
  await expect(bs).toHaveAttribute('aria-checked', 'false');
  await bs.click();
  await expect(bs).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => localStorage.getItem('taw.beatSync'))).toBe('1');
  await bs.click();
  await expect(panel.getByRole('radio', { name: '1,200,000' })).toHaveCount(0);
  await expect(panel.getByRole('switch', { name: 'Keyboard sounds' })).toHaveCount(0);
  // REDUCE MOTION, live
  const rm = panel.getByRole('switch', { name: 'Reduce motion' });
  const before = await rm.getAttribute('aria-checked');
  await rm.click();
  await expect(rm).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  expect(await page.evaluate(() => localStorage.getItem('taw.reduceMotion'))).toBe(before === 'true' ? '0' : '1');
  // SOUND: a bar sets the level, MUTE silences (events AND the clack) and un-mutes back to that level
  const mute = panel.getByRole('switch', { name: 'Mute sound' });
  await panel.getByRole('radio', { name: 'Sound 70' }).click();
  await expect(page.locator('.sp-val')).toHaveText('70');
  await expect(mute).toHaveAttribute('aria-checked', 'false');
  await mute.click();
  await expect(mute).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.sp-val')).toHaveText('0') // muted reads once: the switch says MUTED, the level just reads 0;
  expect(await page.evaluate(() => localStorage.getItem('taw.sfxEvents'))).toBe('0');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('taw.clack')).enabled)).toBe(false);
  await mute.click();
  await expect(mute).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.sp-val')).toHaveText('70');
  // the stored NUMBER STYLE still applies: the pill abbreviates (it must fit) but its spoken label carries every digit
  expect(await page.evaluate(() => localStorage.getItem('taw.numStyle'))).toBe('full');
  const winsPill = page.locator('.menu-wins-chip:visible').first();
  await expect(winsPill.locator('.kp-num')).toHaveText('1.23M');
  await expect(winsPill).toHaveAttribute('aria-label', /1,234,567/);
});

test('SETTINGS → RESET ACCOUNT (Andy oct11): two steps — CANCEL keeps everything, YES wipes the progress and reloads; settings stay', async ({ page }) => {
  await boot(page, { seed: { 'taw.s2.wins': '1234567', 'taw.s2.xp': JSON.stringify({ lv: 40, f: 0.5, rc: 2, v: 10 }), 'taw.s2.rebirths': '2', 'taw.reduceMotion': '1' } });
  await page.locator('[data-nav="settings"]:visible').first().click();
  const panel = page.locator('.sp');
  await panel.getByTestId('sp-reset-open').click();
  await expect(panel.getByRole('alertdialog', { name: 'Confirm account reset' })).toContainText('CANNOT BE UNDONE');
  await panel.getByRole('button', { name: 'CANCEL' }).click();
  await expect(panel.getByTestId('sp-reset-yes')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('taw.s2.wins'))).toBe('1234567');
  await panel.getByTestId('sp-reset-open').click();
  await Promise.all([page.waitForEvent('load'), panel.getByTestId('sp-reset-yes').click()]);
  await menuReady(page);
  const st = await page.evaluate(() => ({ wins: localStorage.getItem('taw.s2.wins'), rb: localStorage.getItem('taw.s2.rebirths'), rm: localStorage.getItem('taw.reduceMotion') }));
  expect(st.wins === null || st.wins === '0', `wins wiped (${st.wins})`).toBe(true);
  expect(st.rb === null || st.rb === '0', `rebirths wiped (${st.rb})`).toBe(true);
  expect(st.rm, 'the REDUCE MOTION setting survives a progress reset').toBe('1');
});

test('no JOIN ROOM button on the menu — joining is JOIN WITH CODE in a mode dialog', async ({ page }) => {
  await boot(page);
  await expect(page.getByRole('button', { name: /^JOIN( ROOM)?$/ })).toHaveCount(0);
  await expect(await joinControl(page)).toHaveText(/^JOIN$/);
});

test('flag OFF: the live lobby, join screen and sound panel are untouched', async ({ page }) => {
  const mock = await boot(page, { season2: false });
  mock.pushToClient({ type: 'room_update', payload: { code: 'KZRTB', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: PLAYERS } });
  const wrap = page.locator('.room-wrap');
  await wrap.waitFor({ state: 'visible' });
  await expect(wrap).not.toHaveAttribute('data-skin', /.+/);
  await expect(wrap.locator('.room-code-tile')).toHaveCount(0);
  await expect(wrap.locator('.room-seat-open')).toHaveCount(0);
  await expect(wrap.locator('.room-start-btn')).toHaveText('START GAME');
});

for (const vp of [{ width: 1280, height: 551 }, { width: 1366, height: 657 }, { width: 1920, height: 1080 }, { width: 390, height: 844 }]) {
  test(`@${vp.width}x${vp.height}: lobby, join and settings fit — no scrollbars, no text < 13 px, targets ≥ 44 px`, async ({ page }) => {
    test.setTimeout(60_000);
    const audit = (root) => page.evaluate((root) => {
      const de = document.documentElement;
      const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 1 && r.height > 1; };
      const scope = document.querySelector(root) || document.body;
      const small = [...scope.querySelectorAll('*')].filter((el) => vis(el) && [...el.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()))
        .filter((el) => parseFloat(getComputedStyle(el).fontSize) * (el.currentCSSZoom || 1) < 13).map((el) => `${el.tagName}.${el.className}:${el.textContent.trim().slice(0, 16)}:${(parseFloat(getComputedStyle(el).fontSize) * (el.currentCSSZoom || 1)).toFixed(1)}`);
      const tiny = [...scope.querySelectorAll('button, [role="switch"], [role="radio"]')].filter(vis)
        .filter((el) => { const r = el.getBoundingClientRect(); return r.height < 43.5 || r.width < 17; }).map((el) => `${el.className}:${Math.round(el.getBoundingClientRect().height)}`);
      return { h: de.scrollWidth > de.clientWidth, v: de.scrollHeight > de.clientHeight, small, tiny };
    }, root);
    await lobby(page, { vp });
    const a = await audit('.room-wrap');
    expect(a.h).toBe(false);
    expect(a.v).toBe(false);
    expect(a.small).toEqual([]);
    await page.getByRole('button', { name: /^Settings/ }).first().click();
    await expect(page.locator('.sp')).toBeVisible();
    // the popover scales in: measure once its entrance has finished (mid-pop a 44px switch reads 19px — a CI flake)
    await page.waitForFunction(() => document.getAnimations().every((a) => {
      const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming();
      return a.playState !== 'running' || !t || t.iterations === Infinity;
    }));
    const s = await audit('.sp');
    expect(s.h).toBe(false);
    expect(s.small).toEqual([]);
    expect(s.tiny).toEqual([]);
    const pb = await page.locator('.audio-panel--v2').boundingBox();
    expect(pb.x).toBeGreaterThanOrEqual(0);
    expect(pb.y).toBeGreaterThanOrEqual(0);
    expect(pb.x + pb.width).toBeLessThanOrEqual(vp.width);
    expect(pb.y + pb.height).toBeLessThanOrEqual(vp.height);
    // the join screen, fresh page
    await page.goto(`/?portal=1&season2=1`);
    await menuReady(page);
    await (await joinControl(page)).click();
    await page.locator('.browser-wrap').waitFor();
    const j = await audit('.browser-wrap');
    expect(j.h).toBe(false);
    expect(j.v).toBe(false);
    expect(j.small).toEqual([]);
  });
}

// OVERLAP AUDIT (oct29): the live lobby broke at 1024 and on phones — every name cut to one letter + "…" (K…), the
// "BOT · <LEVEL>" badge wrapped into a three-line pillar, YOU sat on the hero and the name, and on a phone START
// (position:sticky) lay over GAME MODE / DIFFICULTY (390x844) and the bot's ✕ (360x640). At each failing size: nothing
// overlaps or spills, no name is ellipsised, the bot badge is one line, and START + the ✕ are really on top (tappable).
const AUDIT_PLAYERS = [
  { id: ME, name: 'KEYFIEND', isHost: true },
  { id: 'p2', name: 'xX_SPEEDDEMON_Xx' },
  { id: 'bot1', name: 'BOT LEXI', isBot: true, botDifficulty: 'medium' },
];
for (const vp of [{ width: 1024, height: 768 }, { width: 1366, height: 768 }, { width: 390, height: 844 }, { width: 360, height: 640 }]) {
  test(`@${vp.width}x${vp.height} overlap audit: seats keep whole names, BOT badge inside its seat, START never over the setup or the bot ✕`, async ({ page }) => {
    const mock = await boot(page, { vp, seed: { 'taw.reduceMotion': '1' } });
    mock.pushToClient({ type: 'room_update', payload: { code: 'KZRTB', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: AUDIT_PLAYERS } });
    const wrap = page.locator('.room-wrap');
    await wrap.waitFor({ state: 'visible' });
    await expect(wrap.locator('.room-player-chip')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300); // the fit-zoom settles on the ResizeObserver's next frame
    // whole names: none is ellipsised / clipped (they wrap in a narrow seat instead)
    const cut = await wrap.locator('.room-player-name').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(cut, 'no seat name is cut').toEqual([]);
    // the bot badge never becomes the old letter-pillar: at most two lines (a narrow seat may break it once at a space),
    // and its text stays inside the seat (the overlap check below)
    const lines = await wrap.locator('.room-bot-badge').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; });
    expect(lines, 'BOT badge on at most two lines').toBeLessThanOrEqual(2);
    // START and the bot's ✕ are the topmost thing at their own centres (nothing covers them; they cover nothing)
    for (const sel of ['.room-start-btn', '.room-bot-remove']) {
      const el = wrap.locator(sel);
      await el.scrollIntoViewIfNeeded();
      const onTop = await el.evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); });
      expect(onTop, `${sel} is on top at its centre`).toBe(true);
    }
    await wrap.locator('.room-main').evaluate((e) => { e.scrollTop = 0; });
    await expectNoLayoutDefects(expect, page, `lobby ${vp.width}x${vp.height}`, { scope: '.room-wrap' });
    if (process.env.SHOTS) await page.screenshot({ path: `claude/shots/overlap-audit/lobby-${vp.width}x${vp.height}.png` });
  });
}

// oct29: under the lobby's fit-zoom (0.8 at 1280x551) the "TAP TO COPY" caption under the code rendered 11px. It holds
// the 13px desktop floor now (useFitZoom exposes the zoom as --fit-zoom) and stays clear of the code tiles above it.
for (const vp of [{ width: 1280, height: 551 }, { width: 1163, height: 450 }, { width: 1366, height: 657 }]) {
  test(`@${vp.width}x${vp.height}: TAP TO COPY reads ≥ 13px under the fit-zoom`, async ({ page }) => {
    await lobby(page, { vp });
    await page.waitForTimeout(300);
    const r = await page.locator('.room-code-copied').evaluate((e) => {
      const px = parseFloat(getComputedStyle(e).fontSize) * (e.currentCSSZoom || 1);
      const c = e.getBoundingClientRect();
      const tiles = [...document.querySelectorAll('.room-code-tile')].map((t) => t.getBoundingClientRect());
      return { px, clear: tiles.every((t) => c.top >= t.bottom - 1) };
    });
    expect(r.px).toBeGreaterThanOrEqual(13);
    expect(r.clear, 'the caption sits under the tiles').toBe(true);
  });
}
