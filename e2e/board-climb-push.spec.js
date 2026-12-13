// e2e/board-climb-push.spec.js: THE CLIMB PUSH (dec12, board-oddities: TOASTER sat at R78 / LV 1 because nothing pushed
// the climb after a rebirth). The board API is MOCKED (boardMock: lb.e2e.invalid, nothing leaves the machine). A player
// whose row the server just rebirthed (R5 / LV 1) loads the menu (the mount push), then climbs. Checks:
//   * the climb reaches the board on its own: one lb_submit3 carrying the new level, ≥ 120 s after the last push;
//   * a REBIRTH is followed by a push within 15-25 s (not 120);
//   * nothing more while nothing changes (an idle menu writes nothing);
//   * a HIDDEN tab never pushes on the timer, however far the level moved;
//   * pagehide sends one last push with fetch keepalive.
// The page clock is Playwright's (page.clock) so the 120 s gaps take no wall time.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady } from './support/menu.js';

const SECRET = 'c'.repeat(48);

async function boot(page) {
  await installBackendMock(page);
  const row = { id: 'me-climb', username: 'Climber', level: 1, rebirths: 5, lifetime_words: 600, lifetime_letters: 3000, wins_per_word: 0, econ: 13, submitted_at: Date.now() - 60000 };
  const shared = { rows: [row], secrets: new Map([[SECRET, row.id]]), saves: new Map() };
  const board = await mockBoard(page, [], { caps: true, shared, econ: true, boardEcon: true, rebirth: { delayMs: 0 }, season2: true });
  const subs = [];
  page.on('request', (r) => {
    if (r.url().includes('/rpc/lb_submit3')) subs.push({ body: JSON.parse(r.postData() || '{}') });
  });
  await page.addInitScript(({ secret, id }) => {
    // every board submit's fetch init, so the spec can see keepalive
    window.__submits = [];
    const real = window.fetch.bind(window);
    window.fetch = (u, init) => {
      if (String(u).includes('/rpc/lb_submit3')) window.__submits.push({ keepalive: !!(init && init.keepalive) });
      return real(u, init);
    };
    if (sessionStorage.getItem('cp.seeded')) return;
    sessionStorage.setItem('cp.seeded', '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    for (const t of ['gems', 'power', 'gears', 'rebirth', 'board', 'keyTier', 'pv10']) localStorage.setItem(`taw.tut.${t}`, '1');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id, username: 'Climber' }));
    localStorage.setItem('taw.lb.secret', secret);
    localStorage.setItem('taw.econ', '12');
    // the season-2 save the server just rebirthed: R5, LV 1
    localStorage.setItem('taw.s2.rebirths', '5');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 1, f: 0, rc: 5, v: 10 }));
    localStorage.setItem('taw.mastery', JSON.stringify({ 'word-bomb': 600 }));
  }, { secret: SECRET, id: row.id });
  await page.clock.install();
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  return { board, subs };
}
const setLevel = (page, lv, rc = 5) => page.evaluate(([l, r]) => {
  localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: l, f: 0, rc: r, v: 10 }));
  localStorage.setItem('taw.s2.rebirths', String(r));
}, [lv, rc]);
const levels = (subs) => subs.map((s) => s.body.p_level);

test('the climb reaches the board ≤ 1 per 120 s; a rebirth is pushed within 25 s; idle writes nothing; hidden never on a timer; pagehide keepalive', async ({ page }) => {
  test.setTimeout(90_000);
  const { subs } = await boot(page);
  // the menu's own mount push (LV 1, R5)
  await expect.poll(() => subs.length, { timeout: 20000 }).toBeGreaterThanOrEqual(1);
  expect(subs[0].body.p_rebirths).toBe(5);
  const mount = subs.length;

  // IDLE: 2 minutes with nothing changed → no write
  await page.clock.runFor(120_000);
  expect(subs.length, 'an idle menu writes nothing').toBe(mount);

  // CLIMB: the level moves → exactly one push carrying it (the gap since the mount push is long past)
  await setLevel(page, 40);
  await page.clock.runFor(11_000);
  await expect.poll(() => subs.length, { timeout: 10000 }).toBe(mount + 1);
  expect(levels(subs).at(-1)).toBe(40);

  // inside 120 s of that push a further climb waits; after the gap it goes
  await setLevel(page, 60);
  await page.clock.runFor(100_000);
  expect(subs.length, '≤ 1 push per 120 s').toBe(mount + 1);
  await page.clock.runFor(30_000);
  await expect.poll(() => subs.length, { timeout: 10000 }).toBe(mount + 2);
  expect(levels(subs).at(-1)).toBe(60);

  // A REBIRTH (R5 → R6, LV 1, then climbing): pushed within 25 s, not after the 120 s gap
  await setLevel(page, 1, 6);
  await page.clock.runFor(10_000);
  expect(subs.length, 'not inside 15 s').toBe(mount + 2);
  await setLevel(page, 12, 6);
  await page.clock.runFor(15_000);
  await expect.poll(() => subs.length, { timeout: 10000 }).toBe(mount + 3);
  expect(subs.at(-1).body.p_rebirths).toBe(6);
  expect(levels(subs).at(-1)).toBe(12);

  // HIDDEN TAB: the timer never pushes, however far the level moves
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  });
  await setLevel(page, 90, 6);
  await page.clock.runFor(4_000); // (still inside the 5 s hide gap: the hide push needs ≥ 5 s since the last)
  await page.clock.runFor(120_000);
  expect(subs.length, 'a hidden tab never pushes on the timer').toBe(mount + 3);

  // PAGEHIDE: one last push, sent with keepalive
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect.poll(() => subs.length, { timeout: 10000 }).toBe(mount + 4);
  expect(levels(subs).at(-1)).toBe(90);
  const sent = await page.evaluate(() => window.__submits);
  expect(sent.at(-1).keepalive, 'the pagehide push outlives the page').toBe(true);
  expect(sent.slice(0, -1).every((s) => !s.keepalive), 'only the hide push uses keepalive').toBe(true);
});
