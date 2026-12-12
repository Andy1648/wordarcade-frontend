// e2e/parade-labels.spec.js — every RESULTS PARADE row says its whole label (dec12). At 1920x743 · 1366x625 · 1280x650 · 390x844
// a real Word Bomb win lands a parade (quest XP, quests, a contract, a board climb); then EVERY quest goal in the pool, the
// longest XP / board / streak text, are put into the landed rows. It FAILS when a label is cut (wider or taller than its box,
// an ellipsis), runs to a third line, spills out of its row, or draws under 12px — the label used to be ONE nowrap line with
// an ellipsis ("WEEKLY 5 MODES THIS W…", "QUEST XP +57.2…").
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady } from './support/menu.js';
import { pinDay } from './support/fixedDay.js';
import { POOL, WEEK } from '../src/progress/quests.js';

const ME = 'e2e-player';
const DAY = '2026-11-11';
const SECRET = 'd4'.repeat(24);
const SIZES = [[1920, 743], [1366, 625], [1280, 650], [390, 844]];
const WORDS = ['CONSTRUCTS', 'STRAND', 'INSTRUCT', 'STRONGEST', 'ASTRAY', 'DESTROY', 'STRIPE', 'CONSTRUCT', 'STRESS', 'STRAW', 'STREAM', 'MISTRUST', 'STRUT', 'STRIKE', 'STRING'];
// every label a row can carry: [tier word, text]
// every label a row of each kind can carry: [tier word, text] (the longest number each one prints)
const LABELS = {
  quest: POOL.map((q) => [q.tier === WEEK ? 'WEEKLY' : '', q.goal]),
  xp: [['QUEST\u00A0XP', '+999.9K']],
  league: [['BOARD', '▲9,999']],
  contract: [['STREAK', 'DAY 999'], ['CONTRACT', 'DONE']],
};

for (const [w, h] of SIZES) {
  test(`${w}x${h}: every parade label is whole`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await pinDay(page, `${DAY}T15:00:00`);
    await page.route('**/umami.is/**', (r) => r.abort());
    const mock = await installBackendMock(page, { quests: true });
    const rows = Array.from({ length: 70 }, (_, i) => ({ id: `b${i}`, username: `PLAYER_${i}`, level: 90 - i, rebirths: i < 4 ? 3 : 2, lifetime_words: 900 - i, lifetime_letters: 4000, wins_per_word: 0, econ: 13 }));
    const me = { id: 'me-pl', username: 'LABELS', level: 60, rebirths: 3, lifetime_words: 300, lifetime_letters: 1500, wins_per_word: 0, econ: 13 };
    await mockBoard(page, [], { caps: true, shared: { rows: [...rows, me], secrets: new Map([[SECRET, me.id]]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
    await page.addInitScript(({ DAY, SECRET, id }) => {
      if (sessionStorage.getItem('pl.seeded')) return;
      sessionStorage.setItem('pl.seeded', '1');
      window.__TAW_NO_ACHIEVEMENT_GRANT = true;
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
      localStorage.setItem('taw.reduceMotion', '1');
      localStorage.setItem('taw.reveal', 'all');
      localStorage.setItem('taw.lb.profile', JSON.stringify({ id, username: 'LABELS' }));
      localStorage.setItem('taw.lb.secret', SECRET);
      localStorage.setItem('taw.lb.lastRank', '60');
      localStorage.setItem('taw.lb.rankFrom', '60');
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 60, f: 0.5, rc: 3, v: 10 }));
      localStorage.setItem('taw.s2.rebirths', '3');
      localStorage.setItem('taw.contracts', JSON.stringify({ v: 1, day: DAY, picks: ['any-words', 'wb-long7', 'wb-win'], prog: {}, seen: {}, done: [], rerolled: false, sweep: false, kept: false }));
      localStorage.setItem('taw.quests', JSON.stringify({
        v: 1, seed: 'e2e', day: DAY, week: '2026-11-09', picks: ['q-wb-run5', 'q-long7x3', 'q-words25'], wpick: 'w-modes5',
        prog: {}, seen: {}, done: [], paid: {}, pending: [], carry: [], rerolled: false, played: {}, hist: {},
      }));
    }, { DAY, SECRET, id: me.id });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }, { id: 'p3', name: 'KIMBERLY', lives: 3 }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
    await page.waitForTimeout(100);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    await page.waitForTimeout(150);
    let k = 0;
    for (let round = 0; round < 5; round += 1) for (const p of players) {
      mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: p.id, players, combo: 'str', timerSeconds: 22, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: [], usedAnswers: [] } });
      await page.waitForTimeout(40);
      mock.pushToClient({ type: 'word_result', payload: { accepted: true, word: WORDS[k++ % WORDS.length], playerId: p.id } });
      await page.waitForTimeout(50);
    }
    mock.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
    const parade = page.getByTestId('results-parade');
    await expect(parade).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
    const kinds = (await parade.getAttribute('data-rows')) || '';
    expect(kinds.split(',').filter(Boolean).length, `rows: ${kinds}`).toBeGreaterThanOrEqual(2);

    // the landed rows as they are, then every label in every row
    const bad = await page.evaluate((LABELS) => {
      const out = [];
      const check = (row, what) => {
        const k = row.querySelector('.rp-k');
        const lh = parseFloat(getComputedStyle(k).fontSize) * 1.05;
        const kr = k.getBoundingClientRect();
        const rr = row.getBoundingClientRect();
        const px = parseFloat(getComputedStyle(k).fontSize) * (kr.height / (k.offsetHeight || 1));
        const lines = Math.round(k.offsetHeight / lh);
        if (k.scrollWidth > k.clientWidth + 1) out.push(`${what}: wider than its box (${k.scrollWidth} > ${k.clientWidth})`);
        if (getComputedStyle(k).textOverflow === 'ellipsis' && getComputedStyle(k).overflow !== 'visible') out.push(`${what}: ellipsis`);
        if (lines > 2) out.push(`${what}: ${lines} lines`);
        if (kr.bottom > rr.bottom - 2 || kr.top < rr.top + 2) out.push(`${what}: spills out of its row k${Math.round(kr.top)}-${Math.round(kr.bottom)} r${Math.round(rr.top)}-${Math.round(rr.bottom)} minH ${getComputedStyle(row).minHeight} h ${getComputedStyle(row).height} ${row.className}`);
        if (px < 12) out.push(`${what}: ${px.toFixed(1)}px`);
        for (const n of row.querySelectorAll('.rp-n, .rp-done, .rp-chip')) {
          const nr = n.getBoundingClientRect();
          if (Math.min(kr.right, nr.right) - Math.max(kr.left, nr.left) > 1 && Math.min(kr.bottom, nr.bottom) - Math.max(kr.top, nr.top) > 1) out.push(`${what}: under ${n.className}`);
        }
      };
      for (const row of document.querySelectorAll('.rp-row')) {
        check(row, `${row.dataset.kind} "${row.querySelector('.rp-k').textContent}"`);
        const k = row.querySelector('.rp-k');
        const keep = k.innerHTML;
        for (const [tier, text] of LABELS[row.dataset.kind] || []) {
          k.innerHTML = tier ? `<b class="rp-tier">${tier}</b> ${text}` : text;
          check(row, `${row.dataset.kind} as "${tier} ${text}"`);
        }
        k.innerHTML = keep;
      }
      // the NUMBERS: every count / payout in a row and the WINS TOTAL stay inside their box and on screen
      const inside = (n, box, what) => {
        const a = n.getBoundingClientRect(); const b = box.getBoundingClientRect();
        if (a.right > b.right + 1 || a.left < b.left - 1 || a.right > innerWidth) out.push(`${what} "${n.textContent}" runs out of its box (${Math.round(a.right)} > ${Math.round(Math.min(b.right, innerWidth))})`);
      };
      for (const row of document.querySelectorAll('.rp-row')) for (const n of row.querySelectorAll('.rp-n, .rp-pay')) inside(n, row, n.className);
      for (const n of document.querySelectorAll('.rs2-total-num')) if (n.offsetParent) inside(n, n.closest('.rs2-total'), 'wins total');
      return [...new Set(out)];
    }, LABELS);
    expect(bad).toEqual([]);
  });
}
