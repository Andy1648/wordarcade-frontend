// e2e/wb-accept-restyle.spec.js — an accepted Word Bomb word restyles the parts that change, not the whole board (dec12 perf).
// Two whole-stage restyles used to ride every accept:
//   1. the HITLAG freeze was a `.game-stage.hitlag *` rule, so the class going on AND off restyled all ~165 stage elements;
//      the descendants now freeze through their CSS animation objects (GameScreen.jsx hitlagPausedRef);
//   2. --wb-railh (the fitted rail-card height, a new value on most accepts) was an inline custom property on the STAGE,
//      inherited by every stage element; it now sits on the three rail cards that read it.
// The freeze must still FREEZE: while .hitlag is on, the stage's CSS animations are paused, and they run again after.
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu } from './support/backendMock.js';

const ME = 'e2e-player';
const WORDS = ['catalog', 'station', 'eating', 'water', 'match'];

test('an accept restyles tens of elements, the hitlag still freezes the stage, the rails keep their fitted height', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.route('**/umami.is/**', (r) => r.abort());
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.intro.seen']) localStorage.setItem(k, '1');
    localStorage.setItem('taw.reveal', 'all');
  });
  const mock = await installBackendMock(page);
  await gotoMenu(page);
  const players = [{ id: ME, name: 'ANDY', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }, { id: 'p3', name: 'BOB', lives: 3 }];
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, players, status: 'waiting' } });
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'at', usedWords: [], timerSeconds: 30 } });
  const input = page.locator('.game-wrap input').first();
  await input.waitFor({ timeout: 20000 });
  await input.focus();
  await page.waitForTimeout(1200);

  const stageNodes = await page.evaluate(() => document.querySelector('.game-stage').getElementsByTagName('*').length + 1);
  expect(stageNodes, 'the board is big enough for this guard to mean something').toBeGreaterThan(120);

  const maxes = [];
  let freezes = 0;
  for (const [i, w] of WORDS.entries()) {
    await page.keyboard.type(w, { delay: 40 });
    await page.waitForTimeout(400);
    // watch the freeze: while .hitlag is on, every running CSS animation inside the stage must be paused
    await page.evaluate(() => {
      window.__frz = null;
      const st = document.querySelector('.game-stage');
      const mo = new MutationObserver(() => {
        if (!st.classList.contains('hitlag') || window.__frz) return;
        mo.disconnect();
        // read in the observer (after the commit that set .hitlag and its layout effects) — a rAF can land after the 50 ms
        // freeze has already lifted on a loaded machine
        const css = st.getAnimations({ subtree: true }).filter((a) => a.constructor.name === 'CSSAnimation' && a.effect.target !== st && !a.effect.pseudoElement);
        window.__frz = { total: css.length, running: css.filter((a) => a.playState === 'running').length, list: css };
      });
      mo.observe(st, { attributes: true, attributeFilter: ['class'] });
    });
    await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
    await page.keyboard.press('Enter');
    mock.pushToClient({ type: 'word_result', payload: { accepted: true, word: w, playerId: ME } });
    await page.waitForTimeout(700);
    const ev = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
    const counts = ev.filter((e) => e.name === 'UpdateLayoutTree' && e.ph === 'X').map((e) => (e.args && e.args.elementCount) || 0);
    if (i > 0) maxes.push(Math.max(0, ...counts)); // the first accept also sizes the rail for the first time
    const frz = await page.evaluate(() => {
      const f = window.__frz;
      if (!f) return null;
      // a frozen animation whose node has since left the DOM is idle — only a CONNECTED one left paused is a stuck freeze
      const stuck = f.list.filter((a) => a.playState === 'paused' && a.effect.target.isConnected).map((a) => `${a.effect.target.className} ${a.animationName}`);
      return { total: f.total, running: f.running, stuck, states: f.list.map((a) => a.playState + (a.effect.target.isConnected ? '' : '-gone')).join(',') };
    });
    if (frz && frz.total) {
      freezes += 1;
      expect(frz.running, 'nothing inside the stage runs during the hitlag freeze').toBe(0);
      expect(frz.stuck, `every frozen animation on the page runs again once the freeze lifts (${frz.states})`).toEqual([]);
    }
    await page.waitForTimeout(500);
  }
  expect(freezes, 'the hitlag freeze was observed').toBeGreaterThan(0);
  const worst = Math.max(...maxes);
  expect(worst, `largest restyle per accept ${maxes.join(',')} vs a ${stageNodes}-node board`).toBeLessThan(stageNodes * 0.8);

  // the fitted rail height reaches the cards that read it, and only them
  const rails = await page.evaluate(() => {
    const st = document.querySelector('.game-stage');
    return {
      stageInline: st.style.getPropertyValue('--wb-railh'),
      cards: [...st.querySelectorAll('.kill-feed, .wb-status, .game-used')].map((el) => ({ inline: el.style.getPropertyValue('--wb-railh'), h: el.getBoundingClientRect().height })),
    };
  });
  expect(rails.stageInline, 'the stage no longer carries --wb-railh inline').toBe('');
  expect(rails.cards.length).toBeGreaterThan(0);
  for (const c of rails.cards) {
    expect(c.inline).toMatch(/^\d+(\.\d+)?px$/);
    expect(Math.abs(c.h - parseFloat(c.inline)), 'each rail card is its fitted height').toBeLessThan(1.5);
  }
});
