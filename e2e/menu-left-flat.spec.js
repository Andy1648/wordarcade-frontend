// e2e/menu-left-flat.spec.js — THE MENU'S LEFT COLUMN, FLAT AND FILLED (dec12, mission control: "the UPGRADES/GEARS/
// REBIRTH/STATS tiles and the equipped-gear boost cards currently have a soft glow, which breaks the flat-color rule,
// and there's dead space under them at 1920x743. Make that column flat, crisp and proportionate to the bigger game cards").
// Two saves (a new player, a geared R9 with two gears worn) at the PC / Chromebook sizes. SHOTS=<folder> writes pictures.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

const OUT = process.env.SHOTS;
const SIZES = [[1920, 743], [1920, 1080], [1366, 768], [1366, 625], [1280, 650]];
const TOURS = Object.fromEntries(['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier'].map((k) => [`taw.tut.${k}`, '1']));
const MARKS = Object.fromEntries(['mk-leviathan', 'mk-singularity', 'mk-nova', 'mk-detonator'].map((id, i) => [id, { n: 9, first: 1 + i }]));
const SAVES = {
  new: {},
  geared: {
    'taw.s2.xp': JSON.stringify({ lv: 60, f: 0.3, rc: 9, v: 10 }), 'taw.s2.rebirths': '9', 'taw.s2.gems': JSON.stringify({ bal: 48250, mig: 1 }),
    'taw.markRolls': JSON.stringify({ v: 3, rolls: 999, sinceEpic: 0, sinceLegendary: 0, everEpic: true, starter: true, marks: MARKS, milestones: [] }),
    'taw.mark': 'mk-leviathan', 'taw.s2.mark2': JSON.stringify('mk-singularity'),
  },
};

for (const who of ['new', 'geared']) {
  for (const [w, h] of SIZES) {
    test(`${who} ${w}x${h}: the left column is flat, fills its height, nothing overlaps or is cut off`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await installBackendMock(page);
      await page.route('**/umami.is/**', (r) => r.abort());
      if (OUT) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
      await page.addInitScript((seed) => {
        window.__TAW_NO_ACHIEVEMENT_GRANT = true;
        if (sessionStorage.getItem('mlf.seeded')) return;
        sessionStorage.setItem('mlf.seeded', '1');
        for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
      }, { ...TOURS, 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seen.patch': PATCH_ID, ...SAVES[who] });
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(900);
      if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: `${OUT}/${who}-${w}x${h}.png` }); }
      const m = await page.evaluate(() => {
        const rail = document.querySelector('.hp-rail');
        const cards = document.querySelector('.homepage-cards-region').getBoundingClientRect();
        const R = rail.getBoundingClientRect();
        const kids = [...rail.children].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; });
        const box = kids.map((e) => ({ n: String(e.className).split(' ').slice(0, 2).join('.'), r: e.getBoundingClientRect() }));
        const overlaps = [];
        for (let i = 0; i < box.length; i += 1) for (let j = i + 1; j < box.length; j += 1) {
          const x = Math.min(box[i].r.right, box[j].r.right) - Math.max(box[i].r.left, box[j].r.left);
          const y = Math.min(box[i].r.bottom, box[j].r.bottom) - Math.max(box[i].r.top, box[j].r.top);
          if (x > 2 && y > 2) overlaps.push(`${box[i].n} x ${box[j].n}`);
        }
        const last = Math.max(...box.map((b) => b.r.bottom));
        const cut = box.filter((b) => b.r.bottom > innerHeight + 1 || b.r.left < -1).map((b) => b.n);
        // FLAT: no soft (blurred) shadow anywhere in the rail, and no GearFx aura on the gear slots (dec12)
        const aura = rail.querySelectorAll('.gfx').length;
        const gear = rail.querySelector('.hp-gear.is-worn');
        const gearCs = gear && getComputedStyle(gear);
        const gearFrame = gearCs ? { bw: parseFloat(gearCs.borderTopWidth), bc: gearCs.borderTopColor, shadow: gearCs.boxShadow } : null;
        const soft = [...rail.querySelectorAll('*')].filter((e) => {
          const cs = getComputedStyle(e);
          const blurShadow = (v) => v && v !== 'none' && v.split(/,(?![^(]*\))/).some((one) => { const px = one.match(/-?[\d.]+px/g) || []; return px.length >= 3 && parseFloat(px[2]) > 0; });
          return blurShadow(cs.boxShadow) || /blur\(/.test(cs.filter) || (cs.filter.includes('drop-shadow') && blurShadow(cs.filter.replace(/drop-shadow\(/g, '').replace(/\)/g, '')));
        }).map((e) => String(e.className).slice(0, 40));
        const tile = rail.querySelector('.kb-rwrap.is-shop .kb--rail').getBoundingClientRect();
        return { gap: cards.bottom - last, overlaps, cut, soft, aura, gearFrame, tile: { w: tile.width, h: tile.height }, railW: R.width };
      });
      expect(m.overlaps, 'rail overlaps').toEqual([]);
      expect(m.cut, 'rail cut off').toEqual([]);
      expect(m.soft, 'soft shadows on the rail').toEqual([]);
      expect(m.aura, 'no GearFx aura on the menu gear slots').toBe(0);
      if (m.gearFrame) {
        expect(m.gearFrame.bw, 'worn gear: a solid tier border (--b4, 4px at 1366)').toBeGreaterThanOrEqual(3);
        expect(m.gearFrame.bc, 'worn gear: the border is the tier colour, not black').not.toBe('rgb(0, 0, 0)');
        expect(m.gearFrame.shadow, 'worn gear: hard black offset shadow').toMatch(/^rgb\(0, 0, 0\) [\d.]+px [\d.]+px 0px/);
      }
      expect(m.gap, `dead space under the rail (${Math.round(m.gap)}px)`).toBeLessThan(24);
      expect(m.tile.h / m.tile.w, 'a tile is not a sliver').toBeLessThan(1.6);
    });
  }
}
