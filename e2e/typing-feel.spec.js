// e2e/typing-feel.spec.js (dec14, perf/typing-feel) — keystroke → paint on a slow Chromebook (4x CPU), measured the way
// INP is: Event Timing entries grouped per interaction. The two worst modes were fixed at the cause; this holds both:
//  * the RUSHES (SAT + the language rushes): a WRONG letter remounted the whole poster (WordCard was keyed on the shake
//    counter so the CSS shake restarted) — all its DOM plus the fit ladder's scrollHeight reads, per wrong key. The shake
//    is now a WAAPI one-shot on the same node.
//  * WORD BOMB: the PAUSE TO LEARN list built the solo accept Set (~50k words) in ONE ~0.7 s task that landed mid-typing;
//    it is now the recall split alone (game-cold-path.spec.js holds that no solo word data is pulled).
// The p95 budget is generous on purpose (a loaded CI box is slower than the measuring box): measured at 4x CPU on the
// dev box, the rush went 496 → 256 ms p95 and Word Bomb 480 → 256 ms.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { RUSH_LANGS, re } from './support/rushMenu.js';

const P95_BUDGET_MS = 400; // a typed LETTER, p95
const ENTER_BUDGET_MS = 900; // the slowest ENTER (it judges the word: stamp, next poster / turn)
const ME = 'e2e-player';

const observe = () => {
  window.__kl = { on: false, ev: [] };
  new PerformanceObserver((l) => {
    if (!window.__kl.on) return;
    for (const e of l.getEntries()) if (e.interactionId) window.__kl.ev.push([e.interactionId, e.duration, e.startTime]);
  }).observe({ type: 'event', durationThreshold: 16 });
};

// types `words` (each + Enter) at 8 keys/s with the CPU at 4x. LETTERS and ENTER are scored apart: Enter judges the word
// (the verdict stamp, the next poster / turn), a letter only types it. A key under the 16 ms threshold leaves no Event
// Timing entry and counts as 16.
async function typeAndMeasure(page, words) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => { window.__kl.on = true; window.__enter = []; });
  const stamp = () => page.evaluate(() => performance.now());
  for (const w of words) {
    for (const ch of w) { await page.keyboard.press(ch); await page.waitForTimeout(125); }
    const t0 = await stamp();
    await page.keyboard.press('Enter');
    const t1 = await stamp();
    await page.evaluate(([a, b]) => window.__enter.push([a, b]), [t0, t1]);
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(600);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const { ev, enter } = await page.evaluate(() => ({ ev: window.__kl.ev, enter: window.__enter }));
  const by = new Map();
  for (const [id, d, st] of ev) { const o = by.get(id) || { d: 0, st }; o.d = Math.max(o.d, d); o.st = Math.min(o.st, st); by.set(id, o); }
  const isEnter = (st) => enter.some(([a, b]) => st >= a - 1 && st <= b + 1);
  const letters = [...by.values()].filter((o) => !isEnter(o.st)).map((o) => o.d);
  const enters = [...by.values()].filter((o) => isEnter(o.st)).map((o) => o.d);
  while (letters.length < words.join('').length) letters.push(16);
  letters.sort((x, y) => x - y);
  return { p95: letters[Math.floor(0.95 * letters.length)], p50: letters[letters.length >> 1], n: letters.length, enterMax: Math.max(16, ...enters) };
}

test.describe('typing feel at 4x CPU', () => {
  test.setTimeout(120_000);

  test('a rush: wrong letters shake the SAME poster (no remount) and letter p95 + slowest Enter stay in budget', async ({ page }) => {
    await installBackendMock(page);
    await page.addInitScript(observe);
    const M = RUSH_LANGS.fr.menu;
    await page.goto('/french-rush');
    await page.getByRole('button', { name: re(M.play) }).click();
    await page.getByRole('button', { name: re(M.quiz) }).click();
    await page.getByRole('button', { name: re(M.start) }).click();
    const input = page.locator('input.sr-keyinput');
    await input.waitFor();
    await page.waitForTimeout(1500);
    await input.focus();
    // a wrong letter shakes the card — and it is still the same element afterwards
    await page.evaluate(() => { window.__card = document.querySelector('.sr-card'); });
    for (const ch of 'qxz') { await page.keyboard.press(ch); await page.waitForTimeout(150); }
    expect(await page.evaluate(() => !!window.__card && window.__card.isConnected && window.__card === document.querySelector('.sr-card')),
      'a wrong key remounted the poster').toBe(true);
    const r = await typeAndMeasure(page, ['maison', 'voiture', 'zzqx']);
    console.log(`[typing-feel] rush ${JSON.stringify(r)}`);
    expect(r.p95, `rush letter p95 ${r.p95} ms (p50 ${r.p50}, ${r.n} letters)`).toBeLessThan(P95_BUDGET_MS);
    expect(r.enterMax, `rush slowest Enter ${r.enterMax} ms`).toBeLessThan(ENTER_BUDGET_MS);
  });

  test('Word Bomb: letter p95 + slowest Enter stay in budget once the PAUSE TO LEARN list has loaded', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const mock = await installBackendMock(page);
    await page.addInitScript(observe);
    await page.addInitScript(() => {
      for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    });
    await page.goto('/?portal=1');
    await menuReady(page);
    const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'b1', name: 'BOT', lives: 3, isBot: true }];
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, players, status: 'waiting' } });
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'at', usedWords: [], timerSeconds: 60 } });
    const input = page.locator('.game-wrap input.game-input');
    await expect(input).toBeEnabled({ timeout: 30000 });
    await input.focus();
    const r = await typeAndMeasure(page, ['batter', 'father', 'zzqx']);
    console.log(`[typing-feel] wb ${JSON.stringify(r)}`);
    expect(r.p95, `Word Bomb letter p95 ${r.p95} ms (p50 ${r.p50}, ${r.n} letters)`).toBeLessThan(P95_BUDGET_MS);
    expect(r.enterMax, `Word Bomb slowest Enter ${r.enterMax} ms`).toBeLessThan(ENTER_BUDGET_MS);
  });
});
