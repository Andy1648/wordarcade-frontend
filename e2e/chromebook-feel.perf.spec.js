// e2e/chromebook-feel.perf.spec.js — CHROMEBOOK FEEL (dec16): our players type on cheap Chromebooks. Every typing mode
// under a 6x CPU throttle + Fast 3G, measured by the browser itself:
//   * KEY → PAINT: the Event Timing API's `duration` for every keydown / keypress / beforeinput / input / keyup (the time
//     from the hardware event to the next frame that painted it, 8 ms granularity). Events under 16 ms are not reported
//     and count as fast (8 ms).
//   * LONG FRAMES: the Long Animation Frames API (frames > 50 ms while typing), with their scripts and the style + layout
//     time in each — what the frame was spent on.
// Prints one [chromebook] line per mode (p50 / p95 / max / long frames) and, with CB_LOAF=1, the top long frames' scripts.
// The `perf` project (one worker, own CI job). REPORT-ONLY unless CB_GATE=1; the guard is a REGRESSION guard on CI hardware, not Andy's 50 ms (a 6x throttle
// on a CI runner is ~9x a dev box): local numbers are the record (PR / claude/chromebook-feel/).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady, revealMode, satSetupGo } from './support/menu.js';

const RATE = Number(process.env.CB_RATE || 6);
const FAST_3G = { offline: false, latency: 562.5, downloadThroughput: (1.6 * 1024 * 1024 * 0.9) / 8, uploadThroughput: (750 * 1024 * 0.9) / 8 };
const LOAF = !!process.env.CB_LOAF;
// CB_REACT=1 (with a react-dom/profiling build): which components render while typing, and their own render time
const REACT = !!process.env.CB_REACT;
// CB_TRACE=1: a DevTools Performance trace (CDP Tracing, devtools.timeline) around the typing, summed by event name on the
// renderer main thread — where the frames went that no script owns (style, layout, paint, raster, GC).
const TRACE = !!process.env.CB_TRACE;
async function traceSummary(cdp) {
  const events = [];
  cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
  const done = new Promise((res) => cdp.once('Tracing.tracingComplete', res));
  await cdp.send('Tracing.end');
  await done;
  const main = new Set(events.filter((e) => e.name === 'thread_name' && e.args && e.args.name === 'CrRendererMain').map((e) => `${e.pid}:${e.tid}`));
  const sum = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || !main.has(`${e.pid}:${e.tid}`) || !e.dur) continue;
    if (!/^(EventDispatch|FunctionCall|TimerFire|FireAnimationFrame|RunMicrotasks|UpdateLayoutTree|Layout|PrePaint|Paint|PaintImage|Layerize|UpdateLayer|Commit|MajorGC|MinorGC|ParseHTML|EvaluateScript|v8.compile|FireIdleCallback|HitTest|ScheduleStyleRecalculation|IntersectionObserverController::computeIntersections|ProfileCall)$/.test(e.name)) continue;
    const a = sum.get(e.name) || [0, 0, 0];
    a[0] += 1; a[1] += e.dur / 1000; a[2] = Math.max(a[2], e.dur / 1000);
    sum.set(e.name, a);
  }
  return [...sum].map(([n, [c, ms, mx]]) => [n, c, Math.round(ms), Math.round(mx)]).sort((a, b) => b[2] - a[2]).slice(0, 10);
}
const REACT_PROBE = () => {
  const COMP = new Set([0, 1, 11, 14, 15]);
  const agg = new Map();
  window.__rx = { on: false, commits: 0, agg };
  const nameOf = (f) => { const t = f.type; return (t && (t.displayName || t.name)) || (t && t.render && (t.render.displayName || t.render.name)) || (t && t.type && (t.type.displayName || t.type.name)) || '?'; };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(),
    inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; },
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, checkDCE() {},
    onCommitFiberRoot(_id, root) {
      if (!window.__rx.on) return;
      window.__rx.commits += 1;
      const stack = [root.current.child];
      while (stack.length) {
        let f = stack.pop();
        for (; f; f = f.sibling) {
          const prev = f.alternate;
          const did = !prev || (f.flags & 1) === 1;
          if (did && COMP.has(f.tag)) { const n = nameOf(f); const a = agg.get(n) || [0, 0]; a[0] += 1; a[1] += f.selfBaseDuration || 0; agg.set(n, a); }
          if (!prev || f.child !== prev.child) stack.push(f.child);
        }
      }
    },
  };
};
const SEED = () => {
  if (sessionStorage.getItem('cb.seeded')) return;
  sessionStorage.setItem('cb.seeded', '1');
  for (const [k, v] of Object.entries({ 'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', wa_has_played: '1', 'taw.chain.runs': '5', 'taw.fuse.runs': '5', 'taw.xp': JSON.stringify({ lv: 20, into: 0 }) })) localStorage.setItem(k, v);
};

/** Throttle the network from the first request (the page loads over Fast 3G too). */
async function slowNet(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', FAST_3G);
  return cdp;
}

async function measure(page, inputSel, text, { delay = 110 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => {
    window.__lat = [];
    window.__loaf = [];
    window.__typing = false;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (/^(keydown|keyup|keypress|input|beforeinput)$/.test(e.name)) window.__lat.push(e.duration);
    }).observe({ type: 'event', durationThreshold: 16, buffered: false });
    try {
      new PerformanceObserver((list) => {
        for (const f of list.getEntries()) {
          if (!window.__typing) continue;
          window.__loaf.push({
            d: Math.round(f.duration),
            block: Math.round(f.blockingDuration || 0),
            style: Math.round(f.renderStart && f.styleAndLayoutStart ? f.startTime + f.duration - f.styleAndLayoutStart : 0),
            scripts: (f.scripts || []).map((s) => ({ inv: s.invoker, fn: s.sourceFunctionName, src: String(s.sourceURL || '').split('/').pop(), d: Math.round(s.duration), layout: Math.round(s.forcedStyleAndLayoutDuration || 0) })).sort((a, b) => b.d - a.d).slice(0, 4),
          });
        }
      }).observe({ type: 'long-animation-frame', buffered: false });
    } catch { /* LoAF unsupported */ }
  });
  await page.locator(inputSel).focus();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  if (TRACE) await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,v8.execute', transferMode: 'ReportEvents' });
  await page.evaluate(() => { window.__typing = true; if (window.__rx) { window.__rx.on = true; window.__rx.agg.clear(); window.__rx.commits = 0; } });
  await page.keyboard.type(text, { delay }); // ~100 WPM: a fast typist
  await page.waitForTimeout(900);
  await page.evaluate(() => { window.__typing = false; if (window.__rx) window.__rx.on = false; });
  const trace = TRACE ? await traceSummary(cdp) : null;
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const d = (await page.evaluate(() => window.__lat)).sort((a, b) => a - b);
  const loaf = await page.evaluate(() => window.__loaf);
  const rx = await page.evaluate(() => (window.__rx ? { commits: window.__rx.commits, top: [...window.__rx.agg].map(([n, [c, ms]]) => [n, c, Math.round(ms)]).sort((a, b) => b[2] - a[2]).slice(0, 14) } : null));
  const n = text.length * 5; // keydown, keypress, beforeinput, input, keyup per character
  const all = [...Array(Math.max(0, n - d.length)).fill(8), ...d].sort((a, b) => a - b);
  return { p50: all[Math.floor(all.length / 2)], p95: all[Math.floor(all.length * 0.95)], max: all[all.length - 1] || 0, slow: d.length, n, long: loaf.length, longMs: loaf.reduce((s, f) => s + f.d, 0), loaf, rx, trace };
}

// REPORT-ONLY by default: at 6x the same build's p95 spread 136-752 ms run to run on a loaded box (dec16), too wide for a
// hard gate — e2e/input-latency.spec.js (4x) stays the gate. CB_GATE=1 turns the p95 guard on.
const GATE = !!process.env.CB_GATE;
const gate = () => (process.env.CI ? 400 : 250); // regression guard only (see header)
const report = (mode, r) => {
  const { loaf, rx, trace, ...num } = r;
  test.info().annotations.push({ type: 'chromebook', description: `${mode} ${JSON.stringify(num)}` });
  console.log(`[chromebook] ${mode.padEnd(10)} p50 ${r.p50} ms  p95 ${r.p95} ms  max ${r.max} ms  long frames ${r.long} (${r.longMs} ms)  (${r.slow}/${r.n} events >= 16 ms)`);
  if (trace) console.log(`[trace] ${mode} [name, count, total ms, max ms] ${JSON.stringify(trace)}`);
  if (rx) console.log(`[react] ${mode} commits ${rx.commits} ${JSON.stringify(rx.top)}`);
  if (LOAF) for (const f of [...loaf].sort((a, b) => b.d - a.d).slice(0, 6)) console.log(`[loaf] ${mode} ${JSON.stringify(f)}`);
};


test.beforeEach(async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1366, height: 768 }); // the common Chromebook panel
});

for (const [mode, url, sel, text] of [
  ['CHAIN', '/?chain=1&portal=1&season2=1', '.solo-input', 'elephantelephant'],
  ['FUSE', '/?fuse=1&portal=1&season2=1', '.solo-input', 'mountainmountain'],
]) {
  test(`${mode}: key → paint at ${RATE}x CPU + Fast 3G`, async ({ page }) => {
    await installBackendMock(page);
    await page.addInitScript(SEED);
  if (REACT) await page.addInitScript(REACT_PROBE);
    if (REACT) await page.addInitScript(REACT_PROBE);
    await slowNet(page);
    await page.goto(url);
    await page.locator(sel).waitFor({ state: 'visible', timeout: 90000 });
    await page.waitForTimeout(2500);
    const r = await measure(page, sel, text);
    report(mode, r);
    if (GATE) expect.soft(r.p95, 'p95 regression guard').toBeLessThan(gate());
  });
}

function contextOf(locator, innerSelector) {
  return locator.evaluate((el, sel) => {
    const inner = el.querySelector(sel);
    return el.textContent.replace(inner ? inner.textContent : '', '').replace(/\s+/g, ' ').trim();
  }, innerSelector);
}

test(`SAT RUSH: key → paint at ${RATE}x CPU + Fast 3G (typing the real word)`, async ({ page }) => {
  await installBackendMock(page);
  await page.addInitScript(SEED);
  if (REACT) await page.addInitScript(REACT_PROBE);
  await slowNet(page);
  await page.goto('/?satRush=1&portal=1&season2=1');
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: /BRIEFING/ }).click(); await satSetupGo(page);
  await page.locator('.sr-brief-card').first().waitFor({ timeout: 90000 });
  const briefed = [];
  for (let i = 0; i < 5; i++) {
    const sentence = page.locator('.sr-brief-card').nth(i).locator('.sr-brief-sentence');
    briefed.push({ word: (await sentence.locator('.sr-brief-fill').innerText()).trim().toLowerCase(), context: await contextOf(sentence, '.sr-brief-fill') });
  }
  await page.getByRole('button', { name: 'Start the run' }).click();
  await page.locator('.sr-slots').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(1500);
  const served = await contextOf(page.locator('.sr-sentence'), '.sr-blank');
  const target = briefed.find((x) => x.context === served);
  expect(target).toBeTruthy();
  const r = await measure(page, '.sr-keyinput', target.word.slice(0, -1));
  report('SAT RUSH', r);
  if (GATE) expect.soft(r.p95, 'p95 regression guard').toBeLessThan(gate());
});

test(`WORD BOMB: key → paint at ${RATE}x CPU + Fast 3G`, async ({ page }) => {
  const ME = 'e2e-player';
  const players = [{ id: ME, name: 'YOU', lives: 3, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 2 }];
  const mock = await installBackendMock(page);
  await page.addInitScript(SEED);
  if (REACT) await page.addInitScript(REACT_PROBE);
  await slowNet(page);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players } });
  await page.waitForTimeout(60);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
  await page.waitForTimeout(60);
  mock.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players, combo: 'str', usedWords: [], timerSeconds: 22 } });
  await page.locator('.game-input').waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(5000);
  const r = await measure(page, '.game-input', 'strawberrystrong');
  report('WORD BOMB', r);
  if (GATE) expect.soft(r.p95, 'p95 regression guard').toBeLessThan(gate());
});

test(`CATEGORY BLITZ: key → paint at ${RATE}x CPU + Fast 3G`, async ({ page }) => {
  const ME = 'e2e-player';
  const players = [{ id: ME, name: 'YOU', isHost: true, score: 0 }, { id: 'p2', name: 'RIVAL', score: 0 }];
  const mock = await installBackendMock(page);
  await page.addInitScript(SEED);
  if (REACT) await page.addInitScript(REACT_PROBE);
  await slowNet(page);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  mock.pushToClient({ type: 'room_update', payload: { code: 'ABCD', gameType: 'category-blitz', hostId: ME, difficultyKey: 'easy', players } });
  await page.waitForTimeout(60);
  mock.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  await page.waitForTimeout(60);
  mock.pushToClient({ type: 'round_start', payload: { round: 1, timerSeconds: 30, category: 'NBA teams', categoryId: 'x', rerollsRemaining: 1 } });
  await page.locator('.game-input').waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(4500);
  const r = await measure(page, '.game-input', 'losangeleslakers');
  report('BLITZ', r);
  if (GATE) expect.soft(r.p95, 'p95 regression guard').toBeLessThan(gate());
});

test(`LONGSHOT: key → paint at ${RATE}x CPU + Fast 3G`, async ({ page }) => {
  await installBackendMock(page);
  await page.addInitScript(SEED);
  if (REACT) await page.addInitScript(REACT_PROBE);
  await slowNet(page);
  await page.goto('/longshot?season2=1');
  await expect(page.getByTestId('oddball')).toHaveAttribute('data-phase', 'title', { timeout: 90000 });
  await page.getByRole('button', { name: /^PLAY/ }).click();
  await expect(page.getByTestId('oddball-input')).toHaveAttribute('placeholder', 'Your answer', { timeout: 30000 });
  await page.waitForTimeout(2500);
  const r = await measure(page, '[data-testid=oddball-input]', 'pepperonipizza');
  report('LONGSHOT', r);
  if (GATE) expect.soft(r.p95, 'p95 regression guard').toBeLessThan(gate());
});
