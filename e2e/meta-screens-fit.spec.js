// META SCREENS FIT (dec13 pass): REBIRTH (ready, not ready, after a rebirth), DAILY CONTRACTS (rich, all done, a fresh
// day) + the QUESTS tab, the DAILY WHEEL (ready, earning, after a spin), SETTINGS (every toggle flipped, the save code
// shown, the reset confirm, an empty save) and CREDITS, at 1920x743, 1366x625 and 390x844. Every state: no text under
// 13px, nothing overlapping / cut / off screen, and nothing scrolls except a real list (the phone's sideways UNLOCKS row,
// the save-code field). Every write is stubbed (backendMock aborts the network; the board + wheel are mocked).
// Shots: META_SHOTS=<dir>.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl, menuReady } from './support/menu.js';
import { boot as wheelBoot, openWheel } from './support/wheelBoot.js';
import { fitProblems } from './support/fitProblems.js';
import { layoutDefects } from './support/overlap.js';

const OUT = process.env.META_SHOTS; const SECRET = 'e'.repeat(48);
const VPS = [[1920, 743], [1366, 625], [390, 844]];
// the DONE stamp is drawn as stacked copies of one word (KitStamp's layers), never text over text
const SKIP = ['.kst-cl-in', '.rb2-track-list'];
const LISTS = ['.rb2-track-list', '.sp-code'];
async function check(page, name, root, scrollOk = LISTS) {
  await page.waitForTimeout(700);
  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: `${OUT}/${name}.png` }); }
  const fit = await page.evaluate(fitProblems, { rootSel: root, minFont: 13, skip: SKIP });
  const d = await layoutDefects(page, { scope: root });
  const sc = await page.evaluate(({ root, ok }) => {
    const out = []; const r = document.querySelector(root); if (!r) return ['no root'];
    for (const e of [r, ...r.querySelectorAll('*')]) {
      const s = getComputedStyle(e);
      if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2 && !ok.some((k) => e.matches(k))) out.push(`${e.className}`.slice(0, 40) + ` ${e.scrollHeight}/${e.clientHeight}`);
    }
    if (document.documentElement.scrollHeight > innerHeight + 2) out.push('document');
    return out;
  }, { root, ok: scrollOk });
  expect.soft(fit, `${name}: small / cut / overlapping text`).toEqual([]);
  expect.soft(d.overlaps.filter((o) => !o.includes('kst-cl-in')), `${name}: overlaps`).toEqual([]);
  expect.soft(d.spills, `${name}: spills`).toEqual([]);
  expect.soft(d.offscreen, `${name}: off screen`).toEqual([]);
  expect.soft(sc, `${name}: scrolls (only a list may)`).toEqual([]);
}
async function rbBoot(page, local) {
  await installBackendMock(page);
  await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; window.__TAW_NO_CONTRACTS = true; });
  const row = { id: 'me-rb', username: 'Holder', level: 1, rebirths: local.rebirths, lifetime_words: 0, lifetime_letters: 0, wins_per_word: 0, econ: 12 };
  const shared = { rows: [row], secrets: new Map([[SECRET, row.id]]), saves: new Map() };
  await mockBoard(page, [], { caps: true, shared, econ: true, boardEcon: true, rebirth: { delayMs: 0 }, season2: true });
  await page.addInitScript(({ secret, id, local }) => {
    if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1');
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.seen.patch', '2026-10-22'); localStorage.setItem('taw.reveal', 'all');
    for (const k of ['gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier', 'init']) localStorage.setItem(`taw.tut.${k}`, '1');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id, username: 'Holder' })); localStorage.setItem('taw.lb.secret', secret);
    localStorage.setItem('taw.econ', '12');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: local.level, f: 0, rc: local.rebirths, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', String(local.rebirths));
    localStorage.setItem('taw.mastery', JSON.stringify({ 'word-bomb': local.words }));
  }, { secret: SECRET, id: row.id, local });
  await page.goto('/?portal=1&season2=1');
  await navControl(page, 'rebirth').click();
  await page.locator('.rb2').waitFor();
}
for (const [W, H] of VPS) {
  const t = `${W}x${H}`;
  test(`rebirth ${t}`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await rbBoot(page, { level: 300, rebirths: 6, words: 40 });
    await check(page, `rebirth-ready-rich-${t}`, '.rb2');
    const btn = page.locator('.rb2-hold .kb'); const b = await btn.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(1300); await page.mouse.up();
    await expect.poll(() => page.evaluate(() => Number(localStorage.getItem('taw.s2.rebirths')))).toBe(7);
    await page.waitForTimeout(2500);
    await check(page, `rebirth-after-${t}`, 'body');
  });
  test(`rebirth notready ${t}`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await rbBoot(page, { level: 20, rebirths: 0, words: 0 });
    await check(page, `rebirth-notready-empty-${t}`, '.rb2');
  });
  for (const [tag, picks, done, prog] of [['rich', ['any-double', 'sat-first', 'ch-run20'], ['any-double'], { 'any-double': 3, 'ch-run20': 7 }], ['alldone', ['any-double', 'sat-first', 'ch-run20'], ['any-double', 'sat-first', 'ch-run20'], {}], ['empty', null, [], {}]]) test(`contracts ${tag} ${t}`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await installBackendMock(page);
    await page.addInitScript(({ picks, done, prog }) => {
      if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1');
      const d = new Date(); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
      localStorage.setItem('taw.seen.patch', '2026-10-22'); localStorage.setItem('taw.reveal', 'all');
      localStorage.setItem('taw.xp', JSON.stringify({ lv: 40, into: 0 }));
      if (picks) localStorage.setItem('taw.contracts', JSON.stringify({ v: 1, day, picks, prog, seen: {}, done, rerolled: false, sweep: done.length === 3, kept: done.length > 0 }));
    }, { picks, done, prog });
    await page.goto('/?portal=1&season2=1'); await menuReady(page);
    await page.locator('[data-nav="contracts"]:visible').first().click();
    await page.getByTestId('contracts-sheet').waitFor();
    await page.waitForTimeout(900);
    await check(page, `contracts-${tag}-${t}`, '[data-testid="contracts-sheet"]');
    // the QUESTS tab is whole and on screen (a phone cut it off at the right edge)
    const q = await page.getByTestId('quests-tab').boundingBox();
    expect(q.x + q.width, 'QUESTS is on screen').toBeLessThanOrEqual(W);
    expect(q.height).toBeGreaterThanOrEqual(44);
    if (tag === 'rich') {
      await page.getByTestId('quests-tab').click();
      await page.getByTestId('quests-sheet').waitFor();
      await page.waitForTimeout(900);
      await check(page, `quests-${t}`, '[data-testid="quests-sheet"]');
    }
  });
  test(`wheel ${t}`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await wheelBoot(page, { slot: 2, streak: 2 });
    await openWheel(page);
    await page.getByTestId('wheel-spin').waitFor();
    await check(page, `wheel-ready-${t}`, '[data-testid="daily-wheel"]');
    await page.getByTestId('wheel-spin').click();
    await page.getByTestId('wheel-result').waitFor({ timeout: 15000 }); await page.waitForTimeout(1600);
    await check(page, `wheel-after-${t}`, '[data-testid="daily-wheel"]');
  });
  test(`wheel locked ${t}`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await wheelBoot(page, { earn: { words: 3, need: 20 } });
    await openWheel(page);
    await expect(page.locator('.dw')).toContainText(/GAME WORDS/i);
    await page.waitForFunction(() => [...document.querySelectorAll('.dw img')].every((i) => i.complete && i.naturalWidth > 0));
    await check(page, `wheel-earn-${t}`, '[data-testid="daily-wheel"]');
  });
  test(`settings ${t}`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await wheelBoot(page, {});
    await page.locator('[data-nav="settings"]:visible').first().click();
    await page.locator('.sp-sheet').waitFor();
    await check(page, `settings-${t}`, '.sp-sheet');
    for (const s of await page.locator('.sp-sheet [role="switch"]').all()) await s.click();
    await check(page, `settings-toggled-${t}`, '.sp-sheet');
    await page.getByTestId('sp-save-copy').click();
    const code = page.getByTestId('sp-save-code');
    await code.waitFor();
    const lines = await code.evaluate((el) => { const s = getComputedStyle(el); return (el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / parseFloat(s.lineHeight); });
    expect(lines, 'the shown save code is exactly two whole lines (no half-cut third)').toBeCloseTo(2, 1);
    await check(page, `settings-savecode-${t}`, '.sp-sheet');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await page.locator('[data-nav="settings"]:visible').first().click();
    await page.getByTestId('sp-reset-open').click();
    await check(page, `settings-reset-${t}`, '.sp-sheet');
  });
  test(`settings empty ${t}`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await installBackendMock(page);
    await page.addInitScript(() => { for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1'); localStorage.setItem('taw.seen.patch', '2026-10-22'); });
    await page.goto('/?portal=1&season2=1'); await menuReady(page);
    await page.locator('[data-nav="settings"]:visible').first().click();
    await page.locator('.sp-sheet').waitFor();
    await check(page, `settings-empty-${t}`, '.sp-sheet');
  });
  test(`credits ${t}`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await installBackendMock(page);
    await page.addInitScript(() => { for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight']) localStorage.setItem(k, '1'); localStorage.setItem('taw.seen.patch', '2026-10-22'); });
    await page.goto('/?portal=1&season2=1'); await menuReady(page);
    await page.locator('[data-nav="settings"]:visible').first().click();
    await page.locator('.sp-sheet').getByRole('button', { name: /credits/i }).first().click();
    await page.locator('.credits-box').waitFor();
    await check(page, `credits-${t}`, '.credits-wrap');
    await expect(page.locator('.credits-back-btn')).toBeVisible();
  });
}
