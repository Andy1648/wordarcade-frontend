// e2e/race-layout.spec.js — WORD RACE layout (dec19 multiplayer live sweep). The panel and its hard shadow stay inside the app
// column that clips them; the runners stand clear of the racers' names; a PC lobby fills the window with one row of five seats
// and prints every name at size; BOTS FILL THE GRID TO 3 shows only while bots would really be added.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const ME = 'e2e-player';
const NAMES = ['PIXELPANDA', 'PIXEL-PETE', 'SPELLZILLA', 'CACHE-MONEY', 'SYNTAX-SAM'];
const racers = (n) => NAMES.slice(0, n).map((name, i) => ({ id: i ? `b${i}` : ME, name, isBot: i > 0, isHost: i === 0 }));
const WORDS = Array.from({ length: 25 }, (_, i) => `word${String.fromCharCode(97 + i)}`);

const panel = (page) => page.evaluate(() => {
  const root = document.querySelector('.wr-root');
  const r = root.getBoundingClientRect();
  const col = document.querySelector('.view-transition-root').getBoundingClientRect();
  return { left: r.left - col.left, right: col.right - r.right, over: root.scrollHeight - root.clientHeight, height: r.height / innerHeight };
});
const SHADOW = 7;
const inColumn = async (page, what) => {
  const p = await panel(page);
  expect(p.left, `${what}: left edge`).toBeGreaterThanOrEqual(0);
  expect(p.right, `${what}: right edge + shadow`).toBeGreaterThanOrEqual(SHADOW - 0.5);
  expect(p.over, `${what}: no scroll`).toBeLessThanOrEqual(1);
  return p;
};

for (const [w, h] of [[360, 640], [390, 844], [1093, 614], [1366, 768], [1920, 1080]]) {
  test(`WORD RACE ${w}x${h}: lobby, race and end card sit in their column`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await page.addInitScript(() => { for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1'); });
    await page.goto('/?portal=1');
    await menuReady(page);
    const lobby = (n) => mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: racers(n) } });
    const fill = page.getByText('BOTS FILL THE GRID TO 3.');

    lobby(2);
    await page.locator('.wr-lobby').waitFor();
    await expect(fill).toBeVisible();
    await inColumn(page, 'lobby');
    lobby(5);
    await expect(page.locator('.wr-roster li.is-open')).toHaveCount(0);
    await expect(fill).toHaveCount(0);
    const full = await inColumn(page, 'full lobby');
    if (w > 900) {
      const m = await page.evaluate(() => {
        const list = document.querySelector('.wr-roster').getBoundingClientRect();
        const seats = [...document.querySelectorAll('.wr-roster li')].map((e) => e.getBoundingClientRect());
        const names = [...document.querySelectorAll('.wr-roster-name .fit-in')].map((e) => ({ t: e.textContent, px: parseFloat(getComputedStyle(e).fontSize) * (e.getBoundingClientRect().width / e.offsetWidth) }));
        return { rows: new Set(seats.map((s) => Math.round(s.top))).size, used: (seats.at(-1).right - list.left) / list.width, names };
      });
      expect(full.height, 'the lobby fills the window height').toBeGreaterThan(0.85);
      expect(m.rows, 'five seats, one row').toBe(1);
      expect(m.used, 'the seats span the row').toBeGreaterThan(0.98);
      for (const n of m.names) expect(n.px, `${n.t} prints at size`).toBeGreaterThanOrEqual(16);
    }

    const list = racers(5);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
    await page.waitForTimeout(80);
    const now = Date.now();
    mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words: WORDS, target: 25, capMs: 60000, racers: list, serverNow: now, goAt: now + 50 } });
    mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
    await page.locator('.wr-root[data-race-status="racing"]').waitFor({ timeout: 15000 });
    await inColumn(page, 'race');
    const hits = await page.evaluate(() => [...document.querySelectorAll('.wr-lane')].filter((l) => {
      const a = l.querySelector('.wr-lane-name-txt .fit-in, .wr-lane-name-txt').getBoundingClientRect();
      const b = l.querySelector('.wr-runner').getBoundingClientRect();
      return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    }).length);
    expect(hits, 'no runner stands on a name').toBe(0);

    mock.pushToClient({ type: 'race_over', payload: { winnerId: 'b1', reason: 'finish', standings: [1, 2, 3, 4, 0].map((k, i) => ({ id: list[k].id, name: list[k].name, isBot: k > 0, place: i + 1, words: 25 - i * 3 })) } });
    await page.locator('.wr-over').waitFor();
    await page.waitForTimeout(1500);
    await inColumn(page, 'end card');
  });
}
