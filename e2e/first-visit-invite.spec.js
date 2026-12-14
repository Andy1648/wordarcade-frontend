// e2e/first-visit-invite.spec.js — A FIRST VISIT NEVER RELOADS ITSELF (live bug, dec10). With the season-2 reset live on the
// server, every brand-new browser was taken for an old save: the page reloaded ~1 s in, and a friend opening a room invite
// landed on the menu. An empty browser + ?join=CODE must load once and stay in the room.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';

const CODE = 'KZRTB';
const room = (name) => ({
  code: CODE, hostId: 'h', isPublic: false, inGame: false, gameType: 'word-bomb', difficulty: 'chill',
  players: [{ id: 'h', name: 'HOST' }, { id: 'test-player', name }],
});

async function open(page, seed = {}) {
  let loads = 0;
  page.on('domcontentloaded', () => { loads += 1; });
  const mock = await installBackendMock(page);
  await mockBoard(page, [], { caps: true, econ: true, boardEcon: true, weekly: true, season2: true, season2Reset: true });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('fv')) return;
    sessionStorage.setItem('fv', '1');
    localStorage.clear(); // a browser that has never been here (the mock seeds a returning player)
    for (const [k, v] of Object.entries(s)) Storage.prototype.setItem.call(localStorage, k, v);
  }, seed);
  const caps = page.waitForResponse(/rpc\/lb_caps/);
  await page.goto(`/?portal=1&season2=1&join=${CODE}`);
  await caps;
  return { mock, loads: () => loads };
}

test('an empty browser opens an invite: one load, and it stays in the room', async ({ page }) => {
  const { mock, loads } = await open(page);
  await mock.waitForSent('join_room', 10000);
  mock.pushToClient({ type: 'room_joined', payload: { code: CODE } });
  mock.pushToClient({ type: 'room_update', payload: room('NEW') });
  await expect(page.getByText('HOST').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('taw.econ'))).toBe('13'); // the boot check ran
  await page.waitForTimeout(2500);
  expect(loads(), 'the page never reloads itself').toBe(1);
  await expect(page.getByText('HOST').first()).toBeVisible();
});
