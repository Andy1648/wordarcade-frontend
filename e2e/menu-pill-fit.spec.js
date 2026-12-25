// e2e/menu-pill-fit.spec.js — the PC menu's WINS / GEMS pills and the XP bar's LV numeral, measured by what they PRINT
// (dec25 live sweep: "18.4K" read with its 1 under the gem once the buy "+" took the pill's right end, at an even split).
// The pills share their row by figure width (MenuNav pillEms + Homepage.css .hp-rail-pills). The LV check measures the
// glyph INK (canvas actualBoundingBox), not the Range line box: Bungee's line box is ~1.35em tall, so a Range of a numeral
// that sits well inside the bar still pokes past it (the sweep's "clipped 3px" was that box, the digits are inside).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const SIZES = [[1366, 768], [1920, 1080], [1280, 720]];
const CASES = [{ wins: 0, gems: 18400, lv: 87 }, { wins: 40, gems: 184000, lv: 100 }, { wins: 2, gems: 1840000, lv: 999 }, { wins: 1840000, gems: 1840000, lv: 999 }];

for (const [w, h] of SIZES) for (const c of CASES) test(`menu pills + LV fit at ${w}x${h}: ${c.wins} wins, ${c.gems} gems, LV ${c.lv}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.addInitScript((c) => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    for (const [k, v] of Object.entries({ 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.tut.markRolls': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1', 'taw.seen.patch': '2026-10-22', 'taw.econ': '13',
      'taw.s2.xp': JSON.stringify({ lv: c.lv, f: 0.4, rc: 3, v: 10 }), 'taw.s2.rebirths': '3', 'taw.s2.gems': JSON.stringify({ bal: c.gems }), 'taw.s2.wins': String(c.wins) })) localStorage.setItem(k, v);
  }, c);
  await page.goto('/?portal=1&season2=1&payments=1'); // payments=1: the buy "+" on the gem pill, as on typeaword.com (e2e build only)
  await menuReady(page);
  await page.waitForTimeout(1200); // fonts in, fit() re-measured
  const m = await page.evaluate(() => {
    const vis = (sel) => [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length);
    const range = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
    const pills = [...document.querySelectorAll('.hp-rail .kp')].filter((p) => p.getClientRects().length).map((p) => {
      const t = range(p.querySelector('.kp-num')), ic = p.querySelector('.kp-icon').getBoundingClientRect(), box = p.querySelector('.kp-box').getBoundingClientRect();
      const plus = p.querySelector('.gems-plus-face');
      return { kind: p.className.includes('gems') ? 'gems' : 'wins', text: p.querySelector('.kp-num').textContent, iconGap: t.left - ic.right, boxGap: box.right - t.right, plusGap: plus ? plus.getBoundingClientRect().left - t.right : null };
    });
    const n = vis('.kx-lv-n');
    const bar = n.closest('.kx-bar'), b = bar.getBoundingClientRect(), bw = parseFloat(getComputedStyle(bar).borderTopWidth), t = range(n), cs = getComputedStyle(n);
    const cx = document.createElement('canvas').getContext('2d'); cx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const mt = cx.measureText(n.textContent), base = t.top + mt.fontBoundingBoxAscent;
    const rows = new Set([...document.querySelectorAll('.hp-rail .kp')].filter((p) => p.getClientRects().length).map((p) => Math.round(p.getBoundingClientRect().top))).size;
    return { rows, pills, lv: { text: n.textContent, inkTop: base - mt.actualBoundingBoxAscent - (b.top + bw), inkBottom: b.bottom - bw - (base + mt.actualBoundingBoxDescent) } };
  });
  expect(m.pills.length, 'both pills show').toBe(2);
  expect(m.rows, 'the pills share one row unless both figures are long').toBe(c.wins >= 1e6 && c.gems >= 1e6 ? 2 : 1);
  await expect(page.locator('.menu-wins-chip:visible').first()).toHaveAttribute('data-value', String(c.wins));
  for (const p of m.pills) {
    expect(p.iconGap, `${p.kind} "${p.text}" runs under its icon`).toBeGreaterThanOrEqual(2);
    expect(p.boxGap, `${p.kind} "${p.text}" runs past its pill`).toBeGreaterThanOrEqual(2);
    if (p.plusGap != null) expect(p.plusGap, `${p.kind} "${p.text}" runs under the "+"`).toBeGreaterThanOrEqual(0);
  }
  expect(m.lv.inkTop, `LV ${m.lv.text} ink cut at the bar's top`).toBeGreaterThanOrEqual(0);
  expect(m.lv.inkBottom, `LV ${m.lv.text} ink cut at the bar's bottom`).toBeGreaterThanOrEqual(0);
});
