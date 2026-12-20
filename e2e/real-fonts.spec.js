// e2e/real-fonts.spec.js — THE GUARD OF THE `real fonts` CI JOB (e2e.yml, dec20). The shards block Google Fonts (backendMock), so
// they measure a fallback that is shorter than the real Space Mono: two Word Bomb overlaps players saw passed every shard. That job
// re-runs the Word Bomb layout specs with SHOT_FONTS=1, which lets the real faces through. If they stop arriving, those specs would
// quietly measure the fallback again and stay green - so this one fails instead. Skipped wherever the fonts are blocked on purpose.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

test.skip(!process.env.SHOT_FONTS, 'only the real-fonts job lets the web fonts through');

test('the real Bungee and Space Mono are the fonts being measured', async ({ page }) => {
  await installBackendMock(page);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  // document.fonts.check() is true for a family that was never declared, so read the loaded faces themselves
  const loaded = () => page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family.replace(/["']/g, '')} ${f.weight}`));
  await expect.poll(loaded, { timeout: 15_000 }).toEqual(expect.arrayContaining(['Bungee 400', 'Space Mono 400', 'Space Mono 700']));
});
