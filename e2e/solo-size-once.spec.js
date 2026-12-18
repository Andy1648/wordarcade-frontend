// solo-size-once.spec.js — the CHAIN / FUSE run-over card picks its PC size ONCE (dec16, follow-up to the Blitz card in
// results-size-once.spec.js). useFitCard grows the card to fill a laptop / desktop window; the progress parade's quest rows
// land up to ~1 s later, and the card used to re-fit (shrink) under the player's eyes when they did. Now the grow is decided
// on the first frame with room for the rows held when a quest this run could move exists. Sampled every animation frame
// from the card's first paint for 2.5 s: the card's zoom and width never change.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { pinDay } from './support/fixedDay.js';

const DAY = '2026-11-11';
const board = (picks, done = []) => JSON.stringify({
  v: 1, seed: 'e2e', day: DAY, week: '2026-11-09', picks, wpick: 'w-games25',
  prog: { 'q-games3': 1, 'w-games25': 7 }, seen: {}, done, paid: {}, pending: [], carry: [], rerolled: false, played: {}, hist: {},
});

const WORDS = fs.readFileSync('src/solo/words.accept.txt', 'utf8').split(/\s+/).filter((x) => /^[a-z]{4,9}$/.test(x));

async function runOver(page, { mode, vp, quests }) {
  await page.setViewportSize(vp);
  await pinDay(page, `${DAY}T15:00:00`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page, { quests: true });
  await page.addInitScript(({ q, mode }) => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    window.__TAW_NO_CONTRACTS = true;
    localStorage.setItem(`taw.${mode}.runs`, '5'); // past the first-run tutorial card (no parade there)
    // sample from the card's FIRST frame: a rAF loop armed before the run ends
    window.__sizes = [];
    const t0 = { at: 0 };
    const tick = (now) => {
      const card = document.querySelector('.solo-deathcard');
      if (card) {
        if (!t0.at) t0.at = now;
        window.__sizes.push({ t: Math.round(now - t0.at), zoom: card.style.zoom || '1', w: card.offsetWidth, h: card.offsetHeight, rows: card.querySelectorAll('.rp-row').length });
        if (now - t0.at > 2500) return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    if (sessionStorage.getItem('so.seeded')) return;
    sessionStorage.setItem('so.seeded', '1');
    localStorage.setItem('taw.quests', q);
  }, { q: quests, mode });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.goto(`/?${mode}=1&portal=1&season2=1&soloms=1500`);
  await page.locator('.solo-input').waitFor({ state: 'visible', timeout: 20000 });
  // a few real words (CHAIN: the clue's letter starts it; FUSE: it contains the clue's fragment) so the run moves a quest,
  // then none: the clock runs out and the run is over
  const input = page.locator('.solo-input');
  const used = new Set();
  for (let i = 0; i < 4; i++) {
    const raw = (await page.evaluate(() => (document.querySelector('.solo-center .solo-cl') || {}).textContent || '')).trim().toLowerCase();
    const clue = raw.slice(0, raw.length / 4); // LayeredWord prints the clue in four stacked layers
    const pick = WORDS.find((x) => !used.has(x) && (mode === 'chain' ? x.startsWith(clue.slice(0, 1)) : x.includes(clue)));
    if (!clue || !pick) break;
    used.add(pick);
    await input.fill(pick);
    await input.press('Enter');
    await page.waitForTimeout(250);
  }
  await page.locator('.solo-deathcard').waitFor({ timeout: 30000 });
  await expect.poll(() => page.evaluate(() => (window.__sizes.at(-1) || { t: 0 }).t), { timeout: 10_000 }).toBeGreaterThanOrEqual(2500);
  return page.evaluate(() => window.__sizes);
}

// the grown card (natural height x zoom) still fits the window once everything has landed
const fits = (s, vp) => s.at(-1).h * Number(s.at(-1).zoom) <= vp.height - 8;
const changes = (s) => s.filter((x, i) => i && (x.zoom !== s[0].zoom || Math.abs(x.w - s[0].w) > 1));

for (const mode of ['chain', 'fuse']) {
  const own = mode === 'chain' ? 'q-ch-links' : 'q-fu-solve';
  for (const vp of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    test(`${mode.toUpperCase()} @${vp.width}: a quest this run could move — the rows land, the card never resizes`, async ({ page }) => {
      test.setTimeout(90_000);
      const s = await runOver(page, { mode, vp, quests: board(['q-games3', own, 'q-wb-words']) });
      expect(s.length, 'frames sampled').toBeGreaterThan(10);
      expect(s.at(-1).rows, `the quest rows landed (the case that used to shrink): ${JSON.stringify(s.filter((x, i) => !i || x.h !== s[i - 1].h || x.rows !== s[i - 1].rows))}`).toBeGreaterThan(0);
      expect(s[0].rows, 'no row on the first frame').toBe(0);
      expect(fits(s, vp), `fits the window: ${JSON.stringify(s.at(-1))}`).toBe(true);
      expect(changes(s).slice(0, 4), `zoom / width after the first paint (first ${JSON.stringify(s[0])})`).toEqual([]);
    });
    test(`${mode.toUpperCase()} @${vp.width}: no quest this run could move — the grown card from the first frame, and it stays`, async ({ page }) => {
      test.setTimeout(90_000);
      const s = await runOver(page, { mode, vp, quests: board(['q-wb-words', 'q-sat-caps', 'q-bl-win'], ['w-games25']) });
      expect(s.length, 'frames sampled').toBeGreaterThan(10);
      expect(Number(s[0].zoom), 'grown on the first frame').toBeGreaterThan(1);
      expect(fits(s, vp), `fits the window: ${JSON.stringify(s.at(-1))}`).toBe(true);
      expect(changes(s).slice(0, 4), `zoom / width after the first paint (first ${JSON.stringify(s[0])})`).toEqual([]);
    });
  }
}
