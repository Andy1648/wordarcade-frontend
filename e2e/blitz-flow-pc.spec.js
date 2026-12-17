// e2e/blitz-flow-pc.spec.js — Category Blitz's category flow on PC + phone (dec12): the PACK PICKER in the Blitz dialog, the
// CATEGORY REVEAL at round start (the longest category name), and a FULL lobby flooding the round (8 players, 24 answers).
// At 1920x743 · 1366x625 · 1280x650 · 390x844 it FAILS on:
//   * the picker: a pack label under 13px, two packs overlapping, or (on a wide PC) a row of ONE pack (10 + TECH alone);
//   * the reveal: the category name cut (wider / taller than its box), off screen, or under 13px;
//   * the round: an answer chip under 13px, the race running out of its panel or off the screen, a page scroll — or a
//     contract toast sliding in over the round (it now waits for the round's break, and plays there).
//   * dec16: on a PC, 25 answers + the race under 15px (the round now fills the window's height).
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu } from './support/backendMock.js';
import { revealMode } from './support/menu.js';
import { pinDay } from './support/fixedDay.js';

const ME = 'e2e-player';
const DAY = '2026-11-11';
const RIVALS = ['ABCDEFGHIJKLMNOP', 'BOTZILLA', 'BETTERTHANANDY', 'KAI', 'MIA', 'WWWWWWWWWWWWWWWW', 'LOU'];
const ANSWERS = ['PEPPERONI', 'MUSHROOMS', 'OLIVES', 'PINEAPPLE', 'JALAPENOS', 'ANCHOVIES', 'BASIL', 'BUFFALO CHICKEN', 'HAM', 'BACON', 'ONIONS', 'SPINACH', 'GARLIC', 'SAUSAGE', 'FETA', 'ARUGULA', 'CORN', 'TUNA', 'EGG', 'SALAMI', 'CAPERS', 'PESTO', 'RICOTTA', 'PROSCIUTTO', 'SUN DRIED TOMATOES']; // 25: today's 'any-words' contract (25 words) finishes mid-round
const CAT = "Things you don't want to get stuck in an elevator with"; // the longest category name (54 chars)

// the smallest drawn text under a root (font size × the element's own drawn scale)
const minText = (page, sel) => page.evaluate((sel) => {
  let min = Infinity; let at = '';
  for (const root of document.querySelectorAll(sel)) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const el = t.parentElement;
      if (!t.textContent.trim() || !el || !el.offsetHeight || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const px = parseFloat(getComputedStyle(el).fontSize) * (el.getBoundingClientRect().height / el.offsetHeight);
      if (px < min) { min = px; at = `${t.textContent.trim().slice(0, 20)} .${el.className}`; }
    }
  }
  return { min: Math.round(min * 10) / 10, at };
}, sel);

for (const [w, h] of [[1920, 743], [1366, 625], [1280, 650], [390, 844]]) {
  test(`${w}x${h}: pack picker → category reveal → a full lobby's round`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await pinDay(page, `${DAY}T15:00:00`);
    await page.route('**/umami.is/**', (r) => r.abort());
    await page.addInitScript((DAY) => {
      window.__TAW_LUCKY = 'off';
      window.__TAW_RARE_POP = 'off';
      try {
        localStorage.setItem('taw.seenGameSpotlight', '1');
        if (sessionStorage.getItem('bf.seeded')) return;
        sessionStorage.setItem('bf.seeded', '1');
        // today's contracts: the first answers finish one (a STREAK KEPT toast) — it must wait for the break
        localStorage.setItem('taw.contracts', JSON.stringify({ v: 1, day: DAY, picks: ['any-words', 'wb-long7', 'wb-win'], prog: {}, seen: {}, done: [], rerolled: false, sweep: false, kept: false }));
      } catch { /* storage blocked */ }
    }, DAY);
    const mock = await installBackendMock(page);
    await gotoMenu(page);

    // ---- the PACK PICKER
    await (await revealMode(page, 'category-blitz')).click({ force: true });
    await expect(page.locator('.ppp-picker')).toBeVisible();
    await page.waitForTimeout(700);
    const pick = await page.evaluate(() => {
      const pills = [...document.querySelectorAll('.ppp-pill-wrap')].map((p) => p.getBoundingClientRect());
      const over = [];
      for (let i = 0; i < pills.length; i++) for (let j = i + 1; j < pills.length; j++) {
        const a = pills[i]; const b = pills[j];
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) over.push(`${i}×${j}`);
      }
      const rows = {};
      for (const r of pills) { const k = Math.round(r.top / 8); rows[k] = (rows[k] || 0) + 1; }
      return { n: pills.length, over, rows: Object.values(rows) };
    });
    expect(pick.n, 'every pack').toBe(11);
    expect(pick.over, 'packs overlap').toEqual([]);
    if (w >= 1000 && pick.rows.length > 1) expect(Math.min(...pick.rows), `rows ${pick.rows}: never one pack alone on a row`).toBeGreaterThan(1);
    const pt = await minText(page, '.ppp-picker');
    expect(pt.min, `picker text (${pt.at})`).toBeGreaterThanOrEqual(13);
    await page.keyboard.press('Escape');
    await expect(page.locator('.mode-dialog-shell')).toHaveCount(0);

    // ---- the CATEGORY REVEAL (a full lobby, the longest name)
    const players = [{ id: ME, name: 'ANDY', isHost: true }, ...RIVALS.map((name, i) => ({ id: `p${i}`, name }))];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players, gameType: 'category-blitz', status: 'waiting' } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 60, category: CAT, categoryId: 'elevator', rerollsRemaining: 1, topN: 376, pack: 'unhinged' } });
    const cat = page.locator('.cb-category-display');
    await expect(cat).toBeVisible();
    await page.locator('.countdown-overlay').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(900);
    const c = await cat.evaluate((el) => { const r = el.getBoundingClientRect(); return { cutW: el.scrollWidth - el.clientWidth, cutH: el.scrollHeight - el.clientHeight, on: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, text: el.textContent }; });
    expect(c.text.toUpperCase(), 'the whole name').toContain("STUCK IN AN ELEVATOR WITH");
    expect(c.cutW, 'name not cut sideways').toBeLessThanOrEqual(1);
    expect(c.cutH, 'name not cut at the bottom').toBeLessThanOrEqual(1);
    expect(c.on, 'name on screen').toBe(true);
    expect((await minText(page, '.cb-category-display')).min).toBeGreaterThanOrEqual(13);

    // ---- the FLOOD: 25 answers, 7 rivals racing
    for (const answer of ANSWERS) mock.pushToClient({ type: 'answer_result', payload: { accepted: true, answer } });
    for (let k = 0; k < 3; k++) {
      RIVALS.forEach((_, i) => mock.pushToClient({ type: 'player_progress', payload: { playerId: `p${i}`, answerCount: 3 + i * 4 + k * 7 } }));
      await page.waitForTimeout(150);
    }
    await expect(page.locator('.cb-answer-chip')).toHaveCount(ANSWERS.length);
    await page.waitForTimeout(1200);
    const g = await page.evaluate(() => {
      const side = document.querySelector('.cb-round-side').getBoundingClientRect();
      const rows = [...document.querySelectorAll('.rj-row:not(.is-out)')].map((r) => r.getBoundingClientRect());
      return {
        rows: rows.length,
        raceOut: rows.filter((r) => r.bottom > side.bottom + 1 || r.bottom > innerHeight).length,
        pageScroll: document.documentElement.scrollHeight - innerHeight,
        toast: !!document.querySelector('.cxt'),
      };
    });
    expect(g.rows, 'the race shows rows').toBeGreaterThanOrEqual(3);
    expect(g.raceOut, 'race rows out of their panel / off screen').toBe(0);
    expect(g.pageScroll, 'no page scroll').toBeLessThanOrEqual(1);
    expect(g.toast, 'no contract toast over the live round').toBe(false);
    const at = await minText(page, '.cb-my-answers, .rj-race');
    expect(at.min, `answers / race text (${at.at})`).toBeGreaterThanOrEqual(13);
    // dec16 (the round fills the PC window): 25 answers + a full race read at 15px+, not the 13px floor
    if (w >= 900) {
      const chip = await minText(page, '.cb-answers-list');
      expect(chip.min, `25 answers on a PC (${chip.at})`).toBeGreaterThanOrEqual(15);
      const race = await minText(page, '.rj-race .rj-name');
      expect(race.min, `race names on a PC (${race.at})`).toBeGreaterThanOrEqual(15);
    }

    // ---- the BREAK: the contract that finished mid-round plays now
    mock.pushToClient({ type: 'round_end', payload: { round: 1, totalRounds: 3, category: CAT, playerResults: [], sampleAnswers: [] } });
    await expect(page.locator('.cxt').first(), 'the held contract toast plays at the break').toBeVisible({ timeout: 5000 });
  });
}
