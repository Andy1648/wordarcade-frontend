// e2e/v2-ascend.spec.js — ASCENSION (095, Andy dec6 "Yes, build it") behind ?season2=1 on the season-2 board mock
// (boardMock: the REAL rebirthRules.decideAscend). From the REBIRTH screen at R ≥ 10 + 5·★:
//   1. the gold ASCEND door opens the ASCEND moment: the next world (NEON CITY), ×2 FOREVER, KEEP / RESET rows;
//   2. a SPACE hold released early sends NOTHING; a full hold (2.2 s) sends ONE lb_ascend; the save lands on the server's
//      answer — ★1, LV 1, the head start R, POWER 0, wins 0 — gems + gear kept; the world is painted (html data-world);
//   3. the phone (390×844) holds the orb instead, with no horizontal overflow.
// SHOT_DIR=… saves the screenshots Andy sees.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';

const SECRET = 'a'.repeat(48);
// screenshots for Andy show the real motion (the rumble, the slam); the gate runs reduced like every other spec
test.use({ reducedMotion: process.env.SHOT_DIR ? 'no-preference' : 'reduce' });
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };

async function boot(page, { rebirths, stars = 0, ink = 0 }) {
  await installBackendMock(page);
  await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; });
  const row = { id: 'me-asc', username: 'Climber', level: 1, rebirths, stars, lifetime_words: 4000, lifetime_letters: 22000, wins_per_word: 0, econ: 13, submitted_at: Date.now() - 60_000 };
  const shared = { rows: [row], secrets: new Map([[SECRET, row.id]]), saves: new Map() };
  const board = await mockBoard(page, [], { caps: true, shared, econ: true, boardEcon: true, rebirth: {}, season2: true });
  await page.addInitScript(({ secret, id, rebirths, stars, ink }) => {
    if (sessionStorage.getItem('asc.seeded')) return;
    sessionStorage.setItem('asc.seeded', '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.lb.profile', JSON.stringify({ id, username: 'Climber' }));
    localStorage.setItem('taw.lb.secret', secret);
    localStorage.setItem('taw.econ', '12');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 1, f: 0, rc: rebirths, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', String(rebirths));
    localStorage.setItem('taw.s2.keytier', '9');
    localStorage.setItem('taw.s2.wins', '123456789');
    localStorage.setItem('taw.s2.gems', JSON.stringify({ bal: 777 }));
    localStorage.setItem('taw.mastery', JSON.stringify({ 'word-bomb': 30 }));
    if (stars) localStorage.setItem('taw.s2.stars', String(stars));
    if (ink) localStorage.setItem('taw.s2.ink', String(ink));
  }, { secret: SECRET, id: row.id, rebirths, stars, ink });
  await page.goto('/?portal=1&season2=1');
  await navControl(page, 'rebirth').click();
  const screen = page.locator('.rb2');
  await screen.waitFor({ state: 'visible' });
  return { board, shared, screen };
}
const s2 = (page) => page.evaluate(() => ({
  rebirths: Number(localStorage.getItem('taw.s2.rebirths') || 0),
  stars: Number(localStorage.getItem('taw.s2.stars') || 0),
  power: Number(localStorage.getItem('taw.s2.keytier') || 0),
  wins: Number(localStorage.getItem('taw.s2.wins') || 0),
  gems: (JSON.parse(localStorage.getItem('taw.s2.gems') || '{}').bal) || 0,
  world: document.documentElement.dataset.world || null,
}));

test('R16: ASCEND door → the moment; an early let-go sends nothing; a full SPACE hold ascends once to ★1 R2 in NEON CITY', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  const { board, shared, screen } = await boot(page, { rebirths: 16 });
  await shot(page, 'ascend-door-1366');
  await screen.locator('[data-testid="rb2-ascend"]').click();
  const asc = page.locator('.asc');
  await expect(asc).toBeVisible();
  await expect(asc.locator('.asc-world-name')).toHaveText('NEON CITY');
  await expect(asc.locator('.asc-mult')).toContainText('×2 FOREVER');
  await expect(asc.locator('.asc-row--keep .asc-chip')).toHaveCount(3);
  await expect(asc.locator('.asc-row--reset .asc-chip')).toHaveCount(4);
  await expect(asc.locator('.asc-head-start')).toHaveText('HEAD START: START AT R2');
  await shot(page, 'ascend-screen-1366');
  // an early let-go: nothing sent
  await page.keyboard.down(' ');
  await page.waitForTimeout(700);
  await page.keyboard.up(' ');
  await page.waitForTimeout(600);
  expect(board.calls.ascend || 0).toBe(0);
  // the full hold
  await page.keyboard.down(' ');
  await page.waitForTimeout(1200);
  await shot(page, 'ascend-charging-1366');
  await page.waitForTimeout(1500);
  await page.keyboard.up(' ');
  await expect.poll(async () => (await s2(page)).stars, { timeout: 10_000 }).toBe(1);
  expect(board.calls.ascend).toBe(1);
  await page.waitForTimeout(500);
  await shot(page, 'ascend-landed-1366');
  const st = await s2(page);
  expect(st).toMatchObject({ stars: 1, rebirths: 2, power: 0, wins: 0, world: 'neon-city' });
  expect(st.gems).toBeGreaterThanOrEqual(777);
  expect([shared.rows[0].stars, shared.rows[0].rebirths, shared.rows[0].level]).toEqual([1, 2, 1]);
  // back on the menu, in the new world
  await expect(page.locator('.rb2')).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator('[data-testid="hp-world"]')).toContainText('NEON CITY');
  await shot(page, 'menu-neon-city-1366');
});

test('phone 390×844: hold the orb; no horizontal overflow; one ascension', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { board, screen } = await boot(page, { rebirths: 10 });
  await screen.locator('[data-testid="rb2-ascend"]').click();
  const asc = page.locator('.asc');
  await expect(asc).toBeVisible();
  const overflow = await page.evaluate(() => { const a = document.querySelector('.asc'); return a.scrollWidth - a.clientWidth; });
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(asc.locator('.asc-head-start')).toHaveCount(0); // R10 = on the gate: no head start
  await shot(page, 'ascend-screen-390');
  const b = await asc.locator('.asc-orb-btn').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(2600);
  await page.mouse.up();
  await expect.poll(async () => (await s2(page)).stars, { timeout: 10_000 }).toBe(1);
  expect(board.calls.ascend).toBe(1);
  expect((await s2(page)).rebirths).toBe(0);
  await page.waitForTimeout(500);
  await shot(page, 'ascend-landed-390');
  await expect(page.locator('.rb2')).toHaveCount(0, { timeout: 10_000 });
  await shot(page, 'menu-neon-city-390');
});

// ---- phase 2: the ASCENSION SHOP ---------------------------------------------------------------------------------------
async function bootShop(page, size) {
  await page.setViewportSize(size);
  const { screen } = await boot(page, { rebirths: 3, stars: 1, ink: 5 });
  return screen;
}

for (const size of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`${size.width}: SKILLS — 5 INK buys AUTO POWER (2) + OVERCHARGE (3); the next world's skill is chained; the menu SPACE key fires ×3`, async ({ page }) => {
    test.setTimeout(60_000);
    const screen = await bootShop(page, size);
    await screen.locator('[data-testid="rb2-skills"]').click();
    const sk = page.locator('.sk');
    await expect(sk).toBeVisible();
    await expect(sk.locator('[data-testid="sk-ink"]')).toContainText('5');
    await expect(sk.locator('[data-skill="slingshot"]')).toHaveClass(/is-locked/);
    await shot(page, `skills-${size.width}`);
    await sk.locator('[data-skill="autoPower"] .sk-buy-btn').click();
    await sk.locator('[data-skill="overcharge"] .sk-buy-btn').click();
    await expect(sk.locator('[data-skill="autoPower"]')).toHaveClass(/is-owned/);
    await expect(sk.locator('[data-skill="overcharge"]')).toHaveClass(/is-owned/);
    await expect(sk.locator('[data-testid="sk-ink"]')).toContainText('0');
    await shot(page, `skills-owned-${size.width}`);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('taw.s2.skills')))).toEqual(['autoPower', 'overcharge']);
    // back to the menu: the SPACE keycap sits by the XP bar; a 1.4 s hold fires ×3
    await sk.locator('.sk-back').click();
    await page.locator('.rb2-back').click();
    const key = page.locator('[data-testid="oc-key"]');
    await expect(key).toBeVisible({ timeout: 10_000 });
    await expect(key).toHaveText('SPACE');
    await shot(page, `menu-space-key-${size.width}`);
    if (size.width > 600) {
      await page.keyboard.down(' ');
      await page.waitForTimeout(1500);
      await page.keyboard.up(' ');
    } else {
      const b = await key.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(1500);
      await page.mouse.up();
    }
    await expect(key).toHaveClass(/is-active/);
    await expect(key).toContainText('×3');
    await shot(page, `menu-overcharge-${size.width}`);
  });
}
