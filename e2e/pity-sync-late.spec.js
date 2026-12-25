// e2e/pity-sync-late.spec.js — dec25: a LATE lb_pity reply never wins. The ROLL screen reads the server's pity when it
// opens (047); a quick first roll that lands before that reply already counted from the server's newer number (lb_roll
// carries it), so the reply — read before the roll — must be dropped, never set the countdown one roll back.
// Deterministic: the lb_pity route is HELD until the roll has landed, then answers with the pre-roll counters.
import { test, expect } from '@playwright/test';
import { holdRoll } from './support/roll.js';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady } from './support/menu.js';

const SECRET = 'c5'.repeat(24);
const PICK = 'mk-scholar'; // PENCIL, a RARE (a real ROLL_MARKS id — an unknown one rolls locally instead)

test('a late lb_pity reply (read before the first roll) does not set the countdown back', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await installBackendMock(page);
  const me = { id: 'me', username: 'LATEPITY', level: 30, rebirths: 0, stars: 0, lifetime_words: 100 };
  await mockBoard(page, [], { caps: true, econ: true, boardEcon: true, season2: true, shared: { rows: [me], secrets: new Map([[SECRET, 'me']]), saves: new Map() } }).catch(() => {});
  let release;
  const gate = new Promise((r) => { release = r; });
  let pityAsked = 0;
  await page.route('**/rpc/lb_pity', async (route) => {
    pityAsked += 1;
    await gate; // held on the wire until the first roll has landed
    // the server's counters as they were BEFORE that roll (the roll moved them to 4 / 21)
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, since_epic: 3, since_leg: 20, rolls: 40 }) });
  });
  let seq = 0;
  await page.route('**/rpc/lb_roll', (route) => {
    seq += 1;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, seq, picks: [{ mark: PICK, tier: 'rare', shiny: false }], since_epic: 3, since_leg: 20 }) });
  });
  await page.route('**/rpc/lb_roll_claim', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }));
  await page.addInitScript(({ secret }) => {
    if (sessionStorage.getItem('pl.seeded')) return;
    sessionStorage.setItem('pl.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'me', username: 'LATEPITY' }));
    localStorage.setItem('taw.lb.secret', secret);
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 30, f: 0.2, rc: 0, v: 10 }));
    localStorage.setItem('taw.s2.gems', JSON.stringify({ bal: 5000, mig: 1 }));
    localStorage.setItem('taw.marksRevealed', '1');
    localStorage.setItem('taw.markRolls', JSON.stringify({ v: 3, rolls: 40, sinceEpic: 9, sinceLegendary: 20, everEpic: true, starter: true, marks: {}, milestones: [] }));
  }, { secret: SECRET });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.locator('.hp-nav.is-gears:visible').first().click();
  await page.locator('.rs-overlay').waitFor();
  await expect.poll(() => pityAsked, { timeout: 5000 }).toBeGreaterThan(0); // asked on open, reply held

  const pity = page.getByTestId('roll-pity');
  await holdRoll(page);
  // the reel lands once its slow-down art is decoded (reelPlan HOLD_CAP_MS, 12 s on a stalled line) + the 2.4 s spin; a loaded box adds seconds on top
  const result = page.locator('[data-testid="mark-roll-result"]');
  await expect(result).toHaveCount(1, { timeout: 25000 });
  await expect(result).toContainText('PENCIL'); // the server's pick
  // the roll counted from lb_roll's 3 since → 4: EPIC+ IN ≤ 6
  await expect(pity).toContainText('EPIC+ IN ≤ 6');
  const sinceEpic = () => page.evaluate(() => JSON.parse(localStorage.getItem('taw.markRolls')).sinceEpic);
  expect(await sinceEpic()).toBe(4);

  // now the stale reply lands
  const answered = page.waitForResponse('**/rpc/lb_pity');
  release();
  await answered;
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300))); // its handler has run (a parse + one write)
  expect(await sinceEpic()).toBe(4); // pre-fix: 3 — the countdown went one roll back
  await expect(pity).toContainText('EPIC+ IN ≤ 6');
});
