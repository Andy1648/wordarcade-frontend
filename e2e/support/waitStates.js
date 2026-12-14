// e2e/support/waitStates.js — every pre-game / between-rounds waiting screen, driven from the backend mock (season 2 on, what players
// get). Extremes: eight seats with the longest names, bots, a late joiner watching, a lone host.
import { menuReady } from './menu.js';

export const ME = 'e2e-player';
export const SEED = { 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.xp': JSON.stringify({ lv: 30, into: 0 }), 'taw.seenGameSpotlight': '1' };
const LONG = ['MAXIMILIANOVSKI', 'CHRISTOPHERSONN', 'BARTHOLOMEWWWWW', 'GWENDOLYNNNNNNN', 'ALEXANDRIAAAAAA', 'FITZWILLIAMMMMM', 'WOLFGANGAMADEUS'];
export const seats = (n) => [{ id: ME, name: n > 2 ? 'WWWWWWWWWWWWWWW' : 'YOU', isHost: true, lives: 3 }, ...LONG.slice(0, n - 1).map((name, i) => ({ id: `p${i + 1}`, name, lives: 3, isBot: i % 3 === 2 }))];

async function boot(page) {
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
}
const room = (mock, type, n, extra = {}) => mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: type, hostId: ME, difficultyKey: 'chill', players: seats(n), ...extra } });

export const WAITS = {
  'wb-room-1': { root: '.room-screen, .room-wrap, main', go: async (page, mock) => { await boot(page); room(mock, 'word-bomb', 1); await page.locator('.room-start-btn, .room-screen button').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(800); } },
  'wb-room-2': { root: '.room-screen, .room-wrap, main', go: async (page, mock) => { await boot(page); room(mock, 'word-bomb', 2); await page.locator('.room-start-btn, .room-screen button').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(800); } },
  'wb-room-8': { root: '.room-screen, .room-wrap, main', go: async (page, mock) => { await boot(page); room(mock, 'word-bomb', 8); await page.locator('.room-start-btn, .room-screen button').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(800); } },
  'cb-room-8': { root: '.room-screen, .room-wrap, main', go: async (page, mock) => { await boot(page); room(mock, 'category-blitz', 8); await page.locator('.room-start-btn, .room-screen button').first().waitFor({ timeout: 15000 }); await page.waitForTimeout(800); } },
  'race-lobby-1': { root: '.wr-root', go: async (page, mock) => { await boot(page); room(mock, 'word-race', 1); await page.locator('.wr-root').waitFor({ timeout: 15000 }); await page.waitForTimeout(800); } },
  'race-lobby-8': { root: '.wr-root', go: async (page, mock) => { await boot(page); room(mock, 'word-race', 8); await page.locator('.wr-root').waitFor({ timeout: 15000 }); await page.waitForTimeout(800); } },
  'race-countdown': { root: '.wr-root', go: async (page, mock) => {
    await boot(page);
    const racers = seats(8).map((r, i) => ({ ...r, isBot: i > 0 }));
    room(mock, 'word-race', 8);
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
    const now = Date.now();
    const words = Array.from({ length: 12 }, (_, i) => `word${String.fromCharCode(97 + i)}`);
    mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words, target: 12, capMs: 60000, racers, serverNow: now, goAt: now + 30000 } });
    await page.locator('.wr-root').waitFor({ timeout: 15000 });
    await page.waitForTimeout(1500);
  } },
  'cb-countdown': { root: '.game-wrap', go: async (page, mock) => {
    await boot(page);
    room(mock, 'category-blitz', 8);
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 45, category: 'THINGS A PIRATE WOULD REFUSE TO EAT', categoryId: 'x', rerollsRemaining: 1 } });
    await page.locator('.countdown-overlay').waitFor({ timeout: 15000 });
    await page.waitForTimeout(300);
  } },
  'wb-watch-8': { root: '.game-wrap', go: async (page, mock) => {
    await boot(page);
    const players = seats(8).slice(1);
    mock.pushToClient({ type: 'room_joined', payload: { code: 'WXYZ' } });
    mock.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', gameType: 'word-bomb', hostId: 'p1', difficultyKey: 'chill', players: [...players, { id: ME, name: 'YOU' }] } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb', difficultyKey: 'chill', spectator: true } });
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p1', players, spectators: [{ id: ME, name: 'YOU' }], combo: 'er', timerSeconds: 20, maxLives: 3, usedWords: ['ever', 'river', 'water'] } });
    await page.locator('.game-spectating').waitFor({ timeout: 15000 });
    await page.waitForTimeout(4800);
  } },
  'cb-watch': { root: '.game-wrap', go: async (page, mock) => {
    await boot(page);
    const players = seats(8).slice(1);
    mock.pushToClient({ type: 'room_spectating', payload: { code: 'WXYZ' } });
    mock.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', hostId: 'p1', players, gameType: 'category-blitz', status: 'playing' } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz', spectator: true, watchOnly: true } });
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 45, category: 'THINGS A PIRATE WOULD REFUSE TO EAT', categoryId: 'x', rerollsRemaining: 0, topN: 376, spectate: true } });
    await page.getByTestId('watch-chip').waitFor({ timeout: 20000 });
    await page.waitForTimeout(800);
  } },
  'cb-between-rounds': { root: '.game-wrap', go: async (page, mock) => {
    await boot(page);
    const list = seats(8);
    room(mock, 'category-blitz', 8);
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 45, category: 'THINGS A PIRATE WOULD REFUSE TO EAT', categoryId: 'x', rerollsRemaining: 1 } });
    await page.waitForTimeout(3500);
    mock.pushToClient({ type: 'round_end', payload: { round: 1, totalRounds: 3, category: 'THINGS A PIRATE WOULD REFUSE TO EAT', nextInMs: 30000, sampleAnswers: ['figs', 'kale', 'hardtack'], playerResults: list.map((p, i) => ({ id: p.id, name: p.name, answers: ['ham', 'eggs'].slice(0, i % 3), roundScore: 999 - i * 111 })) } });
    await page.locator('.sc-show').waitFor({ timeout: 15000 });
    await page.waitForTimeout(5000); // past every card's count-up + number slam (a mid-slam number briefly overlaps its total)
  } },
  'class-join': { root: 'body', go: async (page) => { await page.goto('/french-rush?class=ABCD'); await page.locator('#fr-class-join input').first().waitFor({ timeout: 20000 }); await page.waitForTimeout(500); } },
};
