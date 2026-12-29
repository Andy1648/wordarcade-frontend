// e2e/oddball.spec.js
//
// ODDBALL v3 (dec9): name what nobody else would and your hero is fired out of a cannon. The link opens the pixel title
// (PLAY = today's 6 / ENDLESS), an answer flies points x 10 m, ONE more typed in the air bounces it, the one button says
// what it does right now (SKIP / FIRE / YES / BOUNCE / NEXT), six prompts end on the
// results card with a spoiler-free SHARE, and the retired /miner + /daily links land here.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { rareAnswer } from './support/oddballRare.js';
import { installBackendMock } from './support/backendMock.js';
import { dailyLists, dayNumberFor } from '../src/oddball/engine.js';
import { listSlug } from '../src/oddball/slug.js';
import { oddballOverlaps } from './support/oddballOverlaps.js';
import { oldNames } from './support/oldName.js';
import { menuReady, modeEntry } from './support/menu.js';

const list = (name) => JSON.parse(readFileSync(new URL(`../src/oddball/lists/${listSlug(name)}.json`, import.meta.url), 'utf8'));
// THE DAY IS PINNED for the daily test (dec12: it failed on the day's prompts, whose deepest answer happened to score only RARE).
// The page's clock starts at noon on DAY and then runs in real time, so every timer in the game behaves as it does live.
const DAY = process.env.OB_DAY || '2026-12-11';
const pinDay = async (page) => { await page.clock.install({ time: new Date(`${DAY}T12:00:00`) }); await page.clock.resume(); };
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Press the button the instant the card appears, like a finger still typing: the card must stay. Done inside the page, because
// the game's guard is half a second and a busy CI machine can take longer than that between two Playwright calls.
const lateEnter = (page) => page.evaluate(() => new Promise((done) => {
  const card = () => document.querySelector('[data-testid="oddball-reveal"]');
  const look = () => {
    if (!card()) { requestAnimationFrame(look); return; }
    document.querySelector('[data-testid="oddball-go"]').click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    setTimeout(() => done(!!card()), 100);
  };
  look();
}));

const distance = async (loc) => Number((await loc.textContent()).replace(/[^0-9]/g, ''));

test("ODDBALL: PLAY (today's 6) — fire, bounce, a near miss is offered, six landings end on a shareable distance", async ({ page, context }) => {
  test.setTimeout(150_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await installBackendMock(page);
  await pinDay(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/longshot');
  const root = page.getByTestId('oddball');
  await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
  await page.getByRole('button', { name: /^PLAY/ }).click();
  await expect(root).toHaveAttribute('data-phase', 'play');
  const input = page.getByTestId('oddball-input');
  const go = page.getByTestId('oddball-go');
  await expect(input).toBeFocused();

  const names = dailyLists(dayNumberFor(DAY));
  let first = 0;
  for (let i = 0; i < names.length; i++) {
    const L = list(names[i]);
    await expect(root).toHaveAttribute('data-phase', 'play');
    await expect(page.getByTestId('oddball-ask')).not.toHaveText('…');
    await expect(input).toHaveAttribute('placeholder', 'Your answer');
    if (i === 0) {
      // an empty box is SKIP, but Enter on it only hints
      await expect(go).toHaveText('SKIP');
      await page.keyboard.press('Enter');
      await expect(page.locator('.ob-msg')).toContainText('press SKIP');
      await expect(root).toHaveAttribute('data-phase', 'play');
      // nonsense is refused and costs no turn
      await input.fill('zzqxv');
      await expect(go).toHaveText('FIRE');
      await page.keyboard.press('Enter');
      await expect(page.locator('.ob-msg')).toContainText("isn't on the list");
      await expect(root).toHaveAttribute('data-phase', 'play');
      // one letter off is offered: the button turns into YES
      const real = L.d.find((d) => /^[A-Za-z]{7,}$/.test(d));
      if (real) {
        await input.fill(real.slice(0, -2) + real.slice(-1));
        await page.keyboard.press('Enter');
        await expect(go).toHaveText('YES');
        await expect(root).toHaveAttribute('data-phase', 'play');
      }
    }
    // the first prompt: the best-known answer (COMMON); the rest: the deepest canon answer (a rare tier)
    const idx = i === 0 ? 0 : L.n - 1;
    await input.fill(L.d[idx]);
    await page.keyboard.press('Enter');
    await expect(root).toHaveAttribute('data-phase', 'fly');
    if (i === 1) { // one more answer in the air = the one bounce; then there is nothing left to type
      await expect(go).toHaveText('SKIP');
      await input.fill(L.d[Math.floor(L.n / 2)]);
      await expect(go).toHaveText('BOUNCE');
      await page.keyboard.press('Enter');
      await expect(page.locator('.ob-msg')).toContainText('bounces on landing');
      await expect(go).toHaveText('SKIP');
    }
    const kept = lateEnter(page);
    if (i !== 1) await go.click(); // SKIP the rest of the flight
    const reveal = page.getByTestId('oddball-reveal');
    await expect(reveal).toBeVisible({ timeout: 15000 });
    const tier = await reveal.getAttribute('data-tier');
    if (i === 0) expect(tier).toBe('common');
    else expect(['legendary', 'oddball']).toContain(tier);
    if (i === 0) first = await distance(page.getByTestId('oddball-odo'));
    if (i === 1) await expect(reveal).toContainText('bounced it further');
    expect(await kept, 'a late Enter never skips the card').toBe(true);
    await expect(reveal).toBeVisible();
    await page.waitForTimeout(550);
    await expect(go).toHaveText(i < 5 ? 'NEXT' : 'SEE RESULT');
    await go.click();
  }
  expect(first).toBeGreaterThan(0);

  await expect(root).toHaveAttribute('data-phase', 'results', { timeout: 15000 });
  const total = await distance(page.getByTestId('oddball-total'));
  expect(total).toBeGreaterThan(4000);
  // a row opens to what everybody says; a refused answer can be voted in
  await page.locator('.ob-row').first().click();
  await expect(page.locator('.ob-more')).toContainText('Everyone says');
  await page.getByRole('button', { name: 'SHOULD COUNT' }).click();
  await expect(page.getByRole('button', { name: 'SENT' })).toBeVisible();
  await page.getByRole('button', { name: 'SHARE', exact: true }).click();
  await expect(page.getByRole('button', { name: 'COPIED' })).toBeVisible();
  // the share counts FIRST answers only, so it is shorter than a flight with a bounce in it
  const shared = Number(/([\d,]+) m/.exec(await page.evaluate(() => navigator.clipboard.readText()))[1].replace(/,/g, ''));
  expect(shared).toBeLessThan(total);
  // a finished day stays finished on reload (one go per day)
  await page.reload();
  await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
  await page.getByRole('button', { name: /SEE TODAY'S RESULT/ }).click();
  await expect(root).toHaveAttribute('data-phase', 'results');
  expect(await distance(page.getByTestId('oddball-total'))).toBe(total);
  // ENDLESS is always there after the daily
  await page.getByRole('button', { name: 'KEEP GOING' }).click();
  await expect(root).toHaveAttribute('data-mode', 'endless');
  await expect(input).toBeVisible();
  expect(errors).toEqual([]);
});

test('ODDBALL: the player flies as their equipped hero, pause stops the clock, and leaving mid-prompt spends that prompt', async ({ page }) => {
  await installBackendMock(page);
  await page.addInitScript(() => localStorage.setItem('taw.main', 'glitch'));
  await page.goto('/longshot');
  const root = page.getByTestId('oddball');
  await expect(root).toHaveAttribute('data-hero', 'glitch', { timeout: 20000 });
  await page.getByRole('button', { name: /^PLAY/ }).click();
  await expect(page.getByTestId('oddball-input')).toHaveAttribute('placeholder', 'Your answer');
  await expect(page.locator('.ob-pips')).toHaveAttribute('aria-label', 'Prompt 1 of 6');
  await page.getByRole('button', { name: 'Pause or leave' }).click();
  const clock = page.locator('.ob-clock');
  const at = await clock.textContent();
  await page.waitForTimeout(4500); // longer than the reading time + a second
  await expect(clock).toHaveText(at);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('oddball-input')).toBeFocused();
  await page.getByRole('button', { name: 'Pause or leave' }).click();
  await page.getByRole('button', { name: 'LEAVE', exact: true }).click();
  await page.getByRole('button', { name: /^PLAY/ }).click();
  await expect(page.locator('.ob-pips')).toHaveAttribute('aria-label', 'Prompt 2 of 6');
});

for (const path of ['/longshot/play', '/oddball', '/miner', '/miner/play', '/daily']) {
  test(`LONGSHOT: ${path} opens the game at /longshot`, async ({ page }) => {
    await installBackendMock(page);
    await page.goto(path);
    await expect(page.getByTestId('oddball')).toBeVisible({ timeout: 20000 });
    await expect(page).toHaveURL(/\/longshot$/);
  });
}

test('ODDBALL ENDLESS: a rare answer keeps your lives, SKIP costs one, three end the run', async ({ page }) => {
  await installBackendMock(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/longshot');
  const root = page.getByTestId('oddball');
  await page.getByRole('button', { name: /ENDLESS/ }).click();
  await expect(root).toHaveAttribute('data-mode', 'endless');
  const ask = page.getByTestId('oddball-ask');
  await expect(ask).not.toHaveText('…');
  const asked = (await ask.textContent()).trim().toLowerCase();
  const dir = new URL('../src/oddball/lists/', import.meta.url);
  const L = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))).find((l) => l.ask.toLowerCase() === asked);
  await page.getByTestId('oddball-input').fill(rareAnswer(L));
  await page.keyboard.press('Enter');
  await expect(root).toHaveAttribute('data-phase', 'fly');
  await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
  expect(await distance(page.getByTestId('oddball-odo'))).toBeGreaterThan(0);
  const lives = page.locator('.ob-lives');
  await expect(lives).toHaveAttribute('aria-label', '3 lives left');
  const go = page.getByTestId('oddball-go');
  for (const left of [2, 1, 0]) {
    await page.waitForTimeout(550);
    await go.click(); // NEXT
    await expect(page.getByTestId('oddball-input')).toHaveAttribute('placeholder', 'Your answer');
    await go.click(); // SKIP
    await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
    await expect(lives).toHaveAttribute('aria-label', `${left} lives left`);
  }
  await expect(go).toHaveText('SEE RESULT');
  await page.waitForTimeout(550);
  await go.click();
  await expect(root).toHaveAttribute('data-phase', 'over');
  expect(errors).toEqual([]);
});

// every button on screen is whole, 44px tall or more and not cutting its own label; nothing scrolls (390x470 = a phone with
// its keyboard up)
for (const [width, height] of [[1366, 768], [390, 844], [390, 470]]) {
  test(`ODDBALL at ${width}x${height}: every button fits at every step, a tap keeps the keyboard, a late Enter keeps the card`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await installBackendMock(page);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const root = page.getByTestId('oddball');
    const input = page.getByTestId('oddball-input');
    const go = page.getByTestId('oddball-go');
    const fits = async (step) => {
      await page.waitForTimeout(500); // entrances land, the press squash settles
      const bad = await page.evaluate(() => {
        const out = [...document.querySelectorAll('.ob-root button, .ob-root input')]
          .filter((e) => e.offsetParent && !e.closest('.ob-scroll'))
          .map((e) => {
            const r = e.getBoundingClientRect();
            const why = [];
            if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) why.push('off screen');
            if (r.height < 43.5) why.push(`${r.height}px tall`);
            if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) why.push('label cut');
            return why.length ? `${e.getAttribute('aria-label') || e.textContent}: ${why.join(', ')}` : '';
          }).filter(Boolean);
        const d = document.scrollingElement;
        if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight) out.push(`the page scrolls (${d.scrollWidth}x${d.scrollHeight})`);
        return out;
      });
      expect(bad, step).toEqual([]);
    };
    await page.goto('/longshot');
    await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
    await fits('title');
    await page.getByRole('button', { name: /^PLAY/ }).click();
    await expect(input).toHaveAttribute('placeholder', 'Your answer');
    await expect(page.locator('.ob-clock')).toHaveText('20'); // it waits while you read
    await fits('ask');
    const L = list(dailyLists(dayNumberFor(todayKey()))[0]);
    await input.fill(L.d[Math.floor(L.d.length * 0.8)]);
    await go.click();
    await expect(root).toHaveAttribute('data-phase', 'fly');
    await expect(input).toBeFocused();
    await input.fill(L.d[0]);
    await expect(go).toHaveText('BOUNCE');
    await fits('in the air');
    await go.click();
    const kept = lateEnter(page);
    await expect(page.locator('.ob-msg')).toContainText('bounces on landing');
    await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
    expect(await kept).toBe(true);
    await expect(root).toHaveAttribute('data-phase', 'reveal');
    await fits('landed');
    await page.getByRole('button', { name: 'Pause or leave' }).click();
    await fits('paused');
    await page.getByRole('button', { name: 'KEEP PLAYING' }).click();
    for (let i = 1; i < 6; i += 1) {
      await page.waitForTimeout(550);
      await go.click();
      await expect(root).toHaveAttribute('data-phase', 'play');
      await expect(input).toHaveAttribute('placeholder', 'Your answer');
      await go.click(); // SKIP
      await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
    }
    await expect(go).toHaveText('SEE RESULT');
    await page.waitForTimeout(550);
    await go.click();
    await expect(root).toHaveAttribute('data-phase', 'results');
    await fits('result');
    expect(errors).toEqual([]);
  });
}

// "make sure theres no overlap in typing box and nearby design ui" (Andy, dec9): at every step the bar, its message, the words
// on top, the card and the buttons stay out of each other, and nothing is cut. The room's half: oddball-room-live.spec.js.
for (const [width, height] of [[1366, 625], [1920, 1080], [1100, 560], [820, 900], [700, 600], [560, 420], [360, 640], [390, 430], [844, 390]]) {
  test(`ODDBALL at ${width}x${height}: nothing overlaps the typing box`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await installBackendMock(page);
    await page.goto('/longshot');
    await page.getByRole('button', { name: /^PLAY/ }).click();
    const input = page.getByTestId('oddball-input');
    await expect(input).toHaveAttribute('placeholder', 'Your answer');
    const clear = async (step) => { await page.waitForTimeout(400); expect(await page.evaluate(oddballOverlaps), step).toEqual([]); };
    await clear('ask');
    await input.fill('a really long answer that keeps on going');
    await page.keyboard.press('Enter');
    await expect(page.locator('.ob-msg')).toContainText("isn't on the list");
    await clear('refused');
    const L = list(dailyLists(dayNumberFor(todayKey()))[0]);
    await input.fill(L.d.slice(Math.floor(L.n * 0.5)).sort((a, b) => b.length - a.length)[0]); // the longest rare one
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('oddball')).toHaveAttribute('data-phase', 'fly');
    await clear('in the air');
    await expect(page.getByTestId('oddball-reveal')).toBeVisible({ timeout: 15000 });
    await clear('landed');
  });
}

// THE NAME (dec10: ODDBALL became LONGSHOT). Ids, test hooks and file names keep the old word; nothing a player can read
// or hear does. src/oddball/name.test.js covers the share texts, the link cards and the source.
const ME = 'e2e-player'; // the id backendMock's `connected` frame hands out
const push = (mock, type, payload) => mock.pushToClient({ type, payload });
for (const [width, height] of [[1366, 768], [1920, 1080], [390, 844]]) {
  test(`LONGSHOT at ${width}x${height}: menu, title, rooms, lobby, room end card and result never say the old name`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width, height });
    const mock = await installBackendMock(page);
    await page.addInitScript(() => { localStorage.setItem('wa_playername', 'ANNA'); localStorage.setItem('taw.reveal', 'all'); });
    const clean = async (step) => { await page.waitForTimeout(400); expect(await page.evaluate(oldNames), step).toEqual([]); };
    const shared = async () => {
      await page.getByRole('button', { name: 'SHARE', exact: true }).click();
      await expect(page.getByRole('button', { name: 'COPIED' })).toBeVisible();
      const text = await page.evaluate(() => navigator.clipboard.readText());
      expect(text).toContain('LONGSHOT');
      expect(text).toContain('/longshot?s=share');
      expect(text).not.toMatch(/oddball/i);
    };

    await page.goto('/?portal=1&reveal=all');
    await menuReady(page);
    const entry = modeEntry(page, 'oddball');
    await expect(entry).toContainText(/LONG\s*SHOT/);
    const name = entry.locator('.game-card-name, .hp-m-name').first();
    expect(await name.evaluate((el) => [el.scrollWidth <= el.clientWidth + 1, el.getBoundingClientRect().right <= el.closest('button, a, [role=button]').getBoundingClientRect().right]), 'the name fits its card').toEqual([true, true]);
    await clean('menu');

    await page.goto('/longshot');
    const root = page.getByTestId('oddball');
    await expect(root).toHaveAttribute('data-phase', 'title', { timeout: 20000 });
    const h1 = page.getByRole('heading', { name: 'LONGSHOT', exact: true });
    const box = await h1.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return [b.left >= 0, b.right <= window.innerWidth, r.getClientRects().length]; });
    expect(box, 'one line, inside the screen').toEqual([true, true, 1]);
    await clean('title');

    await page.getByRole('button', { name: /^ROOM/ }).click();
    await expect(page.locator('.browser-title')).toHaveText('LONGSHOT ROOM');
    push(mock, 'public_rooms', { rooms: [] });
    await expect(page.locator('[data-testid="browser-state"] .kstate-title')).toHaveText('NO LONGSHOT ROOMS OPEN');
    await clean('rooms');
    push(mock, 'public_rooms', { rooms: [{ code: 'ABCDE', gameType: 'oddball', hostName: 'BEN', playerCount: 1, maxPlayers: 8, status: 'waiting' }] });
    await clean('rooms with one open');

    const players = [{ id: ME, name: 'ANNA', hero: 'riot' }, { id: 'p2', name: 'BEN', hero: 'hype' }];
    const code = 'ABCDE';
    push(mock, 'room_created', { code });
    push(mock, 'room_update', { code, gameType: 'oddball', hostId: ME, isPublic: false, players });
    await expect(page.getByTestId('oddball-lobby')).toBeVisible({ timeout: 15000 });
    await clean('lobby');
    push(mock, 'game_started', { gameType: 'oddball', players });
    push(mock, 'odd_start', { serverNow: Date.now(), goAt: Date.now(), of: 6, players: players.map((p) => ({ ...p, m: 0, rows: [] })) });
    await expect(page.getByTestId('oddball-room')).toBeVisible({ timeout: 15000 });
    push(mock, 'odd_over', { winnerIds: [ME], reason: 'done', standings: players.map((p, i) => ({ ...p, m: 900 - i * 100, rows: [] })) });
    await expect(page.getByTestId('oddball-room-over')).toBeVisible({ timeout: 15000 });
    await clean('room end card');
    await shared();

    // the solo result, from a saved finished day (the same storage key as before the rename: nobody loses a run)
    await page.evaluate((day) => localStorage.setItem('taw.oddball.run', JSON.stringify({ v: 1, day, done: true, rows: Array.from({ length: 6 }, () => ({ key: 'x', display: 'Xylophone', pct: 0, got: 1000 })) })), dayNumberFor(todayKey()));
    await page.goto('/longshot');
    await page.getByRole('button', { name: /SEE TODAY'S RESULT/ }).click();
    await expect(root).toHaveAttribute('data-phase', 'results');
    await clean('result');
    await shared();
  });
}
