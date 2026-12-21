// e2e/language-rush-no-lives.spec.js — THE LANGUAGE RUN (dec20, Andy picked "a wrong answer never ends the run"). A
// decent student (every 4th answer wrong) plays a TIMED QUIZ in every language, and a STUDY FIRST run, on a phone in
// REAL FONTS. Before: three lives, so that student hit SIN VIDAS after 12 presentations with half the set never reached.
// Now: no lives cell, every word is reached, the run COMPLETES, and the results page says one consistent thing — the
// "to review" count IS the review button's count, no lives stamp, no English, one next goal — and nothing is cut.
// RUSH_SHOTS=<dir> saves a frame strip of the run (start, a miss, the word coming back, the results).
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { noClip } from './support/noClip.js';

const LANGS = [
  { id: 'fr', name: 'french', dir: 'frenchRush', out: 'PLUS DE VIES' },
  { id: 'es', name: 'spanish', dir: 'spanishRush', out: 'SIN VIDAS' },
  { id: 'it', name: 'italian', dir: 'italianRush', out: 'NIENTE VITE' },
  { id: 'la', name: 'latin', dir: 'latinRush', out: 'NŪLLAE VĪTAE' },
  { id: 'zh', name: 'chinese', dir: 'chineseRush', out: '没命了' },
];
const RUNS = [
  ...LANGS.map((L) => ({ L, mode: 'lineup', pace: 'timed', size: [360, 640] })),
  { L: LANGS[1], mode: 'briefing', pace: 'timed', size: [390, 844] },
  { L: LANGS[1], mode: 'lineup', pace: 'self', size: [1366, 768] },
];
const N = 10;
const SHOTS = process.env.RUSH_SHOTS || '';

for (const { L, mode, pace, size } of RUNS) {
  const [w, h] = size;
  test(`${L.id} ${mode} ${pace} at ${w}x${h}: a wrong answer never ends the run`, async ({ browser }) => {
    test.setTimeout(240_000);
    const WORDS = JSON.parse(readFileSync(new URL(`../src/data/${L.dir}/words.json`, import.meta.url), 'utf8'));
    const byGloss = new Map(WORDS.map((r) => [r.gloss, r.word]));
    const phone = w < 900;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
    const page = await ctx.newPage();
    await installBackendMock(page);
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
    await page.goto(`/${L.name}-rush?tap=1&mode=${mode}&level=hard&n=${N}&pace=${pace}`);
    await page.locator('.fr-setup-foot .fr-go').click();
    if (mode === 'briefing') {
      const go = page.locator('.sr-brief-actions .sr-btn');
      await go.waitFor({ timeout: 20_000 });
      await page.waitForTimeout(900);
      await go.click();
    }
    await page.evaluate(() => document.fonts.ready);
    const tag = `${L.id}-${mode}-${pace}-${w}`;
    const shot = async (name) => {
      if (!SHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/${tag}-${name}.png` });
    };

    let answers = 0;
    let missedWord = null;
    let shotBack = false;
    let livesSeen = false;
    const boardText = new Set(); // every play-screen label seen (the buttons, the overprint on a word that came back)
    const seen = new Set();
    for (let i = 0; i < 400; i += 1) {
      if (await page.locator('.sr-results').count()) break;
      if (await page.locator('.sr-hcell-lives').count()) livesSeen = true;
      for (const t of await page.locator('.sr-actions .sr-act, .sr-escaped, .sr-case-return, .sr-continue').allInnerTexts()) boardText.add(t.trim());
      // the shop (every 5 answers) is skipped: this spec is about the run, not the coins (in NO TIMER it holds the
      // run — and hides the card's CONTINUE — until a buy or a skip)
      const skipShop = page.getByTestId('fr-shop-skip');
      if (await skipShop.isVisible().catch(() => false)) {
        await skipShop.click().catch(() => {});
        await page.waitForTimeout(150);
        continue;
      }
      const cont = page.locator('.sr-continue');
      if (await cont.isVisible().catch(() => false)) {
        await cont.click().catch(() => {});
        await page.waitForTimeout(150);
        continue;
      }
      const glossEl = page.locator('.sr-field--gloss.in .sr-gloss');
      const open = page.locator('.sr-suspect-btn:not(:disabled)');
      if (!(await glossEl.count()) || !(await open.count())) {
        await page.waitForTimeout(150);
        continue;
      }
      const gloss = (await glossEl.first().textContent()).trim();
      const answer = byGloss.get(gloss);
      if (!answer) {
        await page.waitForTimeout(150);
        continue;
      }
      seen.add(answer);
      if (answer === missedWord && !shotBack) {
        shotBack = true;
        await shot('3-back');
      }
      if (answers === 0 && SHOTS) {
        await page.waitForTimeout(1200); // past the press sheet: the first word on the board
        await shot('1-start');
      }
      answers += 1;
      const wrong = answers % 4 === 0;
      const ok = await page.evaluate(
        ([word, wrongPick]) => {
          const label = (b) => (b.getAttribute('aria-label') || '').replace(/^\d+: /, '');
          const bs = [...document.querySelectorAll('.sr-suspect-btn:not(:disabled)')];
          const b = wrongPick ? bs.find((x) => label(x) !== word) : bs.find((x) => label(x) === word);
          if (!b) return false;
          b.click();
          return true;
        },
        [answer, wrong]
      );
      if (!ok) {
        answers -= 1;
        await page.waitForTimeout(150);
        continue;
      }
      if (wrong && !missedWord) {
        missedWord = answer;
        await page.waitForTimeout(500);
        await shot('2-miss');
      }
      await page.waitForTimeout(250);
    }
    await expect(page.locator('.sr-results')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1800); // the count-up + the panels landing
    await shot('4-results');

    const where = `${L.id} ${mode} ${pace} ${w}x${h}`;
    expect(livesSeen, `${where}: no lives cell on the play strip`).toBe(false);
    expect(seen.size, `${where}: every word of the set was reached`).toBe(N);
    expect(missedWord, `${where}: the student missed at least once`).not.toBeNull();
    for (const t of boardText) {
      expect(t, `${where}: the board speaks the language`).not.toMatch(/\b(Hint|Show answer|Continue|ESCAPED|REWARD|second look)\b/i);
    }
    // the count and its label sit side by side, never on top of each other
    const [v, sideBox] = await Promise.all([page.locator('.sr-capt-value').boundingBox(), page.locator('.sr-capt-side').boundingBox()]);
    const card = await page.locator('.sr-hero').boundingBox();
    expect(v.x + v.width, `${where}: the count ends before its label`).toBeLessThanOrEqual(sideBox.x + 1);
    expect(v.x, `${where}: the count is inside its card`).toBeGreaterThanOrEqual(card.x);
    const label = await page.locator('.sr-capt-label').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return b.right; });
    expect(label, `${where}: the label ends inside its card`).toBeLessThanOrEqual(card.x + card.width);
    if (L.id === 'zh') {
      // one heavy CJK face for every button (Dela Gothic One carries only some hanzi: a label mixed weights)
      const fam = await page.locator('.sr-results-actions .sr-btn').first().evaluate((e) => getComputedStyle(e).fontFamily);
      expect(fam, `${where}: a CJK face first`).toMatch(/^.(Microsoft YaHei|PingFang|Noto Sans CJK)/);
    }
    const text = await page.locator('.sr-results').innerText();
    expect(text, `${where}: no lives stamp`).not.toContain(L.out);
    for (const en of ['never reached', 'got away', 'words you keep missing', 'in English', 'missed ']) {
      expect(text.toLowerCase(), `${where}: no English "${en}"`).not.toContain(en.toLowerCase());
    }
    // the side count and the review button count the same words
    const side = await page.locator('.sr-capt-away').innerText();
    const n = Number((side.match(/\d+/) || ['-1'])[0]);
    expect(n, `${where}: the student had words to review`).toBeGreaterThan(0);
    const replay = page.locator('.sr-results-actions .sr-btn').first();
    await expect(replay, `${where}: the review button counts the same words as the line above`).toContainText(String(n));
    await expect(page.locator('[data-testid="sr-goal"]'), `${where}: one next goal`).toHaveCount(1);
    await expect(page.locator('.sr-capt-value')).toHaveText(/\d+/);
    await noClip(page, `${where} results`, { soft: true });
    await ctx.close();
  });
}
