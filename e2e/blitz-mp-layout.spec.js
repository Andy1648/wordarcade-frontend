// e2e/blitz-mp-layout.spec.js — the multiplayer live sweep's CATEGORY BLITZ layout defects (dec19). Mocked socket, reduced
// motion (end states):
//   1. phone end card: the mascot never covers the title;   2. phone round results: names keep the 13px floor, the total is
//   one line;   3. end-card quest strip: the label clears the plate's painted top rim;   4. PC lobby: no empty column —
//   START ends level with the box's content, "3 LIVES" is one line;   5. public rooms at 1920: five rooms never scroll.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode } from './support/menu.js';

const ME = 'e2e-player';
const you = { id: ME, name: 'PIXELPANDA', isHost: true, lives: 3 };
const bot = { id: 'b1', name: 'KILOBYTE-KATE', isBot: true, botDifficulty: 'medium', lives: 3 };
const ROUND_END = { type: 'round_end', payload: { round: 1, totalRounds: 3, nextInMs: 30000, category: 'THINGS A PIRATE WOULD HAVE', sampleAnswers: ['hardtack', 'boot'], playerResults: [
  { id: 'b1', name: 'KILOBYTE-KATE', roundScore: 5, totalScore: 5, answers: ['shovel', 'pirate hat', 'peg leg', 'treasure chest', 'eye patch'] },
  { id: ME, name: 'PIXELPANDA', roundScore: 0, totalScore: 0, answers: [] }] } };

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const m = await installBackendMock(page, { quests: true });
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    const pad = (n) => String(n).padStart(2, '0');
    const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const mon = new Date(); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    localStorage.setItem('taw.quests', JSON.stringify({ v: 1, seed: 'es', day: key(new Date()), week: key(mon), picks: ['d-games3', 'd-blitz2', 'd-words'], wpick: 'w-games25', prog: {}, seen: {}, done: [], paid: {}, pending: [], carry: [], rerolled: false, played: {}, hist: {} }));
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  return m;
}
const room = (x) => ({ type: 'room_update', payload: { code: 'YXD7J', gameType: 'category-blitz', hostId: ME, difficultyKey: 'chill', players: [you, bot], ...x } });
async function toResults(page, m) {
  m.pushToClient(room({}));
  await page.locator('.room-box').waitFor();
  m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  await page.waitForTimeout(80);
  m.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 60, category: 'THINGS A PIRATE WOULD HAVE', categoryId: 'pirate', rerollsRemaining: 1 } });
  await page.locator('.game-wrap').waitFor();
  await page.waitForTimeout(4700); // the intro countdown
  m.pushToClient(ROUND_END);
  await page.locator('.sc-card').first().waitFor();
}

for (const [w, h] of [[390, 844], [1366, 768]]) {
  test(`blitz round results + end card @ ${w}`, async ({ page }) => {
    test.setTimeout(60_000);
    const m = await boot(page, w, h);
    await toResults(page, m);
    await page.waitForTimeout(600);
    const res = await page.evaluate(() => ({
      names: [...document.querySelectorAll('.sc-name .fit-in')].map((e) => parseFloat(getComputedStyle(e).fontSize) * (e.getBoundingClientRect().width / e.offsetWidth)),
      totals: [...document.querySelectorAll('.sc-total')].map((e) => { const r = document.createRange(); r.selectNodeContents(e); let n = 0; let bottom = -Infinity; for (const q of [...r.getClientRects()].sort((a, b) => a.top - b.top)) { if (q.top >= bottom - 2) n++; bottom = Math.max(bottom, q.bottom); } return n; }), // rows of text, not height: Space Mono is 1.5em tall
    }));
    expect(res.names).toHaveLength(2);
    for (const px of res.names) expect(px, 'a name keeps the 13px floor').toBeGreaterThan(12.8);
    for (const lines of res.totals) expect(lines, 'the total is one line').toBeLessThan(2);

    m.pushToClient({ type: 'game_over', payload: { winnerId: 'b1', finalScores: [{ id: 'b1', name: 'KILOBYTE-KATE', score: 15 }, { id: ME, name: 'PIXELPANDA', score: 0 }] } });
    await page.locator('.cb-over-card .rp-row--quest').first().waitFor({ timeout: 15_000 });
    await page.waitForTimeout(2500);
    const end = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      return { img: r('.game-over-mascot .mascot-img').bottom, title: r('.game-over-title').top, row: r('.rp-row--quest').top, k: r('.rp-row--quest .rp-k').top };
    });
    expect(end.img, 'the mascot stands above the title').toBeLessThan(end.title + 10); // the card leans 1.5deg: the rects graze, the art does not
    expect(end.k - end.row, "the quest label clears the plate's top rim").toBeGreaterThan(6);
  });
}

for (const [w, h] of [[1093, 614], [1366, 625], [1366, 768], [1920, 1080]]) {
  for (const mode of ['category-blitz', 'word-bomb']) {
    test(`PC lobby fills its box: ${mode} @ ${w}x${h}`, async ({ page }) => {
      const m = await boot(page, w, h);
      await (await revealMode(page, mode)).click();
      await page.locator('.mode-dialog-actions button').filter({ hasText: /CREATE/ }).first().click();
      await page.locator('#player-name-input').fill('PIXELPANDA');
      await page.locator('.lobby-continue-btn').click();
      await m.waitForSent('create_room');
      m.pushToClient(room({ gameType: mode }));
      await page.locator('.room-start-btn').waitFor();
      await page.waitForTimeout(900);
      const r = await page.evaluate(() => {
        const q = (s) => document.querySelector(s).getBoundingClientRect();
        const b = q('.room-box'); const st = q('.room-start-btn'); const list = q('.room-players-list');
        return { w: b.width, below: (b.bottom - st.bottom) / b.height, above: (st.top - list.bottom) / b.height, start: st.width / b.width, list: list.width / b.width,
          lives: [...document.querySelectorAll('.room-difficulty-part')].map((e) => ({ one: e.offsetHeight < parseFloat(getComputedStyle(e).fontSize) * 1.6, fits: e.scrollWidth <= e.clientWidth + 1 })) };
      });
      expect(r.w / w, 'the box uses the window').toBeGreaterThan(0.7);
      if (mode === 'category-blitz' || w / h < 17 / 9) expect(r.list, 'the roster spans the box').toBeGreaterThan(0.85);
      // (a short-wide WORD BOMB lobby keeps its own two-column layout: difficulty over START beside the roster)
      if (mode === 'category-blitz' || w / h < 17 / 9) {
        expect(r.below, 'no empty band under START').toBeLessThan(0.1);
        expect(r.above, 'no empty band over START').toBeLessThan(0.1);
      }
      if (mode === 'category-blitz') expect(r.start, 'nothing to set up: START is the whole row').toBeGreaterThan(0.85);
      else { expect(r.lives).toHaveLength(8); for (const l of r.lives) expect(l, '"3 LIVES" on one line, inside its box').toEqual({ one: true, fits: true }); }
    });
  }
}

test('public rooms @ 1920: five rooms fit without a scroll', async ({ page }) => {
  const m = await boot(page, 1920, 1080);
  const rooms = (n) => Array.from({ length: n }, (_, i) => ({ code: `R000${i}`, gameType: i % 2 ? 'category-blitz' : 'word-bomb', playerCount: 2 + (i % 6), maxPlayers: 8, status: i < 2 ? 'waiting' : 'playing', hostName: `HOST${i}`, spectators: 0, ...(i < 2 ? {} : { canSpectate: true, watch: 'open' }) }));
  await m.waitForSent('list_public_rooms', 10_000);
  m.pushToClient({ type: 'public_rooms', payload: { rooms: rooms(9) } });
  await page.getByTestId('menu-rooms-more').click();
  m.pushToClient({ type: 'public_rooms', payload: { rooms: rooms(5) } });
  await expect(page.getByTestId('browser-room-row')).toHaveCount(5);
  expect(await page.getByTestId('browser-list').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
});

// CI 980: four-up seats under 1200px shrank a 16-letter name to 11-13px. ARIAL stands in for a missing webfont.
for (const [w, h] of [[1024, 768], [1093, 614]]) {
  for (const font of [null, 'Arial']) {
    test(`PC lobby seat names keep 13px @ ${w}x${h} (${font || 'page fonts'})`, async ({ page }) => {
      const m = await boot(page, w, h);
      if (font) await page.addStyleTag({ content: `* { font-family: ${font} !important; }` });
      await (await revealMode(page, 'word-bomb')).click();
      await page.locator('.mode-dialog-actions button').filter({ hasText: /CREATE/ }).first().click();
      await page.locator('#player-name-input').fill('WordWizard99');
      await page.locator('.lobby-continue-btn').click();
      await m.waitForSent('create_room');
      m.pushToClient(room({ gameType: 'word-bomb', players: [{ ...you, name: 'WordWizard99' }, { id: 'p1', name: 'XX_NOSCOPE_420XX', lives: 3 }] }));
      await expect(page.locator('.room-player-name .fit-in')).toHaveCount(2);
      await page.waitForTimeout(900);
      const px = await page.locator('.room-player-name .fit-in').evaluateAll((els) => els.map((e) => { const t = getComputedStyle(e).transform; return parseFloat(getComputedStyle(e).fontSize) * (t === 'none' ? 1 : new DOMMatrix(t).a); }));
      for (const p of px) expect(p, `seat names ${px}`).toBeGreaterThanOrEqual(13);
    });
  }
}

// the two follow-ups: an 8-player end card keeps every name full size on a Chromebook; five rooms fit from 1024 to 1366 wide
const EIGHT = ['PIXELPANDA', 'KILOBYTE-KATE', 'XX_NOSCOPE_420XX', 'BETTERTHANANDYXX', 'SUPERCALIFRAGILI', 'caffeinatedowl68', 'MIA', 'GLITCH-GRETA'];
for (const font of [null, 'Arial']) {
  const F = font || 'page fonts';
  for (const [w, h] of [[900, 700], [1093, 614]]) {
    test(`blitz end card, 8 players @ ${w}x${h} (${F}): names keep 13px, the card fits`, async ({ page }) => {
      test.setTimeout(60_000);
      const m = await boot(page, w, h);
      if (font) await page.addStyleTag({ content: `* { font-family: ${font} !important; }` });
      await toResults(page, m);
      m.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: EIGHT.map((name, i) => ({ id: i ? `b${i}` : ME, name, score: 40 - i * 4 })) } });
      await expect(page.locator('.cb-score-name-text .fit-in')).toHaveCount(8, { timeout: 15_000 });
      await page.waitForTimeout(2500);
      const r = await page.evaluate(() => ({
        px: [...document.querySelectorAll('.cb-score-name-text .fit-in')].map((e) => { const t = getComputedStyle(e).transform; return parseFloat(getComputedStyle(e).fontSize) * (t === 'none' ? 1 : new DOMMatrix(t).a); }),
        bottom: document.querySelector('.game-over-card').getBoundingClientRect().bottom,
      }));
      for (const p of r.px) expect(p, `names ${r.px}`).toBeGreaterThanOrEqual(13);
      expect(r.bottom, 'the card stays in the window').toBeLessThanOrEqual(h);
    });
  }
  for (const [w, h] of [[1024, 768], [1093, 614], [1199, 700], [1280, 720], [1366, 625], [1366, 768]]) {
    test(`public rooms @ ${w}x${h} (${F}): five rooms fit without a scroll, a 20-letter name fits its field`, async ({ page }) => {
      const m = await boot(page, w, h); // the real Space Mono's rows are ~10px taller than the fallback's: let Google Fonts through, like small-laptops.spec
      if (!font) { await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue()); await page.reload(); await menuReady(page); }
      if (font) await page.addStyleTag({ content: `* { font-family: ${font} !important; }` });
      const rooms = ['GLOWWORM', 'A VERY LONG HOSTNAME', 'ZED', 'caffeinatedowl68', 'MR SPELLING BEE CHMP'].map((hostName, i) => ({ code: `R000${i}`, gameType: i % 2 ? 'category-blitz' : 'word-bomb', playerCount: 2 + i, maxPlayers: 8, status: i < 2 ? 'waiting' : 'playing', hostName, spectators: 0, ...(i < 2 ? {} : { canSpectate: true, watch: 'open' }) }));
      await m.waitForSent('list_public_rooms', 10_000);
      m.pushToClient({ type: 'public_rooms', payload: { rooms: [...rooms, ...rooms.map((r) => ({ ...r, code: `S${r.code.slice(1)}` }))] } });
      await page.getByTestId('menu-rooms-chip').or(page.getByTestId('menu-rooms-more')).locator('visible=true').first().click(); // the chip under 1200px
      m.pushToClient({ type: 'public_rooms', payload: { rooms } });
      await expect(page.getByTestId('browser-room-row')).toHaveCount(5);
      expect(await page.getByTestId('browser-list').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
      await page.locator('.browser-name-input').fill('MR SPELLING BEE CHMP');
      expect(await page.locator('.browser-name-input').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
}
