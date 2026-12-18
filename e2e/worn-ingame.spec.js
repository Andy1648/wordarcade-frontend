// dec13 WORN COSMETICS IN-GAME — a save wearing a chase hero (DRAKE) in a room of opponents wearing theirs:
//  - a 6+ seat Word Bomb board is PLATES; a PC plate 180px+ wide shows its player's hero FACE (it showed none), loaded and
//    whole; a narrower plate (a short window's 4-column grid, 1366x625) and a phone's stay face-free - their 20-character
//    names need the width (seat-names-fit.spec.js, small-laptop-game.spec.js)
//  - Category Blitz and Word Race results stand YOUR worn hero (its WIN / K.O. pose) in for the bomb mascot; the default hero
//    keeps the mascot
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { PATCH_ID } from '../src/components/patchNotes/patchSeen.js';

const ME = 'e2e-player';
const OPP = ['magma', 'facet', 'riot-gold', 'hype-elite', 'hollow', 'nova', 'mecha'];
const players = (n) => ['ANDY', 'KEYSMASH', 'LEXIFIEND', 'GOLDTOOTH', 'ZIPZAP', 'HOLLOWAY', 'NOVA_KID', 'MECHANIK'].slice(0, n)
  .map((name, i) => ({ id: i ? `p${i}` : ME, name, hero: i ? OPP[i - 1] : 'drake', isHost: !i }));

async function boot(page, w, h, worn = 'drake') {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  const m = await installBackendMock(page);
  await page.addInitScript(({ patch, worn }) => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.seen.patch', patch);
    if (worn) { localStorage.setItem('taw.main', worn); localStorage.setItem('taw.s2.heroes', JSON.stringify([worn])); localStorage.setItem('taw.s2.heroes.gf', '1'); }
  }, { patch: PATCH_ID, worn });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  return m;
}

for (const [w, h, on] of [[1366, 768, true], [1920, 743, true], [1366, 625, false], [390, 844, false]]) {
  test(`${w}x${h}: an 8-seat Word Bomb board ${on ? 'shows every worn hero as a plate face' : 'keeps its narrow plates face-free'}`, async ({ page }) => {
    const m = await boot(page, w, h);
    const ps = players(8);
    m.pushToClient({ type: 'room_update', payload: { code: 'WORN8', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: ps } });
    m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p1', players: ps.map((p) => ({ ...p, lives: 3, eliminated: false })), combo: 'ing', usedWords: [], timerSeconds: 20, maxLives: 3 } });
    await expect(page.locator('.wb-ring-6up')).toBeVisible({ timeout: 15000 });
    const faces = page.locator('.wb-ring-6up .wb-plate-face');
    await expect(faces).toHaveCount(8);
    if (!on) {
      for (const f of await faces.all()) await expect(f).toBeHidden();
      return;
    }
    await expect.poll(() => faces.evaluateAll((els) => els.every((e) => { const i = e.querySelector('img'); return i.complete && i.naturalWidth > 0; })), { timeout: 10000 }).toBe(true);
    const got = await faces.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); const c = e.closest('.game-player-card').getBoundingClientRect(); return { hero: e.dataset.hero, w: Math.round(r.width), inPlate: r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1 }; }));
    expect(got.map((g) => g.hero).sort()).toEqual(['drake', ...OPP].sort());
    for (const g of got) {
      expect(g.w, `${g.hero}: a readable face`).toBeGreaterThanOrEqual(28);
      expect(g.inPlate, `${g.hero}: whole, inside its plate`).toBe(true);
    }
  });
}

for (const [w, h] of [[1366, 625], [390, 844]]) {
  test(`${w}x${h}: Blitz results stand the worn hero in for the mascot (a win = its WIN pose)`, async ({ page }) => {
    const m = await boot(page, w, h);
    const ps = players(3);
    m.pushToClient({ type: 'room_update', payload: { code: 'WORNB', gameType: 'category-blitz', hostId: ME, players: ps } });
    m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    m.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 60, category: 'Pizza toppings', categoryId: 'pizza', rerollsRemaining: 1 } });
    await page.locator('.cb-category-display').waitFor({ timeout: 15000 });
    m.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: ps.map((p, i) => ({ id: p.id, name: p.name, score: 30 - i * 5 })) } });
    const hero = page.locator('.game-over-mascot .mascot-hero');
    await expect(hero).toHaveAttribute('src', /\/cast\/drake-(win|hero)\.webp$/, { timeout: 15000 });
    await expect.poll(() => hero.evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
  });
}

test('1366x625: Word Race results show the worn hero; the default hero keeps the bomb mascot', async ({ page }) => {
  const m = await boot(page, 1366, 625);
  const ps = players(3);
  const racers = ps.map((p) => ({ id: p.id, name: p.name }));
  m.pushToClient({ type: 'room_update', payload: { code: 'WORNR', gameType: 'word-race', hostId: ME, players: ps } });
  m.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
  const now = Date.now();
  m.pushToClient({ type: 'race_start', payload: { seed: 1, variant: 'words', words: ['alpha', 'bravo'], target: 2, capMs: 60000, racers, serverNow: now, goAt: now + 50 } });
  await page.locator('.wr-lane').first().waitFor({ timeout: 15000 });
  m.pushToClient({ type: 'race_over', payload: { winnerId: 'p1', reason: 'finish', standings: ps.map((p, i) => ({ id: p.id, name: p.name, place: i === 0 ? 2 : i === 1 ? 1 : 3, words: 1 })) } });
  await expect(page.locator('.wr-over-hero .mascot-hero')).toHaveAttribute('src', /\/cast\/drake-(ko|hero)\.webp$/, { timeout: 15000 });
});

test('1366x625: the default hero (BOMB) keeps the mascot on Blitz results', async ({ page }) => {
  const m = await boot(page, 1366, 625, null);
  const ps = players(2).map((p) => ({ ...p, hero: undefined }));
  m.pushToClient({ type: 'room_update', payload: { code: 'WORND', gameType: 'category-blitz', hostId: ME, players: ps } });
  m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  m.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 60, category: 'Pizza toppings', categoryId: 'pizza', rerollsRemaining: 1 } });
  await page.locator('.cb-category-display').waitFor({ timeout: 15000 });
  m.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: ps.map((p, i) => ({ id: p.id, name: p.name, score: 30 - i * 5 })) } });
  await expect(page.locator('.game-over-mascot .mascot-pic')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.game-over-mascot .mascot-hero')).toHaveCount(0);
});
