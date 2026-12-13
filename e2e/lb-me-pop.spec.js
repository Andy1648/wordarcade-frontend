// e2e/lb-me-pop.spec.js (dec12) — YOUR row's entrance pop never pushes the tilted row past the scroll box's sides.
//
// The board's scroll box clips sideways (overflow-x hidden). YOUR row sits 3px inside it with a -1deg tilt; the entrance
// pop used to scale the ROW (1.018, twice), which grew its tilted corners 1-2px past the box for the beat — shaved border
// at 1280x720 / 1093x614. The pop now scales the row's CELLS; the plate only tilts. This samples every frame of the open.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';


const SECRET = 'c4'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const row = (id, username, o) => ({ id, username, level: 10, rebirths: 0, stars: 0, lifetime_words: 500, lifetime_letters: 2500, wins_per_word: 10, econ: 13, submitted_at: FUTURE, ...o });
const TOURS = Object.fromEntries(['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier'].map((k) => [`taw.tut.${k}`, '1']));
const HEROES = ['riot', 'glitch', 'hype', 'brawl', 'hex', 'drake', 'riot-elite'];
const OWN = ['mk-hydra', 'mk-origin', 'mk-singularity', 'mk-kraken', 'mk-leviathan'];

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue()); // real Bungee: the fallback hides overflow
  const rows = [row('a', 'ALPHA', { stars: 1, level: 5 }), row('b', 'BRAVO', { rebirths: 9, level: 900 }), row('c', 'CHARLIE', { rebirths: 7, level: 100 }), row('me', 'NOBUFFCOOKIES', { level: 60, rebirths: 3 })];
  await mockBoard(page, [], { caps: true, shared: { rows, secrets: new Map([[SECRET, 'me']]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
  const marks = {};
  OWN.forEach((id, i) => { marks[id] = { n: 3, first: 1 + i }; });
  await page.addInitScript((seed) => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    if (sessionStorage.getItem('mp.seeded')) return;
    sessionStorage.setItem('mp.seeded', '1');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  }, {
    ...TOURS, 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seen.patch': PATCH_ID, 'taw.s2.heroes.gf4': '1', 'taw.s2.heroes.gf': '1',
    'taw.rollsOn': '1', 'taw.marksRevealed': '1',
    'taw.lb.profile': JSON.stringify({ id: 'me', username: 'NOBUFFCOOKIES' }), 'taw.lb.secret': SECRET, 'taw.econ': '12',
    'taw.s2.xp': JSON.stringify({ lv: 60, f: 0.4, rc: 3, v: 10 }), 'taw.s2.rebirths': '3', 'taw.s2.wins': '250000',
    'taw.s2.gems': JSON.stringify({ bal: 4800, mig: 1 }),
    'taw.markRolls': JSON.stringify({ v: 3, rolls: 999, sinceEpic: 0, sinceLegendary: 0, everEpic: true, starter: true, marks, milestones: [] }),
    'taw.permanentMarks': JSON.stringify(OWN), 'taw.mark': 'mk-leviathan',
    'taw.main': 'drake', 'taw.s2.heroes': JSON.stringify(HEROES),
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.evaluate(() => document.fonts.ready);
}

for (const [w, h] of [[1280, 720], [1093, 614], [1366, 768]]) {
  test(`${w}x${h}: YOUR row stays inside the board's sides for its whole entrance, and its cells pop`, async ({ page }) => {
    await boot(page, w, h);
    await page.evaluate(() => {
      window.__pop = { worst: Infinity, cellAnims: 0, rowScaled: false, frames: 0 };
      const tick = () => {
        const r = document.querySelector('.lb2-scroll .lb2-row.is-me');
        if (r) {
          if (!window.__popEnd) window.__popEnd = performance.now() + 3500; // the pop: 500 ms delay + 2 x 750 ms
          const box = r.closest('.lb2-scroll').getBoundingClientRect();
          const b = r.getBoundingClientRect();
          const p = window.__pop;
          p.frames++;
          p.worst = Math.min(p.worst, b.left - box.left, box.right - b.right);
          if ([...r.children].some((c) => c.getAnimations().some((a) => a.playState === 'running'))) p.cellAnims++;
          const t = getComputedStyle(r).transform; const m = new DOMMatrixReadOnly(t === 'none' ? undefined : t);
          if (Math.hypot(m.a, m.b) > 1.001) p.rowScaled = true;
        }
        if (!window.__popEnd || performance.now() < window.__popEnd) requestAnimationFrame(tick);
      };
      window.__popEnd = 0;
      requestAnimationFrame(tick);
    });
    await navControl(page, 'leaderboard').click();
    await page.waitForFunction(() => window.__popEnd && performance.now() >= window.__popEnd, null, { timeout: 30_000 });
    const pop = await page.evaluate(() => window.__pop);
    expect(pop.frames, 'sampled the open').toBeGreaterThan(20);
    expect(pop.rowScaled, `the tilted row itself never scales (${JSON.stringify(pop)})`).toBe(false);
    expect(pop.cellAnims, 'the pop still plays, on the cells').toBeGreaterThan(0);
    expect(pop.worst, `closest the row's corners came to the box's sides (${JSON.stringify(pop)})`).toBeGreaterThanOrEqual(0);
  });
}
