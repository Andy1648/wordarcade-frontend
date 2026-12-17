// e2e/leaderboard.spec.js — STEP 24 (Andy A13: no Google sign-in, username only, block bad names).
//
// The board's REST API is MOCKED here (the e2e build points VITE_SUPABASE_URL at lb.e2e.invalid —
// see playwright.config.js). The mock keeps a tiny in-memory board and applies the same name rules
// the DB does, by calling the CLIENT filter (the DB/client parity is pinned separately by
// claude/step24/db-parity.mjs against the live database).
//
// Asserted at 390x844, 1280x551 and 1920x1080: the trophy is in the menu (phone strip / desktop
// corner cluster), opens the board, a clean name claims and appears on the board as YOU with rank,
// level, rebirth stars, words and WINS/WORD; a leetspeak bad name is refused before it is sent; a
// taken name is refused by the server; nothing on the board renders under 13px; no horizontal scroll.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { mockBoard } from './support/boardMock.js';

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1280, height: 551 },
  { width: 1920, height: 1080 },
];

const SEED = [
  { id: 'seed-1', username: 'WordWizard', level: 152, rebirths: 6, lifetime_words: 48210, wins_per_word: 912.4 },
  { id: 'seed-2', username: 'BombSquad', level: 88, rebirths: 2, lifetime_words: 20111, wins_per_word: 301.0 },
  { id: 'seed-3', username: 'LexiLoop', level: 40, rebirths: 0, lifetime_words: 5300, wins_per_word: 44.5 },
];

async function openMenu(page, { level = 12, rebirths = 2 } = {}) {
  await installBackendMock(page);
  await page.addInitScript(({ lv, rb }) => {
    try {
      localStorage.setItem('taw.seenMenuSpotlight', '1');
      localStorage.setItem('taw.xp', JSON.stringify({ lv, into: 0 }));
      localStorage.setItem('taw.rebirths', String(rb));
    } catch { /* blocked */ }
  }, { lv: level, rb: rebirths });
}

for (const vp of VIEWPORTS) {
  test(`${vp.width}x${vp.height}: trophy -> board, claim a name, refuse bad + taken names`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openMenu(page);
    const board = await mockBoard(page, SEED);
    await page.goto('/?portal=1');
    await menuReady(page);

    const trophy = page.getByRole('button', { name: 'Open leaderboard' });
    await expect(trophy).toBeVisible();
    const tb = await trophy.boundingBox();
    expect(tb.width).toBeGreaterThanOrEqual(44);
    expect(tb.height).toBeGreaterThanOrEqual(44);
    await trophy.click();

    await expect(page.locator('.lb-panel')).toBeVisible();
    await expect(page.locator('.lb-row')).toHaveCount(3);
    await expect(page.locator('.lb-row').first()).toContainText('WordWizard');
    // STEP 51: no stars — 6 rebirths = PHOENIX: an orange, FRAMED name.
    await expect(page.locator('.lb-row').first().locator('.lb-name.is-framed')).toHaveText('WordWizard');
    await expect(page.locator('.lb-row').first().locator('.lb-stars')).toHaveCount(0);

    // Leetspeak bad name: refused on the client, never sent.
    const input = page.locator('.lb-claim-input');
    await input.fill('sh1tl0rd');
    await expect(page.locator('.lb-verdict')).toHaveText('NOT THAT ONE. PICK ANOTHER NAME.');
    await expect(page.locator('.lb-claim-btn')).toBeDisabled();
    // A keyboard smash: a friendly no, refused on the client, never sent.
    await input.fill('qwertyuiop');
    await expect(page.locator('.lb-verdict')).toHaveText('LOOKS LIKE A KEY SMASH. TRY ANOTHER NAME!');
    await expect(page.locator('.lb-claim-btn')).toBeDisabled();
    // Taken (case-insensitive): the server says so.
    await input.fill('bombsquad');
    await expect(page.locator('.lb-verdict')).toHaveText('TAKEN. TRY ANOTHER.');
    await expect(page.locator('.lb-claim-btn')).toBeDisabled();
    expect(board.calls.claim, 'no claim sent for a refused name').toBe(0);

    // A clean name claims, then shows on the board as YOU with my stats pushed.
    await input.fill('Typer_99');
    await expect(page.locator('.lb-verdict')).toHaveText(/FREE/);
    await page.locator('.lb-claim-btn').click();
    await expect(page.locator('.lb-you-name')).toHaveText('Typer_99');
    const me = page.locator('.lb-row.is-me');
    await expect(me.locator('.lb-name')).toHaveText('Typer_99');
    await expect(me.locator('.lb-you-badge')).toHaveText('YOU');
    await expect(me.locator('.lb-level')).toHaveText('R2 · LV12'); // Andy oct3 19:55: rebirths lead
    await expect(me.locator('.lb-name')).toHaveCSS('color', 'rgb(94, 162, 255)'); // R2 = the rebirth tier ramp's blue (rarity identity, Andy oct5)
    expect(board.calls.submit).toBeGreaterThanOrEqual(1);

    const m = await page.evaluate(() => {
      const panel = document.querySelector('.lb-panel');
      const small = [...panel.querySelectorAll('*')]
        .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.textContent)))
        .map((el) => `${el.className}:${parseFloat(getComputedStyle(el).fontSize)}`)
        .filter((s) => parseFloat(s.split(':').pop()) < 13);
      return { small, hScroll: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    expect(m.small, 'no text under 13px on the board').toEqual([]);
    expect(m.hScroll).toBe(false);

    // Closing returns to the menu with focus on the trophy.
    await page.locator('.lb-close').click();
    await expect(page.getByRole('button', { name: 'Open leaderboard' })).toBeFocused();
  });
}

test('a claimed name survives a reload and pushes stats from the menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMenu(page);
  const board = await mockBoard(page, SEED);
  await page.goto('/?portal=1');
  await menuReady(page);
  await page.getByRole('button', { name: 'Open leaderboard' }).click();
  await page.locator('.lb-claim-input').fill('Reloader');
  await expect(page.locator('.lb-verdict')).toHaveText(/FREE/);
  await page.locator('.lb-claim-btn').click();
  await expect(page.locator('.lb-you-name')).toHaveText('Reloader');
  const before = board.calls.submit;
  await page.reload();
  await menuReady(page);
  await expect.poll(() => board.calls.submit).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Open leaderboard' }).click();
  await expect(page.locator('.lb-you-name')).toHaveText('Reloader');
  await expect(page.locator('.lb-claim')).toHaveCount(0);
});

// ---- STEP 51 against a DB with migration 005 (letters + Chinese names) ----------------------------
test('after migration 005: REBIRTHS · LEVEL is the main stat (Andy oct3), Chinese names claim, Chinese slurs are refused', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openMenu(page, { level: 12, rebirths: 2 });
  const board = await mockBoard(page, SEED, { caps: true }); // after openMenu: its catch-all route must not win
  await page.addInitScript(() => localStorage.setItem('taw.letters', '123456'));
  await page.goto('/?portal=1');
  await menuReady(page);
  await page.locator('.homepage-nav-btn.is-board').click();
  await expect(page.locator('.lb-cols')).toContainText('R · LV');
  await expect(page.locator('.lb-cols')).not.toContainText('LETTERS');
  const input = page.locator('.lb-claim-input');
  await input.fill('傻逼王');
  await expect(page.locator('.lb-verdict')).toHaveText('NOT THAT ONE. PICK ANOTHER NAME.');
  await input.fill('小明打字');
  await expect(page.locator('.lb-verdict')).toHaveText(/FREE/);
  await page.locator('.lb-claim-btn').click();
  const me = page.locator('.lb-row.is-me');
  await expect(me.locator('.lb-name')).toHaveText('小明打字');
  // the board ranks by REBIRTHS, then LEVEL; 123,456 typed letters must not show as the main stat
  await expect(me.locator('.lb-level')).toHaveText('R2 · LV12');
  await expect(me.locator('.lb-words-sub')).toHaveText('0 WORDS');
  expect(board.calls.submit).toBeGreaterThanOrEqual(1);
});

// Andy oct3 19:55: the ALL-TIME board ranks REBIRTHS first, then level — an R8 at LV16 sits above an
// R0 at LV900, and each row's headline says why: "R8 · LV16" (an R0 row reads just "LV900").
test('rebirths first: R8 LV16 ranks above R0 LV900; rows read "R8 · LV16" / "LV900"', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMenu(page, { level: 1, rebirths: 0 });
  await mockBoard(page, [
    { id: 'lv', username: 'LevelGrinder', level: 900, rebirths: 0, lifetime_words: 90000, wins_per_word: 10 },
    { id: 'rb', username: 'Reborn8', level: 16, rebirths: 8, lifetime_words: 300, wins_per_word: 10 },
  ]);
  await page.goto('/?portal=1');
  await menuReady(page);
  await page.getByRole('button', { name: 'Open leaderboard' }).click();
  const rows = page.locator('.lb-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('.lb-name')).toHaveText('Reborn8');
  await expect(rows.nth(0).locator('.lb-level')).toHaveText('R8 · LV16');
  await expect(rows.nth(1).locator('.lb-name')).toHaveText('LevelGrinder');
  await expect(rows.nth(1).locator('.lb-level')).toHaveText('LV900');
  // phone: the R stacks over the LV inside the column — no horizontal scroll
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(false);
});
