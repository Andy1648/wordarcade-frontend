// e2e/wb-typing-fit.spec.js — WORD BOMB TYPING ON A PC (dec12 fit sweep, round 10). At 1920x743 and 1366x625 (and the taller
// 1920x1080 / 1366x768 for contrast), on your turn:
//   THE FIELD is big: tall enough to type into, a real width (not a strip, not the whole screen), its row centred and clear of
//              the bottom edge. What you type is echoed in the combo's own letters, so the eye never leaves the combo.
//   THE REJECT (a word without the combo: the same-frame local reject — toast + input shake + letters flung) never covers
//              the combo, at any moment of its flight.
//   THE COMBO reads from about 1m away: its letters stand at least 64px tall on a PC (≈ 15mm on a 14-16" laptop).
// And nothing in the stage sits on anything else (fitProblems). SHOTS=<dir> saves the pictures.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { fitProblems } from './support/fitProblems.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const ME = 'e2e-player';
const PLAYERS = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'xX_SPEEDDEMON_Xx', lives: 3 }, { id: 'p3', name: 'WWMMWWMMWWMMWWMM', lives: 2 }];

async function enter(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  const mock = await installBackendMock(page);
  await page.addInitScript(() => { try { localStorage.setItem('taw.seenGameSpotlight', '1'); } catch { /* blocked */ } });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'hard', players: PLAYERS } });
  await page.waitForTimeout(60);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(60);
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: PLAYERS, combo: 'str', usedWords: ['strong', 'string', 'street'], timerSeconds: 20, maxLives: 3 } });
  await page.locator('.game-input').waitFor({ state: 'visible' });
  await page.waitForTimeout(4700); // the intro countdown
  return mock;
}

const rect = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const hit = (a, b) => a && b && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2;

for (const [w, h] of [[1920, 743], [1366, 625], [1920, 1080], [1366, 768]]) {
  const sz = `${w}x${h}`;
  test(`WORD BOMB ${sz}: the field, the reject and the combo on a PC`, async ({ page }) => {
    test.setTimeout(60_000);
    await enter(page, w, h);
    const input = page.locator('.game-input');
    await input.focus();
    await page.keyboard.type('dreaming');
    await page.waitForTimeout(300);
    if (OUT) await page.screenshot({ path: `${OUT}/wb-${sz}-1-typing.png` });

    // THE FIELD
    const f = await rect(page, '.game-input');
    const font = await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect.soft(f.h, `${sz}: the field is a real target (${Math.round(f.h)}px tall)`).toBeGreaterThanOrEqual(56);
    expect.soft(font, `${sz}: typed letters are big (${font}px)`).toBeGreaterThanOrEqual(24);
    expect.soft(f.w, `${sz}: the field is wide enough for a long word (${Math.round(f.w)}px)`).toBeGreaterThanOrEqual(420);
    expect.soft(f.w, `${sz}: …but not a full-screen strip (${Math.round(f.w)}px)`).toBeLessThanOrEqual(w * 0.6);
    expect.soft(f.b, `${sz}: the field is on screen`).toBeLessThanOrEqual(h);
    // the eye stays on the combo: what you type is echoed there, in the combo's own letters, while the field keeps its spot
    await expect(page.locator('.game-combo')).toContainText(/DREAMING/i);
    const row = await rect(page, '.game-input-row');
    expect.soft(Math.abs((row.l + row.r) / 2 - w / 2), `${sz}: the typing row is centred`).toBeLessThanOrEqual(w * 0.05);
    expect.soft(h - row.b, `${sz}: the typing row clears the bottom edge`).toBeGreaterThanOrEqual(8);

    // THE COMBO from 1m: the glyphs' own height
    const glyph = await page.evaluate(() => {
      const gs = [...document.querySelectorAll('.game-combo .g, .game-combo')].filter((e) => e.getBoundingClientRect().height > 0);
      const e = gs[0];
      return e ? parseFloat(getComputedStyle(e).fontSize) : 0;
    });
    expect.soft(glyph, `${sz}: the combo letters read from 1m (${glyph}px)`).toBeGreaterThanOrEqual(64);
    // the combo is cartoon lettering: each tilted letter (.g) is set to kiss its neighbour (2-3px, no ink lost)
    const kiss = (p) => !/^\.g "." is on \.g "." \([23]x\d+\)$/.test(p);
    expect.soft((await page.evaluate(fitProblems, { rootSel: '.game-stage' })).filter(kiss), `${sz} typing`).toEqual([]);

    // THE REJECT: no "str" in it — the local reject (toast + shake + the flung letters), sampled across its flight
    await input.fill('dreaming');
    await input.press('Enter');
    const covers = [];
    for (const at of [30, 120, 240, 400, 700]) {
      await page.waitForTimeout(at === 30 ? 30 : 90);
      const r = await page.evaluate(() => {
        const box = (e) => { const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; };
        const c = document.querySelector('.game-combo');
        const vis = (e) => { const s = getComputedStyle(e); return s.visibility !== 'hidden' && Number(s.opacity) > 0.15 && e.getBoundingClientRect().width > 0; };
        const toast = [...document.querySelectorAll('.game-toast.rejected')].filter(vis).map(box);
        const q = (s) => { const e = document.querySelector(s); return e && box(e); };
        return { combo: c && box(c), field: q('.game-input-row .game-input'), send: q('.game-send-btn'), skip: q('.game-skip-btn'), toast, innerH: innerHeight, innerW: innerWidth };
      });
      const { innerH, innerW } = r;
      for (const t of r.toast) {
        if (hit(t, r.combo)) covers.push(`+${at}ms: the toast is on the combo`);
        // dec14: the line sits IN the (just-cleared) field - never on SEND / SKIP, never out of the field onto the seats above it
        if (hit(t, r.send) || hit(t, r.skip)) covers.push(`+${at}ms: the toast is on SEND / SKIP`);
        if (r.field && (t.t < r.field.t - 4 || t.b > r.field.b + 4 || t.l < r.field.l - 4 || t.r > r.field.r + 4)) covers.push(`+${at}ms: the toast leaves the field`);
        if (t.b > innerH - 2 || t.l < 0 || t.r > innerW) covers.push(`+${at}ms: the toast runs off the screen`);
        if (t.r - t.l > 780) covers.push(`+${at}ms: the toast is a ${Math.round(t.r - t.l)}px bar`);
      }
      if (at === 240 && OUT) await page.screenshot({ path: `${OUT}/wb-${sz}-2-reject.png` });
    }
    expect.soft(covers, `${sz}: the reject never covers the combo`).toEqual([]);
    await expect(page.locator('.game-toast.rejected')).toBeVisible();
    // the toast sits in the empty field for its moment (small-laptop-game holds it off the seats with 8 players)
    expect.soft((await page.evaluate(fitProblems, { rootSel: '.game-stage', skip: ['.game-toast', '[class*="shard"]', '[class*="fling"]'] })).filter(kiss), `${sz} reject`).toEqual([]);
  });
}
