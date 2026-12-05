// e2e/phone-keyboard.spec.js — THE PHONE KEYBOARD (Andy nov9: "the game is very not mobile friendly bc of the keyboard on mobile").
// Every typing mode, with the keyboard up, keeps the field, the prompt and the timer inside what the player can see, nothing sits on
// the field, and the page never scrolls. Two platforms:
//   android  the page itself shrinks (index.html: interactive-widget=resizes-content), emulated by shrinking the viewport
//   ios      the page keeps its height and only window.visualViewport shrinks, emulated by a stand-in visualViewport
// Keyboard heights: 336px on a 390x844 phone, 280px on a 360x640 one.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode, satSetupGo } from './support/menu.js';
import { RUSH_LANGS, re } from './support/rushMenu.js';

test.describe.configure({ timeout: 60_000 });
const OUT = process.env.KB_SHOTS || '';
const ME = 'e2e-player';
const SEED = { 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.xp': JSON.stringify({ lv: 30, into: 0 }), 'taw.seenGameSpotlight': '1' };
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

async function room(page, mock, type, players, after) {
  await page.goto('/?portal=1');
  await menuReady(page);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: type, hostId: ME, difficultyKey: 'chill', players } });
  await page.waitForTimeout(80);
  mock.pushToClient({ type: 'game_started', payload: { gameType: type } });
  await page.waitForTimeout(80);
  after();
}

const MODES = {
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
  miner: { input: '.mn-input', keep: ['[data-testid="miner-prompt"]', '.mn-bell'], settle: 600, go: async (page, mock) => {
    await page.goto('/miner/play');
    await page.locator('.lobby-continue-btn').click();
    await mock.waitForSent('create_room');
    mock.pushToClient({ type: 'room_created', payload: { code: 'MINE1' } });
    const miners = [{ id: ME, name: 'YOU', depth: 0 }, { id: 'b1', name: 'BOT', isBot: true, depth: 0 }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'MINE1', hostId: ME, gameType: 'miner', isPublic: true, players: miners } });
    await page.getByTestId('miner-lobby').waitFor();
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'miner' } });
    await page.waitForTimeout(80);
    const now = Date.now();
    mock.pushToClient({ type: 'miner_start', payload: { serverNow: now, goAt: now + 50, miners, target: 500, lives: 3 } });
    mock.pushToClient({ type: 'miner_round', payload: { serverNow: now, round: 1, prompt: 'things a pirate would refuse to eat', ask: 'THING A PIRATE WOULD REFUSE TO EAT', endsAt: now + 30000, roundMs: 30000 } });
    await page.locator('.mn-input').waitFor({ state: 'visible', timeout: 15000 });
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

for (const plat of ['android', 'ios']) {
  for (const [w, h, kb] of [[390, 844, 336], [360, 640, 280]]) {
    for (const [name, m] of Object.entries(MODES)) {
      test(`${plat} ${w}x${h} ${name}: keyboard up, the field + prompt + timer stay in view, nothing on the field`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, userAgent: UA, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
        const page = await ctx.newPage();
        if (plat === 'ios') {
          await page.addInitScript(() => {
            const et = new EventTarget();
            window.__vvEt = et;
            const vv = { get height() { return window.__vvh || window.innerHeight; }, get width() { return window.innerWidth; }, addEventListener: (...a) => et.addEventListener(...a), removeEventListener: (...a) => et.removeEventListener(...a) };
            Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
          });
        }
        const mock = await installBackendMock(page);
        await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
        await m.go(page, mock);
        await page.waitForTimeout(m.settle);
        await page.locator(m.input).first().focus();
        if (plat === 'ios') await page.evaluate((v) => { window.__vvh = v; window.__vvEt.dispatchEvent(new Event('resize')); }, h - kb);
        else await page.setViewportSize({ width: w, height: h - kb });
        await expect(page.locator('html')).toHaveAttribute('data-kb', /.*/);
        await page.waitForTimeout(400);
        if (OUT) await page.screenshot({ path: `${OUT}/${plat}-${name.replace(' ', '-')}-${w}.png`, clip: { x: 0, y: 0, width: w, height: h - kb } });
        const r = await page.evaluate(({ input, keep }) => {
          const vis = window.__vvh || window.innerHeight;
          const box = (sel) => { const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().height > 0); return el ? el.getBoundingClientRect() : null; };
          const f = box(input);
          const hits = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          // anything fixed / absolute painted over the field's centre that is not the field's own row
          const cx = f ? f.left + f.width / 2 : 0;
          const cy = f ? f.top + f.height / 2 : 0;
          const top = f ? document.elementFromPoint(cx, cy) : null;
          const own = top && [...document.querySelectorAll(input)].some((el) => el === top || el.contains(top) || top.contains(el));
          return {
            vis,
            field: f && { top: f.top, bottom: f.bottom },
            keep: keep.map((s) => { const b = box(s); return { s, ok: !!b && b.top >= -1 && b.bottom <= vis + 1, onField: hits(b, f) }; }),
            covered: own ? null : (top ? `${top.tagName}.${String(top.className).slice(0, 40)}` : 'nothing'),
            scrollY: Math.round(window.scrollY),
          };
        }, { input: m.input, keep: m.keep });
        expect(r.field, 'the field is on screen').not.toBeNull();
        expect(r.field.top).toBeGreaterThanOrEqual(-1);
        expect(r.field.bottom, 'the field sits above the keyboard').toBeLessThanOrEqual(r.vis + 1);
        for (const k of r.keep) {
          expect(k.ok, `${k.s} in view`).toBe(true);
          expect(k.onField, `${k.s} is not on the field`).toBe(false);
        }
        expect(r.covered, 'nothing is painted over the field').toBeNull();
        expect(r.scrollY, 'the page never scrolls').toBe(0);
        await ctx.close();
      });
    }
  }
}

// SAT RUSH on a phone is TAP mode: no text field is mounted in play, so the keyboard can never open over the poster
test('SAT RUSH 390x844 phone: play mounts no text field, the answer is a tap', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await installBackendMock(page);
  await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, SEED);
  await page.goto('/?satRush=1&portal=1');
  await menuReady(page);
  await page.waitForTimeout(300);
  await (await revealMode(page, 'sat-rush')).click({ force: true });
  await page.getByRole('button', { name: /LINEUP/ }).first().click();
  await satSetupGo(page);
  await page.locator('.sr-suspect-btn').first().waitFor({ timeout: 20000 });
  if (OUT) await page.screenshot({ path: `${OUT}/sat-tap-390.png` });
  expect(await page.locator('input:not([type="hidden"]), textarea').count()).toBe(0);
  await ctx.close();
});
