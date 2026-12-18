// e2e/support/soloBot.js — the solo "vs bot" flow, driven from the backend mock: a cold /word-bomb/play or /category-blitz/play
// visitor gets the boot screen (the bot intro), a room with ONE bot is provisioned, the round starts by itself, the bot types,
// the run ends, and REMATCH. Season 2 on (what players get). The bot wears the server's longest persona name.
export const ME = 'e2e-player';
export const BOT = { id: 'bot', name: 'MAINFRAME-MABEL', isBot: true, botDifficulty: 'medium' };
export const SEED = { 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1' };
const seats = (lives = 3) => [{ id: ME, name: 'YOU', lives, isHost: true }, { ...BOT, lives: 3 }];

async function boot(page, mock, mode) {
  await page.goto(`/${mode}/play?season2=1`);
  await page.locator('.deepland-title').waitFor({ timeout: 20000 });
  await mock.waitForSent('add_bot');
}
async function live(page, mock, mode, list = seats()) {
  await boot(page, mock, mode);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: mode, hostId: ME, difficultyKey: 'chill', players: list } });
  await mock.waitForSent('start_game');
  mock.pushToClient({ type: 'game_started', payload: { gameType: mode } });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-view') === 'game', null, { timeout: 15000 });
}
const wbTurn = (mock, who, list = seats()) => mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: who, players: list, combo: 'str', usedWords: ['strong', 'astral'], timerSeconds: 20, maxLives: 3 } });
const cbRound = (mock) => mock.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 3, timerSeconds: 45, category: 'THINGS A PIRATE WOULD REFUSE TO EAT', categoryId: 'x', rerollsRemaining: 1 } });

export const SOLO = {
  'wb-boot': { go: async (page, mock) => { await boot(page, mock, 'word-bomb'); await page.waitForTimeout(400); } },
  'cb-boot': { go: async (page, mock) => { await boot(page, mock, 'category-blitz'); await page.waitForTimeout(400); } },
  'wb-bot-typing': { go: async (page, mock) => {
    await live(page, mock, 'word-bomb');
    wbTurn(mock, 'bot');
    await page.waitForTimeout(5200); // past the 3-2-1 and its dim
    mock.pushToClient({ type: 'typing_update', payload: { playerId: 'bot', text: 'stro' } });
    await page.waitForTimeout(500);
  } },
  'wb-my-turn': { go: async (page, mock) => {
    await live(page, mock, 'word-bomb');
    wbTurn(mock, ME);
    await page.waitForTimeout(5200);
  } },
  'cb-round': { go: async (page, mock) => {
    await live(page, mock, 'category-blitz');
    cbRound(mock);
    await page.waitForTimeout(5200);
  } },
  'wb-over-lose': { over: true, go: async (page, mock) => {
    const list = seats(0);
    await live(page, mock, 'word-bomb', list);
    wbTurn(mock, ME, list);
    await page.waitForTimeout(300);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: 'bot', finalScores: [{ id: ME, name: 'YOU', score: 0 }, { id: 'bot', name: BOT.name, score: 9876543 }] } });
    await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
    await page.waitForTimeout(1800);
  } },
  'wb-over-win': { over: true, go: async (page, mock) => {
    const list = [{ id: ME, name: 'YOU', lives: 2, isHost: true }, { ...BOT, lives: 0 }];
    await live(page, mock, 'word-bomb', list);
    wbTurn(mock, ME, list);
    await page.waitForTimeout(300);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: [{ id: ME, name: 'YOU', score: 9876543 }, { id: 'bot', name: BOT.name, score: 0 }] } });
    await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
    await page.waitForTimeout(1800);
  } },
  'cb-over': { over: true, go: async (page, mock) => {
    await live(page, mock, 'category-blitz');
    cbRound(mock);
    await page.waitForTimeout(300);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: 'bot', finalScores: [{ id: ME, name: 'YOU', score: 0 }, { id: 'bot', name: BOT.name, score: 9876 }] } });
    await page.locator('.game-over-overlay').waitFor({ timeout: 15000 });
    await page.waitForTimeout(1800);
  } },
  'wb-rematch': { over: true, go: async (page, mock) => {
    await SOLO['wb-over-lose'].go(page, mock);
    await page.locator('.game-over-overlay button', { hasText: 'PLAY AGAIN' }).first().click();
    await page.waitForTimeout(600);
  } },
  'cb-rematch': { over: true, go: async (page, mock) => {
    await SOLO['cb-over'].go(page, mock);
    await page.locator('.game-over-overlay button', { hasText: 'PLAY AGAIN' }).first().click();
    await page.waitForTimeout(600);
  } },
};
