// e2e/sat-juice.spec.js — THE SAT JUICE PROTOTYPE (dec25, Andy: "sat rush could use a bit more gamify/animation (like
// other ones)"), flag-gated behind ?satjuice=1. OFF changes nothing (no layer, no meter, no attribute). ON: the FX layer
// is one FIXED POOL (six nodes, never one more per verdict), the CAPTURED!! stamp slams harder, the STREAK meter builds
// notch by notch to its milestone, a miss rules a red slash and knocks the heart off, and nothing it adds loops.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { revealMode, satSetupGo } from './support/menu.js';

const J = JSON.parse(readFileSync(new URL('../src/data/satRush/words.json', import.meta.url), 'utf8'));
const norm = (s) => s.replace(/[“”]/g, '').replace(/_+|–+/g, '|').replace(/\s+/g, ' ').trim();
const ANSWER = new Map((Array.isArray(J) ? J : J.words).map((r) => [norm(r.context), r.word]));
const answer = async (page) =>
  ANSWER.get(norm(await page.locator('.sr-sentence').evaluate((el) => {
    const c = el.cloneNode(true);
    c.querySelector('.sr-blank').textContent = '___';
    return c.textContent;
  })));

async function lineup(page, flag) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await installBackendMock(page);
  await page.goto(`/?satRush=1&portal=1&satjuice=${flag}`);
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: /LINEUP/ }).click();
  await satSetupGo(page);
  await page.locator('.sr-card').waitFor();
}
async function capture(page) {
  const sentence = await page.locator('.sr-sentence').innerText();
  await page.keyboard.type(await answer(page), { delay: 15 });
  await expect(page.locator('.sr-stamp.capture')).toBeAttached();
  return sentence;
}
const nextWord = (page, sentence) =>
  page.waitForFunction((s) => { const e = document.querySelector('.sr-sentence'); return e && e.innerText !== s && !document.querySelector('.sr-stamp'); }, sentence, { timeout: 15000 });
// every animation the prototype owns: on its layer, its meter, its stamp classes
const ownAnims = (page) => page.evaluate(() => document.getAnimations()
  .filter((a) => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('.sj-layer, .sj-meter, .sr-stamp, .sr-life'))
  .map((a) => ({ it: a.effect.getTiming().iterations, name: a.animationName || 'waapi' })));

test('OFF: the play screen is untouched — no layer, no meter, no flag attribute', async ({ page }) => {
  test.setTimeout(60000);
  await lineup(page, 0);
  await capture(page);
  await expect(page.locator('.sj-layer')).toHaveCount(0);
  await expect(page.locator('.sj-meter')).toHaveCount(0);
  expect(await page.evaluate(() => 'satjuice' in document.documentElement.dataset)).toBe(false);
});

test('ON: a pooled layer, a harder slam, a streak meter that builds, a punchier miss — all finite', async ({ page }) => {
  test.setTimeout(150000);
  await lineup(page, 1);
  await expect(page.locator('.sj-layer > *')).toHaveCount(6);
  for (let k = 1; k <= 3; k++) {
    const s = await capture(page);
    // the slam: the stamp wears the prototype's keyframes
    expect(await page.locator('.sr-stamp.capture').evaluate((e) => getComputedStyle(e).animationName)).toBe('sj-slam');
    // the meter: k notches inked toward the milestone at 3 (the row of three punches when it fills)
    await expect(page.locator('.sj-meter .sj-notch.on')).toHaveCount(k);
    await expect(page.locator('.sj-meter .sj-notch')).toHaveCount(3);
    if (k === 3) await expect(page.locator('.sj-meter')).toHaveClass(/full/);
    else await expect(page.locator('.sj-meter .sj-notch.new')).toHaveCount(1);
    // the +N fly-up runs on a pooled node: the layer never grows
    await expect(page.locator('.sj-layer > *')).toHaveCount(6);
    for (const a of await ownAnims(page)) expect(a.it, `${a.name} loops`).not.toBe(Infinity);
    await nextWord(page, s);
  }
  // a miss: let the next word walk away
  await page.waitForFunction(() => { const e = document.querySelector('.sj-slash'); return e && e.getAnimations().length > 0; }, null, { polling: 'raf', timeout: 120000 });
  await expect(page.locator('.sr-life.sj-lost')).toHaveCount(1);
  await expect(page.locator('.sj-meter.broke .sj-notch.on')).toHaveCount(3); // the streak of 3 falls out of the strip
  for (const a of await ownAnims(page)) expect(a.it, `${a.name} loops`).not.toBe(Infinity);
  await expect(page.locator('.sj-layer > *')).toHaveCount(6);
});
