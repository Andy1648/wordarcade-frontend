// e2e/phone-first-ten-minutes.spec.js — a brand-new visitor's first ten minutes on a PHONE (dec13 pass), at 390x844 and
// 360x640: touch, a mobile UA, every first-run moment ON, season 2 like production, the fake one-room server
// (support/firstRunServer.js), every HTTP write blocked. The on-screen keyboard is emulated the Android way
// (phone-keyboard.spec.js): while a text field has focus the page shrinks by the keyboard (336 / 280px).
//
// splash → title PLAY (WORD BOMB vs a bot) → the game with the keyboard up → results → the opened menu → the locked CHAIN,
// FUSE and GEARS previews → a second game from the WORD BOMB row (name step → room → bot → START) → GEARS. It FAILS on:
//   - a dead tap: PLAY, MENU, a locked mode / GEARS opening nothing, CONTINUE not the thing under the finger;
//   - the field, the combo or the timer under the keyboard, anything painted on the field, the page scrolling;
//   - a seat NAME left printed on the timer row once the short-phone keyboard hides the seat plates ("BOT", fixed dec13);
//   - the name step popping the keyboard over CONTINUE when the name is already filled in (fixed dec13 — 360x640 hid it);
//   - a tap target under 44px, text under 13px, an overlap or a cut on the menu, the previews, the name step, the room
//     and the results card; two dialogs up at once.
// Shots: PHONE10_SHOTS=<dir>.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, modeEntry, navControl } from './support/menu.js';
import { fitProblems } from './support/fitProblems.js';
import { fakeServer, WORDS, pinContracts, pinGemDrops } from './support/firstRunServer.js';

const OUT = process.env.PHONE10_SHOTS;
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

// Not ink: the phone wordmark's line box (Bungee Shade ascent at line-height 0.86) starts above the top edge at 360x640
// while its ink sits 8px inside (shot dec13).
const NOT_INK = [/^\.hp-m-title ".*" is off screen$/];
const defects = async (page, rootSel) => (await page.evaluate(fitProblems, { rootSel, minFont: 13 })).filter((d) => !NOT_INK.some((re) => re.test(d)));

/** Visible, un-covered tap targets under 44px inside `rootSel` (the thing under the target's centre must be it). */
const smallTargets = (page, rootSel) => page.evaluate((sel) => {
  const root = document.querySelector(sel);
  if (!root) return [`${sel}: not found`];
  return [...root.querySelectorAll('button, a[href], [role="button"], input, select')].filter((e) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    if (r.width < 1 || r.height < 1 || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || !(top === e || e.contains(top))) return false;
    return r.width < 43.5 || r.height < 43.5;
  }).map((e) => `${(e.getAttribute('aria-label') || e.textContent || e.className).toString().trim().replace(/\s+/g, ' ').slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
}, rootSel);

for (const [W, H, KB] of [[390, 844, 336], [360, 640, 280]]) {
  test(`a new visitor's first ten minutes on a ${W}x${H} phone`, async ({ browser }) => {
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, userAgent: UA, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
    const page = await ctx.newPage();
    const dir = OUT ? `${OUT}/${W}x${H}` : '';
    if (dir) fs.mkdirSync(dir, { recursive: true });
    let n = 0;
    const shot = async (name) => { n += 1; if (dir) await page.screenshot({ path: `${dir}/${String(n).padStart(2, '0')}-${name}.png` }); };
    const settle = (ms = 900) => page.waitForTimeout(ms);
    // wait out every FINITE animation inside `sel` (a seat slamming in over START), then until the `still` boxes hold
    // their place for 20 frames (the room re-lays out once after the keyboard's height comes back: the seat list sat 89px
    // lower and 56px shorter for a beat, its YOU seat over START). Never a fixed sleep (dec14 fix/room-seat-settle). Capped.
    const settleAnims = (sel, timeout = 4000, still = ['.room-players-list', '.room-start-btn']) => page.evaluate(async ([s, t, keep]) => {
      const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await raf(); // a seat mounted by the last message starts its animation a frame later
      const end = performance.now() + t;
      for (;;) {
        const root = document.querySelector(s);
        if (!root) return;
        const run = root.getAnimations({ subtree: true }).filter((a) => {
          if (a.playState !== 'running' && a.playState !== 'pending') return false;
          const tm = a.effect && a.effect.getComputedTiming();
          return tm && tm.iterations !== Infinity && tm.endTime !== Infinity;
        });
        const left = end - performance.now();
        if (left <= 0) return;
        if (!run.length) break;
        await Promise.race([Promise.allSettled(run.map((a) => a.finished)), new Promise((r) => setTimeout(r, left))]);
        await raf();
      }
      const at = () => keep.map((k) => { const e = document.querySelector(k); if (!e) return ''; const b = e.getBoundingClientRect(); return `${Math.round(b.top)},${Math.round(b.height)}`; }).join('|');
      let last = at();
      let same = 0;
      while (same < 20 && performance.now() < end) {
        await new Promise(requestAnimationFrame);
        const now = at();
        same = now === last ? same + 1 : 0;
        last = now;
      }
    }, [sel, timeout, still]);
    /** A finger: the centre of the thing, and the thing must be what is under it (no dead / stolen tap). */
    const tap = async (loc, what) => {
      await expect(loc, `${what} on screen`).toBeVisible();
      const b = await loc.boundingBox();
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      const own = await loc.evaluate((el, [px, py]) => { const t = document.elementFromPoint(px, py); return !!t && (t === el || el.contains(t)); }, [x, y]);
      expect(own, `${what}: the finger lands on it (nothing over it, not under the keyboard)`).toBe(true);
      await page.touchscreen.tap(x, y);
    };
    // the keyboard: up while a text field has focus (Android: the page shrinks)
    let kb = false;
    const kbSync = async () => {
      const want = await page.evaluate(() => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && !a.disabled; });
      if (want === kb) return;
      kb = want;
      await page.setViewportSize({ width: W, height: kb ? H - KB : H });
      await settle(400);
    };
    const oneDialog = async () => expect(await page.locator('[role="dialog"]:visible').count(), 'never two dialogs at once').toBeLessThanOrEqual(1);
    const closePreview = async (what) => {
      const dlg = page.locator('[role="dialog"]:visible').first();
      await expect(dlg, `${what}: a tap opens its preview`).toBeVisible();
      await oneDialog();
      await settle(700);
      expect(await defects(page, '[role="dialog"]'), `${what} preview`).toEqual([]);
      expect(await smallTargets(page, '[role="dialog"]'), `${what} preview targets`).toEqual([]);
      await shot(`${what}-preview`);
      await tap(dlg.getByRole('button', { name: /close/i }).first(), `${what} ✕`);
      await expect(page.locator('[role="dialog"]:visible')).toHaveCount(0);
    };
    const escapeTutorials = async () => {
      for (let i = 0; i < 4 && (await page.locator('.ut-line:visible').count()); i += 1) { await page.keyboard.press('Escape'); await settle(1100); }
    };
    const playGame = async (tag) => {
      await page.locator('.countdown-overlay').waitFor({ state: 'detached', timeout: 20_000 });
      await expect(page.locator('.game-input')).toBeEnabled({ timeout: 10_000 });
      if (!(await page.locator('.game-input').evaluate((el) => el === document.activeElement))) await tap(page.locator('.game-input'), 'the field');
      await kbSync();
      expect(kb, 'the keyboard is up on my turn').toBe(true);
      await shot(`${tag}-keyboard`);
      const r = await page.evaluate(() => {
        const vis = innerHeight;
        const box = (s) => { const e = document.querySelector(s); return e && e.getBoundingClientRect(); };
        const f = box('.game-input');
        const top = document.elementFromPoint(f.left + f.width / 2, f.top + f.height / 2);
        const field = document.querySelector('.game-input');
        const shortKb = document.documentElement.getAttribute('data-kb') === 'short';
        // a seat NAME printed while the plates are hidden (the short-phone keyboard hides the ring). The `none` plan's SEAT STRIP
        // (dec17, #888) is the exception: each name there sits on its own chip, one line above the field, by design
        const strip = document.querySelector('.game-stage--wb')?.dataset.seats === 'none';
        const strayNames = shortKb && !strip ? [...document.querySelectorAll('.wb-ring .game-player-name-text')].filter((e) => getComputedStyle(e).visibility === 'visible' && e.getBoundingClientRect().height > 0).map((e) => e.textContent) : [];
        return {
          field: f.top >= -1 && f.bottom <= vis + 1,
          keep: ['.game-combo', '.wb-timer-value'].filter((s) => { const b = box(s); return !b || b.top < -1 || b.bottom > vis + 1; }),
          covered: top && (top === field || field.contains(top)) ? null : String(top && top.className),
          scrollY,
          strayNames,
        };
      });
      expect(r.field, 'the field sits above the keyboard').toBe(true);
      expect(r.keep, 'the combo + timer stay above the keyboard').toEqual([]);
      expect(r.covered, 'nothing is painted on the field').toBeNull();
      expect(r.scrollY, 'the page never scrolls').toBe(0);
      expect(r.strayNames, 'no seat name left printed once the seat plates step aside').toEqual([]);
      for (const w of WORDS) {
        await expect(page.locator('.game-input')).toBeEnabled({ timeout: 8_000 });
        await page.keyboard.type(w, { delay: 25 });
        await page.keyboard.press('Enter');
        await settle(450);
        await kbSync();
        await settle(700);
        await kbSync();
      }
      const card = page.locator('.game-over-overlay .rs2');
      await expect(card).toBeVisible({ timeout: 10_000 });
      await settle(4500);
      await kbSync();
      expect(kb, 'the keyboard is down on results').toBe(false);
      await shot(`${tag}-results`);
      expect(await defects(page, '.game-over-overlay .rs2'), `${tag} results`).toEqual([]);
      expect(await smallTargets(page, '.game-over-overlay'), `${tag} results targets`).toEqual([]);
      // the XP line shows on a phone (it was folded away with the tally) and sits right under the hero: no empty band
      const xp = await page.evaluate(() => {
        const hero = document.querySelector('.rs2 .rs2-hero').getBoundingClientRect();
        const line = document.querySelector('.rs2 .rs2-xp');
        const b = line && line.getBoundingClientRect();
        return { shown: !!b && b.height > 0, gap: b ? Math.round(b.top - hero.bottom) : null, why: (document.querySelector('[data-testid="rs2-xp-why"]') || {}).textContent || '' };
      });
      expect(xp.shown, `${tag}: the XP line shows on a phone`).toBe(true);
      expect(xp.gap, `${tag}: the XP line sits under the hero, no empty band`).toBeLessThanOrEqual(24);
      expect(xp.why).toMatch(/^\d+ × \d+(\.\d+)?$/);
      expect(await page.evaluate(() => scrollY), 'results never scroll the page').toBe(0);
      await tap(card.getByRole('button', { name: /^menu$/i }), 'MENU');
      await menuReady(page);
      await settle(1500);
      await escapeTutorials();
    };

    await installBackendMock(page, { newTutorials: true, patchNotes: true, autoName: true, freshReveal: true, quests: true, seedReduceMotion: false });
    await pinContracts(page); // the day's contracts, pinned (support/firstRunServer.js)
    await pinGemDrops(page); // no random per-word gem drops (support/firstRunServer.js)
    const g = await fakeServer(page);

    // SPLASH → the TITLE: one PLAY
    await page.goto('/?season2=1');
    const splashPlay = page.getByRole('button', { name: /PLAY (TAP|TYPE) TO START/i });
    await splashPlay.waitFor({ timeout: 30_000 });
    await settle(600);
    await shot('splash');
    await tap(splashPlay, 'splash PLAY');
    await menuReady(page, 30_000);
    // the tour: a tap on the empty top edge moves it on
    for (let i = 0; i < 3; i += 1) {
      const cap = page.locator('.spotlight-caption');
      if (!(await cap.waitFor({ state: 'visible', timeout: 6_000 }).then(() => true, () => false))) break;
      await settle(1000);
      await shot(`tour-${i}`);
      await page.touchscreen.tap(W / 2, 4);
      await settle(1200);
    }
    const play = page.locator('.tp-play:visible').first();
    await settle(600);
    expect(await defects(page, '.tp'), 'title menu').toEqual([]);
    expect(await smallTargets(page, '.tp'), 'title menu targets').toEqual([]);
    await shot('title');

    // GAME 1: one tap
    await tap(play, 'PLAY');
    await expect.poll(() => g.sent.includes('start_game'), { timeout: 15_000 }).toBe(true);
    await playGame('g1');

    // THE OPENED MENU
    await settle(800);
    expect(await defects(page, '.hp-m'), 'opened phone menu').toEqual([]);
    expect(await smallTargets(page, '.hp-m'), 'opened phone menu targets').toEqual([]);
    expect(await page.evaluate(() => scrollY), 'the menu never scrolls the page').toBe(0);
    await shot('menu');

    // LOCKED PREVIEWS: CHAIN, FUSE, GEARS — a tap always opens something
    for (const id of ['chain', 'fuse']) {
      await tap(modeEntry(page, id).first(), `${id.toUpperCase()} (locked)`);
      await closePreview(id);
      await escapeTutorials();
    }
    const gears = navControl(page, 'gears').locator('visible=true').first();
    await expect(gears).toHaveAttribute('aria-label', /unlocks at \d+ gems/i);
    await tap(gears, 'GEARS (locked)');
    await expect(page.getByTestId('gears-preview')).toBeVisible();
    await closePreview('gears');
    await escapeTutorials();

    // GAME 2 from the WORD BOMB row: dialog → CREATE ROOM → name step → room → bot → START
    await tap(modeEntry(page, 'word-bomb').first(), 'WORD BOMB row');
    await tap(page.getByRole('button', { name: /create room/i }).first(), 'CREATE ROOM');
    const cont = page.getByRole('button', { name: /continue/i }).first();
    await cont.waitFor();
    await settle(600);
    await kbSync();
    expect(kb, 'a filled-in name does not pop the keyboard over CONTINUE').toBe(false);
    expect(await defects(page, '.lobby-box'), 'name step').toEqual([]);
    expect(await smallTargets(page, '.lobby-box'), 'name step targets').toEqual([]);
    await shot('name-step');
    await tap(cont, 'CONTINUE');
    await page.locator('.room-box').waitFor({ timeout: 15_000 });
    await settle(800);
    await kbSync();
    await tap(page.locator('.room-addbot-btn'), 'ADD BOT');
    await tap(page.locator('.room-addbot-diff').first(), 'bot difficulty');
    await expect.poll(() => g.sent.includes('add_bot')).toBe(true);
    await expect.poll(() => page.locator('.room-players-list > .room-player-slot:not(.room-seat-open)').count()).toBeGreaterThanOrEqual(2);
    await settleAnims('.room-box');
    expect(await defects(page, '.room-box'), 'room').toEqual([]);
    expect(await smallTargets(page, '.room-box'), 'room targets').toEqual([]);
    await shot('room');
    // two FULL seats above START without scrolling — at 2, 4 and 8 players (dec13: 360x640 showed YOU + a bot sliver)
    for (const n of [2, 4, 8]) {
      while (g.players.length < n) g.players.push({ id: `p${g.players.length}`, name: `XX_SPEEDDEMON_${g.players.length}`, lives: 3, isBot: g.players.length % 2 === 1, botDifficulty: 'easy' });
      g.push('room_update', { code: 'FRST', gameType: 'word-bomb', hostId: 'e2e-player', difficultyKey: 'chill', players: g.players });
      // every seat is in, then every seat has finished slamming in (dec14: a fixed 700 ms measured one mid-slam)
      await expect.poll(() => page.locator('.room-players-list > .room-player-slot:not(.room-seat-open)').count()).toBe(n);
      await settleAnims('.room-box');
      const fit = await page.evaluate(() => {
        const list = document.querySelector('.room-players-list').getBoundingClientRect();
        const seats = [...document.querySelectorAll('.room-players-list > .room-player-slot:not(.room-seat-open)')].map((e) => e.getBoundingClientRect());
        const start = document.querySelector('.room-start-btn').getBoundingClientRect();
        return { full: seats.filter((b) => b.top >= list.top - 1 && b.bottom <= list.bottom + 1).length, startOn: start.top >= 0 && start.bottom <= innerHeight, scrollY };
      });
      expect(fit.full, `${n} players: at least two full seats in view`).toBeGreaterThanOrEqual(2);
      expect(fit.startOn, `${n} players: START on screen`).toBe(true);
      expect(fit.scrollY).toBe(0);
      expect(await defects(page, '.room-box'), `room with ${n}`).toEqual([]);
      await shot(`room-${n}`);
    }
    g.players.splice(2);
    g.push('room_update', { code: 'FRST', gameType: 'word-bomb', hostId: 'e2e-player', difficultyKey: 'chill', players: g.players });
    await settle(500);
    const start = page.getByRole('button', { name: /^start/i }).first();
    await tap(start, 'START');
    await playGame('g2');

    // GEARS after two games: still padlocked (two bot wins are short of a roll), and a tap still opens its preview
    await expect(gears).toHaveAttribute('aria-label', /unlocks at \d+ gems/i);
    await tap(gears, 'GEARS (after two games)');
    await closePreview('gears-2');
    await ctx.close();
  });
}
