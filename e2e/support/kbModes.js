// e2e/support/kbModes.js — every typing mode, opened to a live field, for the phone-keyboard specs (phone-keyboard.spec.js,
// keyboard-type-fit.spec.js). Each: `input` the field, `keep` what must stay in view with the keyboard up, `settle` ms after
// `go` before the field is focused.
import { menuReady } from './menu.js';
import { RUSH_LANGS, re } from './rushMenu.js';

export const ME = 'e2e-player';
export const SEED = { 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.xp': JSON.stringify({ lv: 30, into: 0 }), 'taw.seenGameSpotlight': '1' };
export const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

async function room(page, mock, type, players, after) {
  await page.goto('/?portal=1');
  await menuReady(page);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: type, hostId: ME, difficultyKey: 'chill', players } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType: type } });
  await page.waitForTimeout(80);
  after();
}

export const MODES = {
  'word bomb': { input: '.game-input', keep: ['.game-combo', '.wb-timer-value'], settle: 5500, go: async (page, mock) => {
    const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p1', name: 'xX_SPEEDDEMON_Xx', lives: 3 }];
    await room(page, mock, 'word-bomb', players, () => mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'str', usedWords: ['strong', 'string', 'street', 'stream'], timerSeconds: 22 } }));
    await page.locator('.game-input').waitFor({ state: 'visible', timeout: 15000 });
  } },
  blitz: { input: '.game-input', keep: ['.cb-category-display', '.game-timer-row'], settle: 5500, go: async (page, mock) => {
    const players = [{ id: ME, name: 'YOU', isHost: true }, { id: 'p1', name: 'xX_SPEEDDEMON_Xx' }];
    await room(page, mock, 'category-blitz', players, () => mock.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 30, category: 'THINGS A PIRATE WOULD REFUSE TO EAT', categoryId: 'x', rerollsRemaining: 1 } }));
    await page.locator('.game-input').waitFor({ state: 'visible', timeout: 15000 });
  } },
  'word race': { input: '.wr-input', keep: ['.wr-typeword', '.wr-clock'], settle: 800, go: async (page, mock) => {
    const racers = [{ id: ME, name: 'YOU' }, { id: 'b1', name: 'BOT', isBot: true }];
    await room(page, mock, 'word-race', racers.map((r, i) => ({ ...r, isHost: i === 0 })), () => {
      const now = Date.now();
      const words = Array.from({ length: 25 }, (_, i) => `word${String.fromCharCode(97 + i)}`);
      mock.pushToClient({ type: 'race_start', payload: { seed: 11, variant: 'words', words, target: 25, capMs: 60000, racers, serverNow: now, goAt: now + 50 } });
      mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 60000 } });
    });
    await page.locator('.wr-root[data-race-status="racing"]').waitFor({ state: 'visible', timeout: 15000 });
  } },
  chain: { input: '.solo-input', keep: ['.solo-hero'], settle: 1500, go: async (page) => {
    await page.goto('/?chain=1&portal=1');
    await page.locator('.solo-input').waitFor({ state: 'visible', timeout: 20000 });
  } },
  fuse: { input: '.solo-input', keep: ['.solo-hero'], settle: 1500, go: async (page) => {
    await page.goto('/?fuse=1&portal=1');
    await page.locator('.solo-input').waitFor({ state: 'visible', timeout: 20000 });
  } },
  oddball: { input: '.ob-input', keep: ['[data-testid="oddball-ask"]', '.ob-clock'], settle: 600, go: async (page) => {
    await page.goto('/longshot');
    await page.getByRole('button', { name: /^PLAY/ }).click();
    await page.locator('.ob-input').waitFor({ state: 'visible', timeout: 20000 });
  } },
  // FRENCH RUSH fields: the WORD BANK search and JOIN ROOM (SAT / FRENCH play itself never opens a keyboard on a phone: tap mode)
  'word bank': { input: '.sr-bank input[type="search"]', keep: ['.sr-bank-row'], settle: 400, go: async (page) => {
    await page.goto('/french-rush');
    await page.getByRole('button', { name: re(RUSH_LANGS.fr.menu.bank) }).click();
    await page.locator('.sr-bank-row').first().waitFor();
  } },
  'class join': { input: '#fr-class-join input', keep: ['#fr-class-join label:last-of-type input', 'button[form="fr-class-join"]'], settle: 400, go: async (page) => {
    await page.goto('/french-rush?class=ABCD');
    await page.locator('#fr-class-join input').first().waitFor();
  } },
};
