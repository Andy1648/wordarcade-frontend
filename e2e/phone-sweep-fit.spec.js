// e2e/phone-sweep-fit.spec.js — the dec25 live sweep (part 2) phone defects, held at 360x640 + 390x844 (and the PC one at
// 1366 / 1920). Runs in the regular shards (fallback fonts) AND the real-fonts job.
//  1. BLITZ ROUND: the "3 WORDS TO EARN" pill never lies over the CATEGORY BLITZ title or LEAVE, and the answers + race
//     rail does not scroll (it scrolled 190/129 with the race bars cut).
//  2. RACE END: every standings name prints at >= 13px, the longest bot persona (MAINFRAME-MABEL (BOT)) included.
//  3. PATCH NOTES: at least three notes show whole in the list window under the fanned cards (one title peeked at 360).
//  4. REBIRTH: the phone page does not scroll; the UNLOCKS road is on screen (only its sideways list may scroll).
//  5. BLITZ ROUND END (PC): the mascot stands inside the panel, clear of its border and of every text.
// dec25c (part 3, the in-between sizes): every check above also runs at 375x667 (iPhone SE), 412x915 and 430x932, plus
//  6. MENU: no mode row is sliced at rest — the rows that show are whole (375x667 cut SAT RUSH through its label), fresh + seeded;
//     the grown rows keep the type's size, every name >= 6px off its gem pips (80px rows ran LONGSHOT into them).
//  7. GEARS: the INDEX chip shows its whole count, clear of the gems pill (430 brought the word back: "INDEX 9/").
//  8. NEWS: the PATCH NOTES title is one line (430 broke it onto two and the list showed 2 rows).
//  9. WB OVER: the longest generated name (MIGHTYNARWHAL88) rests at >= 13px on phones and at 1280 / 1366 / 1536.
// dec25d (the verify pass): items 1 + 5 run with the LIVE round - a three-line category (THINGS YOUR PARENTS SAY WILL ROT
// YOUR BRAIN) and a word typed in the field (the rail scrolled 162/136 with YOU under the fold) - and 5 also holds every
// "answers you missed" chip whole inside its strip (two sat hidden under NEXT ROUND at 360) or folded into +N MORE.
const LIVE_CAT = 'Things your parents say will rot your brain';
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu } from './support/backendMock.js';
import { menuReady, navControl } from './support/menu.js';
import { SEED, ME, BOT } from './support/soloBot.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';
import { fitProblems } from './support/fitProblems.js';
import fs from 'node:fs';

// SWEEP_SHOTS=<dir> saves each state (taken before the checks, so a failing build still shoots)
const shot = async (page, name) => {
  const dir = process.env.SWEEP_SHOTS; if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}${process.env.SHOT_FONTS ? '-real' : '-fb'}.png` });
};

const PHONES = [[360, 640], [390, 844], [375, 667], [412, 915], [430, 932]];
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

// CI's Linux fonts set LIVE_CAT a touch wider and wrapped it to 4 lines (3 here), which cut a race row: the short phones also
// play it with the category's letters spread (FOUR LINES) - it must step down to 3 and keep both racers whole
const FOUR_LINES = '.cb-round .cb-category-display .spray-reveal { letter-spacing: var(--four-lines, 0.09em); }';
for (const [w, h] of PHONES) {
  for (const wide of h <= 720 ? [false, true] : [false]) {
  test(`BLITZ ROUND ${w}x${h}${wide ? ' FOUR LINES' : ''}: the WINS pill clears the title + LEAVE, the rail does not scroll`, async ({ page }) => {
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
    if (wide) await page.addStyleTag({ content: FOUR_LINES });
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 45, category: LIVE_CAT, categoryId: 'x', rerollsRemaining: 4, topN: 873, pack: 'unhinged', example: 'video games' } });
    await page.locator('.cb-round .cb-category-display').waitFor();
    await expect(page.locator('.wins-hud--gate')).toBeVisible();
    await page.waitForTimeout(5600); // past the 3-2-1
    await page.locator('.cb-round input').first().fill('pizza');
    // at rest: a race row slides to its place with an overshooting transition (BlitzRivalJuice.css); measured mid-slide it hangs
    // past the rail for a frame or two, so wait out every finite animation + transition first
    await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming?.().endTime)), null, { timeout: 8000 });
    await shot(page, `blitz-${w}`);

    const m = await page.evaluate(() => {
      const r = (e) => e.getBoundingClientRect().toJSON();
      const rg = document.createRange(); rg.selectNodeContents(document.querySelector('.game-title'));
      const side = document.querySelector('.cb-round-side');
      const sb = side.getBoundingClientRect();
      const rowEls = [...side.querySelectorAll('.rj-row')];
      const rows = rowEls.map(r);
      const cat = document.querySelector('.cb-round .cb-category-display');
      const lines = Math.round((cat.clientHeight - parseFloat(getComputedStyle(cat).paddingTop) * 2) / parseFloat(getComputedStyle(cat).lineHeight));
      const nums = `rail ${side.clientHeight}/${side.scrollHeight} [${Math.round(sb.top)}-${Math.round(sb.bottom)}]; rows ${rowEls.map((e, i) => `${e.textContent.trim().slice(0, 14)} ${Math.round(rows[i].top)}-${Math.round(rows[i].bottom)} (${getComputedStyle(e).transform})`).join(' | ')}; category ${lines} lines (${getComputedStyle(cat).fontSize}); running ${document.getAnimations().filter((a) => a.playState === 'running').map((a) => `${a.animationName || a.transitionProperty || a.constructor.name}${Number.isFinite(a.effect?.getComputedTiming?.().endTime) ? '' : ' (infinite)'}`).join(', ') || 'none'}`;
      return { pill: r(document.querySelector('.wins-hud')), title: rg.getBoundingClientRect().toJSON(), leave: r(document.querySelector('.game-leave-btn')),
        rowsCut: rows.filter((x) => x.bottom > sb.bottom + 1).length, rows: rows.length, lines, nums };
    });
    console.log(`BLITZ ROUND ${w}x${h}: ${m.nums}`);
    expect(hit(m.pill, m.title), 'the pill lies over the CATEGORY BLITZ title').toBe(false);
    expect(hit(m.pill, m.leave), 'the pill lies over LEAVE').toBe(false);
    expect(m.rows, `both racers are on the board - ${m.nums}`).toBe(2);
    expect(m.rowsCut, `a race row is cut by the rail - ${m.nums}`).toBe(0);
    if (h <= 720) expect(m.lines, `the category fits 3 lines on a short phone - ${m.nums}`).toBeLessThanOrEqual(3);
    expect(await scrolls(page), 'nothing scrolls').toEqual([]);
  });
  }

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

for (const [w, h] of [[1366, 768], [1920, 1080], [360, 640], [390, 844]]) {
  test(`BLITZ ROUND END ${w}x${h}: the mascot stands inside the panel, clear of its border and the text; no missed answer is hidden`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await gotoMenu(page);
    const players = [{ id: ME, name: 'YOU', isHost: true }, { id: 'bot', name: 'BRAINSTORM-BETTY', isBot: true }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players, gameType: 'category-blitz', status: 'waiting' } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 30, category: LIVE_CAT, categoryId: 'x', rerollsRemaining: 1, topN: 873 } });
    await page.locator('.cb-category-display').first().waitFor();
    mock.pushToClient({ type: 'round_end', payload: { round: 1, totalRounds: 3, category: LIVE_CAT, nextInMs: 9000, sampleAnswers: ['music festivals', 'staring at screens', 'minecraft youtubers', 'arcades'],
      playerResults: [{ id: 'bot', name: 'BRAINSTORM-BETTY', roundScore: 50, answers: ['read', 'pray', 'yawn', 'stretch', 'floss'] }, { id: ME, name: 'YOU', roundScore: 0, answers: [] }] } });
    await page.locator('.cb-next-round').waitFor();
    await page.waitForTimeout(1500);
    // at rest: the break's entrance one-shots done (the strip slides in under its chips)
    await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming?.().endTime)), null, { timeout: 8000 });
    await shot(page, `blitz-end-${w}`);
    const m = await page.evaluate(() => {
      const strip = [...document.querySelectorAll('.cb-missed-answers')].find((e) => e.getClientRects().length); // the visible strip (the showcase's on a break)
      const sb = strip && strip.getBoundingClientRect();
      const chips = strip ? [...strip.children] : [];
      // a tilted chip's box hangs ~1-2px past the strip; a hidden one is out by its whole height (~30px)
      const hidden = chips.filter((c) => c.getBoundingClientRect().bottom > sb.bottom + 4).map((c) => c.textContent);
      const more = chips.find((c) => c.classList.contains('cb-missed-more'));
      const told = chips.filter((c) => !c.classList.contains('cb-missed-more')).length + (more ? Number(more.textContent.replace(/\D/g, '')) : 0);
      const mascot = document.querySelector('.sc-break-mascot');
      if (!mascot) return { strip: !!strip, hidden, told, a: null };
      const a = mascot.getBoundingClientRect().toJSON();
      const stage = document.querySelector('.game-wrap > .game-stage');
      const s = stage.getBoundingClientRect(); const bw = parseFloat(getComputedStyle(stage).borderLeftWidth) || 0;
      const texts = [...stage.querySelectorAll('*')].filter((e) => !mascot.contains(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
        .map((e) => { const rg = document.createRange(); rg.selectNodeContents(e); return { t: e.textContent.trim().slice(0, 20), r: rg.getBoundingClientRect().toJSON() }; })
        .filter((x) => x.r.width > 0);
      return { a, inside: a.left >= s.left + bw && a.right <= s.right - bw && a.top >= s.top + bw && a.bottom <= s.bottom - bw, texts, strip: !!strip, hidden, told };
    });
    expect(m.strip, 'the missed answers show').toBe(true);
    if (w > 700) {
      expect(m.a, 'the mascot is on the round end').not.toBeNull();
      expect(m.inside, 'the mascot is inside the panel, off its border').toBe(true);
      expect(m.texts.filter((x) => hit(m.a, x.r, 1)).map((x) => x.t), 'the mascot covers text').toEqual([]);
    }
    expect(m.hidden, 'a missed-answer chip is hidden under the strip').toEqual([]);
    expect(m.told, 'every missed answer is shown or counted in +N MORE').toBe(4);
  });
}

// ---- dec25c: the in-between sizes ----
const SWEEP_C = [[375, 667], [412, 915], [430, 932]];
const OWN = ['mk-hydra', 'mk-origin', 'mk-chronos', 'mk-singularity', 'mk-kraken', 'mk-monsoon', 'mk-headmaster', 'mk-blaze'];
// a returning season-2 save; `seeded` adds the sweep's progressed player (level 87, R12, gears, gems) — the menu's mode box is
// shorter there (201px at 375x667 vs 251)
async function season2(page, seeded, mockOpts = {}, query = '') {
  await installBackendMock(page, mockOpts);
  const marks = {}; OWN.forEach((id, i) => { marks[id] = { n: 99, first: 1 + i }; });
  await page.addInitScript(({ marks, seeded, PATCH_ID }) => {
    if (sessionStorage.getItem('s3')) return; sessionStorage.setItem('s3', '1');
    localStorage.setItem('wa_has_played', '1');
    if (!seeded) return;
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier', 'pv10']) localStorage.setItem('taw.tut.' + k, '1');
    for (const [k, v] of Object.entries({
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1', 'taw.seen.patch': PATCH_ID,
      'taw.xp': JSON.stringify({ lv: 60, into: 0 }), 'taw.s2.xp': JSON.stringify({ lv: 87, f: 0.6, rc: 12, v: 10 }),
      'taw.s2.rebirths': '12', 'taw.s2.wins': '948250',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: 184250, peak: 60, streak: 3, mig: 1 }),
      'taw.markRolls': JSON.stringify({ v: 3, rolls: 999, sinceEpic: 0, sinceLegendary: 0, everEpic: true, starter: true, marks, milestones: [] }),
      'taw.permanentMarks': JSON.stringify(Object.keys(marks)), 'taw.mark': 'mk-hydra', 'taw.s2.mark2': 'mk-origin',
    })) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true; window.__TAW_LUCKY = 'off'; window.__TAW_RARE_POP = 'off';
  }, { marks, seeded, PATCH_ID });
  await page.goto('/?portal=1&season2=1' + query);
  await menuReady(page);
}

for (const [w, h] of SWEEP_C) {
  for (const seeded of [false, true]) {
    test(`MENU ${w}x${h} (${seeded ? 'progressed' : 'returning'}): no mode row is sliced at rest`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await season2(page, seeded);
      await page.waitForTimeout(1200);
      await shot(page, `menu-${seeded ? 'seeded' : 'plain'}-${w}`);
      const read = () => page.evaluate(() => {
        const m = document.querySelector('.hp-m-modes'); const b = m.getBoundingClientRect();
        return [...m.querySelectorAll('.hp-m-row')].map((e) => {
          const r = e.getBoundingClientRect();
          const shown = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
          // the printed name (its text runs) against the gem pips: the grown rows must not grow the type into them
          let right = -1;
          for (const el of e.querySelectorAll('.hp-m-name *')) for (const c of el.childNodes) {
            if (c.nodeType !== 3 || !c.textContent.trim()) continue;
            const rg = document.createRange(); rg.selectNodeContents(c);
            for (const x of rg.getClientRects()) right = Math.max(right, x.right);
          }
          const pips = e.querySelector('.hp-m-gems');
          return { t: e.textContent.trim().slice(0, 14), h: r.height, shown, gap: pips ? pips.getBoundingClientRect().left - right : 99 };
        });
      });
      const check = (rows, when) => {
        for (const r of rows) {
          expect(r.h, `${r.t} is a big tap target`).toBeGreaterThanOrEqual(63);
          expect(r.gap, `${r.t}: its name keeps 6px off the gem pips`).toBeGreaterThanOrEqual(6);
          // a row is all there or not there at all: a sliver (< 2px, the snap's rounding) or the whole row
          if (r.shown > 2) expect(r.shown, `${when}: ${r.t} is sliced by the list's edge`).toBeGreaterThanOrEqual(r.h - 2);
        }
        expect(rows.filter((r) => r.shown > 2).length, `${when}: at least three whole rows show`).toBeGreaterThanOrEqual(3);
      };
      check(await read(), 'at rest');
      // the list snaps row by row: scrolled to its end, the rows that show are whole too
      await page.evaluate(() => { const m = document.querySelector('.hp-m-modes'); m.scrollTop = m.scrollHeight; });
      await page.waitForTimeout(300);
      check(await read(), 'scrolled to the end');
    });
  }

  test(`NEWS ${w}x${h}: the title is one line, three notes show whole`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page, { patchNotes: true });
    await page.addInitScript(() => {
      if (sessionStorage.getItem('pn.seeded')) return; sessionStorage.setItem('pn.seeded', '1');
      for (const [k, v] of [['taw.reveal', 'all'], ['taw.seenMenu', '1'], ['taw.seenMenuSpotlight', '1']]) localStorage.setItem(k, v);
    });
    await page.goto('/?portal=1&season2=1');
    await expect(page.getByTestId('patch-notes')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(1500);
    const m = await page.evaluate(() => {
      const t = document.querySelector('.pn-title');
      const lh = parseFloat(getComputedStyle(t).lineHeight) || parseFloat(getComputedStyle(t).fontSize);
      return { lines: Math.round(t.offsetHeight / lh) };
    });
    expect(m.lines, 'PATCH NOTES is one line').toBe(1);
  });
}

// the longest name the generator can make (playerName.js: adjective <= 6 + noun <= 7 + 2 digits), in its widest letters
const LONG_GEN = 'MIGHTYNARWHAL88';
for (const [w, h] of [...SWEEP_C, [1280, 720], [1366, 768], [1536, 864]]) {
  test(`WB OVER ${w}x${h}: a long generated name rests at >= 13px`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
    await page.goto('/word-bomb/play?season2=1');
    await page.locator('.deepland-title').waitFor({ timeout: 20000 });
    await mock.waitForSent('add_bot');
    const list = [{ id: ME, name: LONG_GEN, lives: 0, isHost: true }, { id: 'bot', name: 'NEON-NANCY', isBot: true, lives: 3 }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: list } });
    await mock.waitForSent('start_game');
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-view') === 'game', null, { timeout: 15000 });
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: list, combo: 'str', usedWords: [], timerSeconds: 20, maxLives: 3 } });
    await page.waitForTimeout(300);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: 'bot', finalScores: [{ id: ME, name: LONG_GEN, score: 0 }, { id: 'bot', name: 'NEON-NANCY', score: 2 }] } });
    await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
    // AT REST: the card's entrance (a finite scale) is over
    await page.waitForFunction(() => document.getAnimations().every((a) => {
      const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming();
      return a.playState !== 'running' || !t || t.iterations === Infinity;
    }), null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(400);
    await shot(page, `wb-over-${w}`);
    const names = await page.evaluate(() => [...document.querySelectorAll('.game-over-overlay .rs2-pname .fit-in')].map((e) => {
      const b = e.getBoundingClientRect();
      return { t: e.textContent, px: parseFloat(getComputedStyle(e).fontSize) * (b.width / (e.offsetWidth || b.width)) };
    }));
    expect(names.map((n) => n.t)).toContain(LONG_GEN);
    for (const n of names) expect(n.px, `${n.t} prints at size`).toBeGreaterThanOrEqual(13);
  });
}

// GEARS, REAL FONTS (dec26 live sweep: at 375 the gems pill sat on the INDEX chip's right edge with the real Bungee — CI's fallback
// font measured it clear). Every phone width from 360 to 430.
for (const [w, h] of [[360, 640], [375, 667], [390, 844], [430, 932]]) {
  test(`GEARS ${w}x${h}: the INDEX chip shows its whole count, clear of the gems pill`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: w, height: h });
    await season2(page, true, { realFonts: true }, '&payments=1'); // the live pill carries the buy-gems + (payments on in production)
    const fonts = await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('20px Bungee'); });
    test.skip(!fonts, 'Google Fonts did not load (offline): the real Bungee is what this check measures');
    await navControl(page, 'gears').first().click();
    await page.locator('.rs-overlay').waitFor();
    await page.waitForTimeout(1200);
    await shot(page, `gears-${w}`);
    const m = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect().toJSON();
      return { btn: r('.rs-index-btn'), n: r('.rs-index-n'), gems: r('.rs-gems-bal'), bal: r('.rs-gems-bal > :last-child') };
    });
    expect(hit(m.btn, m.gems), 'the INDEX chip runs under the gems pill').toBe(false);
    expect(m.n.right, 'the count ends inside its chip').toBeLessThanOrEqual(m.btn.right);
    expect(m.bal.right, 'the balance ends inside its pill').toBeLessThanOrEqual(m.gems.right);
    expect(m.gems.left - m.btn.right - 4, 'the chip and its 4px shadow keep 4px off the gems pill').toBeGreaterThanOrEqual(4);
  });
}
