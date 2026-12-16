// e2e/results-corner-chrome.spec.js — THE RESULTS SCREENS' CORNER CHROME (dec14 sweep). Every end screen (WB, Blitz, CHAIN, FUSE,
// RACE, SAT, LONGSHOT, the language rushes) was walked at 1093x614 / 1366x768 / 1920x1080 / 390x844 for the wallet, the sound
// cog, MENU / LEAVE and the wins chip running into each other. Two collisions, both held here:
//   * WORD BOMB: the results card covers the whole board, so the board header's sound cog sat UNDER the gems wallet — a cog edge
//     peeking out, unreachable. The cog now closes the card's own corner cluster (wins · gems · cog, ResultsCard cornerSlot) and
//     the hidden header copy is gone: ONE cog, reachable, clear of the wallets, inside the card — with a 9-digit wins total and
//     a 6-digit gem balance;
//   * SAT RUSH: the app's fixed bottom-right cog sat on the case file's corner at 1093x614 and on the case-file rows as a phone
//     scrolled — a phone's results scroller keeps the cog's row free (no page content ever under it, top or bottom of the scroll),
//     and from 1000px the two-column page gives the cog a lane beside it and fits the window with NO page scroll (dec14: at
//     1093x614 it ran 7px past the window, 100px once the cog had its row); the case file (a scrolling list) ends on a whole
//     line, never half a definition (dec15);
//   * the LANGUAGE RUSHES (fr / es / it / la / zh) had no sound control on their results at all: the play strip's own sound
//     switch now closes the exits cluster, beside the way out (dec14).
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

for (const [w, h] of [[1093, 614], [1024, 768], [1280, 650], [1366, 625], [390, 844]]) {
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
    if (w >= 1000) {
      // a PC's results page is ONE screen: no scroll, nothing past the window (the case file scrolls inside its own panel)
      const fit = await page.evaluate(() => {
        const sc = document.querySelector('.sr-results');
        return { scroll: sc.scrollHeight - sc.clientHeight, below: Math.round(document.querySelector('.sr-respage').getBoundingClientRect().bottom - innerHeight) };
      });
      expect(fit.scroll, `the results screen scrolls ${fit.scroll}px`).toBeLessThanOrEqual(1);
      expect(fit.below, `the page runs ${fit.below}px past the window`).toBeLessThanOrEqual(1);
    }
    // the CASE FILE scrolls in its own panel, but its bottom edge never slices a line of text in half (dec15)
    const sliced = await page.evaluate(() => {
      const box = document.querySelector('.sr-casefile');
      if (!box || box.scrollHeight <= box.clientHeight + 1) return [];
      const r0 = box.getBoundingClientRect();
      const cs = getComputedStyle(box);
      const edge = r0.top + (parseFloat(cs.borderTopWidth) || 0) + box.clientHeight;
      const out = [];
      const range = document.createRange();
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const t = walk.currentNode;
        if (!t.nodeValue.trim()) continue;
        range.selectNodeContents(t);
        for (const q of range.getClientRects()) if (q.top < edge - 2 && q.bottom > edge + 2) out.push(`"${t.nodeValue.trim().slice(0, 30)}" cut at ${Math.round(edge - q.top)}/${Math.round(q.height)}px`);
      }
      return out;
    });
    expect(sliced, 'a case-file line is cut in half by the panel edge').toEqual([]);
    if (process.env.CSHOTS) await page.screenshot({ path: `${process.env.CSHOTS}/sat-${w}.png` });
    await page.locator('.sr-results').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(300);
    expect(await under(), 'page content under the cog (bottom of the scroll)').toEqual([]);
    await page.locator('.sr-results').evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    await page.waitForTimeout(300);
    expect(await under(), 'page content under the cog (mid scroll)').toEqual([]);
  });
}

// THE LANGUAGE RUSHES: a self-paced STUDY FIRST run of 5, every word given up (SHOW ANSWER, then CONTINUE on the review card),
// to the results. One sound switch, in the exits cluster, clear of every exit, hit-testable, a 44px target, and it flips.
const RUSH_CASES = [['french-rush', 1366, 768], ['spanish-rush', 1366, 768], ['italian-rush', 1366, 768], ['latin-rush', 1366, 768],
  ['chinese-rush', 1366, 768], ['french-rush', 1093, 614], ['french-rush', 390, 844], ['spanish-rush', 360, 640]];
for (const [slug, w, h] of RUSH_CASES) {
  test(`${slug} results ${w}x${h}: the sound switch closes the exits cluster`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await page.goto(`/${slug}?mode=briefing&level=easy&n=5&pace=self`);
    await page.locator('.fr-setup-foot .fr-go').click();
    await page.locator('.sr-brief-actions .sr-btn').click();
    for (let i = 0; i < 80 && !(await page.locator('.sr-respage').isVisible()); i++) {
      await page.waitForTimeout(400);
      const more = page.locator('.sr-reencode .sr-continue');
      if (await more.isVisible()) { await more.click(); continue; }
      const give = page.getByRole('button', { name: 'Show answer' });
      if (await give.isVisible()) await give.click();
    }
    await expect(page.locator('.sr-respage')).toBeVisible();
    await page.waitForTimeout(1200);
    if (process.env.CSHOTS) await page.screenshot({ path: `${process.env.CSHOTS}/rush-${slug}-${w}.png` });
    const sound = page.locator('.sr-results-actions > .sr-res-sound');
    await expect(sound).toHaveCount(1);
    await expect(page.locator('.sr-respage [role="switch"][aria-label="Sound"]')).toHaveCount(1);
    const r = await page.evaluate(() => {
      const box = (e) => { const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height }; };
      const s = document.querySelector('.sr-res-sound');
      const b = box(s);
      const hitEl = document.elementFromPoint((b.l + b.r) / 2, (b.t + b.b) / 2);
      const pageBox = box(document.querySelector('.sr-respage'));
      const sibs = [...s.parentElement.children].filter((e) => e !== s && e.getBoundingClientRect().width > 0).map((e) => ({ n: e.textContent.trim().slice(0, 20), ...box(e) }));
      return { b, hit: !!hitEl && s.contains(hitEl), pageBox, sibs, iw: innerWidth, ih: innerHeight };
    });
    const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
    expect(r.hit, 'the sound switch is the top element at its own centre').toBe(true);
    expect(Math.min(r.b.w, r.b.h), 'a 44px target').toBeGreaterThanOrEqual(44);
    for (const sb of r.sibs) expect(hit(r.b, sb), `the switch is on "${sb.n}"`).toBe(false);
    expect(r.b.l >= r.pageBox.l && r.b.r <= r.pageBox.r && r.b.t >= r.pageBox.t && r.b.b <= r.pageBox.b, 'inside the page').toBe(true);
    expect(r.b.r <= r.iw && r.b.b <= r.ih, 'on screen').toBe(true);
    const was = await sound.getAttribute('aria-checked');
    await sound.click();
    await expect(sound).not.toHaveAttribute('aria-checked', was);
    await sound.click();
    await expect(sound).toHaveAttribute('aria-checked', was);
  });
}
