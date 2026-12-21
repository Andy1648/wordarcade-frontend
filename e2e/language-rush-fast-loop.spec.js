// e2e/language-rush-fast-loop.spec.js — THE ONE-SECOND LOOP (dec21, Andy's change 2). A solo language run deals 4
// choices; the verdict shows ON the tapped button; a right answer moves to the next word ~0.4 s later (no review card,
// no CONTINUE — NO TIMER too); only a miss stops on the review card (word + meaning + example, ~1.5 s timed). In REAL
// FONTS. The 75% student's seconds per word are logged (FAST_LOOP_TIMES) — the sheet's before/after.
// RUSH_SHOTS=<dir> saves a frame strip.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { noClip } from './support/noClip.js';

const LANGS = [
  { id: 'fr', name: 'french', dir: 'frenchRush' },
  { id: 'es', name: 'spanish', dir: 'spanishRush' },
  { id: 'it', name: 'italian', dir: 'italianRush' },
  { id: 'la', name: 'latin', dir: 'latinRush' },
  { id: 'zh', name: 'chinese', dir: 'chineseRush' },
];
const SHOTS = process.env.RUSH_SHOTS || '';

async function open(browser, L, [w, h], mode, pace, n = 10) {
  const phone = w < 900;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  await installBackendMock(page);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
  await page.goto(`/${L.name}-rush?tap=1&mode=${mode}&level=hard&n=${n}&pace=${pace}`);
  await page.locator('.fr-setup-foot .fr-go').click();
  if (mode === 'briefing') await page.locator('.sr-brief-actions .sr-btn').click();
  await page.evaluate(() => document.fonts.ready);
  const WORDS = JSON.parse(readFileSync(new URL(`../src/data/${L.dir}/words.json`, import.meta.url), 'utf8'));
  const byGloss = new Map(WORDS.map((r) => [r.gloss, r.word]));
  const shot = async (name) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${L.id}-${mode}-${pace}-${w}-${name}.png` });
  };
  // wait for a live board, return its gloss
  const board = async () => {
    const g = page.locator('.sr-field--gloss.in .sr-gloss');
    await expect(page.locator('.sr-suspect-btn:not(:disabled)').first()).toBeVisible({ timeout: 15_000 });
    await expect(g.first()).toBeVisible({ timeout: 15_000 });
    return (await g.first().textContent()).trim();
  };
  // tap the right (or a wrong) choice for the board's gloss; returns the time of the tap
  const tap = async (gloss, right) => {
    const ans = byGloss.get(gloss);
    return page.evaluate(
      ([a, ok]) => {
        const lab = (b) => (b.getAttribute('aria-label') || '').replace(/^\d+: /, '');
        const bs = [...document.querySelectorAll('.sr-suspect-btn:not(:disabled)')];
        const b = ok ? bs.find((x) => lab(x) === a) : bs.find((x) => lab(x) !== a);
        b.click();
        return performance.now();
      },
      [ans, right]
    );
  };
  // the next board: a gloss different from `prev` with choices live; returns the ms it took since `t0`
  const nextBoard = async (prev, t0) => {
    await page.waitForFunction(
      // a new board = the tapped verdict is gone and the choices are live (a word that comes back can share its gloss)
      () => !document.querySelector('.sr-suspect.picked') && !document.querySelector('.sr-reencode') && !!document.querySelector('.sr-field--gloss.in .sr-gloss') && !!document.querySelector('.sr-suspect-btn:not(:disabled)'),
      prev,
      { timeout: 15_000, polling: 'raf' }
    );
    return page.evaluate((t) => performance.now() - t, t0);
  };
  return { ctx, page, board, tap, nextBoard, shot };
}

// every language, TIMED QUIZ on a phone: 4 choices, the verdict on the button, the next word fast, the miss card
for (const L of LANGS) {
  test(`${L.id} QUIZ at 360x640: 4 choices, a right tap moves on in ~0.4 s, only a miss shows the card`, async ({ browser }) => {
    test.setTimeout(150_000);
    const t = await open(browser, L, [360, 640], 'lineup', 'timed');
    const { page } = t;
    await page.waitForTimeout(1200); // the press transition lifts
    let g = await t.board();
    await expect(page.locator('.sr-suspect-btn'), `${L.id}: 4 choices`).toHaveCount(4);
    await expect(page.locator('.sr-slot'), `${L.id}: no typing slots in tap mode`).toHaveCount(0);
    await noClip(page, `${L.id} board 360`, { soft: true });
    await t.shot('1-board');
    // a right tap: the verdict is on the tapped button, no review card, the next word within ~1 s (0.4 s + the slide)
    const t0 = await t.tap(g, true);
    await expect(page.locator('.sr-suspect.picked.ok')).toHaveCount(1);
    await t.shot('2-right');
    await expect(page.locator('.sr-reencode'), `${L.id}: no review card on a right answer`).toHaveCount(0);
    const ms = await t.nextBoard(g, t0);
    expect(ms, `${L.id}: a right answer moves on fast`).toBeLessThan(1100);
    g = await t.board();
    await t.shot('3-next');
    // a wrong tap: the verdict on the button, then the review card (word + meaning + example), then on
    const t1 = await t.tap(g, false);
    await expect(page.locator('.sr-suspect.picked.bad')).toHaveCount(1);
    const card = page.locator('.sr-reencode');
    await expect(card, `${L.id}: a miss shows the review card`).toBeVisible({ timeout: 2000 });
    await expect(card.locator('.sr-reencode-word')).toBeVisible();
    await expect(card.locator('.sr-reencode-def'), `${L.id}: the miss card has the meaning`).toBeVisible();
    await expect(card.locator('.sr-reencode-sentence'), `${L.id}: and the example`).toBeVisible();
    // the 1.5 s learning moment reads BIG on a phone: word ≥ 22, meaning ≥ 24, example ≥ 20 (real fonts)
    const px = (sel) => card.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(await px('.sr-reencode-word'), `${L.id}: miss word size`).toBeGreaterThanOrEqual(22);
    expect(await px('.sr-reencode-def'), `${L.id}: miss meaning size`).toBeGreaterThanOrEqual(24);
    expect(await px('.sr-reencode-sentence'), `${L.id}: miss example size`).toBeGreaterThanOrEqual(20);
    await page.waitForTimeout(300);
    await t.shot('4-miss');
    await noClip(page, `${L.id} miss card 360`, { soft: true });
    const ms2 = await t.nextBoard(g, t1);
    expect(ms2, `${L.id}: the miss card holds ~1.5 s`).toBeGreaterThan(1200);
    expect(ms2).toBeLessThan(3000);
    await t.ctx.close();
  });
}

// STUDY FIRST: 4 choices there too
test('es STUDY FIRST at 390x844: 4 choices and the same fast right answer', async ({ browser }) => {
  test.setTimeout(120_000);
  const t = await open(browser, LANGS[1], [390, 844], 'briefing', 'timed', 5);
  const { page } = t;
  await page.waitForTimeout(800);
  const g = await t.board();
  await expect(page.locator('.sr-suspect-btn')).toHaveCount(4);
  const t0 = await t.tap(g, true);
  await expect(page.locator('.sr-reencode')).toHaveCount(0);
  expect(await t.nextBoard(g, t0)).toBeLessThan(1100);
  await t.ctx.close();
});

// NO TIMER: a right answer has no CONTINUE; a miss keeps its card + CONTINUE
test('fr NO TIMER at 1366x768: no CONTINUE on a right answer; a miss waits on its card', async ({ browser }) => {
  test.setTimeout(120_000);
  const t = await open(browser, LANGS[0], [1366, 768], 'lineup', 'self');
  const { page } = t;
  await page.waitForTimeout(800);
  let g = await t.board();
  await expect(page.locator('.sr-suspect-btn')).toHaveCount(4);
  const t0 = await t.tap(g, true);
  await expect(page.locator('.sr-continue')).toHaveCount(0);
  expect(await t.nextBoard(g, t0)).toBeLessThan(1100);
  g = await t.board();
  await t.tap(g, false);
  await expect(page.locator('.sr-reencode .sr-continue')).toBeVisible({ timeout: 2000 });
  await page.waitForTimeout(2500);
  await expect(page.locator('.sr-reencode'), 'NO TIMER: the miss card waits').toBeVisible();
  await noClip(page, 'fr miss card 1366', { soft: true });
  await page.locator('.sr-reencode .sr-continue').click();
  await expect(page.locator('.sr-reencode')).toHaveCount(0);
  await t.ctx.close();
});

// THE 75% STUDENT (every 4th tap wrong, answering the moment the board is live): seconds per word, to the results
test('es QUIZ at 360x640: the 75% student, seconds per word', async ({ browser }) => {
  test.setTimeout(240_000);
  const t = await open(browser, LANGS[1], [360, 640], 'lineup', 'timed', 10);
  const { page } = t;
  await page.waitForTimeout(1200);
  const start = await page.evaluate(() => performance.now());
  let n = 0;
  for (; n < 80 && !(await page.locator('.sr-results').count()); n += 1) {
    const cont = page.locator('.sr-continue');
    if (await cont.isVisible().catch(() => false)) await cont.click();
    const shopSkip = page.getByTestId('fr-shop-skip');
    if (await shopSkip.isVisible().catch(() => false)) await shopSkip.click();
    const live = await page.locator('.sr-suspect-btn:not(:disabled)').first().isVisible().catch(() => false);
    if (!live || (await page.locator('.sr-results').count())) {
      n -= 1;
      await page.waitForTimeout(40);
      continue;
    }
    const g = (await page.locator('.sr-field--gloss.in .sr-gloss').first().textContent()).trim();
    await t.tap(g, (n + 1) % 4 !== 0);
    await page.waitForFunction(
      () => !!document.querySelector('.sr-results') || (!document.querySelector('.sr-suspect.picked') && !document.querySelector('.sr-reencode') && !!document.querySelector('.sr-suspect-btn:not(:disabled)')),
      null,
      { timeout: 15_000 }
    );
  }
  const secs = (await page.evaluate((s) => performance.now() - s, start)) / 1000;
  await expect(page.locator('.sr-results')).toBeVisible();
  console.log(`FAST_LOOP_TIMES answers=${n} total=${secs.toFixed(1)}s perAnswer=${(secs / n).toFixed(2)}s`);
  await t.shot('5-results');
  expect(secs / n, 'about a second per answer on average (a miss card every 4th word)').toBeLessThan(1.6);
  await t.ctx.close();
});
