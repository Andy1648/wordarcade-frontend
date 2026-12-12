// e2e/menu-idle-cost.spec.js (dec12 Chromebook pass) — the MENU at rest costs (almost) nothing on the main thread.
//
// Measured on a 4x-throttled 1366x768 profile (a school Chromebook), with a worn LEGENDARY+ gear and motion ON:
//   BEFORE  32 rAF callbacks/s at rest, CPU idle 0.35 s of 6 s, 20 long tasks per 10 s (max 332 ms)
//   AFTER    0 rAF callbacks/s at rest, CPU idle 4.5 s of 6 s
// Two causes, both guarded here:
//  1. GameCard's cursor-tilt loop rescheduled itself every frame forever, rewriting three card transforms 60x a
//     second with nothing moving (and kept will-change on idle cards). It now sleeps when the cards settle and wakes
//     on pointer movement.
//  2. The YOUR GEAR slot's sanctioned idle loops (cog turn + glyph bob, Andy oct11) rotated SVG <g> nodes, which
//     re-rasterises the badge on the main thread every frame. They now move HTML layers (MarkBadge `layered`).
// RULE these encode: nothing runs a per-frame script at rest, and no infinite animation targets an SVG element.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

const TOURS = Object.fromEntries(['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier'].map((k) => [`taw.tut.${k}`, '1']));
const OWN = ['mk-hydra', 'mk-origin', 'mk-singularity', 'mk-kraken', 'mk-leviathan'];

async function boot(page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'no-preference' }); // the suite emulates reduce: count the REAL loops
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  const marks = {};
  OWN.forEach((id, i) => { marks[id] = { n: 3, first: 1 + i }; });
  await page.addInitScript(() => {
    const P = (window.__idle = { raf: 0 });
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { P.raf++; return cb(t); });
  });
  await page.addInitScript((seed) => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    window.__TAW_NO_CONTRACTS = true;
    if (sessionStorage.getItem('idle.seeded')) return;
    sessionStorage.setItem('idle.seeded', '1');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  }, {
    ...TOURS, 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.seen.patch': PATCH_ID,
    'taw.s2.heroes.gf4': '1', 'taw.s2.heroes.gf': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1', wa_has_played: '1',
    'taw.s2.xp': JSON.stringify({ lv: 60, f: 0.4, rc: 3, v: 10 }), 'taw.s2.rebirths': '3', 'taw.s2.wins': '250000',
    'taw.markRolls': JSON.stringify({ v: 3, rolls: 999, sinceEpic: 0, sinceLegendary: 0, everEpic: true, starter: true, marks, milestones: [] }),
    'taw.permanentMarks': JSON.stringify(OWN), 'taw.mark': 'mk-leviathan',
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await expect(page.locator('.hp-gear-cog').first()).toBeVisible();
}

// The wall's cursor parallax (WallScene) glides for ~2 s after the pointer stops (a deliberate 0.08 lerp), then
// sleeps — so "at rest" means: wait until a quiet 500 ms window, then measure a longer one.
const settle = (page) => expect.poll(() => rafOver(page, 500), { timeout: 15000, intervals: [0] }).toBeLessThanOrEqual(1);
const rafOver = async (page, ms) => {
  const a = await page.evaluate(() => window.__idle.raf);
  await page.waitForTimeout(ms);
  return (await page.evaluate(() => window.__idle.raf)) - a;
};

test('menu at rest: no per-frame script, no will-change on the idle game cards', async ({ page }) => {
  await boot(page);
  await page.mouse.move(1, 1);
  await settle(page); // the first-paint fit pass, the cards + the wall settling
  expect(await rafOver(page, 2000), 'rAF callbacks in 2 s of an idle menu').toBeLessThanOrEqual(4);
  const idleWc = await page.evaluate(() => [...document.querySelectorAll('.game-card-wrap, .game-card')].filter((e) => e.style.willChange).length);
  expect(idleWc, 'game cards holding will-change at rest').toBe(0);

  // the tilt still works: a pointer move over a card wakes the loop, the card leans, then everything sleeps again
  const card = page.locator('.game-card').first();
  const box = await card.boundingBox();
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2, { steps: 6 });
  expect(await rafOver(page, 300), 'the tilt loop wakes on pointer movement').toBeGreaterThan(5);
  const leaning = await page.evaluate(() => [...document.querySelectorAll('[style*="rotateY"]')].some((e) => !/rotateY\(0\.00deg\)/.test(e.style.transform)));
  expect(leaning, 'a card leans toward the cursor').toBe(true);
  await page.mouse.move(1, 1, { steps: 4 });
  await settle(page);
  expect(await rafOver(page, 1500), 'rAF callbacks after the cards settle again').toBeLessThanOrEqual(3);
  expect(await page.evaluate(() => [...document.querySelectorAll('.game-card-wrap, .game-card')].filter((e) => e.style.willChange).length)).toBe(0);
});

test('menu at rest: the worn gear loops run on HTML layers, never on an SVG element', async ({ page }) => {
  await boot(page);
  await page.mouse.move(1, 1);
  await page.waitForTimeout(1500);
  const loops = await page.evaluate(() => document.getAnimations()
    .filter((a) => { try { return a.playState === 'running' && a.effect.getTiming().iterations === Infinity; } catch { return false; } })
    .map((a) => ({ name: a.animationName || a.id, svg: a.effect.target instanceof SVGElement, cls: String(a.effect.target.className && (a.effect.target.className.baseVal ?? a.effect.target.className)) })));
  // the sanctioned YOUR GEAR pair (cog turn + glyph bob) is all that loops on the menu
  expect(loops.map((l) => l.name).sort()).toEqual(['hp-gear-bob', 'hp-gear-turn']);
  expect(loops.filter((l) => l.svg), 'infinite animations on SVG elements (main-thread repaint every frame)').toEqual([]);
  // the hover fast-turn is also an HTML layer
  await page.locator('.hp-gear').first().hover();
  await page.waitForTimeout(400);
  const hover = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.animationName === 'hp-gear-turn').map((a) => a.effect.target instanceof SVGElement));
  expect(hover.length).toBe(2);
  expect(hover.every((svg) => !svg)).toBe(true);
});
