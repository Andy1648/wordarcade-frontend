// e2e/support/ingameBoards.js — boot every in-game board MID-ROUND (a prompt up, a word half typed) for the big-screen fill checks
// (e2e/big-screens.spec.js). The frames come from the backend mock, the solo modes from their own links.
import { readFileSync } from 'node:fs';
import { installBackendMock } from './backendMock.js';
import { menuReady, revealMode } from './menu.js';

const ACCEPT = readFileSync(new URL('../../src/solo/words.accept.txt', import.meta.url), 'utf8').split(/\s+/).filter((w) => /^[a-z]+$/.test(w));
const LONG = ACCEPT.filter((w) => w.length >= 9 && w.length <= 12);
const ME = 'e2e-player';
const NAMES = ['YOU', 'MAXIMUMOVERDRIVE', 'QUINTESSENTIAL', 'BARTHOLOMEW', 'GWENDOLYN', 'ALEXANDRIA', 'FITZWILLIAM', 'WOLFGANG'];
const seat = (n) => Array.from({ length: n }, (_, i) => ({ id: i ? `p${i}` : ME, name: NAMES[i], lives: 3, isHost: !i }));

export const seedGame = (page) => page.addInitScript(() => {
  for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
  localStorage.setItem('taw.chain.runs', '9'); localStorage.setItem('taw.fuse.runs', '9');
  window.__TAW_NO_CONTRACTS = true;
});

async function room(page, gameType, n) {
  await seedGame(page);
  const mock = await installBackendMock(page);
  await page.goto('/?portal=1');
  await menuReady(page);
  const players = seat(n);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCDE', gameType, hostId: ME, difficultyKey: 'chill', players } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType } });
  await page.waitForTimeout(80);
  return { mock, players };
}

const typeHalf = async (page, sel, word) => { const i = page.locator(sel).first(); await i.waitFor(); await i.fill(word); };

export const INGAME = [
  ...[2, 8].map((n) => ({ name: `word bomb, ${n} players`, root: '.game-wrap', nav: async (page) => {
    const { mock, players } = await room(page, 'word-bomb', n);
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'ing', usedWords: [], timerSeconds: 30 } });
    await page.locator('.game-wrap').waitFor();
    await typeHalf(page, '.game-input', 'singin');
  } })),
  ...[2, 8].map((n) => ({ name: `blitz, ${n} players`, root: '.game-wrap', nav: async (page) => {
    const { mock } = await room(page, 'category-blitz', n);
    mock.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 60, category: 'THINGS IN A MAGICIAN HAT', categoryId: 'fruits', rerollsRemaining: 1 } });
    await page.locator('.game-wrap').waitFor();
    await typeHalf(page, '.game-input', 'rabbi');
  } })),
  ...['chain', 'fuse'].map((mode) => ({ name: mode, root: '.solo-root', nav: async (page) => {
    await seedGame(page);
    await installBackendMock(page);
    await page.goto(`/?${mode}=1&portal=1&soloms=60000`);
    await page.locator('.solo-root:not(.is-loadstate)').waitFor({ state: 'visible', timeout: 30000 });
    const input = page.locator('.solo-root input').first();
    const ph = (await input.getAttribute('placeholder')) || '';
    const need = ((/"([^"]+)"/.exec(ph) || [])[1] || '').toLowerCase();
    const w = LONG.find((x) => (mode === 'chain' ? x.startsWith(need) : x.includes(need))) || 'elephant';
    await input.fill(w.slice(0, Math.max(need.length + 2, 5)));
  } })),
  { name: 'word race', root: '.wr-root', nav: async (page) => {
    await seedGame(page);
    const mock = await installBackendMock(page);
    await page.goto('/?portal=1');
    await menuReady(page);
    const words = LONG.slice(0, 12);
    const racers = [{ id: ME, name: 'YOU' }, { id: 'b1', name: 'MAXIMUMOVERDRIVE', isBot: true }, { id: 'b2', name: 'QUINTESSENTIAL', isBot: true }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: racers.map((r, i) => ({ ...r, isHost: i === 0 })) } });
    await page.waitForTimeout(80);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
    await page.waitForTimeout(80);
    const now = Date.now();
    mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words, target: words.length, capMs: 60000, racers, serverNow: now, goAt: now + 50 } });
    mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
    await page.locator('.wr-root[data-race-status="racing"]').waitFor({ timeout: 15000 });
    const input = page.locator('.wr-input');
    for (let i = 0; i < 2; i++) await input.pressSequentially(words[i], { delay: 2 });
    await input.pressSequentially(words[2].slice(0, 4), { delay: 2 });
  } },
  { name: 'sat rush', root: '.sr-app', nav: async (page) => {
    await seedGame(page);
    await installBackendMock(page);
    await page.goto('/?satRush=1&portal=1');
    await (await revealMode(page, 'sat-rush')).click();
    await page.getByRole('button', { name: /BRIEFING/ }).click();
    await page.locator('.sr-setup').waitFor();
    await page.locator('.sr-setup .sr-btn').click();
    await page.locator('.sr-brief-page').waitFor();
    await page.getByRole('button', { name: 'Start the run' }).click();
    await page.locator('.sr-slots').waitFor({ timeout: 15000 });
    await page.waitForTimeout(4000); // a clue or two out
  } },
  { name: 'longshot', root: '.ob-root', nav: async (page) => {
    await seedGame(page);
    await installBackendMock(page);
    await page.goto('/longshot');
    await page.getByRole('button', { name: /^PLAY/ }).click();
    const input = page.getByTestId('oddball-input');
    await input.waitFor();
    await input.fill('lighthou');
  } },
];
