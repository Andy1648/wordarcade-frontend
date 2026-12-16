// e2e/results-corner-chrome.spec.js — THE RESULTS SCREENS' CORNER CHROME (dec14 sweep). Every end screen (WB, Blitz, CHAIN, FUSE,
// RACE, SAT, LONGSHOT, the language rushes) was walked at 1093x614 / 1366x768 / 1920x1080 / 390x844 for the wallet, the sound
// cog, MENU / LEAVE and the wins chip running into each other. Two collisions, both held here:
//   * WORD BOMB: the results card covers the whole board, so the board header's sound cog sat UNDER the gems wallet — a cog edge
//     peeking out, unreachable. The cog now closes the card's own corner cluster (wins · gems · cog, ResultsCard cornerSlot) and
//     the hidden header copy is gone: ONE cog, reachable, clear of the wallets, inside the card — with a 9-digit wins total and
//     a 6-digit gem balance;
//   * SAT RUSH: the app's fixed bottom-right cog sat on the case file's corner at 1093x614 and on the case-file rows as a phone
//     scrolled — the results scroller now keeps the cog's row free (no page content ever under it, top or bottom of the scroll).
// Season 2, as typeaword.com serves it.
import { test, expect } from '@playwright/test';
import { SCREENS } from './support/screens.js';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode, satSetupGo } from './support/menu.js';

const SIZES = [[1093, 614], [1366, 768], [1920, 1080], [390, 844], [360, 640]];

// season 2 (backendMock opts e2e into season 1), and a rich player: the widest wallet numbers
const season2Rich = (page) => page.addInitScript(() => {
  const o = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { if (k === 'taw.season2.off') return undefined; return o.call(this, k, v); };
  try {
    localStorage.removeItem('taw.season2.off');
    localStorage.setItem('taw.s2.wins', '987654321');
    localStorage.setItem('taw.s2.gems', JSON.stringify({ v: 1, bal: 999999, peak: 999999, streak: 0, mig: 1 }));
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    window.__TAW_NO_CONTRACTS = true;
  } catch { /* storage blocked */ }
});

const rect = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };

for (const [w, h] of SIZES) {
  test(`WORD BOMB results ${w}x${h}: one sound cog, in the card's corner cluster, reachable, clear of the wallets`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await season2Rich(page);
    await SCREENS.find((s) => s.name === 'gameover-word-bomb').nav(page);
    await page.waitForTimeout(2500); // the tally + the wallet count-up
    if (process.env.CSHOTS) await page.screenshot({ path: `${process.env.CSHOTS}/rcc-${w}.png` });
    const r = await page.evaluate(() => {
      const box = (e) => { const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; };
      const meet = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
      const shown = [...document.querySelectorAll('.audio-btn')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
      const cog = shown[0];
      if (!cog) return { cogs: 0 };
      const c = box(cog);
      const hit = document.elementFromPoint((c.l + c.r) / 2, (c.t + c.b) / 2);
      const card = box(document.querySelector('.game-over-card'));
      const parts = [...document.querySelectorAll('.rs2-wallet, .rs2-wallet-gem, .rs2-mode')].map(box);
      return {
        cogs: shown.length,
        inCluster: !!cog.closest('.rs2-wallets .rs2-corner'),
        reachable: !!hit && cog.contains(hit),
        hitWas: hit ? `${hit.tagName}.${String(hit.className && hit.className.baseVal !== undefined ? hit.className.baseVal : hit.className)}` : 'none',
        onWallet: parts.filter((p) => meet(c, p)).length,
        inCard: c.l >= card.l && c.r <= card.r && c.t >= card.t && c.b <= card.b,
        inView: c.l >= 0 && c.t >= 0 && c.r <= innerWidth && c.b <= innerHeight,
        size: Math.round(Math.min(c.r - c.l, c.b - c.t)),
        topRow: [...document.querySelectorAll('.rs2-top > *, .rs2-wallets > *')].every((e) => { const q = box(e); return q.l >= card.l - 1 && q.r <= card.r + 1; }),
      };
    });
    expect(r.cogs, 'exactly one sound cog on screen').toBe(1);
    expect(r.inCluster, 'the cog closes the wallet cluster').toBe(true);
    expect(r.reachable, `the cog is on top (a tap reaches it; hit ${r.hitWas})`).toBe(true);
    expect(r.onWallet, 'the cog touches no wallet / gem / mode plate').toBe(0);
    expect(r.inCard && r.inView, 'the cog sits inside the card and the window').toBe(true);
    expect(r.size, 'the cog stays a 44px+ target').toBeGreaterThanOrEqual(43.5);
    expect(r.topRow, 'the mode plate and the wallets stay inside the card').toBe(true);
    // and it still opens the settings
    await page.locator('.rs2-corner .audio-btn').click();
    await expect(page.locator('.sp-sheet, .audio-panel').first()).toBeVisible();
  });
}

for (const [w, h] of [[1093, 614], [390, 844]]) {
  test(`SAT RUSH results ${w}x${h}: nothing of the page ever sits under the corner cog`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await season2Rich(page);
    await page.goto('/?satRush=1&portal=1');
    await menuReady(page);
    await (await revealMode(page, 'sat-rush')).click();
    await page.getByRole('button', { name: /LINEUP/ }).click();
    await satSetupGo(page);
    await page.locator('.sr-slots').waitFor({ state: 'visible', timeout: 20000 });
    for (let i = 0; i < 80 && !(await page.locator('.sr-respage').isVisible()); i++) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      await page.keyboard.press('x');
      await page.waitForTimeout(200);
    }
    await page.locator('.sr-respage').waitFor({ timeout: 30000 });
    await page.waitForTimeout(2500);
    const under = () => page.evaluate(() => {
      const cog = document.querySelector('.audio-ctrl:not(.audio-ctrl--inline) .audio-btn');
      if (!cog) return ['no corner cog'];
      const c = cog.getBoundingClientRect();
      const out = [];
      for (let y = c.top + 2; y < c.bottom - 1; y += 6) {
        for (let x = c.left + 2; x < c.right - 1; x += 6) {
          const stack = document.elementsFromPoint(x, y);
          const page_ = stack.find((e) => e.closest && e.closest('.sr-respage'));
          if (page_) out.push(`${page_.tagName}.${String(page_.className).split(' ')[0]}`);
        }
      }
      return [...new Set(out)];
    });
    expect(await under(), 'page content under the cog (top of the scroll)').toEqual([]);
    await page.locator('.sr-results').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(300);
    expect(await under(), 'page content under the cog (bottom of the scroll)').toEqual([]);
    await page.locator('.sr-results').evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    await page.waitForTimeout(300);
    expect(await under(), 'page content under the cog (mid scroll)').toEqual([]);
  });
}
