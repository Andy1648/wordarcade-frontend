// e2e/language-rush-miss-fit.spec.js — THE ONE-SECOND LOOP miss card (word / meaning / example, big) must fit with CONTINUE on
// screen for the 5 longest cards of every language rush — dec24: at 1920x743 the Italian "la raccolta" card pushed CONTINUE
// off the card (the type scaled with width only; now it is capped by the height too).
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
const RUSHES = [['fr','french-rush','frenchRush','wa_frenchrush_lexicon'],['es','spanish-rush','spanishRush','wa_spanishrush_lexicon'],['it','italian-rush','italianRush','wa_italianrush_lexicon'],['la','latin-rush','latinRush','wa_latinrush_lexicon'],['zh','chinese-rush','chineseRush','wa_chineserush_lexicon']];
const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
// the fit sweep (dec24) ran 5 languages x 1920x743 / 1366x768 / 390x844 / 360x640 x fallback + real fonts; CI keeps the two
// edges (the short wide laptop, the phone) in real fonts
for (const [w, h] of [[1920, 743], [390, 844]]) for (const real of [true]) for (const [id, slug, dir, key] of RUSHES)
test(`${id} ${w}x${h} ${real ? 'real' : 'fallback'} fonts: every miss card of the 5 longest fits`, async ({ page }) => {
  test.setTimeout(120_000);
  const W = JSON.parse(readFileSync(new URL(`../src/data/${dir}/words.json`, import.meta.url), 'utf8'));
  const deck = W.filter((r) => !r.guessable && Number(r.tier) <= 4 && Number(r.ap || 1) <= 2).sort((a, b) => (b.gloss.length * 2 + b.word.length + (b.context || '').length) - (a.gloss.length * 2 + a.word.length + (a.context || '').length)).slice(0, 5).map((r) => r.word);
  const keep = new Set(deck);
  const lex = JSON.stringify({ v: 1, session: 1000, mode: 'briefing', lastBriefed: [W.map((r) => r.word).filter((x) => !keep.has(x))], records: {} });
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  if (real) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
  await page.addInitScript(([k, v]) => { if (sessionStorage.getItem('s')) return; localStorage.setItem(k, v); sessionStorage.setItem('s', '1'); window.__TAW_NO_CONTRACTS = true; }, [key, lex]);
  await page.goto(`/${slug}?tap=1&mode=briefing&n=5&pace=self`);
  await page.locator('.fr-setup-foot .fr-go').click();
  await page.locator('.sr-brief-actions .sr-btn').click();
  await page.evaluate(() => document.fonts.ready);
  const byGloss = new Map(W.map((r) => [r.gloss, r.word]));
  let cards = 0;
  for (let i = 0; i < 20 && cards < 8; i++) {
    const over = page.locator('.sr-respage');
    const gloss = page.locator('.sr-field--gloss.in .sr-gloss');
    await expect(over.or(gloss)).toBeVisible({ timeout: 15000 });
    if (await over.isVisible()) break;
    const ans = byGloss.get((await gloss.innerText()).trim());
    await page.evaluate((a) => { const lab = (b) => (b.getAttribute('aria-label') || '').replace(/^\d+: /, ''); const b = [...document.querySelectorAll('.sr-suspect-btn:not(:disabled)')].find((x) => lab(x) !== a); if (b) b.click(); }, ans);
    await page.locator('.sr-reencode').waitFor();
    await page.waitForTimeout(500);
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 4000 }).catch(() => {});
    const word = (await page.locator('.sr-reencode-text').innerText()).trim();
    if (OUT && cards === 0) await page.screenshot({ path: `${OUT}/${id}-${w}x${h}.png` });
    expect.soft(await page.evaluate(fitProblems, { rootSel: 'body', skip: ['.sr-hud-sound', '.sr-mult'] }), `${id} ${w}x${h} miss "${word}"`).toEqual([]);
    const cb = await page.locator('.sr-continue').boundingBox();
    expect.soft(cb && cb.y + cb.height <= h, `${id} ${w}x${h} "${word}": CONTINUE on screen`).toBe(true);
    cards += 1;
    const skip = page.getByTestId('fr-shop-skip');
    if (await skip.isVisible().catch(() => false)) await skip.click();
    await page.locator('.sr-continue').click();
  }
  expect(cards).toBeGreaterThanOrEqual(3);
});
