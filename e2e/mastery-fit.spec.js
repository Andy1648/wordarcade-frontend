// e2e/mastery-fit.spec.js — THE MASTERY TAB fit (dec12 fit sweep, round 8). A save with every kind of road: WORD BOMB at a
// huge M1,234 with all 12 rewards waiting, SAT maxed and every reward claimed (ROAD COMPLETE), CHAIN half way (M9, one
// claimed, two ready), BLITZ just started, FUSE never played. The tab, each road, the claim moment (+gems / YOURS) and
// the ACHIEVEMENTS tab beside it at 1920x743, 1366x625, 1280x650 and 390x844: it fills the screen, nothing on top of
// anything, nothing cut, no text under 13px, big numbers whole. SHOTS=<dir> saves the pictures.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { isPhoneMenu, navControl } from './support/menu.js';
import { fitProblems } from './support/fitProblems.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const SECRET = 'c3'.repeat(24);
// cumulative words to REACH a mastery level (mastery.js — round(30 + 1.2 × l²) a level)
const toReach = (lv) => { let s = 0; for (let l = 1; l < lv; l++) s += Math.round(30 + 1.2 * l * l); return s; };
const MASTERY = { 'word-bomb': toReach(1234) + 77, 'sat-rush': toReach(60) + 9, chain: toReach(9) + 40, 'category-blitz': toReach(3) + 5 };
const ROAD = { 'sat-rush': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], chain: [0] };

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  const row = { id: 'me-mf', username: 'WWMMWWMMWWMMWWMM', level: 1, rebirths: 0, lifetime_words: 0, lifetime_letters: 0, wins_per_word: 0, econ: 12 };
  await mockBoard(page, [], { caps: true, shared: { rows: [row], secrets: new Map([[SECRET, row.id]]), saves: new Map() }, econ: true, boardEcon: true, season2: true });
  await page.addInitScript(({ secret, id, mastery, road }) => {
    if (sessionStorage.getItem('mf.seeded')) return;
    sessionStorage.setItem('mf.seeded', '1');
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id, username: 'WWMMWWMMWWMMWWMM' }));
    localStorage.setItem('taw.lb.secret', secret);
    localStorage.setItem('taw.econ', '12');
    localStorage.setItem('taw.s2.count', JSON.stringify({ words: 40, bots: 1 }));
    localStorage.setItem('taw.s2.gems', JSON.stringify({ bal: 987654 }));
    localStorage.setItem('taw.mastery', JSON.stringify(mastery));
    localStorage.setItem('taw.s2.road', JSON.stringify(road));
  }, { secret: SECRET, id: row.id, mastery: MASTERY, road: ROAD });
  await page.goto('/?portal=1&season2=1');
  await navControl(page, 'stats').waitFor({ state: 'visible' });
  await page.locator(isPhoneMenu(page) ? '.hp-m-navbtn.is-ach' : '.homepage-nav-btn.is-ach').click();
  const ach = page.locator('.av3-overlay');
  await ach.waitFor({ state: 'visible' });
  return ach;
}
const snap = async (page, tag) => {
  await page.waitForTimeout(700); // the stops' one-shot drop
  await page.waitForFunction(() => [...document.querySelectorAll('.av3-overlay img')].every((i) => i.complete), null, { timeout: 10_000 }).catch(() => {});
  if (OUT) await page.screenshot({ path: `${OUT}/${tag}.png` });
  // the ACHIEVEMENTS | MASTERY slab is skewed: its two transparent halves' boxes lean into each other (no ink touches)
  const probs = (await page.evaluate(fitProblems, { rootSel: '.av3-overlay', minFont: 13 })).filter((p) => !/^\.kt-slab-opt is on \.kt-slab-opt/.test(p));
  expect.soft(probs, tag).toEqual([]);
};
// the road fills its screen: the lowest stop / tag sits in the bottom quarter of the overlay, not over a blank half
const fill = async (page, tag) => {
  const r = await page.evaluate(() => {
    const o = document.querySelector('.av3-overlay').getBoundingClientRect();
    const low = Math.max(...[...document.querySelectorAll('.mp-node')].map((n) => n.getBoundingClientRect().bottom));
    return { gap: Math.round(Math.min(o.bottom, innerHeight) - low), h: Math.round(Math.min(o.height, innerHeight)) };
  });
  expect.soft(r.gap, `${tag}: blank under the road (${r.gap}px of ${r.h})`).toBeLessThanOrEqual(r.h * 0.25);
};

for (const [w, h] of [[1920, 743], [1366, 625], [1280, 650], [390, 844]]) {
  const sz = `${w}x${h}`;
  test(`MASTERY ${sz}: every road, the claim moment and the tab beside it fit`, async ({ page }) => {
    test.setTimeout(90_000);
    const ach = await boot(page, w, h);
    const panel = ach.getByTestId('mastery-panel');
    await expect(panel).toBeVisible();
    // the most rewards wait on WORD BOMB: it opens there, all 12 ready, at M1,234
    await expect(ach.locator('.mp-mode.is-on')).toHaveAttribute('data-mode', 'word-bomb');
    await expect(ach.locator('.mp-mode.is-on .mp-mode-lv')).toHaveText('M1,234');
    await expect(ach.locator('.mp-claim')).toHaveCount(12);
    await expect(ach.locator('.mp-next-ready')).toHaveText('12 TO CLAIM');
    await snap(page, `mastery-${sz}-1-all-ready`);
    // the big level stays inside its chip (FitText shrinks it; nothing spills past the chip's edge)
    const spill = await ach.locator('.mp-mode').evaluateAll((els) => els.map((el) => {
      const c = el.getBoundingClientRect(); const t = el.querySelector('.mp-mode-lv .fit-in').getBoundingClientRect();
      return t.left < c.left + 2 || t.right > c.right - 2 ? el.dataset.mode : null;
    }).filter(Boolean));
    expect.soft(spill, 'a level runs past its chip').toEqual([]);
    await fill(page, `mastery-${sz} all ready`);

    // THE CLAIM MOMENT: a gem chest (+N), then the big milestone (YOURS)
    await ach.getByTestId('road-claim-0').click();
    await ach.getByTestId('road-claim-1').click();
    const big = ach.locator('.mp-node.is-l.is-ready .mp-claim').first();
    await big.click();
    await expect(ach.locator('.mp-tag--said')).toHaveCount(1);
    await snap(page, `mastery-${sz}-2-claimed`);

    for (const [mode, tag] of [['sat-rush', '3-complete'], ['chain', '4-half'], ['fuse', '5-new']]) {
      await ach.locator(`.mp-mode[data-mode="${mode}"]`).click();
      await expect(ach.locator('.mp-mode.is-on')).toHaveAttribute('data-mode', mode);
      if (mode === 'sat-rush') await expect(ach.locator('.mp-next')).toContainText('ROAD COMPLETE');
      await snap(page, `mastery-${sz}-${tag}`);
      await fill(page, `mastery-${sz} ${mode}`);
    }

    await ach.getByRole('tab', { name: 'ACHIEVEMENTS' }).click();
    await expect(ach.locator('.av3-cell').first()).toBeVisible();
    await snap(page, `mastery-${sz}-6-achievements`);
  });
}
