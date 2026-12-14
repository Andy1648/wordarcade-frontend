// e2e/dialogs-pc-fill.spec.js — the game-mode popups and the GEM SHOP fill a PC screen (dec12, Andy: every PC screen "as
// clean and full as the menu"; at 1920x743 the WORD BOMB dialog was about a third of the screen). useFitScale grows each
// panel (the `scale` property) to fill the screen. At every desktop / Chromebook size this FAILS on: a panel that leaves
// the screen mostly empty on a wide PC, anything of it off the screen, two of its controls on each other, and a BLITZ pack
// that can't be picked. The phone must not be scaled at all.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode } from './support/menu.js';

const SIZES = [[1920, 743], [1920, 1080], [1440, 900], [1366, 768], [1366, 625], [1280, 650], [1024, 600]];
const MODES = ['word-bomb', 'category-blitz', 'chain', 'sat-rush'];

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  await page.addInitScript(() => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    if (sessionStorage.getItem('dl.seeded')) return;
    sessionStorage.setItem('dl.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 40, f: 0, rc: 0, v: 10 }));
    localStorage.setItem('taw.s2.gems', JSON.stringify({ bal: 999999, mig: 1 }));
  });
  await page.goto('/?portal=1&season2=1&payments=1');
  await menuReady(page);
}

// the panel's box, and every control inside it: off the screen, or on another control
const check = (page, panelSel) => page.evaluate((sel) => {
  const panel = document.querySelector(sel);
  const p = panel.getBoundingClientRect();
  const out = [];
  if (p.left < -1 || p.top < -1 || p.right > innerWidth + 1 || p.bottom > innerHeight + 1) out.push(`panel off screen ${JSON.stringify([p.left, p.top, p.right, p.bottom].map(Math.round))}`);
  const ctl = [...panel.querySelectorAll('button')].filter((b) => {
    const r = b.getBoundingClientRect();
    if (!r.width) return false;
    const list = b.closest('.ppp-window-scroll');
    if (!list) return true;
    const lb = list.getBoundingClientRect();
    return r.top >= lb.top - 1 && r.bottom <= lb.bottom + 1; // a pack scrolled out of its list is not on screen
  });
  const rs = ctl.map((b) => b.getBoundingClientRect());
  rs.forEach((r, i) => {
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`off screen: ${ctl[i].textContent.trim().slice(0, 20)}`);
    for (let j = i + 1; j < rs.length; j++) {
      if (ctl[i].contains(ctl[j]) || ctl[j].contains(ctl[i])) continue;
      const s = rs[j];
      const ox = Math.min(r.right, s.right) - Math.max(r.left, s.left);
      const oy = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top);
      // the pack stickers sit tilted: their boxes' corners meet by a few px without the art touching
      const tol = ctl[i].matches('.ppp-pill') && ctl[j].matches('.ppp-pill') ? 6 : 2;
      if (ox > tol && oy > tol) out.push(`${ctl[i].textContent.trim().slice(0, 16)} on ${ctl[j].textContent.trim().slice(0, 16)}`);
    }
  });
  return { out, fill: Math.max(p.width / innerWidth, p.height / innerHeight) };
}, panelSel);

for (const [w, h] of SIZES) {
  test(`${w}x${h}: the mode popups and the GEM SHOP fill the screen, nothing cut or overlapping`, async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page, w, h);
    const want = w >= 1500 ? 0.7 : 0; // a wide PC: the panel fills the screen one way or the other
    for (const id of MODES) {
      await (await revealMode(page, id)).click();
      const shell = page.locator('.mode-dialog-shell');
      await shell.waitFor();
      await page.waitForTimeout(450); // the open fade
      const { out, fill } = await check(page, '.mode-dialog-shell');
      expect(out, `${id}: ${out.join(' | ')}`).toEqual([]);
      expect(fill, `${id} fills ${Math.round(fill * 100)}% of the screen`).toBeGreaterThanOrEqual(want);
      if (id === 'category-blitz') {
        // the pack picker still works: a pack toggles off and back on
        const pack = shell.locator('.ppp-window-scroll button').first();
        const before = await pack.getAttribute('aria-pressed');
        await pack.click();
        await expect(pack).not.toHaveAttribute('aria-pressed', before ?? '');
        await pack.click();
      }
      await page.keyboard.press('Escape');
      await shell.waitFor({ state: 'detached' });
    }
    await page.locator('[data-testid="gems-plus"]:visible').first().click();
    const pg = page.getByTestId('buy-gems');
    await pg.waitFor();
    await page.waitForTimeout(400);
    const { out, fill } = await check(page, '[data-testid="buy-gems"]');
    expect(out, `gem shop: ${out.join(' | ')}`).toEqual([]);
    expect(fill, `gem shop fills ${Math.round(fill * 100)}% of the screen`).toBeGreaterThanOrEqual(want);
    expect(await pg.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), 'the gem shop never scrolls').toBe(true);
  });
}

test('390x844: the phone keeps its own layout (no fit scale)', async ({ page }) => {
  await boot(page, 390, 844);
  await (await revealMode(page, 'word-bomb')).click();
  await page.locator('.mode-dialog-shell').waitFor();
  expect(await page.locator('.mode-dialog-shell').evaluate((el) => el.style.scale)).toBe('');
});
