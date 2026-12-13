// e2e/chase-motion.spec.js — THE CHASE HEROES MOVE (dec12, mission control: "earned heroes should feel worth earning").
// DRAKE (30,000 gems, drop-only) had a WIN and a K.O. STILL while every 750-gem hero had a flipbook. In its preview the WIN
// and K.O. tabs now play painted frames: more than one frame is shown over a play, each frame is a real image, and the art
// stays inside the preview stage at PC, Chromebook and phone sizes. SHOTS=<folder> writes a frame strip per size.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

const OUT = process.env.SHOTS;
const SIZES = [[1366, 768], [1920, 743], [1366, 625], [390, 844]];
const seed = {
  'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seen.patch': PATCH_ID, 'taw.main': 'drake', 'taw.s2.heroes.gf4': '1',
  'taw.s2.heroes': JSON.stringify(['drake']), 'taw.s2.heroes.seen': JSON.stringify(['drake']), 'taw.s2.gems': JSON.stringify({ bal: 120000, mig: 1 }),
};

for (const [w, h] of SIZES) {
  test(`DRAKE ${w}x${h}: the WIN and K.O. tabs play painted frames, inside the stage`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await page.route('**/umami.is/**', (r) => r.abort());
    if (OUT) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
    await page.addInitScript((s) => { if (sessionStorage.getItem('cm.seeded')) return; sessionStorage.setItem('cm.seeded', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, seed);
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await page.locator('[data-nav="profile"]:visible').first().click();
    await page.getByTestId('profile-kit').click();
    await page.locator('.hc[data-hero="drake"]').click(); // the hero you wear opens its preview
    const pv = page.getByTestId('hero-preview');
    await expect(pv).toHaveAttribute('data-hero', 'drake');
    for (const [tab, pose, n] of [['WIN', 'win', 5], ['K.O.', 'ko', 6]]) {
      await pv.getByRole('tab', { name: tab }).click();
      const frames = pv.locator(`.hpv-art .cast-frame[src*="/cast/anim/drake-${pose}-"]`);
      await expect(frames).toHaveCount(n);
      await expect.poll(() => frames.evaluateAll((els) => els.every((e) => e.complete && e.naturalWidth === 512))).toBe(true);
      // sample the play: which frame is on top, many times over ~2.6 s
      const seen = new Set();
      const strip = [];
      for (let i = 0; i < 26; i++) {
        // the strip (dec12 flipbook: one transform) steps a PITCH per frame: the frame in view = its offset / the pitch
        const on = await frames.first().evaluate((e) => { const s = e.parentElement; const p = parseFloat(s.style.getPropertyValue('--pitch')); const tx = new DOMMatrix(getComputedStyle(s).transform).m41; return p ? Math.round(-tx / p) || -1 : -1; });
        seen.add(on);
        if (OUT && on > 0 && !strip.includes(on)) { strip.push(on); fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: `${OUT}/drake-${pose}-${w}x${h}-f${on}.png` }); }
        await page.waitForTimeout(100);
        // the preview holds a pose ~2.4 s, then moves on: stay on this tab
        if (i === 12) await pv.getByRole('tab', { name: tab }).click();
      }
      expect(seen.size, `${pose}: frames shown ${[...seen]}`).toBeGreaterThanOrEqual(3);
      // the art box stays inside the viewport and inside the preview
      const [art, box] = await Promise.all([pv.locator('.hpv-art').first().boundingBox(), pv.boundingBox()]);
      expect(art.y).toBeGreaterThanOrEqual(box.y - 1);
      expect(art.y + art.height).toBeLessThanOrEqual(Math.min(box.y + box.height, h) + 1);
      expect(art.x).toBeGreaterThanOrEqual(-1);
      expect(art.x + art.width).toBeLessThanOrEqual(w + 1);
    }
  });
}
