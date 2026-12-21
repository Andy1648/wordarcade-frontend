// e2e/language-rush-longest.spec.js — the LANGUAGE RUSHES never cut their LONGEST MEANINGS on a phone (dec20: "to look
// alike, to resemble" was cut off mid TEAM RACE at 360x640; CONSECUENCIA's long choices stacked one to a row and left the
// meaning one cut line). Each run is steered onto one word by seeding the learning memory (every other word MASTERED, so
// the case file opens on the fresh one) and a teacher link (its level + theme, NO TIMER, tap). In REAL FONTS (the gate's
// mock blocks Google Fonts; widths depend on them), the play screen with the meaning, the play screen after a HINT and
// the answer card are held to the noClip rule, and the meaning keeps at least two lines of room.
// Words: each language's two longest meanings, its longest answer (a WIDE 14-letter choice), and the two 12-letter
// Spanish sets that broke. 360x600 stands in for 360x640 with TEAM RACE's lanes strip over the page.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { noClip } from './support/noClip.js';

const LANGS = [
  { id: 'fr', name: 'french', dir: 'frenchRush' },
  { id: 'es', name: 'spanish', dir: 'spanishRush', extra: ['consecuencia', 'involucrarse', 'calentamiento'] },
  { id: 'it', name: 'italian', dir: 'italianRush' },
  { id: 'la', name: 'latin', dir: 'latinRush' },
  { id: 'zh', name: 'chinese', dir: 'chineseRush' },
];
const SIZES = [
  [360, 640],
  [390, 844],
];
const STRIP = [360, 600];

// the level a teacher link needs for the word to be dealt (runSpec.js FR_DIFFICULTIES)
const level = (r) => (r.tier <= 2 && (r.ap || 1) <= 1 ? 'easy' : r.tier <= 4 && (r.ap || 1) <= 2 ? 'standard' : 'hard');

for (const L of LANGS) {
  const WORDS = JSON.parse(readFileSync(new URL(`../src/data/${L.dir}/words.json`, import.meta.url), 'utf8'));
  const byGloss = [...WORDS].sort((a, b) => b.gloss.length - a.gloss.length).slice(0, 2);
  const byWord = [...WORDS].sort((a, b) => [...b.word].length - [...a.word].length).slice(0, 1);
  const extra = (L.extra || []).map((w) => WORDS.find((r) => r.word === w));
  const rows = [...new Map([...byGloss, ...byWord, ...extra].map((r) => [r.word, r])).values()];
  for (const row of rows) {
    const sizes = extra.includes(row) ? [...SIZES, STRIP] : SIZES;
    for (const [w, h] of sizes) {
      test(`${L.id} "${row.gloss}" at ${w}x${h}: the meaning is never cut`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
        const page = await ctx.newPage();
        await installBackendMock(page);
        await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
        const records = {};
        for (const r of WORDS) {
          if (r.word !== row.word) records[r.word] = { w: r.word, box: 3, seen: 3, cleared: 3, missed: 0, lastSeen: 1000, bestStage: 0, antes: [5, 5, 5] };
        }
        await page.addInitScript(
          ([key, lex]) => {
            if (!sessionStorage.getItem('lex-seeded')) {
              localStorage.setItem(key, lex);
              sessionStorage.setItem('lex-seeded', '1');
            }
          },
          [`wa_${L.name}rush_lexicon`, JSON.stringify({ v: 1, session: 1000, mode: 'lineup', lastBriefed: [], records })]
        );
        await page.goto(`/${L.name}-rush?tap=1&mode=lineup&level=${level(row)}&n=10&theme=${row.category}&pace=self`);
        await page.locator('.fr-setup-foot .fr-go').click();
        const gloss = page.locator('.sr-field--gloss.in .sr-gloss');
        await expect(gloss).toHaveText(row.gloss, { timeout: 20_000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1500); // the press sheet + the card landing
        const where = `${L.id} ${row.word} ${w}x${h}`;
        await noClip(page, `${where} meaning`, { soft: true });
        // the meaning has room for two of its lines, not a sliver under the choices
        const room = await page.evaluate(() => {
          const f = document.querySelector('.sr-fields');
          const g = document.querySelector('.sr-field--gloss.in .sr-gloss');
          return f.clientHeight / parseFloat(getComputedStyle(g).lineHeight);
        });
        expect.soft(room, `${where}: the meaning's room in lines`).toBeGreaterThanOrEqual(2);

        await page.locator('.sr-actions .sr-act').first().click(); // HINT: the example joins the meaning
        await page.waitForTimeout(900);
        await noClip(page, `${where} after a hint`, { soft: true });

        await page.evaluate((word) => {
          // THE ONE-SECOND LOOP (dec21): only a MISS stops on the card (meaning + example) — tap a wrong choice
          const b = [...document.querySelectorAll('.sr-suspect-btn:not(:disabled)')].find((x) => (x.getAttribute('aria-label') || '').replace(/^\d+: /, '') !== word);
          b.click();
        }, row.word);
        await expect(page.locator('.sr-reencode')).toBeVisible();
        await page.waitForTimeout(900);
        await noClip(page, `${where} miss card`, { soft: true });
        await ctx.close();
      });
    }
  }
}
