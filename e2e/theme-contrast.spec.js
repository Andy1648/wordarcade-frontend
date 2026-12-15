// e2e/theme-contrast.spec.js — every menu THEME keeps every label readable (dec14 contrast audit, 1366x768).
//
// A theme recolours the page behind the menu (--theme-bg) and its accents, so a label that reads on DEFAULT's purple-black
// can sink on another theme's background. Each key screen is opened under each theme and every visible text element is
// measured against the pixels actually behind it (support/contrast.js: a second screenshot with the glyphs hidden).
// Body text needs 4.5:1, large display text 3:1. CONTRAST_SHOTS=<dir> saves a frame per cell, CONTRAST_DUMP=<dir> writes
// every measured row as JSON (the audit), not just the failures.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { freezeAnimations, installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';
import { SCREENS, THEME_IDS, bootMenu } from './support/screens.js';
import { contrastAudit, describe } from './support/contrast.js';

const SHOTS = process.env.CONTRAST_SHOTS || '';
const DUMP = process.env.CONTRAST_DUMP || '';
const screen = (name) => SCREENS.find((s) => s.name === name);

const BOARD_ROWS = Array.from({ length: 60 }, (_, i) => ({
  id: `p${i}`, username: `PLAYER${i + 1}`, level: 400 - i * 3, rebirths: 60 - i, stars: 0, lifetime_words: 5000, lifetime_letters: 20000,
  wins_per_word: 10, econ: 13, submitted_at: new Date(Date.now() + 86400000).toISOString(),
}));

// Each: the screen, the root(s) whose text is judged, and how to land on it.
const CELLS = [
  { name: 'menu', root: '.homepage-wrap', nav: (page) => screen('menu').nav(page) },
  { name: 'shop', root: '.shop-panel', nav: (page) => screen('shop').nav(page) },
  {
    name: 'leaderboard', root: '.lb2',
    nav: async (page) => {
      await installBackendMock(page);
      await mockBoard(page, [], { caps: true, shared: { rows: BOARD_ROWS.map((r) => ({ ...r })), secrets: new Map(), saves: new Map() }, econ: true, boardEcon: true, season2: true, weekly: true, s2Weekly: true }).catch(() => {});
      await page.addInitScript(() => { try { localStorage.setItem('taw.xp', JSON.stringify({ lv: 40, into: 0 })); } catch { /* ignore */ } });
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
      await navControl(page, 'leaderboard').click();
      await page.locator('.lb2-row').first().waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForTimeout(1500);
    },
  },
  {
    name: 'profile', root: '[data-testid="profile-popup"]',
    nav: async (page) => {
      await bootMenu(page, 40);
      await page.locator('[data-nav="profile"]:visible').first().click();
      await page.getByTestId('profile-popup').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(800);
    },
  },
  { name: 'dialog-word-bomb', root: '.mode-dialog-shell', nav: (page) => screen('dialog-word-bomb').nav(page) },
  { name: 'dialog-category-blitz', root: '.mode-dialog-shell', nav: (page) => screen('dialog-category-blitz').nav(page) },
  { name: 'results-word-bomb', root: '.game-over-overlay', nav: (page) => screen('gameover-word-bomb').nav(page) },
  { name: 'results-category-blitz', root: '.game-over-overlay', nav: (page) => screen('gameover-category-blitz').nav(page) },
  { name: 'results-chain', root: '.solo-deathcard', nav: (page) => screen('gameover-chain').nav(page) },
];

test.use({ viewport: { width: 1366, height: 768 } });

for (const themeId of THEME_IDS) {
  test.describe(`[${themeId}]`, () => {
    for (const cell of CELLS) {
      test(`${cell.name}: every label reaches 4.5:1 (large 3:1) against what's behind it`, async ({ page }) => {
        test.setTimeout(60000);
        await page.addInitScript((t) => {
          try {
            // themes were retired (STEP 50: initTheme resets every save to DEFAULT once and refunds); marking the save as
            // already retired keeps the stored theme on, so the palettes are still measured for anyone who has one
            localStorage.setItem('taw.themesRetired', '1');
            localStorage.setItem('taw.theme', t);
            // the menu at rest: the first-visit tour dims everything under its spotlight while it runs
            localStorage.setItem('taw.seenMenu', '1');
            localStorage.setItem('taw.seenMenuSpotlight', '1');
            localStorage.setItem('taw.themesOwned', JSON.stringify(['default', 'midnight', 'inferno', 'toxic', 'prism']));
          } catch { /* ignore */ }
        }, themeId);
        await cell.nav(page);
        await freezeAnimations(page);
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'the theme is on').toBe(themeId);
        if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${themeId}-${cell.name}.png` }); }
        const { rows, fails } = await contrastAudit(page, cell.root);
        if (DUMP) { fs.mkdirSync(DUMP, { recursive: true }); fs.writeFileSync(`${DUMP}/${themeId}-${cell.name}.json`, JSON.stringify(rows, null, 1)); }
        expect(rows.length, 'text was measured').toBeGreaterThan(3);
        expect(fails.map(describe), `[${themeId}] ${cell.name}`).toEqual([]);
      });
    }
  });
}
