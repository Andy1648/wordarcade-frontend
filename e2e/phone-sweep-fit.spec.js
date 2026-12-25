// e2e/phone-sweep-fit.spec.js — the dec25 live sweep (part 2) phone defects, held at 360x640 + 390x844 (and the PC one at
// 1366 / 1920). Runs in the regular shards (fallback fonts) AND the real-fonts job.
//  1. BLITZ ROUND: the "3 WORDS TO EARN" pill never lies over the CATEGORY BLITZ title or LEAVE, and the answers + race
//     rail does not scroll (it scrolled 190/129 with the race bars cut).
//  2. RACE END: every standings name prints at >= 13px, the longest bot persona (MAINFRAME-MABEL (BOT)) included.
//  3. PATCH NOTES: at least three notes show whole in the list window under the fanned cards (one title peeked at 360).
//  4. REBIRTH: the phone page does not scroll; the UNLOCKS road is on screen (only its sideways list may scroll).
//  5. BLITZ ROUND END (PC): the mascot stands inside the panel, clear of its border and of every text.
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu } from './support/backendMock.js';
import { menuReady, navControl } from './support/menu.js';
import { SEED, ME, BOT } from './support/soloBot.js';
import { fitProblems } from './support/fitProblems.js';
import fs from 'node:fs';

// SWEEP_SHOTS=<dir> saves each state (taken before the checks, so a failing build still shoots)
const shot = async (page, name) => {
  const dir = process.env.SWEEP_SHOTS; if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}${process.env.SHOT_FONTS ? '-real' : '-fb'}.png` });
};

const PHONES = [[360, 640], [390, 844]];
const hit = (a, b, pad = 0) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > pad && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > pad;
// every box that scrolls (but the allowed ones), and the page itself
const scrolls = (page, ok = []) => page.evaluate((ok) => {
  const out = [...document.querySelectorAll('*')].filter((e) => {
    const s = getComputedStyle(e);
    return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2 && e.getClientRects().length && !ok.some((k) => e.matches(k));
  }).map((e) => `${String(e.className).slice(0, 40)} ${e.scrollHeight}/${e.clientHeight}`);
  if (document.documentElement.scrollHeight > innerHeight + 2) out.push(`document ${document.documentElement.scrollHeight}/${innerHeight}`);
  return out;
}, ok);

for (const [w, h] of PHONES) {
  test(`BLITZ ROUND ${w}x${h}: the WINS pill clears the title + LEAVE, the rail does not scroll`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
    await page.goto('/category-blitz/play?season2=1');
    await page.locator('.deepland-title').waitFor({ timeout: 20000 });
    await mock.waitForSent('add_bot');
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'category-blitz', hostId: ME, difficultyKey: 'chill', players: [{ id: ME, name: 'YOU', isHost: true }, BOT] } });
    await mock.waitForSent('start_game');
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-view') === 'game', null, { timeout: 15000 });
    // the live sweep's round: a pack tag, a TOP-N line, an e.g. example and four rerolls
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 45, category: 'Things you do before bed', categoryId: 'x', rerollsRemaining: 4, topN: 353, pack: 'world' } });
    await page.locator('.cb-round .cb-category-display').waitFor();
    await expect(page.locator('.wins-hud--gate')).toBeVisible();
    await page.waitForTimeout(5600); // past the 3-2-1
    await shot(page, `blitz-${w}`);

    const m = await page.evaluate(() => {
      const r = (e) => e.getBoundingClientRect().toJSON();
      const rg = document.createRange(); rg.selectNodeContents(document.querySelector('.game-title'));
      const side = document.querySelector('.cb-round-side');
      const sb = side.getBoundingClientRect();
      const rows = [...side.querySelectorAll('.rj-row')].map(r);
      return { pill: r(document.querySelector('.wins-hud')), title: rg.getBoundingClientRect().toJSON(), leave: r(document.querySelector('.game-leave-btn')),
        rowsCut: rows.filter((x) => x.bottom > sb.bottom + 1).length, rows: rows.length };
    });
    expect(hit(m.pill, m.title), 'the pill lies over the CATEGORY BLITZ title').toBe(false);
    expect(hit(m.pill, m.leave), 'the pill lies over LEAVE').toBe(false);
    expect(m.rows, 'both racers are on the board').toBe(2);
    expect(m.rowsCut, 'a race row is cut by the rail').toBe(0);
    expect(await scrolls(page), 'nothing scrolls').toEqual([]);
  });

  test(`RACE END ${w}x${h}: every name prints at >= 13px, the longest bot included`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await page.addInitScript(() => { for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1'); });
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    const list = [{ id: ME, name: 'ZIPPYRAVEN66', isHost: true }, { id: 'b1', name: 'MAINFRAME-MABEL', isBot: true },
      { id: 'b2', name: 'DICTIONATOR', isBot: true }, { id: 'b3', name: 'GLITCH-GORDON', isBot: true }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: list } });
    await page.locator('.wr-lobby').waitFor();
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
    await page.waitForTimeout(80);
    const now = Date.now();
    const words = Array.from({ length: 25 }, (_, i) => `word${String.fromCharCode(97 + i)}`);
    mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words, target: 25, capMs: 60000, racers: list, serverNow: now, goAt: now + 50 } });
    mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
    await page.locator('.wr-root[data-race-status="racing"]').waitFor({ timeout: 15000 });
    mock.pushToClient({ type: 'race_over', payload: { winnerId: 'b1', reason: 'finish', standings: [1, 3, 0, 2].map((k, i) => ({ id: list[k].id, name: list[k].name, isBot: k > 0, place: i + 1, words: 25 - i * 3 })) } });
    await page.locator('.wr-over').waitFor();
    await page.waitForTimeout(1500);
    await shot(page, `race-end-${w}`);
    const names = await page.evaluate(() => [...document.querySelectorAll('.wr-standings .wr-st-name .fit-in')].map((e) => {
      const b = e.getBoundingClientRect();
      return { t: e.textContent, px: parseFloat(getComputedStyle(e).fontSize) * (b.width / (e.offsetWidth || b.width)) };
    }));
    expect(names.map((n) => n.t)).toContain('MAINFRAME-MABEL (BOT)');
    for (const n of names) expect(n.px, `${n.t} prints at size`).toBeGreaterThanOrEqual(13);
    expect(await scrolls(page), 'nothing scrolls').toEqual([]);
  });

  test(`PATCH NOTES ${w}x${h}: three notes show whole under the cards`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page, { patchNotes: true });
    await page.addInitScript(() => {
      if (sessionStorage.getItem('pn.seeded')) return; sessionStorage.setItem('pn.seeded', '1');
      for (const [k, v] of [['taw.reveal', 'all'], ['taw.seenMenu', '1'], ['taw.seenMenuSpotlight', '1']]) localStorage.setItem(k, v);
    });
    await page.goto('/?portal=1&season2=1');
    await expect(page.getByTestId('patch-notes')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(1500); // the rows rise in
    await shot(page, `news-${w}`);
    const m = await page.evaluate(() => {
      const box = document.querySelector('.pn-scroll').getBoundingClientRect();
      const whole = [...document.querySelectorAll('.pn-item')].filter((e) => { const r = e.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1; }).length;
      const btn = document.querySelector('[data-testid="patch-notes-collect"]').getBoundingClientRect();
      const title = document.querySelector('.pn-title').getBoundingClientRect();
      return { whole, btnBottom: btn.bottom, clear: box.top - title.bottom };
    });
    // the list window starts BELOW the slammed title — scrolled rows used to slide 4px under it (CI overlap audit)
    expect(m.clear, 'list window clears the title').toBeGreaterThanOrEqual(4);
    expect(m.whole, 'notes shown whole in the list window').toBeGreaterThanOrEqual(3);
    expect(m.btnBottom, 'COLLECT is on screen').toBeLessThanOrEqual(h);
  });

  test(`REBIRTH ${w}x${h}: the phone page fits, the UNLOCKS road on screen`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1');
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1');
      localStorage.setItem('taw.seen.patch', '2099-01-01'); localStorage.setItem('taw.reveal', 'all');
      for (const k of ['gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier', 'init']) localStorage.setItem(`taw.tut.${k}`, '1');
      // the sweep's save: lv 87, R12 (the R12 → R13 row, a 3-digit gate)
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 87, f: 0, rc: 12, v: 10 }));
      localStorage.setItem('taw.s2.rebirths', '12');
    });
    await page.goto('/?portal=1&season2=1');
    await navControl(page, 'rebirth').click();
    await page.locator('.rb2').waitFor();
    await page.waitForTimeout(1200); // the panels rise in
    await shot(page, `rebirth-${w}`);
    expect(await scrolls(page, ['.rb2-track-list']), 'only the unlocks list may scroll').toEqual([]);
    const road = await page.evaluate(() => [...document.querySelectorAll('.rb2-ms-dia')].map((e) => e.getBoundingClientRect().bottom));
    expect(road.length, 'the road has diamonds').toBeGreaterThan(0);
    for (const b of road) expect(b, 'an UNLOCKS diamond is under the fold').toBeLessThanOrEqual(h);
    const auto = await page.getByTestId('rb2-auto').boundingBox();
    expect(auto.height, 'AUTO REBIRTH keeps a 44px target').toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(fitProblems, { rootSel: '.rb2', minFont: 13, skip: ['.rb2-track-list', '.rb2-jack'] }), 'small / cut / overlapping text').toEqual([]);
  });
}

for (const [w, h] of [[1366, 768], [1920, 1080]]) {
  test(`BLITZ ROUND END ${w}x${h}: the mascot stands inside the panel, clear of its border and the text`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await gotoMenu(page);
    const players = [{ id: ME, name: 'YOU', isHost: true }, { id: 'bot', name: 'BRAINSTORM-BETTY', isBot: true }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players, gameType: 'category-blitz', status: 'waiting' } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 30, category: 'Things you do before bed', categoryId: 'x', rerollsRemaining: 1, topN: 353 } });
    await page.locator('.cb-category-display').first().waitFor();
    mock.pushToClient({ type: 'round_end', payload: { round: 1, totalRounds: 3, category: 'Things you do before bed', nextInMs: 9000, sampleAnswers: ['brush teeth', 'read'],
      playerResults: [{ id: 'bot', name: 'BRAINSTORM-BETTY', roundScore: 50, answers: ['read', 'pray', 'yawn', 'stretch', 'floss'] }, { id: ME, name: 'YOU', roundScore: 0, answers: [] }] } });
    await page.locator('.cb-next-round').waitFor();
    await page.waitForTimeout(1500);
    await shot(page, `blitz-end-${w}`);
    const m = await page.evaluate(() => {
      const mascot = document.querySelector('.sc-break-mascot');
      if (!mascot) return null;
      const a = mascot.getBoundingClientRect().toJSON();
      const stage = document.querySelector('.game-wrap > .game-stage');
      const s = stage.getBoundingClientRect(); const bw = parseFloat(getComputedStyle(stage).borderLeftWidth) || 0;
      const texts = [...stage.querySelectorAll('*')].filter((e) => !mascot.contains(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
        .map((e) => { const rg = document.createRange(); rg.selectNodeContents(e); return { t: e.textContent.trim().slice(0, 20), r: rg.getBoundingClientRect().toJSON() }; })
        .filter((x) => x.r.width > 0);
      return { a, inside: a.left >= s.left + bw && a.right <= s.right - bw && a.top >= s.top + bw && a.bottom <= s.bottom - bw, texts };
    });
    expect(m, 'the mascot is on the round end').not.toBeNull();
    expect(m.inside, 'the mascot is inside the panel, off its border').toBe(true);
    expect(m.texts.filter((x) => hit(m.a, x.r, 1)).map((x) => x.t), 'the mascot covers text').toEqual([]);
  });
}
