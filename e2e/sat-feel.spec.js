// e2e/sat-feel.spec.js — THE CASE BEAT (dec10, Andy: "no need for heat, and have like a 3,2,1 or like some transition
// in between or it loses its feel"). SAT RUSH counts 3 · 2 · 1 before word 1 with nothing running under it, any key or
// tap skips it, and each solved poster leaves before the next is dealt in. The LANGUAGE rushes (a classroom tool) keep
// their own pace: no count-in there. Clocks are measured against the page's own events, never a fixed sleep alone.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { revealMode, satSetupGo } from './support/menu.js';

const J = JSON.parse(readFileSync(new URL('../src/data/satRush/words.json', import.meta.url), 'utf8'));
const norm = (s) => s.replace(/[“”]/g, '').replace(/_+|–+/g, '|').replace(/\s+/g, ' ').trim();
const ANSWER = new Map((Array.isArray(J) ? J : J.words).map((r) => [norm(r.context), r.word]));

const count = (page) => page.locator('.sr-count[data-state="on"]');
const answer = async (page) =>
  ANSWER.get(
    norm(
      await page.locator('.sr-sentence').evaluate((el) => {
        const c = el.cloneNode(true);
        c.querySelector('.sr-blank').textContent = '___';
        return c.textContent;
      }),
    ),
  );
async function toSetup(page, mode, query = '') {
  await installBackendMock(page);
  await page.goto(`/?satRush=1&portal=1${query}`);
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: mode }).click();
}

test('LINEUP: 3, 2, 1, then word 1 — and no word, and so no clock, exists until the count ends', async ({ page }) => {
  await toSetup(page, /LINEUP/);
  // log every number the sheet prints, and whether a poster was ever up beside it
  await page.evaluate(() => {
    window.__seen = [];
    window.__early = false;
    new MutationObserver(() => {
      const el = document.querySelector('.sr-count[data-state="on"] .sr-count-digit');
      if (!el) return;
      if (document.querySelector('.sr-card')) window.__early = true;
      if (window.__seen.at(-1) !== el.textContent) window.__seen.push(el.textContent);
    }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await satSetupGo(page);
  await expect(page.locator('.sr-card')).toBeVisible();
  expect(await page.evaluate(() => window.__seen)).toEqual(['3', '2', '1']);
  expect(await page.evaluate(() => window.__early)).toBe(false);
  await expect(page.locator('.sr-mult')).toHaveText('5×'); // the full ante is still on offer
  // the sheet is gone (not just transparent) and it never covers the poster again
  await expect(page.locator('.sr-count')).toHaveAttribute('data-state', 'idle');
  // HEAT is gone: score, streak, case, lives
  await expect(page.locator('.sr-hcell')).toHaveCount(4);
  await expect(page.locator('.sr-hud')).not.toContainText(/heat/i);
});

test('BRIEFING: the count runs after the study screen, and a key skips it', async ({ page }) => {
  await toSetup(page, /BRIEFING/);
  await satSetupGo(page);
  await page.getByRole('button', { name: 'Start the run' }).click();
  await expect(count(page)).toBeVisible();
  await expect(page.locator('.sr-count-label')).toHaveText('5 words');
  const t0 = Date.now();
  await page.keyboard.press('a');
  await expect(page.locator('.sr-card')).toBeVisible();
  expect(Date.now() - t0).toBeLessThan(1000);
  await expect(page.locator('.sr-slot.typed')).toHaveCount(0); // the skip key is not a letter
});

test('a tap skips the count and does not fall through to a suspect', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await toSetup(page, /LINEUP/);
  await satSetupGo(page);
  await expect(count(page)).toBeVisible();
  await page.locator('.sr-count').tap({ position: { x: 100, y: 500 } });
  await expect(page.locator('.sr-card')).toBeVisible();
  await page.waitForTimeout(400);
  await expect(page.locator('.sr-suspect.picked')).toHaveCount(0);
  await expect(page.locator('.sr-life:not(.gone)')).toHaveCount(3);
  await ctx.close();
});

test('a solved poster leaves, the next is dealt in and takes letters at once; a key between words moves on early', async ({ page }) => {
  await toSetup(page, /LINEUP/);
  await satSetupGo(page);
  await expect(page.locator('.sr-slots')).toBeVisible();
  const first = await answer(page);
  // the slide runs on the poster's box and leaves nothing behind
  await page.evaluate(() => {
    window.__slides = 0;
    const own = Element.prototype.animate;
    Element.prototype.animate = function (...a) {
      if (this.classList && this.classList.contains('sr-slide')) window.__slides++;
      return own.apply(this, a);
    };
  });
  await page.keyboard.type(first);
  await expect(page.locator('.sr-stamp.capture')).toBeVisible();
  await page.waitForTimeout(300); // past the guard that ignores the tail of the answer
  await page.keyboard.press('Enter');
  await expect(page.locator('.sr-stamp')).toHaveCount(0, { timeout: 450 }); // well before the 850 ms pause ends
  const second = await answer(page);
  expect(second).not.toBe(first);
  await page.keyboard.type(second.slice(0, 2));
  await expect(page.locator('.sr-slot.typed')).toHaveCount(2);
  expect(await page.evaluate(() => window.__slides)).toBe(2); // out, in
  await expect.poll(() => page.locator('.sr-slide').evaluate((el) => el.getAnimations().length + el.style.willChange)).toBe('0');
});

test('reduced motion: the numbers still count, nothing slides', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('taw.reduceMotion', '1'));
  await toSetup(page, /LINEUP/);
  await satSetupGo(page);
  await expect(count(page)).toBeVisible();
  expect(await page.locator('.sr-count').evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(page.locator('.sr-slots')).toBeVisible();
  await expect(page.locator('.sr-count')).toHaveAttribute('data-state', 'idle');
});

test('the LANGUAGE rushes get no count-in and keep their own poster', async ({ page }) => {
  await installBackendMock(page);
  await page.goto('/french-rush?mode=lineup&level=easy&n=10&pace=self');
  await page.locator('.sr-setup .sr-btn').first().click();
  await expect(page.locator('.sr-card')).toBeVisible();
  await expect(page.locator('.sr-count')).toHaveCount(0);
  await expect(page.locator('.sat-app')).toHaveCount(0);
});

test('a cold /sat-rush/play visit goes straight to word 1 (the 2 s promise in deep-link.spec.js)', async ({ page }) => {
  await installBackendMock(page);
  await page.addInitScript(() => {
    window.__counted = false;
    new MutationObserver(() => {
      if (document.querySelector('.sr-count[data-state="on"]')) window.__counted = true;
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.goto('/sat-rush/play');
  await expect(page.locator('.sr-card')).toBeVisible();
  expect(await page.evaluate(() => window.__counted)).toBe(false);
});

// The deal is random, so a long name only met the 16px floor now and then. Every 9+ letter word is put on a chip here.
for (const vp of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  test.describe(`long names on a touch phone ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp, hasTouch: true, isMobile: true });
    test('every 9+ letter choice keeps 16px type and fits its card', async ({ page }) => {
      await installBackendMock(page);
      await page.goto('/sat-rush/play');
      await expect(page.locator('.sr-card.tap .sr-suspect-word').first()).toBeVisible();
      const deck = J;
      const long = (Array.isArray(deck) ? deck : deck.words).map((r) => r.word).filter((w) => w.length > 8);
      expect(long.length).toBeGreaterThan(50);
      const bad = await page.evaluate((words) => {
        const el = document.querySelector('.sr-card.tap .sr-suspect-word');
        const chip = el.closest('.sr-suspect');
        const lenHost = el.closest('[style*="--len"]');
        if (!lenHost) return ['no --len host'];
        document.querySelector('.sr-lineup-grid').classList.add('typed');
        const range = document.createRange();
        return words.filter((w) => {
          el.textContent = w;
          lenHost.style.setProperty('--len', w.length);
          range.selectNodeContents(el);
          const t = range.getBoundingClientRect();
          const c = chip.getBoundingClientRect();
          return parseFloat(getComputedStyle(el).fontSize) < 16 || t.left < c.left + 2 || t.right > c.right - 2;
        });
      }, long);
      expect(bad).toEqual([]);
    });
  });
}
