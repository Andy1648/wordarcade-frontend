// e2e/first-ten-minutes.spec.js — a brand-new visitor's first ten minutes on a PC (dec13 pass), at 1366x768 and
// 1920x1080: a fresh context with every first-run moment ON (the tour, tutorials, patch notes, the progressive reveal,
// the auto name, quests), season 2 like production, the socket answered by a tiny fake server (create_room / add_bot /
// start_game / submit_word — the first turn at once, as roomManager sends it) and every HTTP write blocked.
//
// splash → title menu (one PLAY: WORD BOMB vs a bot) → a won game → results → the opened menu → the locked CHAIN
// preview (Esc closes) → a second game from the WORD BOMB card → the GEARS teaser. It FAILS on:
//   - a step with no way on (PLAY missing, the game never dealing a turn, no MENU on results, Esc not closing);
//   - the first turn's input not focused once the 3-2-1 ends (the first word typed would be lost);
//   - the results card's XP receipt printing a rate that rounds to 0 ("18 × 0" beside +3 — fixed dec13);
//   - any text under 13px, overlapping, cut or off screen on the title menu, the results card, the opened menu and the
//     GEARS preview;
//   - tour step 2 not closing on a typed letter once it has been up to read (or swallowing that letter's XP);
//   - the padlocked GEARS tile naming a gate that is not the blocker ("LV6" when a roll's worth of gems opens it first),
//     or a tap on it doing nothing (it opens the GEARS preview: what gears are, the gem gate with progress, the level).
// Shots: FIRST10_SHOTS=<dir>.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, modeEntry, navControl } from './support/menu.js';
import { fitProblems } from './support/fitProblems.js';

const OUT = process.env.FIRST10_SHOTS;
const ME = 'e2e-player';
const COMBOS = ['st', 'in', 'an', 'er'];
const WORDS = ['STRONG', 'WINTER', 'BANANA'];

test.use({ reducedMotion: 'no-preference' });

/** A one-room Word Bomb server: the bot never answers; my third accepted word knocks it out. */
async function fakeServer(page) {
  const g = { players: [], words: 0, sent: [] };
  await page.routeWebSocket(/onrender\.com/, (ws) => {
    const send = (type, payload) => ws.send(JSON.stringify({ type, payload }));
    const room = () => send('room_update', { code: 'FRST', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: g.players });
    const turn = (id) => send('turn_update', { currentPlayerId: id, players: g.players, combo: COMBOS[g.words], timerSeconds: 20, maxLives: 3, round: 1, difficultyKey: 'chill', usedWords: [] });
    send('connected', { id: ME });
    ws.onMessage((raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      g.sent.push(m.type);
      const p = m.payload || {};
      if (m.type === 'create_room') { g.players = [{ id: ME, name: p.name || 'YOU', lives: 3, isHost: true }]; room(); }
      else if (m.type === 'add_bot') { g.players.push({ id: 'b1', name: 'BOT', isBot: true, botDifficulty: p.difficulty || 'medium', lives: 3 }); room(); }
      else if (['set_game_type', 'set_difficulty', 'set_name', 'set_hero'].includes(m.type)) room();
      else if (m.type === 'start_game' || m.type === 'rematch') {
        g.words = 0;
        for (const x of g.players) x.lives = 3;
        send('game_started', { gameType: 'word-bomb' });
        turn(ME); // like roomManager: the first turn at once, its timer after the countdown
      } else if (m.type === 'submit_word') {
        g.words += 1;
        send('word_result', { accepted: true, word: p.word, playerId: ME });
        const bot = g.players.find((x) => x.isBot);
        if (bot) bot.lives = Math.max(0, bot.lives - 1);
        if (g.words >= WORDS.length) { setTimeout(() => send('game_over', { winnerId: ME }), 300); return; }
        turn('b1');
        setTimeout(() => turn(ME), 700);
      }
    });
  });
  return g;
}

// The level bar's "LV 1" digit: its LINE box (font ascent + descent) overhangs the bar's overflow clip by 3px top and
// bottom, while the digit's ink sits well inside — measured dec13 (line box 154–193 vs clip 157–190 at 1366x768).
const NOT_INK = [/^\.kx-lv-n ".*" is cut by \.kx-bar$/];
const defects = async (page, rootSel) => (await page.evaluate(fitProblems, { rootSel, minFont: 13 })).filter((d) => !NOT_INK.some((re) => re.test(d)));

for (const [W, H] of [[1366, 768], [1920, 1080]]) {
  test(`a new visitor's first ten minutes @ ${W}x${H}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: W, height: H });
    await installBackendMock(page, { newTutorials: true, patchNotes: true, autoName: true, freshReveal: true, quests: true, seedReduceMotion: false });
    const server = await fakeServer(page);
    let n = 0;
    const shot = async (name) => {
      if (!OUT) return;
      fs.mkdirSync(`${OUT}/${W}x${H}`, { recursive: true });
      n += 1;
      await page.screenshot({ path: `${OUT}/${W}x${H}/${String(n).padStart(2, '0')}-${name}.png` });
    };
    const settle = (ms = 700) => page.waitForTimeout(ms);

    // SPLASH → the title menu (production is season 2; the e2e config turns it off, the URL turns it back on)
    await page.goto('/?season2=1');
    await settle(1200);
    await shot('splash');
    const start = page.getByRole('button', { name: /PLAY TYPE TO START/i });
    await expect(start, 'the splash has one obvious way in').toBeVisible({ timeout: 15_000 });
    await start.click();
    await menuReady(page, 30_000);
    // the first-run tour: step 1 (TYPE ANYTHING = XP) moves on with a key, step 2 sits on PLAY
    await expect(page.locator('.spotlight-caption')).toContainText('TYPE ANYTHING', { timeout: 15_000 });
    await page.keyboard.type('hello');
    await expect(page.locator('.spotlight-caption')).toContainText('PLAY GAMES', { timeout: 15_000 });
    await settle();
    await shot('title-tour');
    // step 2 closes on a typed LETTER too once it has been up to read (dec13) — and that letter still counts as XP
    await page.waitForTimeout(1600);
    const xpBefore = await page.evaluate(() => window.__tawXp().intoLevel);
    await page.keyboard.press('KeyK');
    await expect(page.locator('.spotlight-overlay'), 'a typed letter closes tour step 2').toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__tawXp().intoLevel), { message: 'the closing letter is never swallowed' }).toBeGreaterThan(xpBefore);
    const play = page.locator('.tp-play');
    await expect(play, 'the title menu offers ONE obvious next step: PLAY').toBeVisible();
    expect(await defects(page, '.tp'), 'title menu').toEqual([]);

    // GAME 1: one tap → a room with a bot → started, no room screen in between
    await play.click();
    await expect.poll(() => server.sent.includes('start_game'), { message: 'PLAY starts a game vs a bot' }).toBe(true);
    expect(server.sent).toContain('add_bot');
    await page.locator('.countdown-overlay').waitFor({ state: 'detached', timeout: 15_000 });
    const input = page.locator('.game-input');
    await expect(input).toBeEnabled();
    await expect(input, 'the first turn is typeable at once — the first word is not lost').toBeFocused();
    await shot('first-turn');
    for (const w of WORDS) {
      await expect(input).toBeEnabled({ timeout: 8000 });
      await page.keyboard.type(w, { delay: 30 });
      await page.keyboard.press('Enter');
      await settle(900);
    }

    // RESULTS
    const card = page.locator('.game-over-overlay .rs2');
    await card.waitFor({ timeout: 15_000 });
    await settle(4500); // the receipt's counters land
    await shot('results');
    const why = page.getByTestId('rs2-xp-why');
    await expect(why).toBeVisible();
    const rate = Number((await why.textContent()).split('×')[1]);
    expect(rate, `the XP receipt's per-letter rate ("${await why.textContent()}") never rounds to 0`).toBeGreaterThan(0);
    expect(await defects(page, '.game-over-overlay .rs2'), 'results card').toEqual([]);
    const menuBtn = page.locator('.game-over-overlay').getByRole('button', { name: /^menu$/i });
    await expect(menuBtn, 'results always offer a way back').toBeVisible();
    await expect(page.locator('.game-over-overlay').getByRole('button', { name: /play again/i })).toBeVisible();
    await menuBtn.click();

    // THE OPENED MENU (the first game reveals the core)
    await menuReady(page);
    await expect(page.locator('[data-nav="contracts"]:visible').first()).toBeVisible({ timeout: 15_000 });
    await settle(1500);
    // queued first-game moments take their turn: answer each the way a player would (Esc / tap)
    for (let i = 0; i < 4 && (await page.locator('[role="dialog"]:visible, .ut-line:visible').count()); i += 1) {
      await shot(`moment-${i}`);
      await page.keyboard.press('Escape');
      await settle(1200);
    }
    await shot('menu');
    expect(await defects(page, '.homepage-stage'), 'opened menu').toEqual([]);

    // GEARS: the padlocked teaser names the gate the player is closer to — a roll's worth of gems after a bot win, not
    // "LV6" — and a tap opens its preview (dec13: the tap was a dead click)
    const gearsTile = navControl(page, 'gears').locator('visible=true').first();
    await expect(gearsTile).toHaveAttribute('data-locked', '');
    await expect(gearsTile).toHaveAttribute('aria-label', /unlocks at \d+ gems/i);
    const tileGate = (await gearsTile.locator('.kb-rval').textContent()).trim();
    expect(tileGate, 'the tile says the gem gate').toMatch(/^\d+ GEMS$/);
    const gb = await gearsTile.boundingBox();
    await page.mouse.click(gb.x + gb.width / 2, gb.y + gb.height / 2);
    const gp = page.getByTestId('gears-preview');
    await expect(gp, 'a tap on the locked GEARS tile opens its preview').toBeVisible();
    await settle(700);
    await shot('gears-preview');
    const gemRow = gp.locator('[data-gate="gems"]');
    await expect(gemRow).toContainText(`OPENS AT ${tileGate}`);
    const [have, price, toGo] = (await gemRow.locator('.glp-row-v').textContent()).match(/\d+/g).map(Number);
    expect(price).toBe(Number(tileGate.split(' ')[0]));
    expect(have, 'the preview counts the gems the results card paid').toBeGreaterThan(0);
    expect(have + toGo).toBe(price);
    await expect(gp.locator('[data-gate="level"]')).toContainText(/OPENS AT LV \d+/);
    expect(await defects(page, '[data-testid="gears-preview"]'), 'gears preview').toEqual([]);
    await page.keyboard.press('Escape');
    await expect(gp).toHaveCount(0);
    await settle(1200);
    while (await page.locator('.ut-line:visible').count()) { await page.keyboard.press('Escape'); await settle(1200); }

    // CHAIN is level-gated for a newcomer: its preview says so, and Esc closes it
    // a locked card is aria-disabled (Playwright's click waits for "enabled" forever) — a player's mouse still opens it
    const chainBox = await modeEntry(page, 'chain').first().boundingBox();
    await page.mouse.click(chainBox.x + chainBox.width / 2, chainBox.y + chainBox.height / 2);
    const preview = page.getByRole('dialog', { name: /CHAIN — locked preview/ });
    await expect(preview).toBeVisible();
    await expect(preview).toContainText(/UNLOCKS AT LV \d+/);
    await shot('chain-preview');
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
    await settle(1200);
    while (await page.locator('.ut-line:visible').count()) { await page.keyboard.press('Escape'); await settle(1200); }

    // GAME 2 from the WORD BOMB card: dialog → CREATE ROOM → name → room → add a bot → START
    await modeEntry(page, 'word-bomb').first().click();
    await page.getByRole('button', { name: /create room/i }).first().click();
    const cont = page.getByRole('button', { name: /continue/i }).first();
    // the name step (the auto name prefilled) comes before every CREATE ROOM
    await cont.waitFor({ timeout: 10_000 });
    await cont.click();
    await page.locator('.room-box').waitFor({ timeout: 15_000 });
    await page.locator('.room-addbot-btn').click();
    await page.locator('.room-addbot-diff').first().click();
    await page.getByRole('button', { name: /^start/i }).first().click();
    await page.locator('.countdown-overlay').waitFor({ state: 'detached', timeout: 15_000 });
    for (const w of WORDS) {
      await expect(input).toBeEnabled({ timeout: 8000 });
      await page.keyboard.type(w, { delay: 30 });
      await page.keyboard.press('Enter');
      await settle(900);
    }
    await card.waitFor({ timeout: 15_000 });
    await settle(2500);
    await shot('results-2');
    await page.locator('.game-over-overlay').getByRole('button', { name: /^menu$/i }).click();
    await menuReady(page);
    await settle(1500);
    while (await page.locator('[role="dialog"]:visible, .ut-line:visible').count()) { await page.keyboard.press('Escape'); await settle(1200); }

    // GEARS after two games: still padlocked (two bot wins are short of a roll) and still naming the gem gate
    await expect(gearsTile).toHaveAttribute('aria-label', /unlocks at \d+ gems/i);
    await shot('gears-teaser');
  });
}
