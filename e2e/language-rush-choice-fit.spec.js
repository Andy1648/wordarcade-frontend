// e2e/language-rush-choice-fit.spec.js — a LANGUAGE RUSH quiz choice is never cut on a phone (dec25 live sweep: at 412 the
// Spanish quiz read ISCULPARS / ISPOSITIV / ESARROLLA — DISCULPARSE, DISPOSITIVO, DESARROLLAR cut at BOTH edges). The
// other fit specs missed it twice over: they only ran 360 / 390 (where the choices are Space Mono; 401-520 is Bungee, a
// much wider face), and noClip compares an element's BOX with its clipping ancestor, while a centred word that overflows
// its button keeps a box the button's size — only the printed letters (a Range) run past it.
// Each run is steered onto one long answer by seeding the learning memory (every other word MASTERED) and a teacher link;
// the distractors are drawn at the answer's length (suspects.distractorCandidates), so the four choices are all long.
// Per language: the longest answer at 10, 11 and 12 letters, and the longest of all. Every choice's printed letters sit
// inside its button with GAP px to spare on both sides, at >= 13px. Real fonts by default; RUSH_FONTS=fallback blocks them.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';

const LANGS = [
  { id: 'fr', name: 'french', dir: 'frenchRush' },
  { id: 'es', name: 'spanish', dir: 'spanishRush', extra: ['disculparse', 'dispositivo', 'desarrollar'] },
  { id: 'it', name: 'italian', dir: 'italianRush' },
  { id: 'la', name: 'latin', dir: 'latinRush' },
  { id: 'zh', name: 'chinese', dir: 'chineseRush' },
];
const SIZES = [
  [360, 640],
  [375, 667],
  [390, 844],
  [412, 915],
  [430, 932],
];
const GAP = 3; // px of paper between a choice's letters and its button's edge, each side
const FALLBACK = process.env.RUSH_FONTS === 'fallback';

const level = (r) => (r.tier <= 2 && (r.ap || 1) <= 1 ? 'easy' : r.tier <= 4 && (r.ap || 1) <= 2 ? 'standard' : 'hard');
const len = (r) => [...r.word].length;

for (const L of LANGS) {
  const WORDS = JSON.parse(readFileSync(new URL(`../src/data/${L.dir}/words.json`, import.meta.url), 'utf8'));
  const byLen = [...WORDS].sort((a, b) => len(b) - len(a));
  const picks = [10, 11, 12].map((n) => byLen.find((r) => len(r) === n)).filter(Boolean);
  picks.push(byLen[0]);
  for (const w of L.extra || []) picks.push(WORDS.find((r) => r.word === w));
  const rows = [...new Map(picks.filter(Boolean).map((r) => [r.word, r])).values()];
  for (const row of rows) {
    for (const [w, h] of SIZES) {
      test(`${L.id} ${row.word} (${len(row)}) at ${w}x${h}: every choice fits its button`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
        const page = await ctx.newPage();
        await installBackendMock(page);
        await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => (FALLBACK ? r.abort() : r.continue()));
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
        await expect(page.locator('.sr-field--gloss.in .sr-gloss')).toHaveText(row.gloss, { timeout: 20_000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1200); // the press sheet + the card landing
        const bad = await page.evaluate((gap) => {
          const out = [];
          for (const b of document.querySelectorAll('.sr-suspect-btn')) {
            const t = b.querySelector('.sr-suspect-word');
            const rg = document.createRange();
            rg.selectNodeContents(t);
            const ink = rg.getBoundingClientRect(); // the printed letters, not the span's box
            const box = b.getBoundingClientRect();
            const word = t.textContent.trim();
            const px = parseFloat(getComputedStyle(t).fontSize);
            if (px < 13) out.push(`${word} prints at ${px.toFixed(1)}px`);
            const l = ink.left - box.left;
            const r = box.right - ink.right;
            if (l < gap || r < gap) out.push(`${word} runs past its button: ${l.toFixed(1)}px left, ${r.toFixed(1)}px right (${px.toFixed(1)}px type)`);
          }
          return out;
        }, GAP);
        if (process.env.RUSH_SHOTS) await page.screenshot({ path: `${process.env.RUSH_SHOTS}/${L.id}-${row.word}-${w}x${h}.png` });
        expect(bad, `${L.id} ${row.word} ${w}x${h}`).toEqual([]);
        await ctx.close();
      });
    }
  }
}
