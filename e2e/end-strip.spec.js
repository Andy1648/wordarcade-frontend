// e2e/end-strip.spec.js — the END-OF-GAME REWARDS (dec13 review): WINS, game XP, GEMS and the board rank on every multiplayer
// end card (Word Bomb's results card, Category Blitz, Word Race) at 1920x743 / 1366x625 / 390x844, with EXTREME numbers:
// an R8 save (millions of wins a game), +999K XP / LV +25 and +9,999 gems through the e2e reward hook (src/e2e/rewardSeam.js,
// compiled out of production), and a board climb #10,000 → #1 (a PROMOTION into LEGEND) — or #10,712 → #10,650 (5-digit).
// Every card: each reward block inside the viewport and not clipped, text ≥ 13px, no two blocks overlapping, no sideways
// page scroll, every "+N" in the shared number format, every board rank EXACT (#10,650 — never "#10.7K"). And the fixes:
//   * a phone's progress parade stays inside the card (it hung 54px past the left edge);
//   * a phone's WINS total is never smaller than the gems figure beside it (+19.8M printed at 14px beside a 28px +10.1K);
//   * the wins total paints its stroke BEHIND the fill (a phone's +13.9M read as solid black);
//   * the board row's "▲N" never runs into "#N" (the race panel squeezed it to 22px);
//   * nothing in Word Bomb's hero (BEST WORD, BEST STREAK) sits on the REBIRTH READY button (1920x743 / 1366x625).
// Follow-ups (dec13):
//   * the board climb is said ONCE per card (Category Blitz at 1920 showed the parade's BOARD row AND the BoardClimb strip);
//   * the quest hint names the mode just played (a Word Race card said "A BLITZ WIN FINISHES A QUEST");
//   * the menu's board sticker never covers the next tile: 4 characters (#10K for #10,650 — "#10.7K" / "#10,650" measured
//     75 / 85px against 72px of room); the exact place is in the button's label;
//   * LONGSHOT's end card shows the XP its answers earned (e2e/oddball.spec.js).
// Reduced motion: every block is measured at its end state.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { readFileSync, readdirSync } from 'node:fs';
import { rareAnswer } from './support/oddballRare.js';

const ME = 'e2e-player';
const SIZES = [{ width: 1920, height: 743 }, { width: 1366, height: 625 }, { width: 390, height: 844 }];
const STRIP = '.wins-earned, [data-testid="xp-earned"], [data-testid="gems-earned"], .rs2-xp, .rs2-wins, .rs2-sum, .wr-earn-final, .rp-row, .bc';
const NUM = /^\+(\d{1,3}|\d,\d{3}|\d{1,3}(\.\d{1,2})?(K|M|B|T|Qa|Qi))$/i; // formatNum: ≤ 9,999 exact, else 3 sig figs + unit

async function boot(page, vp, [from, to], { quests = null } = {}) {
  await page.setViewportSize(vp);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const mock = await installBackendMock(page, { quests: !!quests });
  await page.addInitScript(({ from, quests }) => {
    window.__TAW_NO_CONTRACTS = true;
    if (sessionStorage.getItem('es.seeded')) return;
    sessionStorage.setItem('es.seeded', '1');
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.econ', '12');
    localStorage.setItem('taw.reduceMotion', '1');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 250, f: 0.5, rc: 8, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', '8');
    localStorage.setItem('taw.s2.keytier', '7');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'me', username: 'YOU' }));
    localStorage.setItem('taw.lb.secret', 'f'.repeat(48));
    localStorage.setItem('taw.lb.lastRank', String(from));
    if (quests) { // today's board, dealt by hand (the same day / week keys quests.js computes)
      const pad = (n) => String(n).padStart(2, '0');
      const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const mon = new Date(); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
      localStorage.setItem('taw.quests', JSON.stringify({ v: 1, seed: 'es', day: key(new Date()), week: key(mon), picks: quests, wpick: 'w-games25', prog: {}, seen: {}, done: [], paid: {}, pending: [], carry: [], rerolled: false, played: {}, hist: {} }));
    }
  }, { from, quests });
  // the board: my place after the game, and the two rows I passed (16-letter names); every write answers OK
  await page.route('https://lb.e2e.invalid/**', (route) => {
    const u = route.request().url();
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (/select=rank&id=eq\./.test(u)) return json([{ rank: to }]);
    if (/rank=gt\./.test(u)) return json([{ rank: to + 1, id: 'x1', username: 'MMMMMMMMMMMMMMMM' }, { rank: to + 2, id: 'x2', username: 'UNEMPLOYED_FINAL' }]);
    return json(route.request().method() === 'GET' ? [] : true);
  });
  await page.goto('/?portal=1&race=1&season2=1');
  await menuReady(page);
  return mock;
}
const pump = (page) => page.evaluate(() => { window.__TAW_REWARDS.xp(999000, 25); window.__TAW_REWARDS.gems(9999, 'placement'); });

async function wordBomb(page, mock) {
  const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'an', usedWords: [], timerSeconds: 30, maxLives: 3 } });
  const input = page.locator('.game-input');
  await page.waitForTimeout(4700); // the intro countdown
  for (const word of ['planet', 'banana', 'canyon', 'lantern', 'meaning', 'pianist']) {
    await input.fill(word);
    await input.press('Enter');
    mock.pushToClient({ type: 'word_result', payload: { playerId: ME, word, valid: true, accepted: true } });
    await page.waitForTimeout(160);
  }
  await pump(page);
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players: [players[0], { ...players[1], lives: 0 }], combo: 'an', usedWords: [], timerSeconds: 30, maxLives: 3 } });
  await page.waitForTimeout(120);
  mock.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
  await page.locator('.rs2').waitFor({ timeout: 8000 });
}

async function blitz(page, mock) {
  const players = [{ id: ME, name: 'YOU', isHost: true }, { id: 'p2', name: 'RIVAL' }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'category-blitz', hostId: ME, difficultyKey: 'chill', players } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 60, category: 'FRUITS', categoryId: 'fruits', rerollsRemaining: 1 } });
  await page.locator('.game-wrap').waitFor({ state: 'visible' });
  await page.waitForTimeout(4700); // the intro countdown — an answer can't land before the game screen is up
  for (const answer of ['APPLE', 'PEAR', 'PLUM', 'MANGO', 'GUAVA']) { mock.pushToClient({ type: 'answer_result', payload: { accepted: true, answer } }); await page.waitForTimeout(60); }
  await pump(page);
  mock.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: [{ id: ME, name: 'YOU', score: 99999 }, { id: 'p2', name: 'RIVAL', score: 10 }] } });
  await page.locator('.game-over-overlay').waitFor();
}

async function race(page, mock) {
  const racers = [{ id: ME, name: 'YOU' }, { id: 'b1', name: 'BOT', isBot: true }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'RACE1', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: racers.map((r, i) => ({ ...r, isHost: i === 0 })) } });
  await page.locator('.wr-lobby').waitFor({ state: 'visible' });
  const words = ['planet', 'rocket', 'silver', 'garden', 'window', 'pepper', 'meadow', 'harbor', 'jungle', 'kitten', 'ladder', 'walrus'];
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
  const now = Date.now();
  mock.pushToClient({ type: 'race_start', payload: { seed: 11, variant: 'words', words, target: words.length, capMs: 60000, racers, serverNow: now, goAt: now + 50 } });
  mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
  await page.locator('.wr-root[data-race-status="racing"]').waitFor({ state: 'visible' });
  for (const word of words) { mock.pushToClient({ type: 'race_word_result', payload: { playerId: ME, word, accepted: true } }); await page.waitForTimeout(80); }
  await pump(page);
  mock.pushToClient({ type: 'race_over', payload: { winnerId: ME, reason: 'finish', standings: [
    { id: ME, name: 'YOU', words: 12, reachedAt: 38000, place: 1 },
    { id: 'b1', name: 'BOT', isBot: true, words: 6, reachedAt: 40000, place: 2 },
  ] } });
  await page.locator('.wr-over').waitFor();
}

/** Every reward block: on screen, not clipped, ≥ 13px text, no overlaps, numbers in the shared format, ranks exact. */
async function measure(page) {
  return page.evaluate((SEL) => {
    const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const els = [...document.querySelectorAll(SEL)].filter(shown);
    const out = { issues: [], nums: [], ranks: [], count: els.length };
    for (const e of els) {
      const r = e.getBoundingClientRect();
      if (r.left < -1 || r.right > innerWidth + 1) out.issues.push(`off-screen ${e.className} ${Math.round(r.left)}..${Math.round(r.right)}`);
      if (e.scrollWidth > e.clientWidth + 1) out.issues.push(`clipped ${e.className} (${e.scrollWidth} > ${e.clientWidth})`);
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        const p = t.parentElement;
        if (!t.textContent.trim() || !shown(p) || p.closest('.rp-sr, .rs2-sr')) continue;
        const fs = parseFloat(getComputedStyle(p).fontSize);
        if (fs < 12.9) out.issues.push(`${fs}px "${t.textContent.trim()}" (${p.className})`);
      }
      for (const m of e.innerText.matchAll(/\+[\d.,]+[A-Za-z]*/g)) out.nums.push(m[0]);
      for (const m of e.innerText.matchAll(/#[\d.,]+[A-Za-z]*/g)) out.ranks.push(m[0]);
    }
    const tops = els.filter((e) => !els.some((o) => o !== e && o.contains(e)));
    for (let i = 0; i < tops.length; i++) for (let j = i + 1; j < tops.length; j++) {
      const a = tops[i].getBoundingClientRect();
      const b = tops[j].getBoundingClientRect();
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) out.issues.push(`overlap ${tops[i].className} × ${tops[j].className}`);
    }
    // the board row: "▲N" never runs into "#N"
    for (const row of document.querySelectorAll('.rp-row--league')) {
      const k = row.querySelector('.rp-main');
      const n = row.querySelector('.rp-place');
      if (k && n && shown(k) && k.getBoundingClientRect().right > n.getBoundingClientRect().left + 1) out.issues.push('board row: ▲N runs into #N');
      const kt = k && k.querySelector('.rp-k');
      if (kt && shown(k) && kt.scrollWidth > k.clientWidth + 1) out.issues.push(`board row: "${kt.innerText.replace(/\s+/g, ' ')}" overflows its ${k.clientWidth}px column`);
    }
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) out.issues.push(`page scrolls sideways by ${doc.scrollWidth - doc.clientWidth}px`);
    return out;
  }, STRIP);
}

function assertStrip(m, label) {
  expect(m.count, `${label}: no reward blocks on the card`).toBeGreaterThan(2);
  expect(m.issues, `${label}: ${m.issues.join(' | ')}`).toEqual([]);
  for (const n of m.nums) expect(n, `${label}: "${n}" is not the shared number format`).toMatch(NUM);
  for (const r of m.ranks) expect(r, `${label}: board rank "${r}" must be exact`).toMatch(/^#\d{1,3}(,\d{3})*$/);
}

const MODES = { 'word bomb': wordBomb, 'category blitz': blitz, 'word race': race };
for (const [name, play] of Object.entries(MODES)) {
  for (const vp of SIZES) {
    test(`${name} @ ${vp.width}x${vp.height}: extreme rewards fit, read and never overlap`, async ({ page }) => {
      test.setTimeout(90_000);
      const mock = await boot(page, vp, [10000, 1]);
      await play(page, mock);
      await page.waitForTimeout(5200); // the tally / parade land (reduced motion: end states) and the board read joins
      const m = await measure(page);
      assertStrip(m, `${name} ${vp.width}`);
      expect(m.nums.length, 'the extreme numbers are on the card').toBeGreaterThan(1);
      if (name === 'word bomb') {
        const wb = await page.evaluate(() => {
          const card = document.querySelector('.rs2');
          const r = (e) => e && e.getBoundingClientRect();
          // every item of the hero (BEST WORD, BEST STREAK, the stamp…) against every foot button
          const parts = [...card.querySelectorAll('.rs2-hero-in > *')].filter((e) => e.getClientRects().length && getComputedStyle(e).opacity !== '0');
          const hits = [];
          for (const part of parts) {
            const a = r(part);
            for (const b of card.querySelectorAll('.rs2-foot button, .rs2-foot a')) {
              const q = r(b);
              if (q.width && Math.min(q.right, a.right) - Math.max(q.left, a.left) > 1 && Math.min(q.bottom, a.bottom) - Math.max(q.top, a.top) > 1) hits.push(`${part.className} × ${b.textContent.trim()}`);
            }
          }
          const rp = card.querySelector('.rp--narrow');
          const total = card.querySelector('.rs2-total-num');
          const gems = card.querySelector('.rs2-gems .gems-earned-num');
          return {
            hits,
            parade: rp && rp.getClientRects().length ? { l: r(rp).left, r: r(rp).right, cl: r(card).left, cr: r(card).right } : null,
            total: total ? parseFloat(getComputedStyle(total).fontSize) : 0,
            gems: gems && gems.getClientRects().length ? parseFloat(getComputedStyle(gems).fontSize) : 0,
          };
        });
        expect(wb.hits, 'a hero item (BEST WORD / BEST STREAK) sits on a foot button').toEqual([]);
        if (wb.parade) {
          expect(wb.parade.l, 'the phone parade hangs past the card').toBeGreaterThanOrEqual(wb.parade.cl);
          expect(wb.parade.r).toBeLessThanOrEqual(wb.parade.cr);
        }
        if (vp.width < 500) expect(wb.total, `the WINS total (${wb.total}px) is smaller than the gems figure (${wb.gems}px)`).toBeGreaterThanOrEqual(wb.gems);
      }
      // the board climb is said ONCE: the parade's BOARD row or the BoardClimb strip, never both
      const climbs = await page.locator('.rp-row--league, .bc').evaluateAll((els) => els.filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map((e) => e.className));
      expect(climbs.length, `the board climb shows ${climbs.length}× (${climbs.join(' | ')})`).toBeLessThanOrEqual(1);
      // the wins total's stroke is painted BEHIND its fill (Category Blitz's +N WINS EARNED)
      const order = await page.locator('.wins-earned-num').evaluateAll((els) => els.map((e) => getComputedStyle(e).paintOrder));
      for (const o of order) expect(o, 'the wins total paints its stroke over its fill').toMatch(/^stroke/);
    });
  }
}

test('a 5-digit board rank prints exactly: #10,650, never #10.7K (Category Blitz @ 390)', async ({ page }) => {
  test.setTimeout(90_000);
  const mock = await boot(page, { width: 390, height: 844 }, [10712, 10650]);
  await blitz(page, mock);
  await page.waitForTimeout(5200);
  const m = await measure(page);
  assertStrip(m, 'blitz 5-digit');
  expect(m.ranks, 'the board climb shows the new place').toContain('#10,650');
});

// THE QUEST HINT names the mode just played: today's board holds A BLITZ WIN (listed first) and a WORD RACE quest that are
// equally close — a race end card must hint the race one, never the blitz one.
const OTHER = { 'word race': /WORD BOMB|BLITZ|CHAIN|FUSE|SAT/, 'category blitz': /WORD BOMB|RACE|CHAIN|FUSE|SAT/, 'word bomb': /BLITZ|RACE|CHAIN|FUSE|SAT/ };
const BOARD = { 'word race': ['q-bl-win', 'q-ra-long8', 'q-games6'], 'category blitz': ['q-wb-win', 'q-bl-run6', 'q-games6'], 'word bomb': ['q-ra-win', 'q-wb-run5', 'q-games6'] };
for (const [name, play] of Object.entries(MODES)) {
  test(`${name}: the quest hint names ${name}, never another mode`, async ({ page }) => {
    test.setTimeout(90_000);
    const mock = await boot(page, { width: 1366, height: 625 }, [500, 500], { quests: BOARD[name] });
    await play(page, mock);
    const hint = page.locator('[data-testid="parade-nudge"]');
    await expect(hint).toBeVisible({ timeout: 8000 });
    const text = (await hint.textContent()).trim();
    expect(text, `the ${name} card hints another mode's quest: ${text}`).not.toMatch(OTHER[name]);
  });
}

// THE MENU'S BOARD BUTTON: a 5-digit rank's sticker ends before the next tile starts and never touches another sticker; the
// button's label keeps the exact place
for (const vp of [{ width: 1920, height: 743 }, { width: 1366, height: 625 }, { width: 390, height: 844 }]) {
  test(`menu board button @ ${vp.width}: a 5-digit rank's sticker (#10K) never covers the next tile`, async ({ page }) => {
    await boot(page, vp, [10650, 10650]);
    const tag = page.locator('.is-board .kb-itag').first();
    await expect(tag).toHaveText('#10K');
    await expect(page.locator('.is-board').first()).toHaveAttribute('aria-label', /#10,650/);
    const m = await tag.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const own = el.closest('.is-board').getBoundingClientRect();
      const tiles = [...document.querySelectorAll('.hp-icons > *')].map((e) => e.getBoundingClientRect()).filter((q) => q.width && q.left > own.left + 2);
      const next = tiles.sort((x, y) => x.left - y.left)[0];
      const hit = (q) => Math.min(q.right, r.right) - Math.max(q.left, r.left) > 1 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 1;
      const stickers = [...document.querySelectorAll('.kb-itag')].filter((t) => t !== el && t.getClientRects().length && hit(t.getBoundingClientRect())).map((t) => t.textContent);
      return { right: r.right, next: next ? next.left : innerWidth, vw: innerWidth, fs: parseFloat(getComputedStyle(el).fontSize), stickers };
    });
    expect(m.right, 'the rank sticker runs onto the next tile').toBeLessThanOrEqual(m.next);
    expect(m.right).toBeLessThanOrEqual(m.vw);
    expect(m.stickers, 'the rank sticker sits on another sticker').toEqual([]);
  });
}

// LONGSHOT (src/oddball): its end card shows the XP its answers earned, like every other mode — one rare answer, three
// SKIPs end an ENDLESS run; the XP line counts the WHOLE run (one mark per run, not per prompt) and fits the card.
for (const vp of SIZES) {
  test(`LONGSHOT @ ${vp.width}x${vp.height}: the end card shows the run's XP`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(vp);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await installBackendMock(page);
    await page.goto('/longshot?season2=1');
    const root = page.getByTestId('oddball');
    await page.getByRole('button', { name: /ENDLESS/ }).click();
    await expect(root).toHaveAttribute('data-mode', 'endless');
    const ask = page.getByTestId('oddball-ask');
    await expect(ask).not.toHaveText('…');
    const asked = (await ask.textContent()).trim().toLowerCase();
    const dir = new URL('../src/oddball/lists/', import.meta.url);
    const L = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))).find((l) => l.ask.toLowerCase() === asked);
    await page.getByTestId('oddball-input').fill(rareAnswer(L));
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
    const go = page.getByTestId('oddball-go');
    for (let i = 0; i < 3; i += 1) {
      await page.waitForTimeout(550);
      await go.click(); // NEXT
      await expect(page.getByTestId('oddball-input')).toHaveAttribute('placeholder', 'Your answer');
      await go.click(); // SKIP
      await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
    }
    await page.waitForTimeout(550);
    await go.click(); // SEE RESULT
    await expect(root).toHaveAttribute('data-phase', 'over');
    const xp = page.locator('.ob-end [data-testid="xp-earned"]');
    await expect(xp, 'the LONGSHOT end card says what XP the run earned').toBeVisible();
    expect(Number(await xp.getAttribute('data-xp-total')), 'the first answer of the run is counted').toBeGreaterThan(0);
    const m = await xp.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const small = [...el.querySelectorAll('*')].filter((k) => k.childNodes.length && [...k.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(k).fontSize) < 12.9).map((k) => k.textContent.trim());
      const num = (el.querySelector('.xp-earned-num') || el).textContent.trim();
      return { l: r.left, r: r.right, vw: innerWidth, small, clip: el.scrollWidth > el.clientWidth + 1, num };
    });
    expect(m.l).toBeGreaterThanOrEqual(0);
    expect(m.r).toBeLessThanOrEqual(m.vw);
    expect(m.small, 'text under 13px').toEqual([]);
    expect(m.clip).toBe(false);
    expect(m.num).toMatch(NUM);
  });
}

// SAID ONCE, a PLAIN climb (#500 → #480, GOLD both ends): the BoardClimb tells it (it names who you passed); the parade's
// BOARD row steps aside. (A promotion is the other way round — the extreme cases above.)
test('category blitz @ 1920: a plain climb is said once, by the BoardClimb', async ({ page }) => {
  test.setTimeout(90_000);
  const mock = await boot(page, { width: 1920, height: 743 }, [500, 480]);
  await blitz(page, mock);
  await page.waitForTimeout(5200);
  const shown = await page.locator('.rp-row--league, .bc').evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => (e.classList.contains('bc') ? 'bc' : 'parade')));
  expect(shown, 'the climb is shown once, by the BoardClimb').toEqual(['bc']);
  const m = await measure(page);
  assertStrip(m, 'blitz plain climb');
});
