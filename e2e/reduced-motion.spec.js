// e2e/reduced-motion.spec.js — REDUCE MOTION, walked (dec14 audit). The app's REDUCE MOTION is the in-game toggle
// (lib/reduceMotion.js; the build scopes every prefers-reduced-motion block to :root[data-reduce-motion]). With it ON, the key
// flows — the menu while typing, a Word Bomb win and a loss (explosion, hearts), a Category Blitz round and its results, a gear
// roll, a rebirth, the daily wheel, the cold boot — are recorded frame by frame (support/motionLog.js) and:
//   1. NOTHING MOVES (a running CSS animation / transition / WAAPI that changes transform, translate, scale or rotate) except
//      the ALLOWED list: a button's own press squash (user-initiated, softened under reduce by juice/motion.js squash) and the
//      progress / timer fills (a hold charging, the rebirth track, the Blitz break countdown) — gameplay clocks keep running.
//      The KNOWN list (what the audit found moving: the board shake, the bomb lunge / recoil, sparks, confetti, the explosion,
//      the hearts, the slid-in chips, the winner bounce, the forever-wobbling GAME OVER, the menu key pops) is named so a
//      regression says which one came back.
//   2. THE END STATE RENDERS: the screen each flow ends on is in the window at full opacity (nothing stuck mid-fade).
// A control run with the toggle OFF proves the recorder sees the motion this spec forbids.
import { test, expect } from '@playwright/test';
import { installMotionLog, readMotionLog } from './support/motionLog.js';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';
import { boot as wheelBoot, openWheel } from './support/wheelBoot.js';
import { holdRoll } from './support/roll.js';

const ME = 'e2e-player';
test.use({ viewport: { width: 1366, height: 768 } });

const ALLOWED = [
  { why: 'a button press squash', test: (e) => e.kind === 'waapi' && /\bbutton\b/.test(e.el) && e.ms <= 340 },
  { why: 'a progress / timer fill', test: (e) => /\.(kb-holdfill|rb2-track-fill|sc-break-fill|sr-tickfill)\b/.test(e.el) },
];
const KNOWN = ['game-shake', 'input-shake', 'bomb-recoil', 'bomb-reject', 'bomb-throw-left', 'bomb-throw-right', 'burst-spark', 'float-up',
  'confetti-fall', 'blast-expand', 'debris-fly', 'heart-shatter', 'chip-slide-in', 'feed-slide-in', 'winner-bounce', 'letter-wobble',
  'loading-blast', 'menu-xp-pop', 'menu-xp-levelup', 'rj-pop', 'rj-banner'];

async function expectStill(page) {
  await page.waitForTimeout(1500); // let the last effects run out
  const log = await readMotionLog(page);
  const moving = log.filter((e) => !ALLOWED.some((a) => a.test(e)));
  const known = moving.filter((e) => KNOWN.some((k) => e.name === k || e.el.includes(k)));
  expect(known.map((e) => `${e.name || e.kind} on ${e.el} (${e.ms}ms)`), 'a KNOWN effect moves again under REDUCE MOTION').toEqual([]);
  expect(moving.map((e) => `${e.kind} ${e.name} on ${e.el} (${e.ms}ms ${e.props})`), 'something moves under REDUCE MOTION').toEqual([]);
}
/** the end state is on screen at full strength: visible, inside the window, every ancestor at opacity 1 */
async function expectLanded(page, sel) {
  const loc = page.locator(sel).first();
  await expect(loc).toBeVisible();
  const r = await loc.evaluate((el) => {
    let o = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    const b = el.getBoundingClientRect();
    return { o, inView: b.width > 0 && b.height > 0 && b.top < innerHeight && b.bottom > 0 && b.left < innerWidth && b.right > 0 };
  });
  expect(r.o, `${sel} is not stuck mid-fade`).toBeGreaterThan(0.98);
  expect(r.inView, `${sel} is in the window`).toBe(true);
}
const seen = (page) => page.addInitScript(() => { for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1'); localStorage.setItem('taw.reveal', 'all'); });

async function wordBomb(page, { win }) {
  const mock = await installBackendMock(page);
  await seen(page);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }, { id: 'p3', name: 'THIRD', lives: 3 }];
  const turn = (id, combo = 'str') => mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: id, players: players.map((p) => ({ ...p })), combo, timerSeconds: 22, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: [] } });
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
  await page.waitForTimeout(100);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(3500); // the 3-2-1
  if (win) {
    const W = ['CONSTRUCTS', 'STRAND', 'STRING', 'STRONG'];
    for (let k = 0; k < W.length; k++) {
      const id = k % 2 ? 'p2' : ME;
      turn(id);
      await page.waitForTimeout(300);
      if (id === ME) mock.pushToClient({ type: 'word_result', payload: { accepted: false, word: 'XQZ', playerId: id, reason: 'not_a_word' } });
      await page.waitForTimeout(300);
      mock.pushToClient({ type: 'word_result', payload: { accepted: true, word: W[k], playerId: id } });
      await page.waitForTimeout(600);
    }
    mock.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
  } else {
    for (let k = 0; k < 3; k++) {
      turn(ME, 'qz');
      await page.locator('.game-input').fill('qu');
      await page.waitForTimeout(500);
      mock.pushToClient({ type: 'turn_timeout', payload: { playerId: ME } });
      players[0].lives -= 1;
      turn('p2', 'ar');
      await page.waitForTimeout(1500);
    }
    mock.pushToClient({ type: 'game_over', payload: { winnerId: 'p2' } });
  }
  await expect(page.getByTestId('results-parade')).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
}

test.describe('REDUCE MOTION on', () => {
  test.beforeEach(async ({ page }) => { await installMotionLog(page); });

  test('the menu while typing: the key pops and the LEVEL N card fade, never fly', async ({ page }) => {
    await installBackendMock(page);
    await seen(page);
    await page.addInitScript(() => localStorage.setItem('taw.xp', JSON.stringify({ lv: 3, into: 0 })));
    await page.goto('/?portal=1');
    await menuReady(page);
    for (let i = 0; i < 120; i++) { await page.keyboard.press('abcdefghij'[i % 10]); await page.waitForTimeout(40); }
    await expectStill(page);
    await expectLanded(page, '.homepage-logo');
  });

  test('Word Bomb win: no shake, no lunge, no sparks, no confetti — and the results land', async ({ page }) => {
    test.setTimeout(90_000);
    await wordBomb(page, { win: true });
    await expectStill(page);
    await expectLanded(page, '[data-testid="results-parade"]');
  });

  test('Word Bomb loss: the explosion is a flash, the hearts empty without spinning — and the results land', async ({ page }) => {
    test.setTimeout(90_000);
    await wordBomb(page, { win: false });
    await expectStill(page);
    await expectLanded(page, '[data-testid="results-parade"]');
  });

  test('Category Blitz: chips fade in, the rival juice holds still, the winner title does not bounce', async ({ page }) => {
    test.setTimeout(90_000);
    const mock = await installBackendMock(page);
    await seen(page);
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    const players = [{ id: ME, name: 'YOU', isHost: true, score: 0 }, { id: 'p2', name: 'RIVAL', score: 0 }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'category-blitz', hostId: ME, difficultyKey: 'chill', players } });
    await page.waitForTimeout(100);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    mock.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 60, category: 'FRUITS', categoryId: 'fruits', rerollsRemaining: 1 } });
    await page.waitForTimeout(3500);
    for (const a of ['apple', 'banana', 'kiwi', 'durian', 'zzz']) {
      await page.locator('.game-input').fill(a);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      mock.pushToClient({ type: 'answer_result', payload: { accepted: a !== 'zzz', answer: a, reason: a === 'zzz' ? 'not_on_list' : undefined } });
      await page.waitForTimeout(500);
    }
    mock.pushToClient({ type: 'round_end', payload: { round: 1, playerResults: [{ playerId: ME, answers: ['apple', 'banana', 'kiwi', 'durian'], points: 40 }, { playerId: 'p2', answers: ['pear'], points: 10 }], scores: { [ME]: 40, p2: 10 } } });
    await page.waitForTimeout(3000);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: ME, scores: { [ME]: 40, p2: 10 } } });
    await page.locator('.game-over-overlay').waitFor({ timeout: 15_000 });
    await expectStill(page);
    await expectLanded(page, '.game-over-overlay .game-over-title');
  });

  test('a gear roll: the reel and the reveal hold still, the card lands', async ({ page }) => {
    test.setTimeout(90_000);
    await installBackendMock(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('rm.seeded')) return;
      sessionStorage.setItem('rm.seeded', '1');
      const S = { 'taw.rollsOn': '1', 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.xp': JSON.stringify({ lv: 12, into: 0 }), 'taw.marksRevealed': '1', 'taw.marksOwned': '[]', 'taw.marksSeen': '[]', 'taw.wins': '50000000', 'taw.gems': JSON.stringify({ v: 1, bal: 1000, peak: 12, streak: 0, mig: 1 }) };
      for (const [k, v] of Object.entries(S)) localStorage.setItem(k, v);
    });
    await page.goto('/?portal=1');
    await menuReady(page);
    await page.locator('.hp-nav.is-gears:visible').first().click();
    await page.locator('.rs-overlay').waitFor();
    await holdRoll(page);
    await page.locator('[data-testid="mark-roll-result"]').waitFor({ timeout: 20_000 });
    await expectStill(page);
    await expectLanded(page, '[data-testid="mark-roll-result"]');
  });

  test('a rebirth: the hold and the slam do not move, the new R lands', async ({ page }) => {
    test.setTimeout(60_000);
    await installBackendMock(page);
    const SECRET = 'e'.repeat(48);
    const row = { id: 'me-rm', username: 'Holder', level: 1, rebirths: 4, lifetime_words: 0, lifetime_letters: 0, wins_per_word: 0, econ: 12 };
    await mockBoard(page, [], { caps: true, shared: { rows: [row], secrets: new Map([[SECRET, row.id]]), saves: new Map() }, econ: true, boardEcon: true, rebirth: { delayMs: 0 }, season2: true });
    await page.addInitScript(({ SECRET, id }) => {
      if (sessionStorage.getItem('rm.seeded')) return;
      sessionStorage.setItem('rm.seeded', '1');
      window.__TAW_NO_ACHIEVEMENT_GRANT = true;
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1');
      localStorage.setItem('taw.econ', '12');
      localStorage.setItem('taw.lb.profile', JSON.stringify({ id, username: 'Holder' }));
      localStorage.setItem('taw.lb.secret', SECRET);
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 90, f: 0, rc: 0, v: 10 }));
      localStorage.setItem('taw.s2.rebirths', '4'); // R4 -> R5: a JACKPOT rebirth, the biggest slam
    }, { SECRET, id: row.id });
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await navControl(page, 'rebirth').click();
    await page.locator('.rb2').waitFor();
    const hb = await page.locator('.rb2-hold .kb').boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1300);
    await page.mouse.up();
    await expect(page.getByTestId('rb2-now')).toHaveText(/R5/, { timeout: 8000 });
    await expectStill(page);
    await expectLanded(page, '[data-testid="rb2-now"]');
  });

  test('the daily wheel: the spin result lands', async ({ page }) => {
    test.setTimeout(60_000);
    await wheelBoot(page, { gems: 200, slot: 2 });
    await openWheel(page);
    await page.getByTestId('wheel-spin').click();
    await expect(page.getByTestId('wheel-result')).toBeVisible({ timeout: 15_000 });
    await expectStill(page);
    await expectLanded(page, '[data-testid="wheel-result"]');
  });

  test('the cold boot: the start blast is a flash, the menu lands', async ({ page }) => {
    test.setTimeout(60_000);
    await installBackendMock(page);
    await page.goto('/?season2=1');
    await page.locator('.splash-screen').waitFor({ state: 'visible', timeout: 20_000 });
    await page.locator('.splash-screen button').first().click();
    await menuReady(page);
    await expectStill(page);
    await expectLanded(page, '.homepage-logo');
  });
});

test('control: with REDUCE MOTION off the recorder DOES see the Word Bomb motion', async ({ page }) => {
  test.setTimeout(90_000);
  await installMotionLog(page, { reduce: false });
  await wordBomb(page, { win: true });
  const names = (await readMotionLog(page)).map((e) => e.name);
  expect(names).toEqual(expect.arrayContaining(['game-shake', 'bomb-recoil', 'burst-spark']));
});
