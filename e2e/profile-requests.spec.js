// e2e/profile-requests.spec.js — HOW MANY TIMES THE BOARD ASKS (dec10, Andy: "ppls descriptions and gear taking a long time
// to load"). Every read of the board view ranks the whole board, and the app used to make four of them, three one after
// another, before a row showed; then one more pair of reads for every player tapped. The counts are pinned here:
//   * a named player far past the board: the rows, their own row and their neighbours are ONE board read;
//   * the rows are on screen while the player count is still on its way;
//   * every tapped profile is whole in its first frame — name, description, gear — with NO request of its own.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';

test.describe.configure({ timeout: 60_000 }); // one boot of the whole menu a test

const SECRET = 'f6'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const ME_AT = 400;
const ROWS = Array.from({ length: 450 }, (_, i) => (i === ME_AT - 1
  ? { id: 'me', username: 'NOBUFF', level: 5, rebirths: 2000 - i, stars: 0, lifetime_words: 900, lifetime_letters: 4000, wins_per_word: 10, econ: 13, submitted_at: FUTURE }
  : { id: `p${i}`, username: `PLAYER${i}`, level: 50, rebirths: 2000 - i, stars: 0, lifetime_words: 900, lifetime_letters: 4000, wins_per_word: 10, econ: 13, submitted_at: FUTURE }));
const card = (id) => ({ profile_id: id, hero: 'jinx', gear1: 'mk-kraken', gear2: 'mk-hydra', base_wins: 190, wins_per_word: 5130, gears_found: 9, gears_total: 27, power: 6, bio: `hi from ${id}` });

/** @param showcase what a profile_showcase read answers (default: a full card for every id asked) */
async function boot(page, { lastRank = ME_AT, countMs = 0, showcase = null, busyOnce = false } = {}) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await installBackendMock(page);
  await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; });
  await mockBoard(page, [], { caps: true, shared: { rows: ROWS.map((r) => ({ ...r })), secrets: new Map([[SECRET, 'me']]), saves: new Map() }, econ: true, boardEcon: true, season2: true });
  const reads = { board: [], count: 0, showcase: [], finds: 0 };
  await page.route('**/rest/v1/leaderboard_s2?*', async (route) => {
    const req = route.request();
    if (req.method() === 'HEAD') {
      reads.count += 1;
      await new Promise((r) => setTimeout(r, countMs));
      await route.fulfill({ status: 206, headers: { 'content-range': '0-99/8429', 'access-control-expose-headers': 'content-range', 'access-control-allow-origin': '*' }, body: '' });
      return;
    }
    // the menu has two small reads of its own (the device check, the rank tag) that a slow machine can still be making
    const url = decodeURIComponent(req.url());
    if (/[=,]username[,&]/.test(url)) reads.board.push(url);
    if (busyOnce && reads.board.length === 1 && reads.board[0] === url && !reads.busy) {
      reads.busy = true; // what the live database answers when the read runs past its limit
      await route.fulfill({ status: 500, json: { code: '57014', message: 'canceling statement due to statement timeout' } });
      return;
    }
    await route.fallback();
  });
  await page.route('**/rest/v1/profile_showcase*', (route) => {
    const url = decodeURIComponent(route.request().url());
    reads.showcase.push(url);
    const ids = ((url.match(/in\.\(([^)]*)\)/) || [])[1] || (url.match(/profile_id=eq\.([^&]+)/) || [])[1] || '').split(',').filter(Boolean);
    return showcase ? showcase(route, ids) : route.fulfill({ json: ids.map(card) });
  });
  await page.route('**/rest/v1/unlisted_finds*', (route) => { reads.finds += 1; return route.fulfill({ json: [] }); });
  await page.addInitScript(({ secret, lastRank: at }) => {
    if (sessionStorage.getItem('pr.seeded')) return;
    sessionStorage.setItem('pr.seeded', '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'me', username: 'NOBUFF' }));
    localStorage.setItem('taw.lb.secret', secret);
    localStorage.setItem('taw.lb.lastRank', String(at));
    localStorage.setItem('taw.econ', '13');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 5, f: 0.1, rc: 0, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', '1601');
  }, { secret: SECRET, lastRank });
  await page.goto('/?portal=1&season2=1');
  const nav = navControl(page, 'leaderboard');
  await nav.waitFor({ state: 'visible' });
  await page.waitForTimeout(1500); // the menu settles
  reads.board.length = 0;
  reads.count = 0;
  await nav.click();
  const lb = page.locator('.lb2');
  await lb.waitFor({ state: 'visible' });
  return { lb, reads };
}

test('the board is ONE read for a player far down it, and one showcase read for every face on it', async ({ page }) => {
  const { lb, reads } = await boot(page);
  await expect(lb.locator('.lb2-row.is-me')).toContainText('NOBUFF');
  await expect(lb.locator('.lb2-row.is-near')).toHaveCount(4); // 2 above, 2 below: they came along
  await expect(lb.locator('.lb2-face[data-hero="jinx"]').first()).toBeVisible();
  await page.waitForTimeout(800);
  expect(reads.board, 'board reads').toHaveLength(1);
  expect(reads.showcase, 'showcase reads').toHaveLength(1);
  expect(reads.count, 'player counts').toBeLessThanOrEqual(1);

  // three profiles: whole at once, and not one request more
  for (const id of ['p10', 'p11', 'p0']) {
    await lb.locator(`[data-id="${id}"]`).click();
    const pc = page.getByTestId('profile-card');
    // the FIRST frame the card is in already has the words and the gear
    const first = await pc.evaluate((el) => ({ bio: (el.querySelector('.pc-bio-t') || {}).textContent, gears: [...el.querySelectorAll('.pc-gear-name')].map((g) => g.textContent) }));
    expect(first).toEqual({ bio: `hi from ${id}`, gears: ['KRAKEN', 'HYDRA'] });
    // the name keeps its size: the STATS screen's card has a .pc-name of its own, and its styles may load after these
    expect(await pc.locator('.pc-name').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThan(30);
    await pc.locator('.pc-x').click();
    await expect(pc).toHaveCount(0);
  }
  expect(reads.showcase, 'a tap asks for nothing').toHaveLength(1);
  expect(reads.finds, 'the UNLISTED serials are asked for only when one is worn').toBe(0);
  // the heads are the small copies, never the 512 px paintings
  const srcs = await lb.locator('.lb2-row .lb2-face img').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('src')))]);
  expect(srcs).toEqual(['/cast/sm/jinx-hero.webp']);
});

test('the rows do not wait for the player count; a rank that moved far costs one more read, after them', async ({ page }) => {
  const { lb, reads } = await boot(page, { lastRank: 250, countMs: 4000 });
  await expect(lb.locator('.lb2-row').first()).toBeVisible({ timeout: 2500 });
  await expect(lb.locator('.lb2-row.is-near')).toHaveCount(4);
  expect(reads.board.length).toBeLessThanOrEqual(2);
  await expect(page.getByTestId('lb2-pct')).toContainText('TOP 5%', { timeout: 8000 }); // it fills in its own place
});

test('a card opened before its data holds its place: nothing moves when the words and gear land', async ({ page }) => {
  let go;
  const gate = new Promise((r) => { go = r; });
  const { lb } = await boot(page, { showcase: async (route, ids) => { await gate; await route.fulfill({ json: ids.map(card) }); } });
  await lb.locator('[data-id="p10"]').click();
  const pc = page.getByTestId('profile-card');
  await expect(pc.locator('.pc-name')).toHaveText('PLAYER10'); // what is known shows at once
  await expect(pc).not.toContainText('?'); // "?" means nobody knows, never "still loading"
  await page.mouse.move(2, 2); // off the card: a hovered gear tilts
  await page.waitForTimeout(600); // the card's pop
  const tops = () => pc.evaluate((el) => [...el.querySelectorAll('.pc-name, .pc-gear, .pc-tile')].map((e) => Math.round(e.getBoundingClientRect().top)));
  const before = await tops();
  go();
  await expect(pc.locator('.pc-gear-name').first()).toHaveText('KRAKEN');
  await expect(pc.locator('.pc-bio-t')).toHaveText('hi from p10');
  const after = await tops();
  for (let i = 0; i < before.length; i++) expect(Math.abs(after[i] - before[i]), `piece ${i} moved ${before[i]} → ${after[i]}`).toBeLessThanOrEqual(2);
});

test('a board read the database gave up on is asked once more: the rows still come', async ({ page }) => {
  const { lb, reads } = await boot(page, { busyOnce: true });
  await expect(lb.locator('.lb2-row').first()).toBeVisible();
  expect(reads.busy, 'the first read failed').toBe(true);
  expect(reads.board).toHaveLength(2);
});
