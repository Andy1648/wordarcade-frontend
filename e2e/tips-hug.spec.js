// e2e/tips-hug.spec.js — the menu's unlock tips HUG their tile on a PC (dec12): the line, still at its large size, sits
// right beside the lit tile instead of a 760px plate centred mid-menu. At each size and tip this FAILS on: a line more than
// ~20px from its ring, on its ring, off the screen, a word spilling off its plate, or a line drawn smaller than before.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const SIZES = [[1920, 743], [1366, 768], [1366, 625], [1920, 1080], [1280, 650]];
const ALL = ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier'];
const TIPS = {
  power: { xp: { lv: 2, f: 0.3, rc: 0, v: 10 }, wins: 500 },
  gears: { xp: { lv: 10, f: 0.1, rc: 0, v: 10 }, wins: 0 },
  rebirth: { xp: { lv: 25, f: 0.1, rc: 0, v: 10 }, wins: 0 },
};

for (const [w, h] of SIZES) {
  for (const [id, t] of Object.entries(TIPS)) {
    test(`${w}x${h}: the ${id.toUpperCase()} tip hugs its tile`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.route('**/umami.is/**', (r) => r.abort());
      await installBackendMock(page, { newTutorials: true });
      await page.addInitScript(({ t, id, ALL }) => {
        if (sessionStorage.getItem('t.seeded')) return;
        sessionStorage.setItem('t.seeded', '1');
        window.__TAW_NO_ACHIEVEMENT_GRANT = true;
        localStorage.setItem('taw.seenMenu', '1');
        localStorage.setItem('taw.seenMenuSpotlight', '1');
        localStorage.setItem('taw.s2.xp', JSON.stringify(t.xp));
        localStorage.setItem('taw.s2.wins', String(t.wins));
        for (const k of ALL) if (k !== id) localStorage.setItem('taw.tut.' + k, '1');
      }, { t, id, ALL });
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
      await expect(page.locator(`.ut-overlay[data-tut="${id}"]`)).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(500);
      const m = await page.evaluate(() => {
        const line = document.querySelector('.ut-line');
        const l = line.getBoundingClientRect();
        const r = document.querySelector('.ut-ring').getBoundingClientRect();
        return {
          hug: line.classList.contains('is-hug'),
          gap: Math.max(0, r.left - l.right, l.left - r.right, r.top - l.bottom, l.top - r.bottom),
          onRing: Math.min(l.right, r.right) - Math.max(l.left, r.left) > 1 && Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top) > 1,
          onScreen: l.left >= 0 && l.top >= 0 && l.right <= innerWidth && l.bottom <= innerHeight,
          spills: line.scrollWidth > line.clientWidth + 1,
          px: parseFloat(getComputedStyle(line).fontSize),
          css: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs-h1')) || 0,
        };
      });
      expect(m, JSON.stringify(m)).toMatchObject({ hug: true, onRing: false, onScreen: true, spills: false });
      expect(m.gap, 'line → ring').toBeLessThanOrEqual(22);
      expect(m.px, 'Andy\'s large tip text (oct14) is kept').toBeGreaterThanOrEqual(32);
    });
  }
}
