// e2e/beat-restyle.spec.js — a music beat restyles the cards, not their layered subtrees (dec12 perf).
// html[data-beat] retargets --card-beat on every .game-card. Unregistered, that custom property INHERITED, so each beat edge
// (on AND off, a couple of times a second while music plays) restyled every card's whole layered art: ~190 elements, ~210-250
// ms of style work at 4x CPU. Registered non-inherited (GameCard.css @property) it changes only the cards themselves: ~50.
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu } from './support/backendMock.js';

test('a beat edge changes --card-beat on the card only, and restyles a fraction of the menu', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.intro.seen']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.reveal', 'all');
  });
  await installBackendMock(page);
  await gotoMenu(page);
  // the first pointer move starts the overlay prefetch; let every stylesheet land (each one restyles on its own)
  await page.mouse.move(4, 4);
  let last = -1;
  for (let i = 0; i < 60; i++) {
    const n = await page.evaluate(() => document.styleSheets.length);
    if (n === last) break;
    last = n;
    await page.waitForTimeout(1500);
  }

  // 1. not inherited: under a beat the card carries the pulse, its art does not
  const vals = await page.evaluate(() => {
    const de = document.documentElement;
    de.style.setProperty('--beat-intensity', '1');
    de.setAttribute('data-beat', 'true');
    const card = document.querySelector('.game-card');
    const child = card.querySelector('*');
    const out = { card: getComputedStyle(card).getPropertyValue('--card-beat').trim(), child: getComputedStyle(child).getPropertyValue('--card-beat').trim() };
    de.removeAttribute('data-beat');
    return out;
  });
  expect(vals.child, `its layered art does not inherit the pulse (card: ${vals.card})`).toBe('1');
  expect(Number(vals.card), 'the card itself still pulses').toBeGreaterThan(1);

  // 2. the cost of one beat edge, traced
  const cardNodes = await page.evaluate(() => [...document.querySelectorAll('.game-card')].reduce((s, c) => s + c.getElementsByTagName('*').length + 1, 0));
  const edge = async (on) => {
    await page.waitForTimeout(400);
    await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
    await page.evaluate((on) => {
      if (on) document.documentElement.setAttribute('data-beat', 'true'); else document.documentElement.removeAttribute('data-beat');
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, on);
    const ev = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
    return Math.max(0, ...ev.filter((e) => e.name === 'UpdateLayoutTree' && e.ph === 'X').map((e) => (e.args && e.args.elementCount) || 0));
  };
  const on = await edge(true);
  const off = await edge(false);
  expect(cardNodes, 'the cards are big enough for this guard to mean something').toBeGreaterThan(120);
  expect(on, `beat ON restyled ${on} elements (cards hold ${cardNodes})`).toBeLessThan(cardNodes / 2);
  expect(off, `beat OFF restyled ${off} elements (cards hold ${cardNodes})`).toBeLessThan(cardNodes / 2);
});
