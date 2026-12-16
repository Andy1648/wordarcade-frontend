// e2e/oddball-pass.spec.js — the ODDBALL (LONGSHOT) full pass (dec14), solo, at 390x844 / 1093x614 / 1366x768 / 1920x1080:
// the title, a prompt mid-round, the reject line, the cannon launch, the landing card, the pause card and the results.
// At every step: nothing overlaps (oddballOverlaps), nothing scrolls, no text under 13px, every button 44px+ with a whole
// label; the ask -> reject -> typing steps never move the input row (no layout jump); under REDUCE MOTION nothing in the game
// animates. The room (two browsers, a real local backend) is e2e/oddball-room-live.spec.js.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installBackendMock } from './support/backendMock.js';
import { dailyLists, dayNumberFor } from '../src/oddball/engine.js';
import { listSlug } from '../src/oddball/slug.js';
import { oddballOverlaps } from './support/oddballOverlaps.js';
import { oddballFit } from './support/oddballFit.js';

const SHOTS = process.env.SHOTS || '';
const DAY = '2026-12-11';
const list = (name) => JSON.parse(readFileSync(new URL(`../src/oddball/lists/${listSlug(name)}.json`, import.meta.url), 'utf8'));

const audit = (page) => page.evaluate(oddballFit);
const moving = (page) => page.evaluate(() => document.getAnimations().filter((a) => {
  const t = a.effect && a.effect.target;
  return a.playState === 'running' && t && t.closest && t.closest('.ob-root');
}).map((a) => `${a.animationName || a.id || 'waapi'} on .${String((a.effect.target.className && a.effect.target.className.baseVal) ?? a.effect.target.className).split(' ')[0]}`));
const rowAt = (page) => page.evaluate(() => ['oddball-input', 'oddball-go'].map((id) => {
  const r = document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
  return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(',');
}).join(' | '));

const SIZES = [[390, 844], [1093, 614], [1366, 768], [1920, 1080]];
for (const reduce of [false, true]) {
  for (const [width, height] of SIZES) {
    if (reduce && width === 1093) continue; // reduce motion: one phone, two PCs
    test(`ODDBALL pass @${width}x${height}${reduce ? ' REDUCE MOTION' : ''}: every step fits, 13px+, no jump`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
      await installBackendMock(page);
      await page.clock.install({ time: new Date(`${DAY}T12:00:00`) });
      await page.clock.resume();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const root = page.getByTestId('oddball');
      const input = page.getByTestId('oddball-input');
      const go = page.getByTestId('oddball-go');
      const tag = `${width}x${height}${reduce ? '-reduce' : ''}`;
      const step = async (name, { settle = 500 } = {}) => {
        await page.waitForTimeout(settle);
        if (SHOTS) await page.screenshot({ path: join(SHOTS, `ob-${tag}-${name}.png`) });
        expect.soft(await page.evaluate(oddballOverlaps), `${name}: overlaps`).toEqual([]);
        expect.soft(await audit(page), `${name}: fit`).toEqual([]);
        if (reduce) expect.soft(await moving(page), `${name}: moving under reduce motion`).toEqual([]);
      };

      await page.goto('/longshot');
      await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
      await step('1title');
      await page.getByRole('button', { name: /^PLAY/ }).click();
      await expect(input).toHaveAttribute('placeholder', 'Your answer');
      const names = dailyLists(dayNumberFor(DAY));
      const L = list(names[0]);
      await step('2ask');
      const asked = await rowAt(page);
      await input.fill('zzqxv');
      await page.keyboard.press('Enter');
      await expect(page.locator('.ob-msg')).toContainText("isn't on the list");
      await step('3reject');
      expect.soft(await rowAt(page), 'the reject line never moves the input row').toBe(asked);
      await input.fill(L.d[Math.floor(L.d.length * 0.8)].slice(0, 3));
      expect.soft(await rowAt(page), 'typing never moves the input row').toBe(asked);
      await page.getByRole('button', { name: 'Pause or leave' }).click();
      await step('4pause');
      await page.keyboard.press('Escape');
      await input.fill(L.d[Math.floor(L.d.length * 0.8)]);
      await page.keyboard.press('Enter');
      await expect(root).toHaveAttribute('data-phase', 'fly');
      await step('5launch', { settle: 350 });
      await go.click(); // SKIP the flight
      await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
      await step('6landed');
      for (let i = 1; i < names.length; i += 1) {
        await page.waitForTimeout(550);
        await go.click(); // NEXT
        await expect(input).toHaveAttribute('placeholder', 'Your answer');
        await go.click(); // SKIP: a blank
        await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
      }
      await page.waitForTimeout(550);
      await go.click(); // SEE RESULT
      await expect(root).toHaveAttribute('data-phase', 'results', { timeout: 15000 });
      await step('7results', { settle: 900 });
      await page.locator('.ob-row').first().click();
      await step('8row-open');
      expect(errors).toEqual([]);
    });
  }
}
