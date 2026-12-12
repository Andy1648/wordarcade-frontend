// e2e/support/gameOvers.js — every mode driven to its game-over / results screen, for the end-card specs. SEASON 2 (what
// players get: backendMock turns it off, ?season2=1 turns it back on). Multiplayer modes take
// `crowd`: eight players with the longest names and huge scores (the extreme case); without it, two players and small numbers.
import { menuReady, revealMode } from './menu.js';

export const ME = 'e2e-player';
export const SEED = { 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.xp': JSON.stringify({ lv: 30, into: 0 }), 'taw.seenGameSpotlight': '1' };
const LONG = ['MAXIMILIANOVSKI', 'CHRISTOPHERSONN', 'BARTHOLOMEWWWWW', 'GWENDOLYNNNNNNN', 'ALEXANDRIAAAAAA', 'FITZWILLIAMMMMM', 'WOLFGANGAMADEUS'];
const players = (crowd) => [{ id: ME, name: crowd ? 'WWWWWWWWWWWWWWW' : 'YOU', isHost: true }, ...(crowd ? LONG : ['RIVAL']).map((name, i) => ({ id: `p${i + 1}`, name }))];

async function room(page, mock, type, list) {
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: type, hostId: ME, difficultyKey: 'chill', players: list } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType: type } });
  await page.waitForTimeout(80);
}
const satContext = (loc, sel) => loc.evaluate((el, s) => { const i = el.querySelector(s); return el.textContent.replace(i ? i.textContent : '', '').replace(/\s+/g, ' ').trim(); }, sel);

export const OVERS = {
  'word bomb': { card: '.game-over-overlay', multi: true, go: async (page, mock, crowd) => {
    const list = players(crowd).map((p, i) => ({ ...p, lives: i === 1 ? 2 : 0 }));
    await room(page, mock, 'word-bomb', list);
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: list, combo: 'at', usedWords: [], timerSeconds: 30 } });
    await page.waitForTimeout(300);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: 'p1' } });
    await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
  } },
  blitz: { card: '.game-over-overlay', multi: true, go: async (page, mock, crowd) => {
    const list = players(crowd);
    await room(page, mock, 'category-blitz', list);
    mock.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 60, category: 'FRUITS', categoryId: 'fruits', rerollsRemaining: 1 } });
    await page.waitForTimeout(300);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: list.map((p, i) => ({ id: p.id, name: p.name, score: crowd ? 9876543 - i * 1111111 : 30 - i * 20 })) } });
    await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
  } },
  chain: { card: '.solo-deathcard', go: async (page) => {
    await page.goto('/?chain=1&portal=1&soloms=350&season2=1');
    await page.locator('.solo-input').waitFor({ timeout: 20000 });
    await page.locator('.solo-input').fill('a');
    await page.locator('.solo-deathcard').waitFor({ timeout: 15000 });
  } },
  fuse: { card: '.solo-deathcard', go: async (page) => {
    await page.goto('/?fuse=1&portal=1&soloms=350&season2=1');
    await page.locator('.solo-input').waitFor({ timeout: 20000 });
    await page.locator('.solo-input').fill('a');
    await page.locator('.solo-deathcard').waitFor({ timeout: 15000 });
  } },
  'word race': { card: '.wr-over', multi: true, go: async (page, mock, crowd) => {
    const racers = players(crowd).map((p, i) => ({ ...p, isBot: i > 0 }));
    await room(page, mock, 'word-race', racers);
    const now = Date.now();
    const words = Array.from({ length: 12 }, (_, i) => `word${String.fromCharCode(97 + i)}`);
    mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words, target: 12, capMs: 60000, racers, serverNow: now, goAt: now + 50 } });
    mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
    await page.locator('.wr-root[data-race-status="racing"]').waitFor({ timeout: 15000 });
    mock.pushToClient({ type: 'race_over', payload: { winnerId: 'p1', reason: 'finish', standings: racers.map((r, i) => ({ id: r.id, name: r.name, place: i === 0 ? 3 : i < 3 ? i : i + 1, words: Math.max(0, 12 - i), isBot: r.isBot })) } });
    await page.locator('.wr-over').waitFor({ timeout: 15000 });
  } },
  oddball: { card: '.ob-root', go: async (page) => {
    await page.goto('/longshot?season2=1');
    await page.getByRole('button', { name: /^PLAY/ }).click();
    const input = page.getByTestId('oddball-input');
    const go = page.getByTestId('oddball-go');
    await input.waitFor({ timeout: 20000 });
    for (let i = 0; i < 6; i += 1) {
      await input.waitFor();
      await go.click(); // SKIP
      await page.getByTestId('oddball-reveal').waitFor({ timeout: 15000 });
      await page.waitForTimeout(550);
      await go.click(); // NEXT / SEE RESULT
    }
    await page.locator('.ob-root[data-phase="results"]').waitFor({ timeout: 15000 });
  } },
  sat: { card: '.sr-respage', go: async (page) => {
    await page.goto('/?satRush=1&portal=1&season2=1');
    await (await revealMode(page, 'sat-rush')).click();
    await page.getByRole('button', { name: /BRIEFING/ }).click();
    await page.locator('.sr-setup .sr-btn').click();
    await page.locator('.sr-brief-page').waitFor();
    const n = await page.locator('.sr-brief-card').count();
    const briefed = [];
    for (let i = 0; i < n; i++) {
      const s = page.locator('.sr-brief-card').nth(i).locator('.sr-brief-sentence');
      briefed.push({ word: (await s.locator('.sr-brief-fill').innerText()).trim().toLowerCase(), context: await satContext(s, '.sr-brief-fill') });
    }
    await page.getByRole('button', { name: 'Start the run' }).click();
    await page.locator('.sr-slots').waitFor();
    let last = '';
    for (let k = 0; k < n; k++) {
      // eslint-disable-next-line no-await-in-loop
      for (let t = 0; t < 150; t++) { if ((await page.locator('.sr-sentence').isVisible()) && (await satContext(page.locator('.sr-sentence'), '.sr-blank')) !== last) break; await page.waitForTimeout(100); }
      last = await satContext(page.locator('.sr-sentence'), '.sr-blank');
      const hit = briefed.find((b) => b.context === last);
      await page.keyboard.type(hit ? hit.word : 'zzzz', { delay: 15 });
    }
    await page.locator('.sr-respage').waitFor({ timeout: 20000 });
  } },
};
