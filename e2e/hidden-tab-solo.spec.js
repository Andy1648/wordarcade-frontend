// e2e/hidden-tab-solo.spec.js — the HIDDEN-TAB audit of the solo modes (dec14). Each mode is started, the
// tab is hidden mid-round (e2e/support/hiddenTab.js: hidden visibility, rAF held, timers throttled to 1 s)
// for 10 s and for 60 s, then shown again. Logged per run: the round's own state before / after (clock,
// lives, prompt), music playing while hidden, SFX started while hidden, and the burst of animations / SFX
// in the first 300 ms back against the busiest 300 ms before hiding. ASSERTED: no music while hidden (it resumes on
// return), no burst of animations / sounds on return, no page error. The game clocks are LOGGED, not asserted: every
// solo clock keeps running while the tab is hidden (by design — see the PR for the table and the proposal).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode, satSetupGo } from './support/menu.js';
import { installHiddenTab, hiddenFor } from './support/hiddenTab.js';
import { RUSH_LANGS, re } from './support/rushMenu.js';

const FR = RUSH_LANGS.fr.menu;

test.use({ reducedMotion: 'no-preference' });
const ME = 'e2e-player';
const text = (page, sel) => page.locator(sel).first().innerText({ timeout: 1000 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '-');

async function seedSolo(page) {
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'taw.chain.runs': '5', 'taw.fuse.runs': '5', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.seenMenu': '1' })) localStorage.setItem(k, v);
  });
}

const MODES = {
  CHAIN: {
    async start(page) {
      await seedSolo(page);
      await page.goto('/?chain=1&portal=1');
      await page.locator('.solo-input').waitFor({ state: 'visible', timeout: 20000 });
      await page.locator('.solo-input').pressSequentially('x'); // arms the clock (and is a gesture: music)
    },
    state: async (page) => `clock ${await text(page, '.solo-hero-secs')} | ${await text(page, '.solo-hud-stats')} | over ${await page.locator('.solo-over').count()}`,
  },
  FUSE: {
    async start(page) {
      await seedSolo(page);
      await page.goto('/?fuse=1&portal=1');
      await page.locator('.solo-input').waitFor({ state: 'visible', timeout: 20000 });
      await page.locator('.solo-input').pressSequentially('x');
    },
    state: async (page) => `clock ${await text(page, '.solo-hero-secs')} | ${await text(page, '.solo-hud-stats')} | over ${await page.locator('.solo-over').count()}`,
  },
  'SAT LINEUP': {
    async start(page) {
      await page.goto('/?satRush=1&portal=1');
      await (await revealMode(page, 'sat-rush')).click();
      await page.getByRole('button', { name: /LINEUP/ }).click();
      await satSetupGo(page);
      await page.locator('.sr-card').waitFor({ timeout: 15000 });
      await page.keyboard.press('Shift');
    },
    state: async (page) => `${await text(page, '.sr-hud')} | mult ${await text(page, '.sr-mult')} | results ${await page.locator('.sr-results, .sr-casefile').count()}`,
  },
  'SAT BRIEFING': {
    async start(page) {
      await page.goto('/?satRush=1&portal=1');
      await (await revealMode(page, 'sat-rush')).click();
      await page.getByRole('button', { name: /BRIEFING/ }).click();
      await satSetupGo(page);
      await page.getByRole('button', { name: 'Start the run' }).click();
      await page.locator('.sr-card').waitFor({ timeout: 15000 });
      await page.keyboard.press('Shift');
    },
    state: async (page) => `${await text(page, '.sr-hud')} | mult ${await text(page, '.sr-mult')} | results ${await page.locator('.sr-results, .sr-casefile').count()}`,
  },
  'FRENCH RUSH (timed)': {
    async start(page) {
      await page.goto('/french-rush?mode=lineup&level=easy&n=10&pace=timed');
      await page.locator('.sr-setup').waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: re(FR.start) }).click();
      await page.locator('.sr-card').waitFor({ timeout: 15000 });
      await page.keyboard.press('Shift');
    },
    state: async (page) => `${await text(page, '.sr-hud')} | results ${await page.locator('.sr-results, .sr-casefile').count()}`,
  },
  LONGSHOT: {
    async start(page) {
      await page.goto('/longshot');
      await page.getByRole('button', { name: /^PLAY/ }).click();
      await page.getByTestId('oddball-input').pressSequentially('x');
    },
    state: async (page) => `clock ${await text(page, '.ob-clock')} | ${await page.locator('.ob-pips').getAttribute('aria-label').catch(() => '-')} | ${await text(page, '.ob-msg')}`,
  },
  'WB vs BOT': {
    async start(page, mock) {
      await page.goto('/?portal=1');
      await menuReady(page);
      const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'bot-1', name: 'BOTTY', lives: 3, isBot: true }];
      mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
      await page.waitForTimeout(60);
      mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
      await page.waitForTimeout(3500);
      mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'bot-1', players, combo: 'str', usedWords: [], timerSeconds: 22, maxLives: 3 } });
      await page.keyboard.press('Shift');
      // the server keeps playing while the tab is hidden: the bot's turns and words keep arriving
      this.during = async () => {
        const used = [];
        for (const [i, w] of ['strong', 'street', 'strap', 'strike', 'stripe', 'strand'].entries()) {
          used.push(w);
          const pid = i % 2 ? ME : 'bot-1';
          mock.pushToClient({ type: 'word_result', payload: { playerId: pid, word: w, accepted: true } });
          mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: i % 2 ? 'bot-1' : ME, players, combo: 'str', usedWords: [...used], timerSeconds: 22, maxLives: 3 } });
          await page.waitForTimeout(700);
        }
      };
    },
    state: async (page) => `turn ${await text(page, '.wb-seat .game-player-card.current .game-player-name-text')} | used ${await page.locator('.game-used-chip').count()}`,
  },
  'WORD RACE vs BOTS': {
    async start(page, mock) {
      await page.goto('/?portal=1');
      await menuReady(page);
      const racers = [{ id: ME, name: 'YOU' }, { id: 'b1', name: 'RIVAL', isBot: true }];
      const WORDS = ['apple', 'brave', 'cloud', 'dance', 'eagle', 'flame', 'grape', 'house'];
      mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: racers.map((r, i) => ({ ...r, isHost: i === 0 })) } });
      await page.waitForTimeout(80);
      mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-race' } });
      await page.waitForTimeout(80);
      const now = Date.now();
      mock.pushToClient({ type: 'race_start', payload: { seed: 7, variant: 'words', words: WORDS, target: WORDS.length, capMs: 120000, racers, serverNow: now, goAt: now + 50 } });
      mock.pushToClient({ type: 'race_go', payload: { serverNow: now, goAt: now + 50, endsAt: now + 120000 } });
      await page.locator('.wr-root[data-race-status="racing"]').waitFor({ timeout: 15000 });
      await page.locator('.wr-input').pressSequentially('a');
      this.during = async () => {
        for (let i = 1; i <= 6; i += 1) {
          mock.pushToClient({ type: 'race_progress', payload: { racerId: 'b1', index: i, word: WORDS[i - 1] } });
          await page.waitForTimeout(700);
        }
      };
    },
    state: async (page) => `${await page.locator('.wr-root').getAttribute('data-race-status').catch(() => '-')} | ${await text(page, '.wr-track, .wr-lanes')}`.slice(0, 160),
  },
};

for (const [name, m] of Object.entries(MODES)) {
  for (const secs of [10, 60]) {
    test(`hidden tab: ${name}, ${secs} s away`, async ({ page }) => {
      test.setTimeout(secs * 1000 + 90_000);
      const mock = await installBackendMock(page);
      await installHiddenTab(page);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const ctx = {};
      await m.start.call(ctx, page, mock);
      await page.waitForTimeout(1200);
      const s0 = await m.state(page);
      let r;
      if (ctx.during) {
        const run = hiddenFor(page, secs * 1000);
        await page.waitForTimeout(500);
        await ctx.during();
        r = await run;
      } else r = await hiddenFor(page, secs * 1000);
      const s1 = await m.state(page);
      await page.waitForTimeout(2500);
      const s2 = await m.state(page);
      console.log(`[hidden-tab] ${name} ${secs}s ${JSON.stringify({ s0, s1, s2, ...r })}`);
      expect(errors, 'no page errors').toEqual([]);
      // MUSIC: a hidden tab is silent, and the track comes back with the tab
      expect(r.musicHidden, 'no music while the tab is hidden').toBe(0);
      expect(r.musicBack, 'the music resumes on return').toBe(r.musicBefore);
      // NO PILE-UP: what happened while away is not replayed in one burst on return
      expect(r.burstAnims300, 'animations started in the first 300 ms back').toBeLessThanOrEqual(Math.max(3, r.baseAnims300));
      expect(r.burstSfx300, 'sounds started in the first 300 ms back').toBeLessThanOrEqual(2);
    });
  }
}
