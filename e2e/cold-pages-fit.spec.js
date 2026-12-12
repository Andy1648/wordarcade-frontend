// e2e/cold-pages-fit.spec.js — what a COLD visitor sees first, at PC sizes (Andy dec12 "fill the screen on PC"):
//   - the five mode ARTICLES (/word-bomb … /fuse, static public/<mode>/index.html + landing.css): the hero — name,
//     pitch, a BIG PLAY and the mode's painted card — is the whole first screen with nothing overlapping or cut off;
//     the article then runs two columns wide (it was a 780px strip with ~570px empty a side at 1920);
//   - the SPLASH: the wordmark, the mascot and the PLAY plate on screen, apart, and the plate big;
//   - the LONGSHOT title: PLAY / ENDLESS / ROOM on screen (at 1366x625 the 2.5x title pushed them off the bottom).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';

const PC = [[1920, 743], [1920, 1080], [1366, 768], [1366, 625]];
const MODES = ['word-bomb', 'category-blitz', 'sat-rush', 'chain', 'fuse'];

const boxes = (page, sels) => page.evaluate((sels) => Object.fromEntries(Object.entries(sels).map(([k, s]) => {
  const el = document.querySelector(s);
  if (!el) return [k, null];
  const r = el.getBoundingClientRect();
  return [k, { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }];
})), sels);

function problems(b, w, h) {
  const bad = [];
  const names = Object.keys(b);
  for (const n of names) {
    if (!b[n]) { bad.push(`${n} missing`); continue; }
    if (b[n].l < -1 || b[n].t < -1 || b[n].r > w + 1 || b[n].b > h + 1) bad.push(`${n} off the first screen`);
  }
  for (let i = 0; i < names.length; i += 1) for (let j = i + 1; j < names.length; j += 1) {
    const a = b[names[i]]; const c = b[names[j]];
    if (!a || !c) continue;
    const x = Math.min(a.r, c.r) - Math.max(a.l, c.l); const y = Math.min(a.b, c.b) - Math.max(a.t, c.t);
    if (x > 2 && y > 2) bad.push(`${names[i]} × ${names[j]}`);
  }
  return bad;
}

async function open(page, w, h, path) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.goto(path);
}

for (const [w, h] of PC) {
  for (const m of MODES) {
    test(`${w}x${h} /${m}: the hero is the first screen, the article fills the width`, async ({ page }) => {
      await open(page, w, h, `/${m}`);
      await page.locator('.lp-hero h1').waitFor();
      await page.waitForTimeout(400);
      const b = await boxes(page, {
        logo: '.lp-wordmark', top: '.lp-header .lp-btn', name: '.lp-hero h1', pitch: '.lp-tagline', play: '.lp-hero .lp-btn-big', card: '.lp-art',
      });
      expect(problems(b, w, h), `/${m} at ${w}x${h}`).toEqual([]);
      // a CLEAR play: big, and the card is a real presence
      expect(b.play.h, 'PLAY button height').toBeGreaterThanOrEqual(56);
      expect(b.card.h / h, 'the painted card').toBeGreaterThan(0.5);
      const m2 = await page.evaluate(() => {
        const secs = [...document.querySelectorAll('.lp-section')].map((e) => e.getBoundingClientRect());
        const l = Math.min(...secs.map((r) => r.left)); const r = Math.max(...secs.map((s) => s.right));
        let over = 0;
        for (let i = 0; i < secs.length; i += 1) for (let j = i + 1; j < secs.length; j += 1) {
          const a = secs[i]; const c = secs[j];
          if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 2 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 2) over += 1;
        }
        const body = parseFloat(getComputedStyle(document.querySelector('.lp-section p, .lp-section li')).fontSize);
        return { span: r - l, over, body, sideScroll: document.documentElement.scrollWidth > innerWidth + 1, h1: parseFloat(getComputedStyle(document.querySelector('.lp-hero h1')).fontSize) };
      });
      expect(m2.sideScroll, 'no sideways scroll').toBe(false);
      expect(m2.over, 'overlapping article sections').toBe(0);
      expect(m2.span / Math.min(w, 1360), 'the article spans the page').toBeGreaterThan(0.85);
      expect(m2.body, 'article text size').toBeGreaterThanOrEqual(16);
      expect(m2.h1, 'the mode name').toBeGreaterThanOrEqual(56);
    });
  }

  test(`${w}x${h} splash: wordmark, mascot and a big PLAY, all on screen and apart`, async ({ page }) => {
    await open(page, w, h, '/');
    await page.locator('.splash-screen').waitFor();
    await page.waitForTimeout(800);
    const b = await boxes(page, { logo: '.splash-logo', mascot: '.splash-hero', play: '.pp.splash-play' });
    expect(problems(b, w, h), `splash at ${w}x${h}`).toEqual([]);
    expect(b.play.w, 'the PLAY plate (height-capped on a short window)').toBeGreaterThanOrEqual(440);
    expect(b.logo.h, 'the wordmark').toBeGreaterThanOrEqual(70);
  });

  test(`${w}x${h} LONGSHOT title: PLAY, ENDLESS and ROOM on screen`, async ({ page }) => {
    await open(page, w, h, '/longshot');
    const btns = page.locator('.ob-title .ob-btn');
    await btns.first().waitFor({ timeout: 20_000 });
    await page.waitForTimeout(500);
    const r = await btns.evaluateAll((els) => els.map((e) => { const q = e.getBoundingClientRect(); return { t: q.top, b: q.bottom, l: q.left, r: q.right }; }));
    expect(r.length).toBeGreaterThanOrEqual(3);
    for (const q of r) expect(q.b <= h + 1 && q.t >= -1 && q.l >= -1 && q.r <= w + 1, `a title button off screen ${JSON.stringify(q)}`).toBe(true);
  });
}
