// e2e/class-room-fit.spec.js — THE TEACHER'S BOARD with a real-size class (dec12 class PC pass). A teacher opens a
// FRENCH RUSH class room and a SPANISH TEAM RACE (4 teams); 26 / 23 students join as bare sockets (support/classCrowd.js —
// no browser per student) with long, accented, CJK and Hangul names; the class plays a whole set to CLASS DONE.
// At 1920x743, 1366x625, 1280x650 (Chromebook) and 390x844 every screen — setup, lobby (names hidden + shown), the word
// with names, the reveal, the final board — holds: no overlap / spill / off-screen, nothing under 13px, no name cut,
// the page body never scrolls (only a LIST may: the roster, the name groups, the word list), and on a wide desktop the
// board fills the width. The race's team names are never broken mid-word, on the board or a phone's strip.
//
// It needs a REAL class server (chain-reaction-backend classRoom.js), like class-team-race.spec.js:
//   (backend)  PORT=3101 node server.js
//   (frontend) VITE_BACKEND_WS_URL=ws://localhost:3101 npx vite build --outDir dist-race && npx vite preview --outDir dist-race --port 4195
//   CLASS_RACE_URL=http://localhost:4195 CLASS_WS_URL=ws://localhost:3101 npx playwright test class-room-fit
import { test, expect } from '@playwright/test';
import { RUSH_LANGS, re } from './support/rushMenu.js';
import { layoutDefects } from './support/overlap.js';
import { joinCrowd, answer, closeCrowd, namesFor } from './support/classCrowd.js';

const BASE = process.env.CLASS_RACE_URL;
const WS = process.env.CLASS_WS_URL || 'ws://localhost:3101';
const SIZES = [[1920, 743], [1366, 625], [1280, 650], [390, 844]];
test.skip(!BASE, 'needs a real class server (CLASS_RACE_URL)');

// lists that may scroll inside themselves; anything else scrolling (the page body) is a failure
const LISTS = /^(fr-class-chips|fr-class-who|fr-class-summary)$/;

async function holds(page, label, w) {
  await page.waitForTimeout(900);
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && t.endTime !== Infinity && t.endTime < 3000; })
    .map((a) => a.finished.catch(() => {}))));
  const d = await layoutDefects(page);
  // the HUD-free class screens only: the skewed SAT HUD's neighbouring cells overlap by design and never show here
  expect(d.overlaps, `${label}: no overlaps`).toEqual([]);
  expect(d.spills, `${label}: no spills`).toEqual([]);
  expect(d.offscreen, `${label}: nothing off screen`).toEqual([]);
  const r = await page.evaluate(() => {
    const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    const tiny = [...document.querySelectorAll('.fr-class-page *')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
      .map((e) => { const sx = e.offsetWidth ? e.getBoundingClientRect().width / e.offsetWidth : 1; return { t: e.textContent.trim().slice(0, 20), px: +(parseFloat(getComputedStyle(e).fontSize) * sx).toFixed(1) }; })
      .filter((q) => q.px < 12.9);
    const cut = [...document.querySelectorAll('.fr-class-chip-name, .fr-lane-name')].filter((e) => vis(e) && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim());
    const broken = [...document.querySelectorAll('.fr-lane-name')].filter(vis).filter((e) => { const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3; return e.getBoundingClientRect().height > lh * 1.6; }).map((e) => e.textContent.trim());
    const scrolls = [...document.querySelectorAll('.fr-class-page, .fr-class-page *')].filter((e) => vis(e) && /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2).map((e) => String(e.className).split(' ')[0]);
    const page = document.querySelector('.fr-class-page');
    return { tiny, cut, broken, scrolls, fill: page.getBoundingClientRect().width / innerWidth, doc: document.documentElement.scrollHeight - innerHeight };
  });
  expect(r.tiny, `${label}: nothing under 13px`).toEqual([]);
  expect(r.cut, `${label}: no name cut`).toEqual([]);
  expect(r.broken, `${label}: team names whole on one line`).toEqual([]);
  expect(r.scrolls.filter((c) => !LISTS.test(c)), `${label}: only a list scrolls, never the page`).toEqual([]);
  expect(r.doc, `${label}: the document never scrolls`).toBeLessThanOrEqual(1);
  if (w >= 1500) expect(r.fill, `${label}: the board fills a wide desktop`).toBeGreaterThan(0.8);
}

async function teacherOpen(page, lang, teams) {
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.goto(`${BASE}/${lang === 'fr' ? 'french' : 'spanish'}-rush`);
  await page.getByRole('button', { name: re(RUSH_LANGS[lang].menu.create) }).click();
  await page.locator('.fr-go').waitFor();
  await page.getByRole('button', { name: /^teams/ }).click();
  await page.getByRole('option', { name: teams ? `${teams} TEAMS` : 'OFF' }).click();
}

// play every remaining word: each student answers, the server reveals, the teacher moves on
async function playOut(page, crowd, i0 = 0) {
  for (let i = i0; i < 60; i += 1) {
    const next = page.getByRole('button', { name: /^(Next word|Finish)/ });
    await next.waitFor({ timeout: 20000 });
    const label = (await next.innerText()).trim();
    await next.click();
    if (/^finish/i.test(label)) return;
    await answer(crowd, () => true, (k) => ((k + i) % 5 === 0 ? 'miss' : 'clean'));
  }
}

for (const [w, h] of SIZES) {
  const device = w < 600 ? { isMobile: true, hasTouch: true } : {};

  test(`class room, 26 students @ ${w}x${h}`, async ({ browser }) => {
    test.setTimeout(180000);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...device });
    const page = await ctx.newPage();
    let crowd;
    try {
      await teacherOpen(page, 'fr', 0);
      await holds(page, 'setup', w);
      await page.locator('.fr-go').click();
      const code = (await page.locator('.fr-class-code').innerText()).trim();
      crowd = await joinCrowd(WS, code, namesFor(26));
      await expect(page.locator('.fr-class-joined-n')).toHaveText('26');
      await holds(page, 'lobby', w);
      await page.getByRole('button', { name: /show names/i }).click();
      await expect(page.locator('.fr-class-chips .fr-class-chip')).toHaveCount(26);
      await holds(page, 'lobby, names shown', w);
      await page.getByRole('button', { name: /^Start/ }).click();
      await answer(crowd, (k) => k < 19, (k) => (k % 5 === 0 ? 'miss' : k % 3 === 0 ? 'hinted' : 'clean'));
      await holds(page, 'word, 19 of 26 in, names shown', w);
      await answer(crowd, (k) => k >= 19, () => 'clean');
      await holds(page, 'reveal, names shown', w);
      await playOut(page, crowd);
      await page.locator('.fr-class-done').waitFor({ timeout: 20000 });
      await holds(page, 'class done', w);
    } finally { closeCrowd(crowd); await ctx.close(); }
  });

  test(`team race, 4 teams, 23 students @ ${w}x${h}`, async ({ browser }) => {
    test.setTimeout(180000);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...device });
    const page = await ctx.newPage();
    let crowd;
    try {
      await teacherOpen(page, 'es', 4);
      await page.locator('.fr-go').click();
      const code = (await page.locator('.fr-class-code').innerText()).trim();
      crowd = await joinCrowd(WS, code, namesFor(23));
      await expect(page.locator('.fr-race .fr-lane')).toHaveCount(4);
      await holds(page, 'race lobby', w);
      await page.getByRole('button', { name: /^Start/ }).click();
      await answer(crowd, () => true, (k) => (k % 6 === 0 ? 'miss' : 'clean'));
      await holds(page, 'race board', w);
      await playOut(page, crowd, 1);
      await page.locator('.fr-race-win').waitFor({ timeout: 20000 });
      await holds(page, 'race final board', w);
    } finally { closeCrowd(crowd); await ctx.close(); }
  });
}

// a STUDENT's phone in a 4-team race: the leader's "▲ AMARILLO" chip keeps the name on one line
test('team race strip on a 390 phone keeps every team name whole', async ({ browser }) => {
  test.setTimeout(120000);
  const tctx = await browser.newContext({ viewport: { width: 1366, height: 625 } });
  const teacher = await tctx.newPage();
  const sctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await sctx.newPage();
  let crowd;
  try {
    await teacherOpen(teacher, 'es', 4);
    await teacher.locator('.fr-go').click();
    const code = (await teacher.locator('.fr-class-code').innerText()).trim();
    crowd = await joinCrowd(WS, code, namesFor(7));
    await phone.route('**/umami.is/**', (r) => r.abort());
    await phone.goto(`${BASE}/spanish-rush?class=${code}&tap=1`);
    await phone.locator('#fr-class-join input').nth(1).fill('Maximilian-Alexander');
    await phone.locator('button[form="fr-class-join"]').click();
    await phone.locator('.fr-race-yours').waitFor({ timeout: 20000 });
    await teacher.getByRole('button', { name: /^Start/ }).click();
    // every team scores, so the leader carries its ▲ into the strip
    await answer(crowd, () => true, () => 'clean');
    await phone.locator('.fr-race.strip .fr-lane.lead').first().waitFor({ timeout: 20000 });
    const names = await phone.evaluate(() => [...document.querySelectorAll('.fr-race.strip .fr-lane-name')].map((e) => {
      const r = e.getBoundingClientRect(); const lane = e.closest('.fr-lane').getBoundingClientRect();
      return { t: e.textContent.trim(), lines: Math.round(r.height / (parseFloat(getComputedStyle(e).fontSize) * 1.1)), inside: r.left >= lane.left - 1 && r.right <= lane.right + 1 };
    }));
    for (const n of names) {
      expect(n.lines, `${n.t}: one line`).toBeLessThanOrEqual(1);
      expect(n.inside, `${n.t}: inside its chip`).toBe(true);
    }
  } finally { closeCrowd(crowd); await sctx.close(); await tctx.close(); }
});
