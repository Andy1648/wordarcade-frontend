// e2e/daily-pages-fit.spec.js — the server-rendered DAILY BLITZ ANSWERS pages at PC sizes (Andy dec12 "fill the screen on
// PC"). They are rendered here through the real core (src/dailyBlitz/answersPage.js renderRequest, the tallies stubbed)
// and served on the preview origin, so the page's own /cards art and fonts resolve.
//   - /daily/answers: the six lists run two across the page (it was an 860px strip), no list overlaps another, no
//     sideways scroll;
//   - the 404 (a day not out yet): the art, the line, PLAY TODAY'S … and the way back are all on the first screen, apart
//     (at 1366x625 the stacked card ran the play button off the bottom).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { renderRequest } from '../src/dailyBlitz/answersPage.js';

const dataJson = JSON.parse(readFileSync(new URL('../src/dailyBlitz/data.json', import.meta.url), 'utf8'));
const oddJson = JSON.parse(readFileSync(new URL('../src/dailyBlitz/oddAnswers.json', import.meta.url), 'utf8'));
const PC = [[1920, 743], [1920, 1080], [1366, 768], [1366, 625]];

async function serve(page, w, h, path) {
  const r = await renderRequest({ path, dataJson, oddJson, tallies: async () => null });
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (q) => q.abort());
  await page.route('**/fonts.googleapis.com/**', (q) => q.abort());
  await page.route('**/__daily-fit', (q) => q.fulfill({ status: 200, contentType: 'text/html', body: r.body }));
  await page.goto('/__daily-fit');
  await page.waitForTimeout(300);
  return r.status;
}

for (const [w, h] of PC) {
  test(`${w}x${h} /daily/answers: the lists run two across, none overlapping`, async ({ page }) => {
    expect(await serve(page, w, h, '/daily/answers')).toBe(200);
    const m = await page.evaluate(() => {
      const ps = [...document.querySelectorAll('.p')].map((e) => e.getBoundingClientRect());
      let over = 0;
      for (let i = 0; i < ps.length; i += 1) for (let j = i + 1; j < ps.length; j += 1) {
        const a = ps[i]; const b = ps[j];
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) over += 1;
      }
      const lefts = new Set(ps.map((r) => Math.round(r.left)));
      const span = Math.max(...ps.map((r) => r.right)) - Math.min(...ps.map((r) => r.left));
      return { n: ps.length, over, cols: lefts.size, span, side: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    expect(m.n).toBeGreaterThan(1);
    expect(m.over, 'overlapping lists').toBe(0);
    expect(m.cols, 'lists side by side').toBe(2);
    expect(m.span / Math.min(w, 1360), 'the lists span the page').toBeGreaterThan(0.85);
    expect(m.side, 'no sideways scroll').toBe(false);
  });

  test(`${w}x${h} answers 404: art, line, PLAY and the way back on the first screen, apart`, async ({ page }) => {
    expect(await serve(page, w, h, '/daily/99999')).toBe(404);
    const b = await page.evaluate(() => Object.fromEntries(Object.entries({
      art: '.nf-card img', head: '.nf-card h1', line: '.nf-card p', play: '.nf-card .cta', back: '.nf-card .nav',
    }).map(([k, s]) => { const r = document.querySelector(s).getBoundingClientRect(); return [k, { l: r.left, t: r.top, r: r.right, b: r.bottom }]; })));
    const bad = [];
    const names = Object.keys(b);
    for (const n of names) if (b[n].t < -1 || b[n].b > h + 1 || b[n].l < -1 || b[n].r > w + 1) bad.push(`${n} off the first screen`);
    for (let i = 0; i < names.length; i += 1) for (let j = i + 1; j < names.length; j += 1) {
      const p = b[names[i]]; const q = b[names[j]];
      if (Math.min(p.r, q.r) - Math.max(p.l, q.l) > 2 && Math.min(p.b, q.b) - Math.max(p.t, q.t) > 2) bad.push(`${names[i]} × ${names[j]}`);
    }
    expect(bad).toEqual([]);
    expect(b.play.b - b.play.t, 'a big PLAY').toBeGreaterThanOrEqual(56);
  });
}
