// LAYOUT SHIFT — nothing on screen jumps on its own (dec14, fix/layout-shift; Andy hates things jumping).
//
// Each FLOW is measured from just before its action to when it has settled, with two probes:
//  1. CLS: a PerformanceObserver for `layout-shift` (the browser's own Core Web Vitals entry). Shifts within 500 ms of a
//     click / key carry hadRecentInput and do not count, as in the web metric; everything else does.
//  2. JUMPS: every frame, the LAYOUT position (offsetLeft/Top, which ignores transforms, so a transform/opacity entrance
//     never counts) of every visible button / heading / card / input / image. An element whose layout box moves more than
//     8 px from where it first painted, with no click or key in the 500 ms before, is a jump.
// Viewports: 1366x768 and 390x844. CLS_OUT=<file> writes the full report (every shift + its sources, every jump).
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { menuReady, navControl, revealMode, phoneCanOpen } from './support/menu.js';

const ME = 'e2e-player';
const PLAYERS = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }];

// CLS budget per flow (the sum of non-input layout-shift values in the flow's window). 0.1 is the web's "good" line
// for a whole page life; a single flow gets much less. JUMPS has no budget: there must be none.
const BUDGET = 0.02;
const JUMP_PX = 8;

const PROBE = () => {
  const desc = (n) => {
    if (!n || n.nodeType !== 1) return n && n.nodeType === 3 ? `#text "${(n.textContent || '').trim().slice(0, 20)}"` : String(n && n.nodeName);
    const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    const par = n.parentElement && typeof n.parentElement.className === 'string' ? n.parentElement.className.trim().split(/\s+/)[0] : '';
    return `${par ? par + ' > ' : ''}${n.tagName.toLowerCase()}${cls ? '.' + cls : ''}`;
  };
  const r = (x) => (x ? [Math.round(x.x), Math.round(x.y), Math.round(x.width), Math.round(x.height)] : null);
  window.__cls = { shifts: [], jumps: [], input: -1e9, t0: 0, on: false };
  const S = window.__cls;
  for (const t of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(t, () => { S.input = performance.now(); }, true);
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (!S.on || e.startTime < S.t0) continue;
        S.shifts.push({ t: Math.round(e.startTime - S.t0), v: +e.value.toFixed(4), input: e.hadRecentInput, src: (e.sources || []).map((s) => ({ n: desc(s.node), from: r(s.previousRect), to: r(s.currentRect) })) });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch { /* no layout-shift entries in this browser */ }
  const SEL = 'button, h1, h2, h3, input, img, [class*="title"], [class*="card"], [class*="chip"], [class*="pill"], [class*="label"]';
  const first = new WeakMap(); const flagged = new WeakSet();
  const pos = (el) => { let x = 0, y = 0, n = el; while (n) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; } return [x, y]; };
  const frame = () => {
    if (S.on) {
      const now = performance.now();
      const els = document.querySelectorAll(SEL);
      for (let i = 0; i < els.length && i < 600; i++) {
        const el = els[i];
        if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
        if (el.offsetWidth < 8 || el.offsetHeight < 8) continue;
        // a pooled effect node waits at opacity 0 and is placed before it plays: a move nobody can see is not a jump.
        // Any ANCESTOR at opacity 0 hides it too (a results section waiting for its entrance settles its rows unseen).
        let unseen = false;
        for (let a = el; a && a.nodeType === 1; a = a.parentElement) if (getComputedStyle(a).opacity === '0') { unseen = true; break; }
        if (unseen) continue;
        // …and one mid-effect (its own or its parent's one-shot running) is the effect, not the page's layout
        const fx = (n) => n && n.getAnimations && n.getAnimations().some((a) => a.playState === 'running');
        if (fx(el) || fx(el.parentElement)) continue;
        const p = pos(el); const f = first.get(el);
        if (!f) { first.set(el, p); continue; }
        const d = Math.max(Math.abs(p[0] - f[0]), Math.abs(p[1] - f[1]));
        if (d > 8 && !flagged.has(el)) {
          flagged.add(el);
          S.jumps.push({ t: Math.round(now - S.t0), d, from: f, to: p, el: desc(el), text: (el.textContent || '').trim().slice(0, 24), sinceInput: Math.round(now - S.input) });
        }
        if (d > 8) first.set(el, p); // re-arm from the new spot: a second move is a second jump
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

async function begin(page) { await page.evaluate(() => { const S = window.__cls; S.shifts = []; S.jumps = []; S.t0 = performance.now(); S.on = true; }); }
async function end(page, ms) {
  await page.waitForTimeout(ms);
  return page.evaluate(() => { const S = window.__cls; S.on = false; return { shifts: S.shifts, jumps: S.jumps }; });
}

// SEASON 2 is what a visitor gets (the suite's default save is season 1 via taw.season2.off; ?season2=1 wins), so every
// flow runs on the live menu, shop, gears, board and results.
async function boot(page, { level = 100, query = '?portal=1&season2=1', board = false } = {}) {
  const mock = await installBackendMock(page);
  if (board) await mockBoard(page, [], { caps: true, econ: true, boardEcon: true, weekly: true, season2: true });
  await page.addInitScript(PROBE);
  await page.addInitScript((lv) => {
    try {
      localStorage.setItem('taw.xp', JSON.stringify({ lv, into: 0 })); localStorage.setItem('taw.wins', '999999');
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv, f: 0, rc: 0, v: 10 }));
    } catch { /* blocked */ }
  }, level);
  await page.goto(`/${query}`);
  return mock;
}

async function intoRoom(page) {
  const mock = await boot(page);
  await menuReady(page);
  await page.waitForTimeout(600);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, players: PLAYERS, status: 'waiting' } });
  await page.locator('.room-wrap').waitFor();
  await page.waitForTimeout(800);
  return mock;
}
async function intoGame(page) {
  const mock = await intoRoom(page);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: PLAYERS, combo: 'at', usedWords: [], timerSeconds: 30 } });
  await page.locator('.game-wrap input.game-input').waitFor();
  await page.waitForTimeout(5200); // the 3-2-1-GO! countdown
  return mock;
}

const MODES = ['word-bomb', 'category-blitz', 'word-race', 'sat-rush', 'oddball', 'chain', 'fuse']; // oddball = LONGSHOT

const FLOWS = [
  { name: 'cold load → menu', run: async (page) => {
    await boot(page, { query: '?season2=1' });
    await page.evaluate(() => { window.__cls.t0 = 0; window.__cls.on = true; });
    // the splash waits for a key / click (TYPE OR CLICK TO START): its own load is measured, then the press, then the menu
    const start = page.getByLabel('Type or click to start');
    await start.waitFor({ timeout: 30000 });
    await page.waitForTimeout(1500);
    await start.click();
    await menuReady(page, 30000);
    return end(page, 2500);
  } },
  ...MODES.map((id) => ({ name: `mode dialog: ${id}`, mode: id, run: async (page) => {
    await boot(page);
    await menuReady(page);
    await page.waitForTimeout(800);
    const entry = await revealMode(page, id);
    await page.waitForTimeout(300);
    await begin(page);
    await entry.first().click({ force: true });
    return end(page, 2500);
  } })),
  { name: 'create room → room screen', run: async (page) => {
    const mock = await boot(page);
    await menuReady(page);
    await page.waitForTimeout(800);
    await (await revealMode(page, 'word-bomb')).first().click();
    await page.locator('.mode-dialog-btn-create:visible').first().waitFor();
    await page.waitForTimeout(300);
    await begin(page);
    await page.locator('.mode-dialog-btn-create:visible').first().click();
    await page.waitForTimeout(250); // the server's answer
    mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, players: PLAYERS, status: 'waiting' } });
    return end(page, 2500);
  } },
  { name: 'game start (countdown → board)', run: async (page) => {
    const mock = await intoRoom(page);
    await begin(page);
    mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: PLAYERS, combo: 'at', usedWords: [], timerSeconds: 30 } });
    return end(page, 6500);
  } },
  { name: 'first word accepted', run: async (page) => {
    const mock = await intoGame(page);
    await page.locator('.game-wrap input.game-input').focus();
    await page.keyboard.type('cat', { delay: 120 });
    await begin(page);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    mock.pushToClient({ type: 'word_result', payload: { accepted: true, word: 'cat', playerId: ME } });
    mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players: PLAYERS, combo: 'in', usedWords: ['cat'], timerSeconds: 30 } });
    return end(page, 2500);
  } },
  { name: 'results appearing', run: async (page) => {
    const mock = await intoGame(page);
    await begin(page);
    mock.pushToClient({ type: 'game_over', payload: { winnerId: ME } });
    return end(page, 3500);
  } },
  ...['shop', 'gears', 'leaderboard'].map((which) => ({ name: `open ${which}`, run: async (page) => {
    await boot(page, { board: which === 'leaderboard' });
    await menuReady(page);
    await page.waitForTimeout(800);
    await begin(page);
    await navControl(page, which).first().click();
    return end(page, 2500);
  } })),
];

const VPS = [{ name: '1366x768', width: 1366, height: 768 }, { name: '390x844', width: 390, height: 844 }];
const report = [];

for (const vp of VPS) {
  test.describe(`layout shift @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    for (const f of FLOWS) {
      test(f.name, async ({ page }) => {
        test.skip(vp.width <= 480 && f.mode && !phoneCanOpen(f.mode), `${f.mode} has no phone entry`);
        test.setTimeout(60000);
        const r = await f.run(page);
        const counted = r.shifts.filter((s) => !s.input);
        const cls = +counted.reduce((a, s) => a + s.v, 0).toFixed(4);
        const jumps = r.jumps.filter((j) => j.sinceInput > 500);
        report.push({ vp: vp.name, flow: f.name, cls, shifts: r.shifts, jumps: r.jumps });
        if (process.env.CLS_OUT) fs.writeFileSync(process.env.CLS_OUT, JSON.stringify(report, null, 1));
        if (process.env.CLS_REPORT) return;
        const big = counted.filter((s) => s.v > 0.01).map((s) => `${s.v}@${s.t}ms ${s.src.map((x) => x.n).join(' | ')}`);
        expect(cls, `${f.name} @ ${vp.name}: CLS ${cls} — ${big.join(' ; ')}`).toBeLessThanOrEqual(BUDGET);
        expect(jumps.map((j) => `${j.el} "${j.text}" moved ${j.d}px at ${j.t}ms`), `${f.name} @ ${vp.name}: elements jumped > ${JUMP_PX}px with no input`).toEqual([]);
      });
    }
  });
}
