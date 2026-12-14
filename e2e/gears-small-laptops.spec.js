// e2e/gears-small-laptops.spec.js (dec14 GEARS sweep) — the roll screen on the two laptop sizes the sweeps had missed:
// a 1093x614 Chromebook and a 1280x720 laptop, with a rich save and a LEGENDARY+ ticket waiting:
//   - the reel's cards and the result line stay INSIDE the reel panel's frame (1093x614: the CSS 187px cards ran up over
//     INDEX / EQUIPPED / gems — the height fit ran only at >= 1200px wide; 1280x720: the fit measured before the ticket
//     offer landed and grew the controls, so the band ran 8px over the panel's top and the result line 10px past its bottom);
//   - OPEN LEGENDARY+ ROLL stays in its column (1093: nowrap ~410px in a ~330px column, over ROLL);
//   - nothing on the screen overlaps, leaves the window or reads under 13px.
// SHOTS=<dir> saves the pictures.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady } from './support/menu.js';
import { fitProblems } from './support/fitProblems.js';

const SECRET = 'a7'.repeat(24);
const TID = '2b6f5a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b';
const core = fs.readFileSync('src/progress/markRollsCore.js', 'utf8');
const ALL = [...new Set(core.match(/'mk-[a-z0-9-]+'/g))].map((x) => x.slice(1, -1));

async function boot(page, w, h, rich) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  const me = { id: 'me', username: 'GEARME', level: rich ? 80 : 3, rebirths: rich ? 12 : 0, lifetime_words: 100 };
  await mockBoard(page, [], { caps: true, econ: true, boardEcon: true, season2: true, shared: { rows: [me], secrets: new Map([[SECRET, 'me']]), saves: new Map() } }).catch(() => {});
  let spent = false;
  await page.route('**/rpc/lb_tickets', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tickets: spent ? [] : [{ id: TID, tier: 'legendary', state: 'owned', source: 'streak' }], streak: null }) }));
  await page.route('**/rpc/lb_ticket_roll', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, ticket: TID, tier: 'legendary', pick: { mark: 'mk-eclipse', tier: 'mythic', shiny: false } }) }));
  await page.route('**/rpc/lb_ticket_claim', (r) => { spent = true; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, ticket: TID }) }); });
  const marks = {};
  if (rich) ALL.forEach((id, i) => { marks[id] = { n: 9, first: 1 + i }; });
  await page.addInitScript(({ marks, rich, secret }) => {
    if (sessionStorage.getItem('gs.seeded')) return;
    sessionStorage.setItem('gs.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    const set = {
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.lb.profile': JSON.stringify({ id: 'me', username: 'GEARME' }), 'taw.lb.secret': secret,
      'taw.s2.xp': JSON.stringify(rich ? { lv: 87, f: 0.6, rc: 12, v: 10 } : { lv: 3, f: 0.1, rc: 0, v: 10 }), 'taw.s2.rebirths': rich ? '12' : '0',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: rich ? 9_840_250 : 0, peak: 60, streak: 3, mig: 1 }),
      'taw.markRolls': JSON.stringify({ v: 3, rolls: rich ? 9600 : 0, sinceEpic: 3, sinceLegendary: 59, everEpic: rich, starter: true, marks, milestones: [] }),
    };
    if (rich) { set['taw.permanentMarks'] = JSON.stringify(Object.keys(marks)); set['taw.mark'] = 'mk-singularity'; }
    for (const [k, v] of Object.entries(set)) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  }, { marks, rich, secret: SECRET });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  page.setDefaultTimeout(15_000);
}

const SH = process.env.SHOTS;
for (const [w, h] of [[1093, 614], [1280, 720]]) {
  test(`${w}x${h}: the reel and its result line sit inside the panel; the ticket stays off ROLL; nothing overlaps`, async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page, w, h, true);
    await page.locator('[data-nav="gears"]:visible').first().click();
    await page.locator('.rs-roll').waitFor({ timeout: 40_000 });
    await page.getByTestId('roll-ticket').waitFor({ timeout: 20_000 });
    await page.waitForTimeout(1200);
    if (SH) await page.screenshot({ path: `${SH}/${w}x${h}-roll.png` });
    const m = await page.evaluate(() => {
      const st = document.querySelector('.rs-stage');
      const s = st.getBoundingClientRect();
      const bw = parseFloat(getComputedStyle(st).borderTopWidth);
      const cells = [...document.querySelectorAll('.rs-cell')].map((c) => c.getBoundingClientRect()).filter((r) => r.width);
      const slot = document.querySelector('.rs-result-slot').getBoundingClientRect();
      const roll = document.querySelector('.rs-roll').getBoundingClientRect();
      const tk = document.querySelector('[data-testid="roll-ticket"]').getBoundingClientRect();
      const top = document.querySelector('.rs-top').getBoundingClientRect();
      return { inTop: s.top + bw, inBot: s.bottom - bw, cTop: Math.min(...cells.map((r) => r.top)), cBot: Math.max(...cells.map((r) => r.bottom)), slotBot: slot.bottom, barBot: top.bottom,
        overlap: Math.max(0, Math.min(roll.right, tk.right) - Math.max(roll.left, tk.left)) * Math.max(0, Math.min(roll.bottom, tk.bottom) - Math.max(roll.top, tk.top)), tkR: tk.right, vw: innerWidth };
    });
    expect(m.cTop, `the reel's cards start under the panel's top frame (${JSON.stringify(m)})`).toBeGreaterThanOrEqual(m.inTop - 1);
    expect(m.cTop, 'the cards never reach up over the top bar').toBeGreaterThan(m.barBot);
    expect(m.cBot, 'the cards end above the panel bottom').toBeLessThanOrEqual(m.inBot + 1);
    expect(m.slotBot, 'the result line stays inside the panel').toBeLessThanOrEqual(m.inBot + 1);
    expect(m.overlap, 'OPEN … ROLL does not lie on ROLL').toBe(0);
    expect(m.tkR, 'the ticket button stays on screen').toBeLessThanOrEqual(m.vw);
    const probs = await page.evaluate(fitProblems, { rootSel: '.rs-overlay', minFont: 13 });
    expect(probs).toEqual([]);
  });
}
