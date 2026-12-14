// e2e/game-cold-path.spec.js — dec13, the in-game cold path (menu click → first typeable frame at 4x CPU + Fast 3G).
//  1. A mode's code + first-round data start loading when its MODE DIALOG opens (lib/modePreload.js), not after the
//     press: the solo word list (wordsData, 221 KB) used to begin downloading only once CHAIN / FUSE's PLAY was hit.
//  2. Word Bomb's PAUSE TO LEARN list (the same solo words + the glossary, ~280 KB and a 50k-word Set build) loads
//     AFTER the 3-2-1, never under it: the countdown's steps are timers that waited behind that work.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode } from './support/menu.js';

const ME = 'e2e-player';
const seed = (page) => page.addInitScript(() => {
  for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
  localStorage.setItem('wa_has_played', '1');
  localStorage.setItem('taw.chain.runs', '9');
  localStorage.setItem('taw.fuse.runs', '9');
  window.__TAW_NO_CONTRACTS = true;
});
const watch = (page) => {
  const seen = [];
  page.on('request', (r) => seen.push(r.url()));
  return (re) => seen.some((u) => re.test(u));
};

for (const [mode, chunk] of [['chain', /\/ChainGame-[^/]+\.js$/], ['fuse', /\/FuseGame-[^/]+\.js$/]]) {
  test(`${mode.toUpperCase()}: opening the dialog starts its code + word list before PLAY is pressed`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await installBackendMock(page);
    await seed(page);
    const saw = watch(page);
    await page.goto('/?portal=1');
    await menuReady(page);
    expect(saw(/\/wordsData-[^/]+\.js$/), 'the menu alone never pulls the solo word list').toBe(false);
    await (await revealMode(page, mode)).first().click();
    await expect(page.getByRole('button', { name: 'PLAY', exact: true })).toBeVisible();
    await expect.poll(() => saw(chunk), { timeout: 10000 }).toBe(true);
    await expect.poll(() => saw(/\/wordsData-[^/]+\.js$/), { timeout: 10000 }).toBe(true);
  });
}

test('SAT RUSH: opening the dialog starts its code before LINEUP / BRIEFING is pressed', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await installBackendMock(page);
  await seed(page);
  const saw = watch(page);
  await page.goto('/?portal=1');
  await menuReady(page);
  await (await revealMode(page, 'sat-rush')).first().click();
  await expect(page.getByRole('button', { name: /LINEUP/ })).toBeVisible();
  await expect.poll(() => saw(/\/SatRushGame-[^/]+\.js$/), { timeout: 10000 }).toBe(true);
});

test('WORD BOMB: the PAUSE TO LEARN list loads after the 3-2-1, not under it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const mock = await installBackendMock(page);
  await seed(page);
  // both moments are stamped IN the page, on one clock: when the input first goes live (a rAF watcher) and when the word
  // list was requested (its resource timing) — a Node-side Date.now() after toBeEnabled's polling lands tens of ms late
  await page.addInitScript(() => {
    window.__inputLive = 0;
    const watch = () => {
      const el = document.querySelector('.game-wrap input.game-input');
      if (el && !el.disabled) { window.__inputLive = performance.now(); return; }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.goto('/?portal=1');
  await menuReady(page);
  const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'b1', name: 'BOT', lives: 3, isBot: true }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, players, status: 'waiting' } });
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'at', usedWords: [], timerSeconds: 30 } });
  await page.waitForFunction(() => window.__inputLive > 0, null, { timeout: 30000 }); // the 3-2-1 is over: GO
  const listAt = () => page.evaluate(() => {
    const e = performance.getEntriesByType('resource').find((r) => /\/wordsData-[^/]+\.js$/.test(r.name));
    return e ? e.startTime : 0;
  });
  await expect.poll(listAt, { timeout: 10000, message: 'the list still loads, after the countdown' }).toBeGreaterThan(0);
  const live = await page.evaluate(() => window.__inputLive);
  expect(await listAt(), 'the word list was requested while the countdown ran').toBeGreaterThanOrEqual(live - 20);
});
