// e2e/mark-rolls.spec.js — THE ROLL SCREEN (Andy oct5; replaces the in-panel roll UI + rolls-reveal.spec.js). Written
// WITHOUT being run (the authoring machine runs no Playwright); CI runs it. Covers: MARKS opens the full-screen
// ROLL screen (one big ROLL, no ×10) → the tutorial → a roll spins the reel and the card + pity only change when it
// LANDS, on the real result; the card + the worn INDEX card read the mark's STAT (Andy oct5: named — "×1.1 WINS", "+1 BASE WINS" …); tap
// anywhere jumps to the result; a LEGENDARY+ pity roll plays the cutscene with "1 IN X" huge; AUTO ROLL stops on its
// tier; AUTO ROLL spends GEMS and stops when they run out; the skip setting is stored; a short balance shows −X + gem
// (the NEED X MORE GEMS sentence is screen-reader only — Andy oct5: no prose on the ROLL screen; rolls cost 10 GEMS —
// wins never buy one); reduced motion goes straight to the card; ROLL v1 (Andy oct5 mockup, claude/mockups/roll-v1): the
// price sits UNDER the label ("ROLL" / gem 10), AUTO is ONE button cycling OFF → RARE+ → EPIC+ → LEGENDARY+, and a
// DIM / FULL reveal stays up until a tap ("TAP TO KEEP"); the reel fits 360x640 → 1366x657; INDEX opens the
// MARKS INDEX (the collection only: no REPLAY, no roll, no pity, no gems); the ROLL screen has no prose; nothing loops after.
import { test, expect } from '@playwright/test';
import { holdRoll } from './support/roll.js'; // oct13 TAP TO ROLL: a press + release (any length) is a roll
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { expectNoLayoutDefects } from './support/overlap.js';

const SEED = {
  'taw.rollsOn': '1',
  'taw.seenMenu': '1',
  'taw.seenMenuSpotlight': '1',
  'taw.xp': JSON.stringify({ lv: 12, into: 0 }),
  'taw.marksRevealed': '1',
  'taw.marksOwned': '[]',
  'taw.marksSeen': '[]',
  'taw.wins': '50000000',
  // GEMS (Andy oct5): rolls cost 10 GEMS; a stamped balance so the one-time starting grant never runs here
  'taw.gems': JSON.stringify({ v: 1, bal: 1000, peak: 12, streak: 0, mig: 1 }),
};

async function seed(page, extra = {}) {
  await installBackendMock(page);
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('mr.seeded')) return;
    sessionStorage.setItem('mr.seeded', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, { ...SEED, ...extra });
}
async function openRoll(page, query = '') {
  await page.goto(`/?portal=1${query}`);
  await menuReady(page);
  // desktop: the menu's mark chip; phone (≤480px): the MARKS nav button
  await page.locator('.hp-nav.is-gears:visible').first().click(); // v2 menu: the GEARS rail button (ROLL + INDEX)
  await page.locator('.rs-overlay').waitFor();
}
const pity = (page) => page.getByTestId('roll-pity').innerText();
const card = (page) => page.locator('[data-testid="mark-roll-result"]');
// The roll UI's own motion still running (the reel, the land, the reveal, the result pop). NOT counted — the sanctioned
// REST motion of whatever cards are on screen, which may start at any moment by design:
//   * GEAR TURN (Andy oct11): a shown card's cog turn + glyph bob (CSS infinite loops);
//   * THE CARD SHINE (cardShine.js): a resting card's shine band sweeps on its tier's cadence from one shared scheduler —
//     the first ~0.4 s + a random share of the cadence after the card mounts. Counting it made 'coming back from the
//     INDEX' flake (~1 PR run in 3, dec14): the remounted landed card's first rest sweep could start inside the probe;
//   * THE RARE-GEAR GLOW (GearFx): an EPIC+ landed card's aura breath on the same kind of shared scheduler.
// RUNNING only: a finished one-shot (the rarity sweep's fill-mode both) stays in getAnimations() but moves nothing.
const REST_MOTION = '.mc-sheen, .gfx';
// A CSS TRANSITION is not motion at rest: it is the pointer's own hover / press feedback (dec14 flake: closing the INDEX
// leaves the pointer on the roll screen's BACK, whose :hover lift is a 200 ms transition — on a slow CI box still running
// 200 ms later). A replayed reveal is an ANIMATION (WAAPI / keyframes); a transition can't loop.
const rollUiAnims = (page) => page.evaluate((rest) => document.getAnimations().filter((a) => {
  const el = a.effect && a.effect.target;
  return el && el.closest && el.closest('.rs-overlay') && a.playState === 'running' && !(a instanceof CSSTransition)
    && !(/^(mc-spin|mc-bob|mc-rock)$/.test(a.animationName || '') && a.effect.getTiming().iterations === Infinity)
    && !el.closest(rest);
}).length, REST_MOTION);
// AUTO's other honest stop: the landed roll (or a double roll's extra) hit LEGENDARY+ — AUTO's top target. A gems-ran-out
// stop is not one. (A roll never drops a hero any more — nov12.)
const stoppedOnHit = (page) => page.evaluate(() => {
  const top = ['legendary', 'mythic', 'secret'];
  const tiers = [...document.querySelectorAll('[data-testid="mark-roll-result"], [data-testid="mark-roll-extra"] [data-tier]')]
    .map((el) => el.getAttribute('data-tier'));
  return tiers.some((t) => top.includes(t));
});
// (was SPUN = 4600 ms: the full spin — 2.4 s every tier, NIGHT oct8 — plus its land beat, as a wait ceiling)
// LANDED: how long a test WAITS for the landed state (the result card / the reveal). Not a speed check — the spin is a
// compositor animation that always takes 2.4 s; what varies is the main thread around it (the tap renders the 44 new
// cards, the land renders the result), and on a CPU-starved runner (4x throttle x 4 workers) that ran a release→card past
// SPUN. Waits are on the STATE, with a ceiling that only a real hang reaches (dec14).
const LANDED = 15000;
// ROLL v1 (#209): an EPIC+ DIM / FULL reveal stays up ("TAP TO KEEP") and its overlay takes every click until tapped.
// A roll's tier is random, so any test that clicks after a roll taps through whatever reveal is still up (a no-op when
// the roll landed RARE): the reveal must be clear for 3 checks in a row (~450 ms) before the test goes on.
async function keepReveal(page) {
  const cut = page.getByTestId('roll-cutscene');
  let clear = 0;
  for (let i = 0; i < 40 && clear < 3; i += 1) {
    const on = (await cut.count()) > 0 && (await cut.evaluate((el) => el.classList.contains('is-on')));
    if (on) {
      clear = 0;
      await cut.click().catch(() => {});
      await page.waitForTimeout(900); // RollScreen swallows any click for 800 ms after the tap that closed a reveal
    } else clear += 1;
    await page.waitForTimeout(150);
  }
}

test('MARKS opens the ROLL screen: tutorial, one big ROLL (no ×10), pity ladder, the reel lands on the real result', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page);
  await openRoll(page);
  // the one-time spotlight lights ROLL on the ROLL screen: no buttons, tap anywhere to continue
  const tut = page.locator('.ut-overlay[data-tut="markRolls"]');
  await expect(tut).toBeVisible();
  await expect(page.locator('.ut-ring')).toBeVisible();
  await expect(tut.locator('button')).toHaveCount(0);
  await tut.click({ position: { x: 8, y: 8 } });
  await expect(tut).toHaveCount(0);
  await expect(page.locator('.rs-overlay')).toBeVisible(); // the tap closed the spotlight, not the ROLL screen

  await expect(page.getByTestId('mark-roll-10')).toHaveCount(0);
  await expect(page.getByTestId('roll-pity')).toContainText(/EPIC\+ IN ≤ [\d,]+/);
  await expect(page.getByTestId('roll-pity')).toContainText(/LEGENDARY\+ IN ≤ [\d,]+/);
  const roll = page.locator('.rs-roll');
  await expect(roll).toHaveText(/FREE ROLL/);
  const pityBefore = await pity(page);
  const boxBefore = await roll.boundingBox();
  await holdRoll(page);
  // NO SPOILERS: mid-spin the card is not there and the pity ladder has not moved
  await page.waitForTimeout(300);
  await expect(card(page)).toHaveCount(0);
  expect(await pity(page)).toBe(pityBefore);
  // ...it lands (a first-time mark ALWAYS plays the full reveal: ≥ 2.5 s)
  await expect(card(page)).toHaveCount(1, { timeout: LANDED });
  // the landing cell IS the result
  const landTier = await page.locator('.rs-cell.is-land').getAttribute('data-tier');
  expect(await card(page).getAttribute('data-tier')).toBe(landTier);
  await expect(card(page).locator('.mark-pips')).toHaveCount(0); // NIGHT oct8 #4: no ★ row — a dupe is a small ×N
  // the ROLL button never moved, and is priced in ONE unit now that the starter is spent
  await page.mouse.move(1, 1); // ROLL v1: the button lifts 2px under the pointer (hover) — measure it at rest
  await page.waitForTimeout(250);
  const boxAfter = await roll.boundingBox();
  expect(Math.abs(boxAfter.y - boxBefore.y)).toBeLessThan(1);
  // price in ONE unit: GEMS (wins never buy rolls) — the gem icon + 10 — and the balance it is paid from shows
  // as icon + count right under it
  await expect(roll).toHaveText(/^ROLL\s*10$/); // ROLL v1: the gem price is stacked under the label (oct13: a tap rolls)
  await expect(roll).toHaveAttribute('aria-label', 'ROLL · 10 GEMS');
  await expect(roll.locator('img.gem-icon')).toHaveAttribute('src', '/art/gems/gem.svg');
  await expect(roll).not.toContainText('WINS');
  await expect(page.locator('.rs-sub .gem-count')).toHaveAttribute('data-gems', '1000');
  // marks v2: the card says the mark's STAT ("×1.1 WINS", "+1 BASE WINS" …)
  await expect(card(page).locator('.rs-card-stat')).toHaveText(/^(?:[+×][\d.,]+(?:s|%|×)?|EVERY \S+) [A-Z]/);
  // finite: once landed nothing animates, nothing loops, will-change is off
  await page.waitForTimeout(3600);
  // a loaded CI runner can still be finishing the last one-shot at 3.6 s — it must SETTLE to zero (the infinite check below
  // is what proves nothing loops), so give it up to 4 s more
  await expect.poll(() => rollUiAnims(page), { timeout: 4000 }).toBe(0);
  const infinite = await page.evaluate(() => document.getAnimations().filter((a) => {
    const t = a.effect && a.effect.getTiming && a.effect.getTiming();
    // GEAR TURN (Andy oct11): the cog's turn + the glyph's bob are the one sanctioned rest loop on a gear
    return t && t.iterations === Infinity && !/^(mc-spin|mc-bob|mc-rock|hp-gear-)/.test(a.animationName || '');
  }).length);
  expect(infinite).toBeLessThanOrEqual(1); // the menu's single pre-existing loop, nothing new
  // will-change is off on the roll UI. The cards' REST motion (the shine band, the gear aura + motes) sets will-change for
  // the life of its own one-shot and clears it on finish — it may be mid-sweep at any moment by design (dec16 flake:
  // 2 runs in 10 caught .mc-sheen-band with will-change: transform), so it is excluded here exactly as in rollUiAnims.
  const wc = await page.evaluate((rest) => [...document.querySelectorAll('.rs-overlay, .rs-overlay *')]
    .filter((n) => n.style && n.style.willChange && !n.closest(rest)).length, REST_MOTION);
  expect(wc).toBe(0);
});

test('tap anywhere mid-spin jumps straight to the result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, { 'taw.tut.markRolls': '1' });
  await openRoll(page);
  await holdRoll(page);
  await page.waitForTimeout(250);
  await page.locator('.rs-stage').click({ position: { x: 20, y: 20 } });
  await expect(card(page)).toHaveCount(1, { timeout: 400 });
});

test('LEGENDARY pity: the full-screen cutscene says "1 IN X" huge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, {
    'taw.tut.markRolls': '1',
    'taw.markRolls': JSON.stringify({ v: 3, rolls: 600, sinceEpic: 3, sinceLegendary: 59, everEpic: true, starter: true, marks: {}, milestones: [] }),
  });
  await openRoll(page);
  await expect(page.getByTestId('roll-pity')).toContainText('LEGENDARY+ IN ≤ 1');
  await holdRoll(page);
  const cut = page.getByTestId('roll-cutscene');
  await expect(cut).toHaveClass(/is-on/, { timeout: LANDED });
  expect(['legendary', 'mythic', 'secret']).toContain(await cut.getAttribute('data-tier'));
  await page.waitForTimeout(900);
  await expect(page.getByTestId('roll-cutscene-odds')).toHaveText(/^1 IN [\d,.K]+$/);
  const size = await page.getByTestId('roll-cutscene-odds').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(40);
  // ROLL v1: the full reveal stays up ("TAP TO KEEP") until a tap, then the result line is there
  await page.waitForTimeout(1500);
  await expect(cut).toHaveClass(/is-on/);
  await cut.click();
  await expect(cut).not.toHaveClass(/is-on/, { timeout: 2000 });
  await expect(card(page)).toHaveCount(1);
  await expect(page.getByTestId('roll-pity')).toContainText('LEGENDARY+ IN ≤ 60'); // the hard pity is 60 (Andy oct22, 063; GEAR POOL v2 50, was 125)
});

test('AUTO ROLL "until EPIC or better" stops on an EPIC+', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, {
    'taw.tut.markRolls': '1',
    // EPIC pity 3 rolls away: at most three spins (first-time marks still play the full reveal)
    'taw.markRolls': JSON.stringify({ v: 3, rolls: 60, sinceEpic: 7, everEpic: true, starter: true, marks: {}, milestones: [] }),
  });
  await openRoll(page);
  // one AUTO button cycles OFF → EPIC+ → LEGENDARY+ (GEAR POOL v2: no RARE+; the first tap starts rolling)
  await page.getByTestId('roll-auto').click();
  await expect(page.getByTestId('roll-auto')).toHaveAttribute('data-target', 'epic');
  await expect(page.getByTestId('roll-auto')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('roll-auto')).toHaveAttribute('aria-pressed', 'false', { timeout: 20000 });
  expect(['epic', 'legendary', 'mythic', 'secret']).toContain(await card(page).getAttribute('data-tier'));
});

test('AUTO ROLL spends GEMS and stops when they run out (never touches wins)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, {
    'taw.tut.markRolls': '1',
    // 25 gems = two paid rolls; EPIC pity far away and "until SECRET" so only the gems can stop it
    'taw.gems': JSON.stringify({ v: 1, bal: 25, peak: 12, streak: 0, mig: 1 }),
    // skipBelow SECRET (stored — no stepper since the ONE auto control, Andy oct11) so the two rolls go fast
    'taw.markRolls': JSON.stringify({ v: 1, rolls: 1, sinceEpic: 0, everEpic: true, starter: true, marks: {}, milestones: [], skipBelow: 'secret' }),
  });
  await openRoll(page);
  // AUTO cycled to its highest target (LEGENDARY+)
  for (let i = 0; i < 2; i += 1) await page.getByTestId('roll-auto').click(); // → LEGENDARY+ (OFF → EPIC+ → LEGENDARY+)
  await expect(page.getByTestId('roll-auto')).toHaveAttribute('aria-pressed', 'false', { timeout: 20000 });
  const after = await page.evaluate(() => ({
    gems: JSON.parse(localStorage.getItem('taw.gems')).bal,
    wins: localStorage.getItem('taw.wins'),
    rolls: JSON.parse(localStorage.getItem('taw.markRolls')).rolls,
  }));
  // The roll is random, so AUTO stops for one of two honest reasons: the gems ran out, or a LEGENDARY+ landed (AUTO's
  // top target). A duplicate also pays gems back (gear v4 DUPE_GEMS: rare 5), so the end balance varies with the draw.
  // What must ALWAYS hold: never negative, never wins — and when it stopped short, the shortfall shown is the real one.
  expect(after.gems).toBeGreaterThanOrEqual(0);
  // main 8ef41de3 (#596) failed here on a LEGENDARY (MONSOON) landing with 5 gems left: AUTO stopped on its target, so no
  // shortfall is shown — only a stop with NO top-target hit (and no chase drop) owes the −X
  if (after.gems < 10 && !(await stoppedOnHit(page))) {
    const need = String(10 - after.gems);
    await expect(page.locator('.rs-msg')).toHaveAttribute('data-need', need);
    await expect(page.locator('.rs-need')).toHaveText(`−${need}`);
  }
  // the wins only ever GAIN here (the INDEX rewards pay wins) — they never paid for a roll
  expect(Number(after.wins)).toBeGreaterThanOrEqual(50000000);
  // at least one paid roll happened (25 gems, 10 a roll; a worn double-roll perk can add a free extra each)
  expect(after.rolls).toBeGreaterThanOrEqual(2);
  await expect(page.locator('.rs-sub .gem-count')).toHaveAttribute('data-gems', String(after.gems));
});

test('ONE auto control: AUTO is the only option on the roll screen (no SKIP stepper), 44px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, { 'taw.tut.markRolls': '1' });
  await openRoll(page);
  await expect(page.getByTestId('roll-auto')).toBeVisible();
  await expect(page.getByTestId('roll-skip')).toHaveCount(0);
  const r = await page.getByTestId('roll-auto').boundingBox();
  expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
});

test('short balance: the press shows −X + gem (never a silent grey button) — a huge wins balance never buys a roll', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, {
    'taw.tut.markRolls': '1',
    'taw.wins': '50000000',
    'taw.gems': JSON.stringify({ v: 1, bal: 4, peak: 12, streak: 0, mig: 1 }),
    'taw.markRolls': JSON.stringify({ v: 1, rolls: 1, starter: true, marks: {}, milestones: [] }),
  });
  await page.goto('/?portal=1');
  await menuReady(page);
  // the MARKS dot means "a roll is affordable": 4 gems, the starter spent → no dot
  await expect(page.locator('.hp-nav.is-gears .kb-rdot')).toHaveCount(0); // v2 menu: the GEARS rail button (ROLL + INDEX)'s dot
  await page.locator('.hp-nav.is-gears:visible').first().click(); // v2 menu: the GEARS rail button (ROLL + INDEX)
  await page.locator('.rs-overlay').waitFor();
  await holdRoll(page);
  await expect(page.locator('.rs-msg')).toHaveAttribute('data-need', '6');
  await expect(page.locator('.rs-need')).toHaveText('−6');
  await expect(page.locator('.rs-sr')).toHaveText('NEED 6 MORE GEMS'); // screen readers still get the sentence
  await expect(card(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('taw.wins'))).toBe('50000000');
});

test('GEMS on the menu: icon + count under the wins pill; the ROLL dot only when a roll is affordable', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, {
    'taw.tut.markRolls': '1',
    'taw.gems': JSON.stringify({ v: 1, bal: 12, peak: 12, streak: 0, mig: 1 }),
    'taw.markRolls': JSON.stringify({ v: 1, rolls: 1, starter: true, marks: {}, milestones: [] }),
  });
  await page.goto('/?portal=1');
  await menuReady(page);
  const chip = page.locator('.menu-gems-chip:visible').first();
  // v2 menu: the kit's GEMS pill (KitPill) in the left rail, its gem the kit icon; the dot rides ROLL
  await expect(chip).toHaveAttribute('data-value', '12');
  await expect(chip.locator('.kit-icon[data-icon="gems"]')).toHaveCount(1);
  await expect(page.locator('.hp-nav.is-gears .kb-rdot').first()).toBeAttached();
  // it is in the bar cluster, not a fixed element of its own
  expect(await chip.evaluate((el) => getComputedStyle(el).position)).not.toBe('fixed');
});

test('reduced motion: straight to the result card, no reel animation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page, { 'taw.tut.markRolls': '1' });
  await openRoll(page);
  await holdRoll(page);
  await expect(card(page)).toHaveCount(1, { timeout: 300 });
  // the REEL never moves (the app-wide press squash on the ROLL button itself — shallow under reduced motion,
  // juice/motion.js — is button feedback, not the reveal)
  const reelAnims = await page.evaluate(() => document.getAnimations().filter((a) => {
    const el = a.effect && a.effect.target;
    return el && el.closest && el.closest('.rs-stage') && a.playState === 'running';
  }).length);
  expect(reelAnims).toBe(0);
});

for (const [w, h] of [[360, 640], [390, 844], [1366, 657]]) {
  test(`${w}x${h}: the reel plays and lands, nothing sticks out, the card never covers ROLL`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await seed(page, { 'taw.tut.markRolls': '1' });
    await openRoll(page);
    await holdRoll(page);
    await expect(card(page)).toHaveCount(1, { timeout: LANDED });
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(sw).toBeLessThanOrEqual(w);
    // measure the RESTING layout: the result line pops in with a 550 ms overshoot (rs-pop), and a box read mid-pop
    // under load was ~10px taller than the card ever is at rest (a flake, not a layout bug)
    await card(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))));
    const c = await card(page).boundingBox();
    const r = await page.locator('.rs-roll').boundingBox();
    expect(c.y + c.height).toBeLessThanOrEqual(r.y + 1);
    expect(r.y + r.height).toBeLessThanOrEqual(h);
  });
}

test('coming back from the INDEX never replays the last reveal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, { 'taw.tut.markRolls': '1' });
  await openRoll(page);
  await holdRoll(page);
  await expect(card(page)).toHaveCount(1, { timeout: LANDED });
  await page.waitForTimeout(4200);
  await keepReveal(page);
  await page.getByTestId('roll-index').click();
  await page.locator('.mx-panel').waitFor();
  await page.locator('.mx-close').click();
  await expect(page.locator('.rs-overlay')).toBeVisible();
  await page.waitForTimeout(200);
  expect(await rollUiAnims(page)).toBe(0);
  await expect(page.getByTestId('roll-cutscene')).not.toHaveClass(/is-on/);
});

test('INDEX opens the MARKS INDEX and closes back to the ROLL screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, { 'taw.tut.markRolls': '1' });
  await openRoll(page);
  await holdRoll(page);
  await expect(card(page)).toHaveCount(1, { timeout: LANDED });
  await keepReveal(page);
  await page.getByTestId('roll-index').click();
  await page.locator('.mx-panel').waitFor();
  // NO AUTO-EQUIP (Andy oct16): nothing worn → the rolled gear is collected but NOT worn
  await expect(page.locator('.mx-tile.is-on')).toHaveCount(0);
  await page.locator('.mx-close').click();
  await expect(page.locator('.rs-overlay')).toBeVisible();
  await page.locator('.rs-close').click();
  await expect(page.locator('.rs-overlay')).toHaveCount(0);
});

test('ROLL vs INDEX never mix (Andy oct5): INDEX has no REPLAY / roll / pity / gems; ROLL has no prose', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, { 'taw.tut.markRolls': '1' });
  await openRoll(page);
  await holdRoll(page);
  await expect(card(page)).toHaveCount(1, { timeout: LANDED });
  // the result card: the ★ pip graphic, never the "7/10 → ★3" sentence
  await expect(card(page)).not.toContainText('→');
  // the auto-roll settings are compact — no UNTIL / OR BETTER / SKIP REVEALS BELOW captions
  const controls = await page.locator('.rs-controls').innerText();
  expect(controls).not.toMatch(/UNTIL|OR BETTER|REVEALS BELOW/);
  const markId = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('taw.markRolls')).marks)[0]);
  await keepReveal(page);
  await page.getByTestId('roll-index').click();
  await page.locator('.mx-panel').waitFor();
  await expect(page.locator('.mx-overlay .rs-roll, .mx-overlay [data-testid="roll-pity"], .mx-overlay .gem-count')).toHaveCount(0);
  // ROLL v1 / R2 oct8 #5: the card face is data only and NOTHING sits under a card — the "7/10 → ★3" progress line
  // lives in the detail sheet (rarity is colour, dupes are the card's own ×N)
  await expect(page.locator('.mx-grid .mx-pips-text')).toHaveCount(0);
  await expect(page.locator('.mx-tile').filter({ hasText: '→' })).toHaveCount(0);
  await expect(page.locator('.mx-grid .mx-tile-next')).toHaveCount(0);
  await page.locator(`.mx-tile[data-mark="${markId}"]`).click();
  await expect(page.locator('.mx-sheet')).toBeVisible();
  await expect(page.locator('.mx-replay')).toHaveCount(0);
});

// SEASON 2 (P6, ?season2=1 — progression-v3.md "75 gems a roll"): the same ROLL screen at the v3 price. The season keeps
// its own gems (taw.s2.gems); the live save's taw.gems is never read or charged. AUTO ROLL is the R1 unlock (FINAL).
const S2_GEMS = (bal) => JSON.stringify({ v: 1, bal, peak: 12, streak: 0, mig: 1 });
const S2_STARTED = JSON.stringify({ v: 2, rolls: 3, sinceEpic: 3, sinceLegendary: 3, everEpic: true, starter: true, marks: {}, milestones: [], skipBelow: 'secret' });
const s2Store = (page) => page.evaluate(() => ({
  s2: JSON.parse(localStorage['taw.s2.gems'] || '{}').bal,
  live: JSON.parse(localStorage['taw.gems'] || '{}').bal, // named access = the RAW season-1 key
  rolls: JSON.parse(localStorage['taw.markRolls'] || '{}').rolls,
}));

test('SEASON2: a roll costs 75 gems — charged once from the season-2 wallet, the live wallet untouched', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, { 'taw.tut.markRolls': '1', 'taw.s2.gems': S2_GEMS(100), 'taw.s2.rebirths': '2', 'taw.markRolls': S2_STARTED });
  await openRoll(page, '&season2=1');
  const roll = page.locator('.rs-roll');
  await expect(roll).toHaveText(/^ROLL\s*75$/);
  await expect(roll).toHaveAttribute('aria-label', 'ROLL · 75 GEMS');
  await expect(page.locator('.rs-sub .gem-count')).toHaveAttribute('data-gems', '100');
  await holdRoll(page);
  await expect(card(page)).toHaveCount(1, { timeout: LANDED }); // landed (a state, not a fixed wait)
  await keepReveal(page);
  const st = await s2Store(page);
  expect(st.s2).toBe(25); // exactly one 75-gem charge
  expect(st.live).toBe(1000); // the season-1 balance is never charged
  expect(st.rolls).toBe(4);
  await expect(page.locator('.rs-sub .gem-count')).toHaveAttribute('data-gems', '25');
  // 25 < 75: the next press shows the gap, charges nothing, rolls nothing
  await holdRoll(page);
  await expect(page.locator('.rs-need')).toHaveText('−50');
  expect(await s2Store(page)).toEqual(st);
});

test('SEASON2: AUTO ROLL is locked before R1: a tap rolls nothing and charges nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, { 'taw.tut.markRolls': '1', 'taw.s2.gems': S2_GEMS(150), 'taw.s2.rebirths': '0', 'taw.markRolls': S2_STARTED });
  await openRoll(page, '&season2=1');
  const auto = page.getByTestId('roll-auto');
  await expect(auto).toHaveText('AUTO · R1');
  await expect(auto).toHaveAttribute('aria-disabled', 'true');
  await auto.click({ force: true }); // a real tap on the locked button (aria-disabled): it must do nothing
  await page.waitForTimeout(600);
  await expect(auto).toHaveAttribute('aria-pressed', 'false');
  const st = await s2Store(page);
  expect(st.s2).toBe(150);
  expect(st.rolls).toBe(3);
});

test('SEASON2 at R1+: AUTO ROLL spends 75 a roll and stops when the season-2 gems run out', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, { 'taw.tut.markRolls': '1', 'taw.s2.gems': S2_GEMS(160), 'taw.s2.rebirths': '2', 'taw.markRolls': S2_STARTED });
  await openRoll(page, '&season2=1');
  const auto = page.getByTestId('roll-auto');
  await expect(auto).toHaveText('AUTO: OFF');
  for (let i = 0; i < 3; i += 1) await auto.click(); // → LEGENDARY+: only the gems (or a LEGENDARY+) stop it
  await expect(auto).toHaveAttribute('aria-pressed', 'false', { timeout: 30000 });
  await keepReveal(page);
  const st = await s2Store(page);
  // 160 = two rolls (or one, if the first already hit LEGENDARY+); never negative, never the live wallet
  expect([10, 85]).toContain(st.s2);
  expect(st.live).toBe(1000);
  expect(st.rolls).toBe(3 + (160 - st.s2) / 75);
});

// gear card v4 (Andy oct11 "have a rate icon … popup"): the odds are behind RATES, read from the roll's own table
test('RATES opens your next roll\'s odds per tier; Esc closes it and leaves the ROLL screen up', async ({ page }) => {
  await seed(page, { 'taw.tut.markRolls': '1' });
  await openRoll(page);
  await page.getByTestId('roll-rates').click();
  const pop = page.getByTestId('roll-rates-pop');
  await expect(pop).toBeVisible();
  await expect(pop.locator('.rs-rates-row')).toHaveCount(5);
  await expect(pop.locator('.rs-rates-row[data-tier="secret"] .rs-rates-odds')).toHaveText(/^1 IN [\d,.KM]+$/);
  await expect(pop.locator('.rs-rates-row[data-tier="rare"] .rs-rates-odds')).toHaveText(/^[\d.]+%$/); // never "1 IN 1"
  // nov3 (design research move 6): the popup sits ON TOP — it used to render behind the reel panel, "visible" yet unseen
  const onTop = await pop.evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && e.contains(t); });
  expect(onTop, 'nothing covers the odds').toBe(true);
  // …and it states the pity guarantees
  await expect(pop.getByTestId('roll-rates-pity')).toContainText(/EPIC\+ WITHIN \d+ ROLLS?/);
  await expect(pop.getByTestId('roll-rates-pity')).toContainText(/LEGENDARY\+ WITHIN \d+ ROLLS?/);
  const box = await pop.locator('.rs-rates-x').boundingBox();
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  await expect(page.locator('.rs-overlay')).toBeVisible();
});

// OVERLAP AUDIT (oct29): RATES sat in the top row beside INDEX — at 1024 the EQUIPPED pill lay over it (a click timed
// out: the pill took it), at 360 it was pushed off-canvas behind the gems pill and focusing it scrolled the ROLL screen
// sideways. RATES now lives in the options cluster with AUTO. At each size: it is on screen, nothing covers it, a real
// click opens the odds, the screen never scrolls sideways, and the top row + controls are overlap-free.
for (const vp of [{ width: 1024, height: 768 }, { width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1366, height: 768 }, { width: 1280, height: 551 }]) {
  test(`@${vp.width}x${vp.height} overlap audit: RATES is on screen, uncovered, and opens with a real click`, async ({ page }) => {
    await page.setViewportSize(vp);
    await seed(page, {
      'taw.tut.markRolls': '1',
      'taw.markRolls': JSON.stringify({ v: 4, rolls: 48, sinceEpic: 2, sinceLegendary: 9, everEpic: true, starter: true, marks: { 'mk-thunderclap': { n: 1, first: 1 }, 'mk-brainstorm': { n: 2, first: 2 } }, milestones: [] }),
      'taw.mark': 'mk-thunderclap',
    });
    await openRoll(page);
    await page.waitForTimeout(400);
    const rates = page.getByTestId('roll-rates');
    const box = await rates.boundingBox();
    expect(box.x, 'RATES inside the screen (left)').toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, 'RATES inside the screen (right)').toBeLessThanOrEqual(vp.width);
    expect(box.y + box.height, 'RATES inside the screen (bottom)').toBeLessThanOrEqual(vp.height);
    expect(Math.min(box.width, box.height), 'RATES is a 44px target').toBeGreaterThanOrEqual(44);
    const onTop = await rates.evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); });
    expect(onTop, 'nothing covers RATES').toBe(true);
    await expectNoLayoutDefects(expect, page, `roll ${vp.width}x${vp.height} top row`, { scope: '.rs-top' });
    await expectNoLayoutDefects(expect, page, `roll ${vp.width}x${vp.height} controls`, { scope: '.rs-controls' });
    await rates.focus();
    expect(await page.evaluate(() => [document.scrollingElement.scrollLeft, document.querySelector('.rs-overlay').scrollLeft]), 'focusing RATES scrolls nothing sideways').toEqual([0, 0]);
    await rates.click({ timeout: 5000 });
    await expect(page.getByTestId('roll-rates-pop')).toBeVisible();
  });
}
