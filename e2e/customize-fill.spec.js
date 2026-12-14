// e2e/customize-fill.spec.js — CUSTOMIZE FILLS THE WINDOW (dec12, mission control: "make them fill the PC window at
// 1920x743 and 1366x768. No clipping at 1366x625, 1280x650 or 390, and test the locked/owned/equipped states with many
// heroes"). Two saves: a NEW player (BOMB only, everything locked) and a COLLECTOR (most heroes, ELITEs, a chase hero
// worn, frames owned). On every tab and in a hero's preview: the card uses the window, nothing overlaps, nothing is cut
// off sideways or past the card's bottom, and every tap target is ≥ 44px. SHOTS=<folder> writes the pictures.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

const OUT = process.env.SHOTS;
const SIZES = [[1920, 743], [1366, 768], [1920, 1080], [1440, 900], [1366, 625], [1280, 650], [390, 844]];
const TOURS = Object.fromEntries(['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier'].map((k) => [`taw.tut.${k}`, '1']));
const COLLECTED = ['riot', 'glitch', 'hype', 'brawl', 'hex', 'dud', 'lexi', 'shh', 'sizzle', 'quill', 'jinx', 'salty', 'boo', 'mecha', 'nova', 'drake', 'riot-elite', 'hex-elite', 'glitch-gold'];
const SAVES = {
  new: { 'taw.s2.gems': JSON.stringify({ bal: 240, mig: 1 }) },
  collector: {
    'taw.main': 'drake', 'taw.s2.heroes': JSON.stringify(COLLECTED), 'taw.s2.heroes.seen': JSON.stringify(COLLECTED),
    'taw.s2.gems': JSON.stringify({ bal: 48250, mig: 1 }), 'taw.s2.xp': JSON.stringify({ lv: 60, f: 0.2, rc: 9, v: 10 }), 'taw.s2.rebirths': '9',
    'taw.s2.kit': JSON.stringify({ own: ['frost', 'graffiti', 'flame', 'bomb', 'jackpot'], frame: 'jackpot' }),
  },
};

async function open(page, who, [w, h]) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  if (OUT) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
  await page.addInitScript((seed) => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    if (sessionStorage.getItem('czl.seeded')) return;
    sessionStorage.setItem('czl.seeded', '1');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  }, { ...TOURS, 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seen.patch': PATCH_ID, 'taw.s2.heroes.gf4': '1', 'taw.s2.heroes.gf': '1', ...SAVES[who] });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.locator('[data-nav="profile"]:visible').first().click();
  await page.getByTestId('profile-kit').click();
  await expect(page.getByTestId('customize')).toBeVisible();
}
async function shot(page, name) {
  if (!OUT) return;
  fs.mkdirSync(OUT, { recursive: true });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete || i.loading === 'lazy')).catch(() => {});
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}
/** The card's box vs the window; overlapping controls; anything cut off: past the card's sides, or past a scroller's
 *  sides, or below the card when nothing scrolls it into view. */
const measure = (page, sel) => page.evaluate((sel) => {
  const card = document.querySelector('.pf.is-customize');
  const C = card.getBoundingClientRect();
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden'; };
  const els = [...card.querySelectorAll(sel)].filter(vis);
  const box = els.map((e) => ({ e, r: e.getBoundingClientRect() }));
  const name = (e) => `${e.className || e.tagName}`.toString().slice(0, 40);
  const overlaps = [];
  for (let i = 0; i < box.length; i += 1) for (let j = i + 1; j < box.length; j += 1) {
    const a = box[i]; const b = box[j];
    if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (x > 2 && y > 2) overlaps.push(`${name(a.e)} × ${name(b.e)}`);
  }
  const scroller = (e) => { for (let p = e.parentElement; p && p !== card.parentElement; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p; } return null; };
  const cut = box.filter(({ e, r }) => {
    if (r.left < C.left - 1 || r.right > C.right + 1) return true;
    if (scroller(e)) return false; // reachable by scrolling its list
    return r.bottom > C.bottom + 1 || r.top < C.top - 1;
  }).map(({ e }) => name(e));
  const small = box.filter(({ e, r }) => e.matches('button, [role="tab"]') && (r.height < 43.5 || r.width < 43.5)).map(({ e }) => name(e));
  const offscreen = C.bottom > innerHeight + 1 || C.right > innerWidth + 1 || C.top < -1 || C.left < -1;
  return { overlaps, cut, small, offscreen, fillW: C.width / innerWidth, fillH: C.height / innerHeight };
}, sel);

const TABS = [
  ['hero', '.cz-tab, .hc, .hp2-coll, .hp2-gems, .lst, .cz-cap'],
  ['frame', '.cz-tab, .skp-tile, .lst, .skp-info, .skp-cta'],
  ['pop', '.cz-tab, .sp2-look'],
];

for (const who of ['new', 'collector']) {
  for (const size of SIZES) {
    const [w, h] = size;
    const tag = `${who}-${w}x${h}`;
    test(`${tag}: CUSTOMIZE fills the window, nothing overlaps or is cut off`, async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, who, size);
      for (const [t, sel] of TABS) {
        await page.locator(`.cz-tab[data-cz="${t}"]`).click();
        await page.waitForTimeout(450);
        const m = await measure(page, sel);
        await shot(page, `${tag}-${t}`);
        expect(m.offscreen, `${t}: the card stays in the window`).toBe(false);
        expect(m.overlaps, `${t}: overlaps`).toEqual([]);
        expect(m.cut, `${t}: cut off`).toEqual([]);
        expect(m.small, `${t}: tap targets under 44px`).toEqual([]);
        if (w >= 1280) {
          // the PC window: the card takes the room (it was a 1240px island on a 1920 screen)
          expect(m.fillW, `${t}: width used`).toBeGreaterThan(w >= 1900 ? 0.8 : 0.88);
          expect(m.fillH, `${t}: height used`).toBeGreaterThan(0.88);
        }
      }
      // a hero's preview (the worn one for the collector, a locked one for the new player)
      await page.locator('.cz-tab[data-cz="hero"]').click();
      const card = page.locator(`.hc[data-hero="${who === 'collector' ? 'drake' : 'nova'}"]`);
      await card.click();
      const pv = page.getByTestId('hero-preview');
      if (!(await pv.isVisible())) await card.click();
      await expect(pv).toBeVisible();
      await page.waitForTimeout(500);
      const m = await measure(page, '.hpv-art, .hpv-name, .hpv-tier, [role="tab"], button');
      await shot(page, `${tag}-preview`);
      expect(m.offscreen, 'preview: the card stays in the window').toBe(false);
      expect(m.overlaps, 'preview: overlaps').toEqual([]);
      expect(m.cut, 'preview: cut off').toEqual([]);
    });
  }
}
