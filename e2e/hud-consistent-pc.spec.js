// e2e/hud-consistent-pc.spec.js — ONE HUD ON A PC (dec12 fit sweep, round 12). Every mode's HUD was compared at 1920x743, 1366x625 and
// 1920x1080 (contact sheet in the PR); where one mode put a thing somewhere odd or tiny next to the others it was aligned:
//   THE WAY OUT is TOP-RIGHT and >= 44px tall (WORD BOMB / BLITZ / RACE / SAT already were; CHAIN + FUSE had MENU top-left, WORD BOMB's
//              LEAVE was 32px). LONGSHOT keeps its pixel-art pause button top-left — its own world, its own chrome.
//   THE COUNTER BLITZ's ROUND 1/3 reads at body size (it was 13px beside a 28px LEAVE).
//   LIVES       FUSE's life is a HUD stat as big as its neighbour (it was one 16px heart).
// …and nothing in any HUD row overlaps or is cut. Phones keep their own HUDs. SHOTS=<dir> saves the pictures.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { fitProblems } from './support/fitProblems.js';
import { MODES, SEED } from './support/kbModes.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });

const ALL = {
  'word bomb': { ...MODES['word bomb'], quit: '.game-leave-btn', hud: '.game-header' },
  blitz: { ...MODES.blitz, quit: '.game-leave-btn', hud: '.game-header' },
  chain: { ...MODES.chain, quit: '.solo-exit', hud: '.solo-hud' },
  fuse: { ...MODES.fuse, quit: '.solo-exit', hud: '.solo-hud' },
  'word race': { ...MODES['word race'], quit: '.wr-head-actions button:last-child', hud: '.wr-head' },
  sat: { settle: 1500, quit: '.sr-hud-exit', hud: '.sr-hud', go: async (page) => { await page.goto('/sat-rush/play'); await page.locator('.sr-app').waitFor({ timeout: 20000 }); } },
};

for (const [w, h] of [[1920, 743], [1366, 625], [1920, 1080]]) {
  for (const [name, m] of Object.entries(ALL)) {
    test(`${name} ${w}x${h}: the way out is top-right and full size, the HUD row is whole`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: w, height: h });
      const mock = await installBackendMock(page);
      await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
      await m.go(page, mock);
      await page.waitForTimeout(m.settle);
      if (OUT) await page.screenshot({ path: `${OUT}/${name.replace(' ', '-')}-${w}x${h}.png` });
      const q = await page.locator(m.quit).first().boundingBox();
      expect.soft((q.x + q.width / 2) / w, `${name}: the way out is on the right (${Math.round(q.x)}px)`).toBeGreaterThan(0.6);
      expect.soft(q.y / h, `${name}: the way out is at the top (${Math.round(q.y)}px)`).toBeLessThan(0.35);
      expect.soft(q.height, `${name}: the way out is >= 44px tall`).toBeGreaterThanOrEqual(43.5);
      if (name === 'blitz') {
        const fs = await page.locator('.game-meta-round').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        expect.soft(fs, 'BLITZ: ROUND n/3 reads at body size').toBeGreaterThanOrEqual(16);
      }
      if (name === 'fuse') {
        const [lives, stat] = await Promise.all(['.solo-hud .solo-lives', '.solo-hud .solo-stat b'].map((s) => page.locator(s).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize))));
        expect.soft(lives, 'FUSE: the lives are as big as the words count beside them').toBeGreaterThanOrEqual(stat);
        await expect.soft(page.locator('.solo-hud .solo-lives')).toBeVisible();
      }
      expect.soft(await page.evaluate(fitProblems, { rootSel: m.hud }), `${name} ${w}x${h} HUD`).toEqual([]);
    });
  }
}
