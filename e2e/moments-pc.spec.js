// e2e/moments-pc.spec.js — the post-game moments at PC sizes (dec12). At 1920x743 · 1366x625 · 1280x650 it FAILS on:
//   * the in-game CONTRACT DONE / STREAK KEPT toast drawing a line under 12px (its 0.75 scale made "CONTRACT DONE · +30" 9.75px);
//   * the results card's CONTRACT row cutting its label off ("CONTRACT STREAK 1 KEPT" next to a KEPT chip read "CONTRACT STRE");
//   * the DAILY WHEEL or the REBIRTH screen not filling the screen, any text in them under 12px, or anything looping at rest.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';
import { boot as wheelBoot, openWheel } from './support/wheelBoot.js';
import { pinDay } from './support/fixedDay.js';

const SIZES = [[1920, 743], [1366, 625], [1280, 650]];
const ME = 'e2e-player';

// the smallest DRAWN text in a root (font size × the element's own scale), skipping screen-reader-only copies
const minText = (page, sel) => page.evaluate((sel) => {
  let min = Infinity;
  for (const root of document.querySelectorAll(sel)) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const el = t.parentElement;
      if (!t.textContent.trim() || !el || !el.offsetHeight || /-sr\b/.test(el.className)) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const px = parseFloat(getComputedStyle(el).fontSize) * (el.getBoundingClientRect().height / el.offsetHeight);
      if (px < min) min = px;
    }
  }
  return min;
}, sel);
const looping = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity && a.playState === 'running').length);

for (const [w, h] of SIZES) {
  test.describe(`${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });

    test('contract: the toast reads at 12px+, the results row says it whole', async ({ page }) => {
      test.setTimeout(90_000);
      await page.route('**/umami.is/**', (r) => r.abort());
      await pinDay(page, '2026-11-11T15:00:00');
      const mock = await installBackendMock(page, { quests: true });
      await page.addInitScript(() => {
        if (sessionStorage.getItem('mp.seeded')) return;
        sessionStorage.setItem('mp.seeded', '1');
        const d = new Date();
        const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
        localStorage.setItem('taw.reveal', 'all');
        localStorage.setItem('taw.contracts', JSON.stringify({ v: 1, day, picks: ['any-words', 'wb-long7', 'wb-win'], prog: {}, seen: {}, done: [], rerolled: false, sweep: false, kept: false }));
      });
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
      const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }];
      mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
      await page.waitForTimeout(100);
      mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
      await page.waitForTimeout(150);
      const W = ['CONSTRUCTS', 'STRAND', 'STRING', 'STRONG'];
      for (let k = 0; k < W.length; k++) {
        const id = k % 2 ? 'p2' : ME;
        mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: id, players, combo: 'str', timerSeconds: 22, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: [], usedAnswers: [] } });
        await page.waitForTimeout(40);
        mock.pushToClient({ type: 'word_result', payload: { accepted: true, word: W[k], playerId: id } });
        if (k === 0) {
          // STREAK KEPT, or a plain CONTRACT DONE when the streak was already kept (the size bar is the same)
          await expect(page.locator('.cxt').first()).toBeVisible({ timeout: 8000 });
          await page.waitForTimeout(500);
          expect(await minText(page, '.cxt'), 'the toast\'s smallest line').toBeGreaterThanOrEqual(12);
        }
        await page.waitForTimeout(80);
      }
      mock.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
      const row = page.locator('.rp-row--contract, .rp-row[data-kind="contract"]').first();
      await expect(row).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('results-parade')).toHaveAttribute('data-phase', 'done', { timeout: 10_000 });
      const k = row.locator('.rp-k');
      await expect(k).toHaveText(/^(STREAK\s+DAY \d+|CONTRACT\s+DONE)$/);
      const cut = await k.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(cut, 'the contract label is not cut').toBeLessThanOrEqual(1);
    });

    test('daily wheel: fills, nothing tiny, nothing loops once it lands', async ({ page }) => {
      test.setTimeout(60_000);
      await page.route('**/umami.is/**', (r) => r.abort());
      await wheelBoot(page, { gems: 200, slot: 2 });
      await openWheel(page);
      const box = await page.getByTestId('daily-wheel').boundingBox();
      expect(box.height / h, 'wheel height share').toBeGreaterThanOrEqual(0.8);
      expect(box.width / w, 'wheel width share').toBeGreaterThanOrEqual(0.5);
      await page.getByTestId('wheel-spin').click();
      await expect(page.getByTestId('wheel-result')).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(1500);
      expect(await minText(page, '[data-testid="daily-wheel"]')).toBeGreaterThanOrEqual(12);
      expect(await looping(page)).toBe(0);
    });

    test('rebirth: the screen fills, the hold → rebirth plays once and settles', async ({ page }) => {
      test.setTimeout(60_000);
      await page.route('**/umami.is/**', (r) => r.abort());
      await installBackendMock(page);
      const SECRET = 'e'.repeat(48);
      const row = { id: 'me-rbpc', username: 'Holder', level: 1, rebirths: 0, lifetime_words: 0, lifetime_letters: 0, wins_per_word: 0, econ: 12 };
      await mockBoard(page, [], { caps: true, shared: { rows: [row], secrets: new Map([[SECRET, row.id]]), saves: new Map() }, econ: true, boardEcon: true, rebirth: { delayMs: 0 }, season2: true });
      await page.addInitScript(({ SECRET, id }) => {
        if (sessionStorage.getItem('mp.seeded')) return;
        sessionStorage.setItem('mp.seeded', '1');
        window.__TAW_NO_ACHIEVEMENT_GRANT = true;
        for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1');
        localStorage.setItem('taw.econ', '12');
        localStorage.setItem('taw.lb.profile', JSON.stringify({ id, username: 'Holder' }));
        localStorage.setItem('taw.lb.secret', SECRET);
        localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 60, f: 0, rc: 0, v: 10 }));
        localStorage.setItem('taw.s2.rebirths', '0');
      }, { SECRET, id: row.id });
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
      await navControl(page, 'rebirth').click();
      const rb = page.locator('.rb2');
      await rb.waitFor();
      const fill = await page.evaluate(() => {
        let r = 0, b = 0;
        for (const el of document.querySelectorAll('.rb2 *')) { const q = el.getBoundingClientRect(); if (q.width && q.height) { r = Math.max(r, q.right); b = Math.max(b, q.bottom); } }
        return { r: r / innerWidth, b: b / innerHeight };
      });
      expect(fill.r, 'content reaches across').toBeGreaterThanOrEqual(0.85);
      expect(fill.b, 'content reaches down').toBeGreaterThanOrEqual(0.8);
      expect(await minText(page, '.rb2')).toBeGreaterThanOrEqual(11);
      const hb = await page.locator('.rb2-hold .kb').boundingBox();
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(1300);
      await page.mouse.up();
      await expect(page.getByTestId('rb2-now')).toHaveText(/R1/, { timeout: 8000 });
      await page.waitForTimeout(2500);
      expect(await looping(page)).toBe(0);
    });
  });
}
