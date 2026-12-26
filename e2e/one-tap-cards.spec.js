// e2e/one-tap-cards.spec.js — ONE-TAP ROUNDS on the backend mock (dec26, addictiveness audit #1). The live twin
// (e2e/one-tap-live.spec.js, opt-in) plays each path to the first accepted word on a real local backend; this one runs
// in the normal suite and pins the frames + the coach:
//   - the WORD BOMB / CATEGORY BLITZ mode cards lead with PLAY VS BOT, sending the big PLAY button's sequence
//     (Blitz: the deep link's) and no CREATE ROOM / name screen
//   - alone in a WORD BOMB room, START reads PLAY SOLO: add_bot, then start_game once the bot is seated
//   - the first-visit TYPE ANYTHING = XP wash leaves the big PLAY button undimmed
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { modeButton } from './support/liveMenu.js';

const ME = 'e2e-player';
const SEQ = /^(create_room|set_game_type|set_difficulty|set_packs|set_rounds|add_bot|start_game)$/;

for (const [w, h] of [[1366, 768], [390, 844]]) {
  test(`${w}x${h}: the WORD BOMB card's PLAY VS BOT sends the big PLAY button's frames`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await modeButton(page, 'word-bomb').click();
    const solo = page.locator('.mode-dialog-btn-solo:visible');
    await expect(solo).toHaveText('PLAY VS BOT');
    await expect(page.locator('.mode-dialog-btn-create:visible')).toHaveText('CREATE ROOM'); // still the second row
    await solo.click();
    await mock.waitForSent('add_bot');
    expect(mock.sentTypes().filter((t) => SEQ.test(t))).toEqual(['create_room', 'set_game_type', 'set_difficulty', 'add_bot']);
    const sent = mock.sentFrames();
    expect(sent.find((f) => f.type === 'create_room').payload.isPublic).toBe(false);
    expect(sent.find((f) => f.type === 'set_game_type').payload.gameType).toBe('word-bomb');
    expect(sent.find((f) => f.type === 'add_bot').payload.difficulty).toBe('medium');
    // the roster is ready → start_game, exactly once
    const players = [{ id: ME, name: 'ME', isHost: true }, { id: 'bot1', name: 'BOT', isBot: true, botDifficulty: 'medium' }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players, gameType: 'word-bomb', status: 'waiting' } });
    await mock.waitForSent('start_game');
    expect(mock.sentTypes().filter((t) => t === 'start_game')).toHaveLength(1);
    await expect(page.getByRole('textbox', { name: 'YOUR NAME' })).toHaveCount(0); // never the name screen
  });

  test(`${w}x${h}: the CATEGORY BLITZ card's PLAY VS BOT sends the deep link's frames`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    await modeButton(page, 'category-blitz').click();
    const solo = page.locator('.mode-dialog-btn-solo:visible');
    await expect(solo).toHaveText('PLAY VS BOT');
    await solo.click();
    await mock.waitForSent('add_bot');
    expect(mock.sentTypes().filter((t) => SEQ.test(t))).toEqual(['create_room', 'set_game_type', 'set_packs', 'add_bot']);
    expect(mock.sentFrames().find((f) => f.type === 'set_game_type').payload.gameType).toBe('category-blitz');
  });

  test(`${w}x${h}: alone in a WORD BOMB room, PLAY SOLO adds the bot then starts`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const mock = await installBackendMock(page);
    await page.goto('/?portal=1&season2=1');
    await menuReady(page);
    const alone = [{ id: ME, name: 'ME', isHost: true }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players: alone, gameType: 'word-bomb', status: 'waiting', difficultyKey: 'chill' } });
    const btn = page.getByTestId('room-play-solo');
    await expect(btn).toHaveText(/PLAY SOLO/);
    await expect(btn).toBeEnabled();
    await btn.click();
    await mock.waitForSent('add_bot');
    expect(mock.sentFrames().find((f) => f.type === 'add_bot').payload.difficulty).toBe('medium');
    expect(mock.sentTypes()).not.toContain('start_game'); // not before the bot is seated
    const withBot = [...alone, { id: 'bot1', name: 'BOT', isBot: true, botDifficulty: 'medium' }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players: withBot, gameType: 'word-bomb', status: 'waiting', difficultyKey: 'chill' } });
    await mock.waitForSent('start_game');
    expect(mock.sentTypes().filter((t) => t === 'start_game')).toHaveLength(1);
  });

  test(`${w}x${h}: the TYPE ANYTHING = XP wash leaves the big PLAY button undimmed`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route('**/umami.is/**', (r) => r.abort());
    await installBackendMock(page, { freshReveal: true }); // a newcomer's stage 0: the title + its one PLAY
    await page.goto('/?season2=1'); // a fresh context through the splash: the tour runs over the title's one PLAY
    await page.getByRole('button', { name: /PLAY T(YPE|AP) TO START/i }).click();
    await menuReady(page, 30_000);
    await expect(page.locator('.spotlight-caption')).toContainText('TYPE ANYTHING', { timeout: 15_000 });
    const play = await page.locator('.tp-play').boundingBox();
    const holes = await page.locator('.spotlight-wash mask rect[fill="#000"]').evaluateAll((rs) => rs.map((r) => { const b = r.getBBox(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }));
    expect(holes, 'the wash has two cut-outs: the level bar and PLAY').toHaveLength(2);
    const covered = holes.some((b) => b.x <= play.x + 1 && b.y <= play.y + 1 && b.x + b.width >= play.x + play.width - 1 && b.y + b.height >= play.y + play.height - 1);
    expect(covered, `PLAY sits fully inside a cut-out: play ${JSON.stringify(play)} holes ${JSON.stringify(holes)}`).toBe(true);
    await expect(page.locator('.spotlight-hole')).toHaveClass(/is-bare/); // the bar keeps its ring, the wash is the SVG
  });
}
