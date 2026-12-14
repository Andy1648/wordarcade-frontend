// e2e/default-hero.spec.js — THE DEFAULT AVATAR (Andy dec10: "we should have a default avatar - like the black standard
// one. i dont like how everyones got avatars and its unearned"). On every screen that draws a player: a new player and
// anyone whose hero we don't know wear BOMB; a hero somebody picked still shows; an older save keeps RIOT / HYPE / BRAWL;
// CUSTOMIZE puts BOMB first and fills the next hero's price with your gems.
// SHOTS=<folder> also writes the pictures (menu, room, game, results, board, customize) at every size, for both players.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl } from './support/menu.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

const ME = 'e2e-player';
const OUT = process.env.SHOTS;
const SIZES = [[1366, 768], [1920, 1080], [390, 844]];
const TOURS = Object.fromEntries(['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier'].map((k) => [`taw.tut.${k}`, '1']));
// NEW: first visit after the change (only "seen" flags, no progress). RIOT: played before it, wearing RIOT.
const SAVES = {
  new: { 'taw.s2.heroes.gf4': '1', 'taw.s2.gems': JSON.stringify({ bal: 240, mig: 1 }) },
  riot: { 'taw.main': 'riot', 'taw.s2.heroes.gf': '1', 'taw.s2.gems': JSON.stringify({ bal: 1900, mig: 1 }), 'taw.s2.xp': JSON.stringify({ lv: 40, f: 0.1, rc: 3, v: 10 }), 'taw.s2.rebirths': '3' },
};
const mine = { new: 'bomb', riot: 'riot' };

async function boot(page, who, [w, h], extra = {}) {
  await page.setViewportSize({ width: w, height: h });
  const mock = await installBackendMock(page);
  if (OUT) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue()); // real fonts in the pictures
  await page.addInitScript((seed) => {
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    if (sessionStorage.getItem('dh.seeded')) return;
    sessionStorage.setItem('dh.seeded', '1');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  }, { ...TOURS, 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.seen.patch': PATCH_ID, ...SAVES[who], ...extra });
  return mock;
}
async function shot(page, name) {
  if (!OUT) return;
  fs.mkdirSync(OUT, { recursive: true });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete || i.loading === 'lazy')).catch(() => {});
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}
// you · a player with a hero · one who never told the room · a host-added bot
const PLAYERS = [
  { id: ME, name: 'YOU', isHost: true },
  { id: 'p2', name: 'GLOWWORM', hero: 'mecha' },
  { id: 'p3', name: 'KEYSMASH' },
  { id: 'p4', name: 'newbie_77', hero: 'bomb' },
].map((p) => ({ ...p, lives: 3 }));

for (const who of ['new', 'riot']) {
  for (const size of SIZES) {
    const tag = `${who}-${size[0]}`;
    test(`${tag}: menu, a 4-player room, the game and its results`, async ({ page }) => {
      test.setTimeout(90_000);
      const mock = await boot(page, who, size);
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
      expect(await page.evaluate(() => [...document.images].filter((i) => /\/cast\/(riot|bomb)-/.test(i.src)).map((i) => i.src.match(/cast\/(\w+)-/)[1]))).toEqual(expect.arrayContaining([mine[who]]));
      await shot(page, `menu-${tag}`);

      mock.pushToClient({ type: 'room_update', payload: { code: 'KZRTB', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: PLAYERS } });
      const chips = page.locator('.room-player-chip');
      await expect(chips).toHaveCount(4);
      const faces = () => chips.locator('.rh-btn img').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
      expect(await faces()).toEqual([mine[who], 'mecha', 'bomb', 'bomb'].map((id) => `/cast/${id}-hero.webp`));
      await shot(page, `room-${tag}`);

      mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
      const turn = (cur, players) => mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: cur, players, combo: 'str', timerSeconds: 22, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: [], usedAnswers: [] } });
      turn('p2', PLAYERS);
      await expect(page.locator('.wb-seat-char:not(.wb-seat-ring)')).toHaveCount(4);
      const html = await page.locator('.game-player-card, .game-player').evaluateAll((els) => els.map((e) => e.innerHTML).join(' '));
      expect(html).toContain('/cast/bomb-hero.webp');
      expect(html).not.toMatch(/\/cast\/(anim\/)?(hype|brawl|glitch|hex)-/);
      if (OUT) { await page.waitForTimeout(3600); turn('p2', PLAYERS); } // past the 3-2-1
      await shot(page, `game-${tag}`);
      for (const [i, w] of ['strand', 'strike', 'string', 'stream'].entries()) {
        turn(PLAYERS[i].id, PLAYERS);
        await page.waitForTimeout(60);
        mock.pushToClient({ type: 'word_result', payload: { accepted: true, word: w, playerId: PLAYERS[i].id } });
        await page.waitForTimeout(60);
      }
      const out = new Set();
      const order = who === 'new' ? ['p4', 'p3', ME] : ['p4', 'p3', 'p2'];
      for (const id of order) {
        out.add(id);
        turn(PLAYERS.find((p) => !out.has(p.id)).id, PLAYERS.map((p) => ({ ...p, lives: out.has(p.id) ? 0 : 3 })));
        await page.waitForTimeout(120);
      }
      mock.pushToClient({ type: 'game_over', payload: { winnerId: who === 'new' ? 'p2' : ME } });
      const card = page.locator('.game-over-overlay .rs2');
      await card.waitFor();
      await expect(card.locator('.rs2-char')).toHaveAttribute('data-cast', mine[who]);
      const table = await card.locator('img.rs2-pav').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
      expect([...table].sort(), 'the table shows the heroes the players wore').toEqual([mine[who], 'mecha', 'bomb', 'bomb'].map((id) => `/cast/${id}-hero.webp`).sort());
      await expect(card).toHaveAttribute('data-tally', 'done', { timeout: 15_000 });
      await shot(page, `results-${tag}`);
    });

    test(`${tag}: CUSTOMIZE — BOMB first, the next hero's price fills with your gems`, async ({ page }) => {
      await boot(page, who, size);
      await page.goto('/?portal=1&season2=1');
      await menuReady(page);
      await page.locator('[data-nav="profile"]:visible').first().click();
      await page.getByTestId('profile-kit').click();
      const grid = page.locator('.hp2-grid');
      await expect(grid.locator('[data-hero]').first()).toHaveAttribute('data-hero', 'bomb');
      const card = (id) => grid.locator(`[data-hero="${id}"]`);
      const next = grid.getByTestId('next-hero');
      await expect(next).toHaveCount(1);
      if (who === 'new') {
        await expect(card('bomb')).toContainText('EQUIPPED');
        for (const id of ['riot', 'hype', 'brawl']) await expect(card(id).locator('.hc-lock')).toHaveCount(1);
        await expect(card('riot').getByTestId('next-hero')).toHaveText('240/750');
      } else {
        await expect(card('riot')).toContainText('EQUIPPED');
        for (const id of ['bomb', 'hype', 'brawl']) await expect(card(id).locator('.hc-lock')).toHaveCount(0);
        await expect(next).toHaveText('1,900/2,500');
      }
      const box = await next.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
      expect(box.sw, 'the pill holds its numbers').toBeLessThanOrEqual(box.cw + 1);
      await shot(page, `customize-${tag}`);
      // a hero you own goes on with one tap, BOMB included
      await card(who === 'new' ? 'bomb' : 'bomb').click();
      if (who === 'riot') await expect.poll(() => page.evaluate(() => localStorage.getItem('taw.main'))).toBe('bomb');
    });

    test(`${tag}: the board — only heroes on file, everyone else BOMB`, async ({ page }) => {
      const r = (id, username, o) => ({ id, username, level: 10, rebirths: 0, stars: 0, lifetime_words: 500, lifetime_letters: 2500, wins_per_word: 10, econ: 13, submitted_at: Date.now() + 3_600_000, ...o });
      const SECRET = 'b8'.repeat(24);
      await boot(page, who, size, { 'taw.lb.profile': JSON.stringify({ id: 'me', username: 'NOBUFF' }), 'taw.lb.secret': SECRET });
      const rows = [r('a', 'ALPHA', { rebirths: 12, level: 90 }), r('b', 'BRAVO', { rebirths: 9, level: 900 }), r('c', 'CHARLIE', { rebirths: 9, level: 100 }), r('d', 'DELTA', { rebirths: 5, level: 99 }), r('e', 'ECHO', { rebirths: 4, level: 50 }), r('me', 'NOBUFF', { rebirths: who === 'new' ? 0 : 3, level: who === 'new' ? 12 : 40 }), ...['FOXTROT', 'GOLF', 'HOTEL', 'INDIA', 'JULIET', 'KILO'].map((n, i) => r(`z${i}`, n, { rebirths: i < 3 ? 1 : 0, level: 60 - i * 5 }))];
      await mockBoard(page, [], { caps: true, shared: { rows, secrets: new Map([[SECRET, 'me']]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, rebirth: { delayMs: 0 }, season2: true, s2Weekly: false });
      const heroes = { a: 'nova', c: 'zip', d: 'jinx', z1: 'hype', me: mine[who] };
      await page.route(/profile_showcase\?/, (route) => route.fulfill({ json: Object.entries(heroes).map(([id, hero]) => ({ profile_id: id, hero })) }));
      await page.goto('/?portal=1&season2=1');
      await navControl(page, 'leaderboard').waitFor({ state: 'visible' });
      await navControl(page, 'leaderboard').click();
      const lb = page.locator('.lb2');
      await expect(lb.locator('.lb2-col--1')).toHaveAttribute('data-id', 'a', { timeout: 10_000 });
      const face = (n) => lb.locator(`.lb2-col--${n} img.lb2-buddy`);
      await expect(face(1)).toHaveAttribute('src', '/cast/nova-hero.webp');
      await expect(face(2)).toHaveAttribute('src', '/cast/bomb-hero.webp');
      await expect(face(3)).toHaveAttribute('src', '/cast/zip-hero.webp');
      const all = await lb.locator('img').evaluateAll((els) => els.map((e) => (e.getAttribute('src').match(/\/cast\/(?:sm\/)?([a-z]+)-hero/) || [])[1]).filter(Boolean));
      expect(new Set(all)).toEqual(new Set(['nova', 'bomb', 'zip', 'jinx', 'hype', mine[who]]));
      await shot(page, `board-${tag}`);
    });
  }
}
