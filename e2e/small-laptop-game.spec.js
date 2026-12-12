// e2e/small-laptop-game.spec.js — THE SMALL-LAPTOP BAND, IN GAME (dec12, mission control: "the same small-laptop band
// (1280x720, 1024x768, 1093x614), but for in-game screens and results. That's WB, Blitz, CHAIN, FUSE, RACE, SAT and
// LONGSHOT, with 8 players and long names where multiplayer … overlaps, text under 13px and clipped buttons").
// 1093x614 is a 1366x768 laptop at 125% browser zoom. The menu screens of the same band: e2e/small-laptop.spec.js.
//
// Each mode is played to a live board and to its results, and every step is judged by support/fitProblems.js at a 13px
// floor (no text on text, nothing off the window, nothing cut by its own box, no sideways scroll) plus a clipped-control
// check (every visible button / input whole on screen and inside any ancestor that clips it without scrolling).
// Player NAMES are FitText — scaled to fit their seat, never ellipsized — and keep their own documented floor (11px drawn,
// e2e/seat-names-fit.spec.js): fitProblems reads the computed size, so a scaled name is judged by that rule, not 13px.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { menuReady, revealMode, satSetupGo } from './support/menu.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SLG_ONLY ? new RegExp(process.env.SLG_ONLY) : null;
// SLG_SIZES=1920x1080,1366x768 checks a change against the big screens too (the band is the default)
const SIZES = process.env.SLG_SIZES ? process.env.SLG_SIZES.split(',').map((x) => x.split('x').map(Number)) : [[1280, 720], [1024, 768], [1093, 614]];
const MIN = 13;
const ACCEPT = readFileSync(new URL('../src/solo/words.accept.txt', import.meta.url), 'utf8').split(/\s+/).filter((w) => /^[a-z]+$/.test(w));
const LONG = ACCEPT.filter((w) => w.length >= 15).sort((a, b) => b.length - a.length);
const ME = 'e2e-player';
// the 20-character name cap + the longest lobby-bot personas
const NAMES = ['MAXIMILIAN_THE_GREAT', 'caffeinatedowl68', 'CaffeinatedCloud', 'scarletthistle28', 'catalina_popcorn', 'bashfulboulder11', 'zeppelin_oatmeal', 'MR SPELLING BEE CHMP'];
const PLAYERS = NAMES.map((name, i) => ({ id: i === 0 ? ME : `p${i}`, name, ...(i === 0 ? { isHost: true } : {}) }));

const seed = (page) => page.addInitScript(() => {
  for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
  localStorage.setItem('taw.chain.runs', '9'); localStorage.setItem('taw.fuse.runs', '9');
  try { localStorage.setItem('taw.xp', JSON.stringify({ lv: 100, into: 0 })); } catch { /* ignore */ }
  window.__TAW_NO_CONTRACTS = true;
});
// season 2 is what every visitor gets (progress/season.js SEASON2_LIVE); backendMock opts a page OUT unless the URL says season2=1
async function boot(page, w, h, path = '/?portal=1&season2=1') {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  const mock = await installBackendMock(page);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue()); // real Bungee: the fallback hides overflow
  await seed(page);
  await page.goto(path);
  return mock;
}

/** controls cut by the window or by an ancestor that clips without scrolling (a scroller's content is reachable) */
const clippedControls = (page, rootSel) => page.evaluate((rootSel) => {
  const R = document.querySelector(rootSel);
  if (!R) return [`${rootSel} is not on screen`];
  const shown = (el) => {
    for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
      const c = getComputedStyle(a);
      if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05 || a.getAttribute('aria-hidden') === 'true') return false;
    }
    return true;
  };
  const label = (e) => `${e.tagName.toLowerCase()}.${String(e.className || '').trim().split(/\s+/)[0]} "${(e.value || e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 18)}"`;
  const out = [];
  for (const el of R.querySelectorAll('button, a[href], [role="button"], input, select')) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || !shown(el)) continue;
    let inScroller = false, pastX = false, pastY = false, cut = null;
    // a position:fixed box escapes every clipping ancestor that is not its containing block (no transform / filter /
    // perspective / contain on the way up): those ancestors cannot cut it
    let fixed = getComputedStyle(el).position === 'fixed';
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const c = getComputedStyle(a);
      const cb = c.transform !== 'none' || c.filter !== 'none' || c.perspective !== 'none' || /paint|layout|strict|content/.test(c.contain) || /transform|filter/.test(c.willChange);
      if (fixed && !cb) { if (c.position === 'fixed') fixed = true; continue; }
      fixed = c.position === 'fixed';
      const sy = /(auto|scroll)/.test(c.overflowY) && a.scrollHeight > a.clientHeight + 1;
      const sx = /(auto|scroll)/.test(c.overflowX) && a.scrollWidth > a.clientWidth + 1;
      const cx = c.overflowX !== 'visible' && !pastX, cy = c.overflowY !== 'visible' && !pastY;
      if (sx || sy) inScroller = true;
      if (cx || cy) {
        const A = a.getBoundingClientRect();
        if ((cx && !sx && (r.left < A.left - 1 || r.right > A.right + 1)) || (cy && !sy && (r.top < A.top - 1 || r.bottom > A.bottom + 1))) {
          cut = `${label(el)} cut by ${String(a.className || a.tagName).split(/\s+/)[0]} (${Math.round(r.left - A.left)},${Math.round(r.top - A.top)},${Math.round(A.right - r.right)},${Math.round(A.bottom - r.bottom)})`;
          break;
        }
      }
      if (sx) pastX = true;
      if (sy) pastY = true;
    }
    if (cut) out.push(cut);
    else if (!inScroller && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)) out.push(`${label(el)} off the window`);
  }
  return [...new Set(out)];
}, rootSel);

const snap = async (page, tag, rootSel, skip = []) => {
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(500);
  // the entrances (rows rising, a count-up) finish first: a mid-flight frame is not the layout
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 4000 }).catch(() => {});
  if (OUT) await page.screenshot({ path: `${OUT}/${tag}.png` });
  const fit = (await page.evaluate(fitProblems, { rootSel, skip, minFont: MIN }))
    .filter((x) => !/^\.wobble-letter .* is on \.wobble-letter /.test(x))
    // SAT's 96px REWARD multiplier: fitProblems' "cut" reads the text's LINE box (the font's ascent + descent, 16px past
    // the ink each way at 96px); the glyphs and the element's own box sit inside the poster frame
    .filter((x) => !/^\.sr-mult ".*" is cut by \.sr-cardframe$/.test(x));
  expect.soft(fit, `${tag}: fit`).toEqual([]);
  expect.soft(await clippedControls(page, rootSel), `${tag}: clipped controls`).toEqual([]);
};

const run = (name, fn) => {
  if (ONLY && !ONLY.test(name)) return;
  for (const [w, h] of SIZES) {
    test(`${w}x${h} ${name}`, async ({ page }) => {
      test.setTimeout(150_000);
      await fn(page, w, h, `${w}x${h}`);
    });
  }
};

// ---- WORD BOMB: 8 seats, the 20-char cap, a live turn → a K.O. (you lose) and a WIN ----
run('WORD BOMB 8 players: board, K.O. and WIN', async (page, w, h, sz) => {
  const mock = await boot(page, w, h);
  await menuReady(page);
  const players = PLAYERS.map((p) => ({ ...p, lives: 3, eliminated: false }));
  mock.pushToClient({ type: 'room_update', payload: { code: 'LONGW', gameType: 'word-bomb', hostId: ME, difficultyKey: 'medium', players: PLAYERS } });
  await page.locator('.room-wrap').waitFor();
  await snap(page, `wb-room-${sz}`, '.room-wrap');
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'ing', usedWords: ['singing', 'bringing'], timerSeconds: 20, maxLives: 3 } });
  await page.locator('.wb-seat').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(3500); // past the 3-2-1
  await page.locator('.game-wrap input').first().fill('extraordinarily').catch(() => {});
  await snap(page, `wb-board-${sz}`, '.game-wrap');
  mock.pushToClient({ type: 'game_over', payload: { winnerId: 'p3', players: players.map((p) => ({ ...p, lives: p.id === 'p3' ? 2 : 0, eliminated: p.id !== 'p3' })) } });
  await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  await snap(page, `wb-ko-${sz}`, '.game-over-overlay');
});
run('WORD BOMB 8 players: WIN', async (page, w, h, sz) => {
  const mock = await boot(page, w, h);
  await menuReady(page);
  const players = PLAYERS.map((p) => ({ ...p, lives: 3, eliminated: false }));
  mock.pushToClient({ type: 'room_update', payload: { code: 'LONGW', gameType: 'word-bomb', hostId: ME, difficultyKey: 'medium', players: PLAYERS } });
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players, combo: 'ing', usedWords: [], timerSeconds: 20, maxLives: 3 } });
  await page.locator('.wb-seat').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  mock.pushToClient({ type: 'game_over', payload: { winnerId: ME, players: players.map((p) => ({ ...p, lives: p.id === ME ? 3 : 0, eliminated: p.id !== ME })) } });
  await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  await snap(page, `wb-win-${sz}`, '.game-over-overlay');
});

// ---- CATEGORY BLITZ: 8 players' progress → the 8-row results ----
run('CATEGORY BLITZ 8 players: round and results', async (page, w, h, sz) => {
  const mock = await boot(page, w, h);
  await menuReady(page);
  mock.pushToClient({ type: 'room_update', payload: { code: 'LONGB', gameType: 'category-blitz', hostId: ME, players: PLAYERS } });
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  mock.pushToClient({ type: 'round_start', payload: { round: 2, totalRounds: 3, timerSeconds: 60, category: 'Things a pirate would refuse to share', categoryId: 'pirate', rerollsRemaining: 1, topN: 376, pack: 'food' } });
  PLAYERS.forEach((p, i) => mock.pushToClient({ type: 'player_progress', payload: { playerId: p.id, answerCount: i * 3 } }));
  await page.locator('.game-wrap').waitFor({ timeout: 15000 });
  await page.waitForTimeout(3500);
  await page.locator('.game-wrap input').first().fill('doubloonsandtreasure').catch(() => {});
  await snap(page, `blitz-round-${sz}`, '.game-wrap');
  const finalScores = PLAYERS.map((p, i) => ({ id: p.id, name: p.name, score: 120 - i * 13 }));
  mock.pushToClient({ type: 'game_over', payload: { winnerId: 'p1', finalScores: [finalScores[1], finalScores[0], ...finalScores.slice(2)] } });
  await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  await snap(page, `blitz-over-${sz}`, '.game-over-overlay');
});

// ---- CHAIN / FUSE: 15+ letter words, play → run over ----
for (const mode of ['chain', 'fuse']) {
  run(`${mode.toUpperCase()}: long words, play and run over`, async (page, w, h, sz) => {
    await boot(page, w, h, `/?${mode}=1&portal=1&soloms=9000&season2=1`);
    await page.locator('.solo-root:not(.is-loadstate)').waitFor({ state: 'visible', timeout: 30000 });
    const input = page.locator('.solo-root input').first();
    const used = new Set();
    const pick = async () => {
      const ph = (await input.getAttribute('placeholder', { timeout: 3000 }).catch(() => '')) || '';
      const need = (/"([^"]+)"/.exec(ph) || [])[1]?.toLowerCase();
      if (!need) return null;
      const ok = (x) => !used.has(x) && (mode === 'chain' ? x.startsWith(need) : x.includes(need));
      return LONG.find(ok) || ACCEPT.find((x) => x.length > 6 && ok(x));
    };
    for (let i = 0; i < 5; i++) {
      const word = await pick();
      if (!word) break;
      used.add(word);
      const typed = await input.fill(word, { timeout: 3000 }).then(() => input.press('Enter', { timeout: 3000 })).then(() => true, () => false);
      if (!typed) break;
      await page.waitForTimeout(450);
    }
    const next = await page.locator('.solo-deathcard').isVisible() ? null : await pick();
    if (next) await input.fill(next, { timeout: 3000 }).catch(() => {});
    await snap(page, `${mode}-play-${sz}`, '.solo-root');
    await input.fill('', { timeout: 3000 }).catch(() => {});
    await page.locator('.solo-deathcard').waitFor({ state: 'visible', timeout: 40000 });
    await snap(page, `${mode}-over-${sz}`, '.solo-root');
  });
}

// ---- WORD RACE: 5 lanes (the race cap), long names, a long word mid-type → results ----
run('WORD RACE 5 racers: race and results', async (page, w, h, sz) => {
  const mock = await boot(page, w, h);
  await menuReady(page);
  const words = LONG.slice(0, 12);
  const racers = PLAYERS.slice(0, 5).map((p) => ({ id: p.id, name: p.name, isBot: p.id !== ME }));
  mock.pushToClient({ type: 'room_update', payload: { code: 'LONGR', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: racers.map((r, i) => ({ ...r, isHost: i === 0 })) } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
  await page.waitForTimeout(80);
  const now = Date.now();
  mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words, target: words.length, capMs: 60000, racers, serverNow: now, goAt: now + 50 } });
  mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
  await page.locator('.wr-root[data-race-status="racing"]').waitFor({ timeout: 15000 });
  const input = page.locator('.wr-input');
  for (let i = 0; i < 6; i++) await input.pressSequentially(words[i], { delay: 2 });
  await input.pressSequentially(words[6].slice(0, 9), { delay: 2 });
  await snap(page, `race-play-${sz}`, '.wr-root');
  mock.pushToClient({ type: 'race_over', payload: { winnerId: 'p1', reason: 'finish', standings: racers.map((r, i) => ({ id: r.id, name: r.name, place: i === 0 ? 3 : i < 3 ? i : i + 1, words: 12 - i, isBot: r.isBot })) } });
  await page.waitForTimeout(2500);
  await snap(page, `race-over-${sz}`, 'body');
});

// ---- SAT RUSH: a LINEUP poster → the case file ----
run('SAT RUSH: lineup and case file', async (page, w, h, sz) => {
  await boot(page, w, h, '/?satRush=1&portal=1&season2=1');
  await menuReady(page);
  await page.waitForTimeout(400);
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: /LINEUP/ }).click();
  await satSetupGo(page);
  await page.locator('.sr-slots').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(1200);
  await snap(page, `sat-play-${sz}`, '.sr-app, .sat-app, .sr-screen');
  for (let i = 0; i < 60 && !(await page.locator('.sr-respage').isVisible()); i++) {
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    await page.keyboard.press('x'); await page.waitForTimeout(250);
  }
  await page.locator('.sr-respage').waitFor({ timeout: 20000 });
  await snap(page, `sat-over-${sz}`, '.sr-respage');
});

// ---- LONGSHOT: ask, landed → the six results ----
run('LONGSHOT: ask, landed and results', async (page, w, h, sz) => {
  await boot(page, w, h, '/longshot?season2=1');
  const root = page.getByTestId('oddball');
  const input = page.getByTestId('oddball-input');
  const go = page.getByTestId('oddball-go');
  await page.getByRole('button', { name: /^PLAY/ }).click();
  await input.waitFor();
  await input.fill('extraterrestrialness');
  await snap(page, `longshot-ask-${sz}`, '.ob-root');
  await input.fill('');
  await go.click(); // SKIP
  await page.getByTestId('oddball-reveal').waitFor({ timeout: 15000 });
  await snap(page, `longshot-landed-${sz}`, '.ob-root');
  for (let i = 1; i < 6; i += 1) {
    await page.waitForTimeout(550);
    await go.click();
    await input.waitFor();
    await go.click();
    await page.getByTestId('oddball-reveal').waitFor({ timeout: 15000 });
  }
  await page.waitForTimeout(550);
  await go.click();
  await root.and(page.locator('[data-phase="results"]')).waitFor({ timeout: 15000 });
  await snap(page, `longshot-results-${sz}`, '.ob-root');
});
