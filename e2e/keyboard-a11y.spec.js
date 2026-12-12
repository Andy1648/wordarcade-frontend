// e2e/keyboard-a11y.spec.js — the PC keyboard pass (dec12). From the KEYBOARD only, at 1366x768 and 1920x743:
//   * the menu's Tab order reaches every door, each stop shows the house ring (a flat ≥3px solid outline, no blur), and no
//     button anywhere on the menu or in a popup is nameless (an icon-only button needs an aria-label);
//   * every popup — UPGRADES, STATS, LEADERBOARD, ACHIEVEMENTS, the update log, DAILY CONTRACTS, PROFILE, CREDITS and the mode
//     dialogs — opens on Enter with focus INSIDE it, keeps Tab inside it (12 presses), closes on Esc, and puts focus (with its
//     ring) back on the control that opened it;
//   * SETTINGS (a drop-down) opens on Enter and closes on Esc with focus on its button;
//   * Enter on a mode dialog presses its primary button.
// Main failed: focus never came back after a popup, Tab ran out of most popups (the update log: 12 of 12), PROFILE left
// focus behind it, CREDITS and the SETTINGS drop-down ignored Esc, Enter did nothing in a mode dialog, the focus ring squared
// 8px cards to 4px.
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu } from './support/backendMock.js';

const SIZES = [[1366, 768], [1920, 743]];
const POPUPS = [
  ['UPGRADES', 'button.kb--rail >> nth=0'],
  ['STATS', 'button.kb--rail >> nth=3'],
  ['LEADERBOARD', '[aria-label="Open leaderboard"]'],
  ['ACHIEVEMENTS', '[aria-label="Open achievements"]'],
  ['UPDATE LOG', '[aria-label="Open the update log"]'],
  ['CONTRACTS', '.hp-daily'],
  ['PROFILE', '.hp-profplate'],
  ['CREDITS', '.homepage-credits-link'],
  ['WORD BOMB', '.game-card[aria-label^="WORD BOMB"]'],
  ['WORD RACE', '.game-card[aria-label*="RACE"]'],
];

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.intro.seen']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.reveal', 'all');
  });
  await installBackendMock(page);
  await gotoMenu(page);
  await page.waitForTimeout(1500);
}

// who has focus: a key that survives the menu re-mounting (label + text), its ring, whether it is inside the top popup
const focusInfo = (page) => page.evaluate(() => {
  const a = document.activeElement;
  const top = [...document.querySelectorAll('[aria-modal="true"]')].filter((m) => !m.hasAttribute('data-focus-free') && m.getBoundingClientRect().width > 0).pop() || null;
  if (!a || a === document.body) return { key: 'BODY', inTop: false, top: !!top };
  const cs = getComputedStyle(a);
  return {
    key: `${a.getAttribute('aria-label') || ''}|${(a.textContent || '').trim().slice(0, 30)}`,
    inTop: !!top && top.contains(a),
    top: !!top,
    fv: a.matches(':focus-visible'),
    ring: { style: cs.outlineStyle, w: parseFloat(cs.outlineWidth) },
  };
});

const nameless = (page, rootSel) => page.evaluate((rootSel) => {
  const root = rootSel ? [...document.querySelectorAll(rootSel)].filter((x) => x.getBoundingClientRect().width > 0).pop() : document.body;
  if (!root) return [];
  return [...root.querySelectorAll('button, [role="button"], a[href]')].filter((el) => {
    if (!el.getBoundingClientRect().width) return false;
    return !(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.innerText || el.getAttribute('title') || '').trim();
  }).map((el) => `${el.tagName}.${el.className}`);
}, rootSel);

for (const [w, h] of SIZES) {
  test(`${w}x${h}: the menu's Tab order — every stop ringed, no nameless button`, async ({ page }) => {
    await boot(page, w, h);
    const keys = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const f = await focusInfo(page);
      if (f.key === 'BODY' && keys.length) break; // past the last stop: the browser's own chrome is next
      if (keys.includes(f.key)) break;
      keys.push(f.key);
      expect(f.key, 'focus never falls to the page').not.toBe('BODY');
      expect(f.fv, `${f.key}: keyboard focus shows`).toBe(true);
      expect(f.ring.style, `${f.key}: a solid ring`).toBe('solid');
      expect(f.ring.w, `${f.key}: a thick ring`).toBeGreaterThanOrEqual(3);
    }
    for (const want of ['Open upgrades', 'Open stats', 'Open leaderboard', 'Open achievements', 'Settings', 'WORD BOMB', 'CATEGORY BLITZ', 'WORD RACE']) {
      expect(keys.some((k) => k.includes(want)), `Tab reaches ${want}`).toBe(true);
    }
    expect(await nameless(page, null)).toEqual([]);
    // the ring keeps an 8px card's own corners (it used to square them to 4px)
    await page.locator('.game-card').first().focus();
    expect(await page.locator('.game-card').first().evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).not.toBe('4px');
  });

  test(`${w}x${h}: every popup — Enter opens with focus inside, Tab stays, Esc closes, focus comes back`, async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page, w, h);
    for (const [name, sel] of POPUPS) {
      const opener = page.locator(sel).first();
      await page.waitForTimeout(400); // the last popup's close has settled (a person is not faster than this)
      await opener.focus();
      const before = await focusInfo(page);
      await page.keyboard.press('Enter');
      await expect.poll(async () => (await focusInfo(page)).inTop, { message: `${name}: focus moves into the popup (${JSON.stringify(before)})`, timeout: 5000 }).toBe(true);
      expect(await nameless(page, '[aria-modal="true"]'), `${name}: no nameless button`).toEqual([]);
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Tab');
        expect((await focusInfo(page)).inTop, `${name}: Tab ${i + 1} stays inside`).toBe(true);
      }
      await page.keyboard.press('Escape');
      await expect.poll(async () => (await focusInfo(page)).top, { message: `${name}: Esc closes it`, timeout: 5000 }).toBe(false);
      await expect(page.locator('.homepage-logo')).toBeVisible();
      await expect.poll(async () => (await focusInfo(page)).key, { message: `${name}: focus returns to the opener`, timeout: 5000 }).toBe(before.key);
      expect((await focusInfo(page)).fv, `${name}: with its ring`).toBe(true);
    }
  });

  test(`${w}x${h}: SETTINGS drop-down — Enter opens, Esc closes, focus stays on its button; Enter in a mode dialog presses PLAY`, async ({ page }) => {
    await boot(page, w, h);
    const cog = page.locator('[aria-label^="Settings"][aria-expanded]').first();
    await cog.focus();
    await page.keyboard.press('Enter');
    await expect(cog).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(cog).toHaveAttribute('aria-expanded', 'false');
    await expect(cog).toBeFocused();

    // SAT RUSH's dialog: Enter on the dialog = its first button (starts the rush)
    await page.locator('.game-card[aria-label^="SAT RUSH"]').focus();
    await page.keyboard.press('Enter');
    const shell = page.locator('.mode-dialog-shell');
    await expect(shell).toBeFocused();
    await page.waitForTimeout(500); // the dialog has landed
    await page.keyboard.press('Enter');
    await expect(shell, 'Enter pressed the primary button').toHaveCount(0, { timeout: 5000 });
    await expect(page.locator('.homepage-logo')).toHaveCount(0, { timeout: 8000 });
  });
}
