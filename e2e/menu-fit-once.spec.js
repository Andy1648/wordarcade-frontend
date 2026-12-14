// e2e/menu-fit-once.spec.js — the menu's card fit (Homepage.jsx) runs ONCE on mount, then only when an input changes:
// a webfont landing, a resize, the cards region changing size. Each fit is several forced layouts of the whole menu
// (~100-200 ms each at 4x CPU); it used to run three times on every mount (mount + an unconditional rAF "second
// pass" + fonts.ready, which resolves on every mount, fonts or not) — ~1.8 s of a Chromebook's return visit (dec12).
// The app counts fits on window.__tawMenuFits; an init script turns that into a timestamped log.
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu } from './support/backendMock.js';

const LOG = () => {
  window.__fitAt = [];
  window.__fontsAt = [];
  let n = 0;
  Object.defineProperty(window, '__tawMenuFits', {
    configurable: true,
    get: () => n,
    set: (v) => { n = v; window.__fitAt.push(performance.now()); },
  });
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => window.__fontsAt.push(performance.now()));
};

for (const [w, h] of [[1366, 768], [1920, 1080]]) {
  test(`${w}x${h}: one fit on mount, one per real input change, none from re-renders`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/umami.is/**', (r) => r.abort());
    await page.addInitScript(LOG);
    await installBackendMock(page);
    await gotoMenu(page);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);

    const mount = await page.evaluate(() => ({ fits: window.__fitAt.slice(), fonts: window.__fontsAt.slice() }));
    expect(mount.fits.length, 'the menu fit ran on mount').toBeGreaterThanOrEqual(1);
    // every fit after the first answers a webfont that landed AFTER the mount fit (one per landing at most)
    const fontsAfter = mount.fonts.filter((t) => t > mount.fits[0]).length;
    expect(mount.fits.length, `fits ${mount.fits.map(Math.round)} vs fonts landing after mount ${mount.fonts.map(Math.round)}`)
      .toBeLessThanOrEqual(1 + fontsAfter);

    // re-renders are not inputs: menu typing moves the XP bar / pops on every key and must not re-fit
    const before = mount.fits.length;
    await page.keyboard.type('fitonce', { delay: 60 });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.__fitAt.length), 'typing on the menu re-renders without a re-fit').toBe(before);

    // a resize is an input: exactly one fit for it
    await page.setViewportSize({ width: w - 40, height: h });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.__fitAt.length), 'one fit per resize').toBe(before + 1);
  });
}
