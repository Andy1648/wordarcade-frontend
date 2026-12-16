// e2e/race-lobby-kind.spec.js — the WORD RACE lobby says what kind of room it is (dec14 regression pass: a PUBLIC race room —
// listed, the server's STARTS IN clock running — printed PRIVATE ROOM in its header; the header was a fixed string). The
// room_update payload carries isPublic; the header reads it. QUICK MATCH is its own shape (race_queue) and is untouched.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

const ME = 'e2e-player';
const racers = [
  { id: ME, name: 'YOU', isHost: true },
  { id: 'p2', name: 'RIVAL' },
];

for (const { isPublic, auto, want } of [
  { isPublic: true, auto: 18000, want: 'PUBLIC ROOM' },
  { isPublic: false, auto: undefined, want: 'PRIVATE ROOM' },
]) {
  test(`a ${want.toLowerCase()} says ${want}`, async ({ page }) => {
    const mock = await installBackendMock(page);
    await page.goto('/?portal=1');
    await menuReady(page);
    mock.pushToClient({
      type: 'room_update',
      payload: { code: 'RACE1', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', isPublic, autoStartInMs: auto, players: racers },
    });
    await page.locator('.wr-lobby').waitFor({ state: 'visible' });
    await expect(page.getByTestId('race-lobby-kind')).toHaveText(want);
    if (isPublic) await expect(page.getByTestId('room-autostart')).toHaveText(/STARTS IN \d+s/);
  });
}
