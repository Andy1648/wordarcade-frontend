// e2e/keyboard-one-pass.spec.js — opening the phone keyboard on my Word Bomb turn re-lays the board out in ONE pass
// (dec16 phone first-30s film: one keyboard open painted FOUR layouts in ~135 ms — the ring squeezed into the short page,
// then the seat plates (bareBoard), then the seats re-measured — because GameScreen's ring ResizeObserver wrote the ring
// size at once but bareBoard / railMetrics through React state, which rendered a frame later).
// 390x844 touch phone, 4x CPU, the fake one-room server, a game from the title's one-tap PLAY. On my turn the Android
// keyboard is emulated (the page shrinks by 336px), and every animation frame for 1.2 s records the board's boxes (ring,
// seats, bomb, the rows, the field). A frame whose boxes differ from the frame before is a LAYOUT PASS the player sees.
// FAILS on more than one painted frame with a layout shift after the shrink. Report: KB_PASS_REPORT=1 prints the passes + the layout-shift total.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { fakeServer } from './support/firstRunServer.js';

const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const W = 390;
const H = 844;
const KB = 336;

test('the phone keyboard opening on my turn is one layout pass', async ({ browser }) => {
  test.setTimeout(150_000);
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, userAgent: UA, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  await installBackendMock(page, { freshReveal: true, autoName: true, seedReduceMotion: false });
  await fakeServer(page);
  await page.goto('/?season2=1');
  const splashPlay = page.getByRole('button', { name: /PLAY (TAP|TYPE) TO START/i });
  await splashPlay.waitFor({ timeout: 30_000 });
  await splashPlay.tap();
  await menuReady(page, 30_000);
  for (let i = 0; i < 3; i += 1) {
    const cap = page.locator('.spotlight-caption');
    if (!(await cap.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false))) break;
    await page.waitForTimeout(800);
    await page.touchscreen.tap(W / 2, 4);
    await page.waitForTimeout(1000);
  }
  for (let i = 0; i < 4 && (await page.locator('.ut-line:visible').count()); i += 1) { await page.keyboard.press('Escape'); await page.waitForTimeout(900); }
  await page.locator('.tp-play:visible').first().tap();
  await page.locator('.countdown-overlay').waitFor({ state: 'detached', timeout: 20_000 });
  const input = page.locator('.game-input');
  await expect(input).toBeEnabled({ timeout: 10_000 });
  await input.focus();
  await page.waitForTimeout(1500); // the turn-start juice settles (the keyboard watcher chunk is fetched on this focus)

  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => {
    const SEL = ['.wb-ring-seats', '.wb-ring', '.bomb-reactor', '.wb-top', '.wb-bottom', '.game-input', '.wb-seat'];
    const f = (window.__kbFilm = { frames: [], raf: [], shifts: [], on: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) f.shifts.push({ t: e.startTime, v: e.value }); }).observe({ type: 'layout-shift' });
    const snap = () => SEL.map((s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`; }).join(';')).join('|');
    // Each rAF opens a frame. The geometry is sampled in a task posted from it: that runs AFTER the frame's layout, its
    // ResizeObserver round and paint, so it reads what the player saw (a read inside rAF sees the layout before the frame's
    // observers ran, which may never be painted).
    const tick = () => {
      if (!f.on) return;
      f.raf.push(performance.now());
      setTimeout(() => f.frames.push({ h: innerHeight, g: snap() }), 0);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.waitForTimeout(300);
  const tShrink = await page.evaluate(() => performance.now());
  await page.setViewportSize({ width: W, height: H - KB });
  await page.waitForTimeout(1200);
  const film = await page.evaluate(() => { window.__kbFilm.on = false; return window.__kbFilm; });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  // PAINTED PASSES: the frames (rAF intervals) in which the layout moved. Chrome can log several layout-shift entries in
  // ONE frame (one per layout the frame's observers cause), so entries are grouped by the frame they fall in.
  const after = film.shifts.filter((x) => x.t >= tShrink);
  const frameOf = (t) => film.raf.filter((r) => r <= t).length;
  const shiftFrames = [...new Set(after.map((x) => frameOf(x.t)))];
  const cls = after.reduce((a, b) => a + b.v, 0);
  // the same, from the geometry the player saw (REPORT ONLY: a timer task can land between a frame's layouts under 4x CPU,
  // so it can count one pass twice - the layout-shift frames above are the gate)
  const start = film.frames.findIndex((fr) => fr.h === H - KB);
  expect(start, 'the keyboard shrink was filmed').toBeGreaterThan(0);
  let moves = 0;
  for (let i = start; i < film.frames.length; i += 1) if (film.frames[i].g !== film.frames[i - 1].g) moves += 1;
  let still = 0; // the board before the shrink must hold still, or a count means nothing
  for (let i = 1; i < start; i += 1) if (film.frames[i].g !== film.frames[i - 1].g) still += 1;
  if (process.env.KB_PASS_REPORT) {
    console.log(`KB_PASS shiftFrames=${shiftFrames.length} entries=[${after.map((x) => `${Math.round(x.t - tShrink)}ms:${x.v.toFixed(3)}`).join(', ')}] cls=${cls.toFixed(4)} geometryMoves=${moves} lastShiftAt=${after.length ? Math.round(after[after.length - 1].t - tShrink) : 0}ms`);
  }
  expect(still, 'the board holds still before the keyboard opens').toBe(0);
  const field = await input.boundingBox();
  expect(field.y + field.height, 'the field is above the keyboard').toBeLessThanOrEqual(H - KB);
  expect(shiftFrames.length, 'one keyboard open = one painted layout pass (frames that moved)').toBeLessThanOrEqual(1);
  await ctx.close();
});
