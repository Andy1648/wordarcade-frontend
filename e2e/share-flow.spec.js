// e2e/share-flow.spec.js — the SHARE flow (dec12). Of the results screens only LONGSHOT's daily draws a share CARD (a 1080x1080
// PNG); LONGSHOT endless + WORD RACE share text + a link, SAT/language rushes COPY a teacher summary, and Word Bomb / Blitz /
// CHAIN / FUSE have no share button. At 1920x743 · 1366x625 · 390x844 it FAILS on:
//   * the CARD: a line drawn past the card's edge, a line under 36px at 1080 wide (unreadable once a feed shrinks it), a
//     distance that is not the one in the shared text, a card that is not 1080x1080;
//   * the SHARE SHEET path: the PNG not attached when the device can share files;
//   * the FALLBACK (no navigator.share): a copy that does not land on the clipboard, a COPIED for a copy that FAILED
//     (no Clipboard API, execCommand refused), the button running off the results card.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { dayNumberFor } from '../src/oddball/engine.js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOT_DIR || ''; // SHOT_DIR=… saves the card + each screen
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const DAY = '2026-12-11';
const DAYN = dayNumberFor(DAY);
const SIZES = [[1920, 743], [1366, 625], [390, 844]];

// a FINISHED day (6 deep answers, a 412-day streak): /longshot opens on the title with SEE TODAY'S RESULT
async function seedDay(page) {
  await page.clock.install({ time: new Date(`${DAY}T12:00:00`) });
  await page.clock.resume();
  await page.addInitScript(({ DAYN }) => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ key: `k${i}`, pct: 0.001 + i * 0.03, display: `ANSWER${i}`, typed: `answer${i}`, idx: 0, got: 900 + i, b: 0 }));
    localStorage.setItem('taw.oddball.run', JSON.stringify({ v: 1, mix: 1, day: DAYN, started: 6, rows, done: true, sent: true, tallies: null }));
    localStorage.setItem('taw.oddball.streak', JSON.stringify({ lastDayNumber: DAYN, streak: 412, bestStreak: 412, lastScore: 5000, bestScore: 5000, playedCount: 412 }));
    // every line the card draws: text, font size, left / right edge (measured with the font in force at draw time)
    window.__cardText = [];
    for (const fn of ['fillText', 'strokeText']) {
      const orig = CanvasRenderingContext2D.prototype[fn];
      CanvasRenderingContext2D.prototype[fn] = function (text, x, y, ...rest) {
        if (this.canvas.width === 1080) {
          const w = this.measureText(text).width;
          const left = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' ? x - w : x;
          window.__cardText.push({ text: String(text), px: parseFloat(/(\d+(?:\.\d+)?)px/.exec(this.font)[1]), left, right: left + w, y });
        }
        return orig.call(this, text, x, y, ...rest);
      };
    }
  }, { DAYN });
}

async function toResults(page) {
  await page.goto('/longshot');
  const root = page.getByTestId('oddball');
  await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
  await page.getByRole('button', { name: /SEE TODAY'S RESULT/ }).click();
  await expect(root).toHaveAttribute('data-phase', 'results');
}

for (const [w, h] of SIZES) {
  test(`${w}x${h}: LONGSHOT daily — the share sheet gets a readable 1080 card with the shared distance`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/umami.is/**', (r) => r.abort());
    await installBackendMock(page);
    await seedDay(page);
    // a phone that can share files: keep what was shared
    await page.addInitScript(() => {
      window.__shared = null;
      navigator.share = async (data) => {
        const f = data.files && data.files[0];
        window.__shared = { text: data.text, url: data.url || null, file: f ? { name: f.name, type: f.type, url: await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }) } : null };
      };
      navigator.canShare = (d) => !!(d && d.files);
    });
    await toResults(page);
    const share = page.getByRole('button', { name: 'SHARE', exact: true });
    const box = await share.boundingBox();
    expect(box.x >= 0 && box.x + box.width <= w && box.y + box.height <= h, 'SHARE on screen').toBe(true);
    await share.click();
    await expect.poll(() => page.evaluate(() => !!window.__shared), { timeout: 15000 }).toBe(true);
    const shared = await page.evaluate(() => window.__shared);
    expect(shared.file, 'the PNG rides along').not.toBeNull();
    expect(shared.file.type).toBe('image/png');
    expect(shared.file.name).toBe(`longshot-${DAYN}.png`);
    // the card itself: 1080x1080
    const dims = await page.evaluate((src) => new Promise((r) => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = src; }), shared.file.url);
    expect(dims).toEqual([1080, 1080]);
    if (SHOTS) {
      writeFileSync(`${SHOTS}/card-${w}x${h}.png`, Buffer.from(shared.file.url.split(',')[1], 'base64'));
      await page.screenshot({ path: `${SHOTS}/longshot-results-${w}x${h}.png` });
    }
    const lines = await page.evaluate(() => window.__cardText);
    for (const l of lines) {
      expect(l.left, `"${l.text}" starts on the card`).toBeGreaterThanOrEqual(0);
      expect(l.right, `"${l.text}" ends on the card`).toBeLessThanOrEqual(1080);
      expect(l.px, `"${l.text}" readable at 1080`).toBeGreaterThanOrEqual(36);
    }
    // the numbers: the card's distance IS the shared text's; the streak + day are on it
    const textM = /([\d,]+) m/.exec(shared.text)[1];
    expect(lines.map((l) => l.text), 'the card says the shared distance').toContain(`${textM} m`);
    expect(lines.some((l) => l.text === `#${DAYN}`), 'the day').toBe(true);
    expect(lines.some((l) => /^412-day streak · /.test(l.text)), 'the streak + link').toBe(true);
    expect(shared.text).toContain(`#${DAYN}`);
    expect(shared.text).toContain('412-DAY STREAK');
  });

  test(`${w}x${h}: no share sheet — SHARE copies the text, and a refused copy says COPY FAILED`, async ({ page, context }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/umami.is/**', (r) => r.abort());
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await installBackendMock(page);
    await seedDay(page);
    await page.addInitScript(() => { delete Navigator.prototype.share; navigator.share = undefined; });
    await toResults(page);
    const share = page.getByRole('button', { name: 'SHARE', exact: true });
    await share.click();
    await expect(page.getByRole('button', { name: 'COPIED' })).toBeVisible();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain(`LONGSHOT #${DAYN}`);
    expect(clip).toMatch(/\/longshot\?s=share/);
    // now NO clipboard at all and the old copy refused: never a fake COPIED
    await page.waitForTimeout(1800);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      document.execCommand = () => false;
    });
    await page.getByRole('button', { name: 'SHARE', exact: true }).click();
    await expect(page.getByRole('button', { name: 'COPY FAILED' })).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/longshot-copyfailed-${w}x${h}.png` });
    // no Clipboard API but execCommand works (an http page): the old copy carries it
    await page.waitForTimeout(1800);
    await page.evaluate(() => { document.execCommand = (c) => c === 'copy'; });
    await page.getByRole('button', { name: 'SHARE', exact: true }).click();
    await expect(page.getByRole('button', { name: 'COPIED' })).toBeVisible();
  });
}

// FRENCH RUSH's COPY MY RESULTS (a teacher summary): play a 5-word STUDY FIRST run, then copy with the clipboard refused
const FR = JSON.parse(readFileSync(new URL('../src/data/frenchRush/words.json', import.meta.url), 'utf8'));
for (const [w, h] of SIZES) {
  test(`${w}x${h}: FRENCH RUSH — a refused copy shows the summary to copy by hand, never a fake COPIED`, async ({ browser }) => {
    test.setTimeout(120_000);
    const touch = w < 500;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    await page.route('**/umami.is/**', (r) => r.abort());
    await installBackendMock(page);
    await page.goto(`/french-rush${touch ? '?tap=1' : ''}`);
    await page.locator('.fr-cover-actions .fr-go').click();
    await page.locator('.sr-modecard').first().click();
    await page.locator('.sr-setup-row.duo [role="radio"]').nth(1).click(); // no timer
    await page.locator('.sr-setup-opt', { hasText: /^5$/ }).click();
    await page.locator('.fr-setup-foot .fr-go').click();
    await page.locator('.sr-brief-actions .sr-btn').click();
    for (let i = 0; i < 12; i++) {
      const over = page.locator('.sr-respage');
      const gloss = page.locator('.sr-field--gloss.in .sr-gloss');
      await expect(over.or(gloss)).toBeVisible({ timeout: 15_000 });
      if (await over.isVisible()) break;
      const text = (await gloss.innerText()).trim();
      const row = FR.find((r) => r.gloss === text);
      await page.evaluate((word) => {
        const b = [...document.querySelectorAll('.sr-suspect-btn')].find((x) => (x.getAttribute('aria-label') || '').replace(/^\d+: /, '') === word);
        if (b) b.click();
      }, row && row.word);
      // THE ONE-SECOND LOOP (dec21): a right answer moves straight on (no card)
      await expect(page.locator('.sr-suspect.picked')).toHaveCount(0, { timeout: 5000 });
    }
    await expect(page.locator('.sr-respage')).toBeVisible();
    // no Clipboard API, the old copy refused
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      document.execCommand = () => false;
    });
    const copy = page.getByRole('button', { name: /Copier mes résultats|Copy my results/ });
    await copy.scrollIntoViewIfNeeded();
    await copy.click();
    const box = page.getByTestId('sr-copybox');
    await expect(box, 'the summary, to copy by hand').toBeVisible();
    await expect(copy, 'never a fake COPIED').toHaveText(/Copier mes résultats|Copy my results/);
    expect(await box.inputValue()).toMatch(/Rush — \d+\/5/);
    // the box is selected (Ctrl+C copies it), fits the page, and reads at 13px+
    const g = await box.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { sel: el.selectionEnd - el.selectionStart, len: el.value.length, left: r.left, right: r.right, px: parseFloat(getComputedStyle(el).fontSize) };
    });
    expect(g.sel).toBe(g.len);
    expect(g.left).toBeGreaterThanOrEqual(0);
    expect(g.right).toBeLessThanOrEqual(w);
    expect(g.px).toBeGreaterThanOrEqual(13);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/french-copybox-${w}x${h}.png` });
    await ctx.close();
  });
}
