// e2e/open-cost.spec.js (dec12 Chromebook pass, slow opens) — the GEARS and LEADERBOARD opens don't do avoidable work.
//
// Profiled at 1366x768, CPU 4x (a school Chromebook). Images were NOT the cost (every decode on these opens totals
// < 0.25 s; no image is decoded at more than ~6x its shown size except shared league seals, decoded once). The cost was:
//  1. GEARS reel: the 33 offscreen pool cards mounted in ONE task right after first paint, and the band's PC FILL
//     stripped + re-set its card size (two full restyles of the track). Now the pool grows in idle steps and the fit
//     reads the CSS size off the stage.
//  2. LEADERBOARD: ~30 of ~40 rows sit outside the scroll box, each with a masked seal shine layer. They are
//     content-visibility: auto now (YOUR row excluded — its tilt + shadow overflow the row).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

const SECRET = 'c5'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const row = (id, username, o) => ({ id, username, level: 10, rebirths: 0, stars: 0, lifetime_words: 500, lifetime_letters: 2500, wins_per_word: 10, econ: 13, submitted_at: FUTURE, ...o });
const TOURS = Object.fromEntries(['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier'].map((k) => [`taw.tut.${k}`, '1']));
const OWN = ['mk-hydra', 'mk-origin', 'mk-singularity', 'mk-kraken', 'mk-leviathan'];

async function boot(page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/umami.is/**', (r) => r.abort());
  await installBackendMock(page);
  const rows = [row('a', 'ALPHA', { stars: 1, level: 5 }), row('b', 'BRAVO', { rebirths: 9, level: 900 }), row('me', 'NOBUFFCOOKIES', { level: 60, rebirths: 3 })];
  for (let i = 0; i < 40; i++) rows.push(row(`r${i}`, `PLAYER_${i}`, { level: 40 + i, rebirths: 4 })); // they outrank you: YOUR entry is a ROW, not a podium seat
  await mockBoard(page, [], { caps: true, shared: { rows, secrets: new Map([[SECRET, 'me']]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
  const marks = {};
  OWN.forEach((id, i) => { marks[id] = { n: 3, first: 1 + i }; });
  await page.addInitScript((seed) => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    window.__TAW_NO_CONTRACTS = true;
    if (sessionStorage.getItem('oc.seeded')) return;
    sessionStorage.setItem('oc.seeded', '1');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  }, {
    ...TOURS, 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.seen.patch': PATCH_ID,
    'taw.s2.heroes.gf4': '1', 'taw.s2.heroes.gf': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1', wa_has_played: '1',
    'taw.lb.profile': JSON.stringify({ id: 'me', username: 'NOBUFFCOOKIES' }), 'taw.lb.secret': SECRET, 'taw.econ': '12',
    'taw.s2.xp': JSON.stringify({ lv: 60, f: 0.4, rc: 3, v: 10 }), 'taw.s2.rebirths': '3', 'taw.s2.wins': '250000',
    'taw.s2.gems': JSON.stringify({ bal: 4800, mig: 1 }),
    'taw.markRolls': JSON.stringify({ v: 3, rolls: 999, sinceEpic: 0, sinceLegendary: 0, everEpic: true, starter: true, marks, milestones: [] }),
    'taw.permanentMarks': JSON.stringify(OWN), 'taw.mark': 'mk-leviathan',
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
}

test('LEADERBOARD open: offscreen rows are skipped, YOUR row is not, a scrolled-to row renders', async ({ page }) => {
  await boot(page);
  await navControl(page, 'leaderboard').click();
  await expect(page.locator('.lb2-scroll .lb2-row').nth(30)).toBeAttached();
  await page.waitForTimeout(1500);

  const cv = await page.evaluate(() => [...document.querySelectorAll('.lb2-scroll .lb2-row')].map((r) => ({ me: r.classList.contains('is-me'), cv: getComputedStyle(r).contentVisibility })));
  expect(cv.length).toBeGreaterThan(20);
  expect(cv.filter((r) => !r.me).every((r) => r.cv === 'auto'), 'offscreen-capable rows skip rendering').toBe(true);
  expect(cv.filter((r) => r.me), 'YOUR entry is a scroll row').toHaveLength(1);
  expect(cv.filter((r) => r.me).every((r) => r.cv !== 'auto'), 'YOUR row keeps its overflow').toBe(true);

  // a row scrolled into view renders (content-visibility skips only what is off-screen)
  await page.locator('.lb2-scroll').evaluate((e) => { e.scrollTop = e.scrollHeight; });
  const last = page.locator('.lb2-scroll .lb2-row:not(.is-me)').last();
  await expect(last.locator('.lb2-name')).toBeVisible();
  expect((await last.locator('.lb2-name').boundingBox()).width).toBeGreaterThan(20);
});

test('GEARS open: the reel pool grows in small idle steps, never 33 cards in one task', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    window.__pool = [];
    const tick = () => { window.__pool.push(document.querySelectorAll('.rs-cell .mc').length); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await navControl(page, 'gears').first().click();
  await page.locator('.rs-overlay').waitFor();
  await expect.poll(() => page.locator('.rs-cell .mc').count(), { timeout: 15000 }).toBe(44);
  const seen = await page.evaluate(() => window.__pool.filter((n, i, a) => i === 0 || n !== a[i - 1]));
  const grown = seen.slice(seen.findIndex((n) => n > 0));
  expect(grown[0], `cards on the first frame (${seen.join('→')})`).toBeLessThanOrEqual(11);
  const steps = grown.slice(1).map((n, i) => n - grown[i]).filter((d) => d > 0);
  expect(Math.max(...steps), `largest single mount step (${seen.join('→')})`).toBeLessThanOrEqual(10);
  // the band keeps its PC-fill card size (the fit no longer strips it to the CSS size and back)
  const cw = await page.locator('.rs-win').evaluate((w) => w.style.getPropertyValue('--cw'));
  expect(cw === '' || /^\d+px$/.test(cw)).toBe(true);
});
