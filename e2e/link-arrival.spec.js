// e2e/link-arrival.spec.js — ARRIVING FROM A LINK (dec12). A cold visitor (an empty browser) opens each URL we hand out:
// a room invite (/room/CODE?ref=share and /?join=CODE), a WORD RACE challenge, a LONGSHOT / old DAILY share, a class
// link, and the two Stripe returns. Each lands on a house-styled screen that says what is happening, with a way on —
// and the MENU NEVER SHOWS ON ITS OWN FIRST (a probe samples the page every 30ms from the first paint).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { layoutDefects } from './support/overlap.js';

const SIZES = [[1920, 743], [1366, 625], [390, 844]];
const SHOTS = process.env.ARRIVE_SHOTS;
const CODE = 'KZRTB';
const ME = 'e2e-player';
const room = { code: CODE, hostId: 'h', isPublic: false, inGame: false, gameType: 'word-bomb', difficulty: 'chill', players: [{ id: 'h', name: 'MILLIE' }, { id: ME, name: 'NEW' }] };
const raceRoom = { code: 'RACE1', gameType: 'word-race', hostId: ME, difficultyKey: 'chill', players: [{ id: ME, name: 'YOU', isHost: true }, { id: 'b1', name: 'BOT', isBot: true }] };

async function cold(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  const mock = await installBackendMock(page);
  await mockBoard(page, [], { caps: true, econ: true, boardEcon: true, weekly: true, season2: true, season2Reset: true });
  await page.route('**/rest/v1/rpc/pay_gems_pending', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: [{ id: 41, delta: 1700, reason: 'purchase' }], spent_cents: 499, cap_cents: 2000, flagged: false, profile: true }) }));
  await page.route('**/rest/v1/rpc/pay_gems_ack', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '1' }));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('cold')) { sessionStorage.setItem('cold', '1'); localStorage.clear(); } // never been here
    // THE FLASH PROBE: any sample where the menu is on screen with no arrival screen over it
    window.__bareMenu = 0;
    const tick = () => {
      const menu = document.querySelector('.homepage-stage');
      if (menu && menu.getClientRects().length && !document.querySelector('[data-testid="link-arrival"]')) window.__bareMenu += 1;
    };
    setInterval(tick, 30);
  });
  return mock;
}
const bareMenu = (page) => page.evaluate(() => window.__bareMenu);

async function checkScreen(page, w, h, tag) {
  const la = page.getByTestId('link-arrival');
  await expect(la).toBeVisible();
  await page.waitForTimeout(450); // the one-shot entrance
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-${w}x${h}.png` });
  const card = await la.locator('.la-card').boundingBox();
  expect(Math.abs(card.x + card.width / 2 - w / 2), 'centred').toBeLessThanOrEqual(2);
  expect(card.y + card.height).toBeLessThanOrEqual(h);
  expect(await la.locator('.la-title').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(30);
  expect(await la.locator('.la-line').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  for (const b of await la.locator('button').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const d = await layoutDefects(page);
  expect([...d.overlaps, ...d.spills, ...d.offscreen]).toEqual([]);
  expect(d.hscroll).toBe(false);
}

for (const [w, h] of SIZES) {
  for (const [tag, url] of [['invite-path', `/room/${CODE}?ref=share`], ['invite-query', `/?join=${CODE}`]]) {
    test(`${tag} ${w}x${h}: JOINING ROOM ${CODE} until the room lands — never the bare menu`, async ({ page }) => {
      const mock = await cold(page, w, h);
      await page.goto(url);
      const la = page.getByTestId('link-arrival');
      await expect(la).toHaveAttribute('data-state', 'pending');
      await expect(la.locator('.la-title')).toHaveText('JOINING ROOM');
      await expect(page.getByTestId('link-arrival-plate')).toHaveText(CODE);
      await checkScreen(page, w, h, tag);
      await mock.waitForSent('join_room', 10000);
      mock.pushToClient({ type: 'room_joined', payload: { code: CODE } });
      mock.pushToClient({ type: 'room_update', payload: room });
      await expect(page.getByText('MILLIE').first()).toBeVisible();
      await expect(la).toHaveCount(0);
      expect(await bareMenu(page), 'the menu never showed bare').toBe(0);
    });
  }

  test(`invite refused ${w}x${h}: the arrival steps aside for JOIN ROOM, which says why and lists open rooms`, async ({ page }) => {
    const mock = await cold(page, w, h);
    await page.goto(`/?join=${CODE}`);
    await expect(page.getByTestId('link-arrival')).toHaveAttribute('data-state', 'pending');
    await mock.waitForSent('join_room', 10000);
    mock.pushToClient({ type: 'error', payload: { message: 'Room not found', context: 'join_room' } });
    // App's existing rule (a failed invite lands on the JOIN ROOM browser with the error) � never a dead end
    await expect(page.locator('.browser-list-area').first()).toBeVisible();
    await expect(page.getByTestId('link-arrival')).toHaveCount(0);
    expect(await bareMenu(page)).toBe(0);
  });

  test(`race refused ${w}x${h}: the challenge screen says why, MENU is the way on`, async ({ page }) => {
    const mock = await cold(page, w, h);
    await page.goto('/race/play?vs=XAVI&t=41200&n=25');
    await mock.waitForSent('race_quick_match', 10000);
    mock.pushToClient({ type: 'error', payload: { message: 'Server is busy' } });
    const la = page.getByTestId('link-arrival');
    await expect(la).toHaveAttribute('data-state', 'error');
    await checkScreen(page, w, h, 'race-refused');
    await page.getByTestId('link-arrival-menu').click();
    await expect(la).toHaveCount(0);
    await expect(page.locator('.homepage-stage').first()).toBeVisible();
  });

  test(`race challenge ${w}x${h}: XAVI CHALLENGED YOU / BEAT 41.2 SEC until the race lobby`, async ({ page }) => {
    const mock = await cold(page, w, h);
    await page.goto('/race/play?vs=XAVI&t=41200&n=25');
    const la = page.getByTestId('link-arrival');
    await expect(la.locator('.la-title')).toHaveText('XAVI CHALLENGED YOU');
    await expect(page.getByTestId('link-arrival-plate')).toHaveText('BEAT 41.2 SEC');
    await expect(la.locator('.la-line')).toContainText('TYPE 25 WORDS FASTER');
    await checkScreen(page, w, h, 'race');
    await mock.waitForSent('race_quick_match', 10000);
    mock.pushToClient({ type: 'room_update', payload: raceRoom });
    await expect(page.locator('.wr-lobby, .wr-root').first()).toBeVisible();
    await expect(la).toHaveCount(0);
    expect(await bareMenu(page)).toBe(0);
  });

  test(`back from Stripe (paid) ${w}x${h}: PAYMENT RECEIVED, COLLECT shows the menu with the gems`, async ({ page }) => {
    await cold(page, w, h);
    await page.goto('/?paid=1&payments=1');
    const la = page.getByTestId('link-arrival');
    await expect(la.locator('.la-title')).toHaveText('PAYMENT RECEIVED');
    await expect(page.locator('[class*="splash"]')).toHaveCount(0);
    await checkScreen(page, w, h, 'paid');
    await expect(page.getByTestId('link-arrival-menu')).toHaveCount(0); // one way on
    await page.getByTestId('link-arrival-go').click();
    await expect(la).toHaveCount(0);
    await expect(page.locator('.homepage-stage').first()).toBeVisible(); // the gem credit itself: paid-gems.spec.js
    expect(await page.evaluate(() => location.search)).not.toMatch(/paid=/);
  });

  test(`back from Stripe (cancelled) ${w}x${h}: CHECKOUT CANCELLED, BACK TO SHOP reopens the shop`, async ({ page }) => {
    await cold(page, w, h);
    await page.goto('/?paid=0&payments=1');
    const la = page.getByTestId('link-arrival');
    await expect(la.locator('.la-title')).toHaveText('CHECKOUT CANCELLED');
    await expect(la.locator('.la-line')).toHaveText('NOTHING WAS CHARGED');
    await checkScreen(page, w, h, 'cancelled');
    await page.getByTestId('link-arrival-go').click();
    await expect(la).toHaveCount(0);
    await expect(page.getByTestId('buy-gems')).toBeVisible();
    expect(await page.evaluate(() => location.search)).not.toMatch(/paid=/);
  });

  for (const [tag, url] of [['longshot-share', '/longshot?s=share'], ['daily-share', '/daily?s=share']]) {
    test(`${tag} ${w}x${h}: lands on the LONGSHOT cover with PLAY, never the menu`, async ({ page }) => {
      await cold(page, w, h);
      await page.goto(url);
      const play = page.getByRole('button', { name: /^PLAY/ }).first();
      await expect(play).toBeVisible({ timeout: 15000 });
      await page.waitForTimeout(400);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-${w}x${h}.png` });
      expect((await play.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(await page.locator('.homepage-stage').count()).toBe(0);
      expect(await bareMenu(page)).toBe(0);
    });
  }

  test(`class link ${w}x${h}: JOIN ROOM with the code filled in and the caret in YOUR NAME`, async ({ page }) => {
    await cold(page, w, h);
    await page.goto('/french-rush?class=K7P2QX');
    const name = page.getByTestId('fr-class-name');
    await expect(name).toBeVisible({ timeout: 15000 });
    await expect(name).toBeFocused();
    await expect(page.locator('.fr-class-form input').first()).toHaveValue('K7P2QX');
    await page.waitForTimeout(1800); // the FRENCH RUSH press transition plays first (fr-press), then the form
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/class-${w}x${h}.png` });
    expect(await page.locator('.homepage-stage').count()).toBe(0);
  });
}
