// e2e/live-ticker-fit.spec.js — the menu's live ticker with the longest legal names (dec12 board review). In the menu's
// right column (228px at 1366) a 16-letter name pushed the payoff off the end ("MMMMMMMMMMMMMMMM REA…"). Now the NAME
// ellipsizes and the moment ("hit REBIRTH 108", "ROLLED SECRET", "took #100", "hit LV 1,935") always shows whole, on one
// line, inside the ticker, at 1920 / 1366 / 390. The realtime socket is faked (live.js e2e seam, __TAW_LIVE_WS).
// FONTS: the suite blocks Google Fonts, so the ticker runs in the monospace FALLBACK, whose width differs per machine (CI's
// Linux fallback is wider than Space Mono). The moment-fits rules hold in ANY font; "some of the name still shows" is only
// asserted when Space Mono itself loaded (SHOT_FONTS=1 lets it through) — in a wider fallback the name may give way entirely.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';

const SECRET = 'd5'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const FAKE_WS = 'wss://live.e2e.test/realtime/v1/websocket';
const TICKS = [
  { k: 'rank', n: 'WWWWWWWWWWWWWWWW', v: 100, what: 'took #100' },
  { k: 'rb', n: 'MMMMMMMMMMMMMMMM', v: 108, what: 'hit REBIRTH 108' },
  { k: 'roll', n: 'UNEMPLOYED_FINAL', v: 5, what: 'ROLLED SECRET' },
  { k: 'lv', n: 'COSMICGREMLIN42', v: 1935, what: 'hit LV 1,935' },
];
const ROWS = Array.from({ length: 30 }, (_, i) => ({
  id: `p${i}`, username: `PLAYER${i}`, week_levels: 0, week_rebirths: 0, week_stars: 0, level: 900 - i * 7, rebirths: 40 - i,
  stars: 0, lifetime_words: 9000, lifetime_letters: 40000, wins_per_word: 10, econ: 13, submitted_at: FUTURE,
}));

for (const vp of [{ width: 1920, height: 743 }, { width: 1366, height: 625 }, { width: 390, height: 844 }]) {
  test(`${vp.width}x${vp.height}: a long name never pushes the moment out of the ticker`, async ({ page }) => {
    await page.setViewportSize(vp);
    await installBackendMock(page);
    const me = { id: 'me', username: 'TICKME', level: 120, rebirths: 3, stars: 0, lifetime_words: 500, lifetime_letters: 3000, wins_per_word: 10, econ: 13, submitted_at: FUTURE };
    await mockBoard(page, [], { caps: true, shared: { rows: [...ROWS, me], secrets: new Map([[SECRET, 'me']]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, s2Weekly: true, rebirth: { delayMs: 0 }, season2: true });
    await page.route('**/rpc/lb_tick_ok', (r) => r.fulfill({ json: true }));
    let sock = null;
    await page.routeWebSocket(FAKE_WS, (ws) => {
      sock = ws;
      ws.onMessage((raw) => {
        const d = JSON.parse(String(raw));
        if (d.event === 'phx_join') ws.send(JSON.stringify({ topic: d.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: d.ref }));
      });
    });
    await page.addInitScript(({ secret, me, url }) => {
      window.__TAW_NO_ACHIEVEMENT_GRANT = true;
      window.__TAW_LIVE_WS = url;
      if (sessionStorage.getItem('ltf.seeded')) return;
      sessionStorage.setItem('ltf.seeded', '1');
      localStorage.setItem('taw.seenMenu', '1');
      localStorage.setItem('taw.seenMenuSpotlight', '1');
      localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'me', username: me.username }));
      localStorage.setItem('taw.lb.secret', secret);
      localStorage.setItem('taw.econ', '12');
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: me.level, f: 0.1, rc: me.rebirths, v: 10 }));
      localStorage.setItem('taw.s2.rebirths', String(me.rebirths));
    }, { secret: SECRET, me, url: FAKE_WS });
    await page.goto('/?portal=1&season2=1');
    await navControl(page, 'leaderboard').waitFor({ state: 'visible' });
    await expect.poll(() => !!sock, { timeout: 15_000 }).toBe(true);

    for (const t of TICKS) {
      sock.send(JSON.stringify({ topic: 'realtime:taw-lobby', event: 'broadcast', payload: { type: 'broadcast', event: 'tick', payload: { k: t.k, n: t.n, v: t.v } }, ref: null }));
      const tick = page.locator('.live-ticker .live-tick');
      await expect(tick.locator('.live-tick-what')).toHaveText(` ${t.what}`);
      // the 560 ms landing one-shot (it SCALES the tick from 1.15): measured only once it has finished — a fixed wait read it
      // mid-scale on a busy machine (4px past the edge)
      await tick.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((an) => an.finished.catch(() => null))));
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => {
        const t = document.querySelector('.live-ticker');
        const r = (el) => el.getBoundingClientRect();
        const what = t.querySelector('.live-tick-what');
        const name = t.querySelector('.live-tick-name');
        const mid = (el) => (r(el).top + r(el).bottom) / 2;
        const offLine = Math.abs(mid(name) - mid(what)); // same line: centres together (the rarity chip is a bit taller)
        const tall = r(t).height / parseFloat(getComputedStyle(t).fontSize); // one line, not two
        return { mono: document.fonts.check('700 16px "Space Mono"') && [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Space Mono' && f.status === 'loaded'), tickerL: r(t).left, tickerR: r(t).right, whatL: r(what).left, whatR: r(what).right, whatSw: what.scrollWidth, whatCw: what.clientWidth, nameW: r(name).width, vw: innerWidth, offLine, tall };
      });
      expect(m.whatR, `${t.k}: the moment ends inside the ticker`).toBeLessThanOrEqual(m.tickerR + 1);
      expect(m.whatL).toBeGreaterThanOrEqual(m.tickerL - 1);
      expect(m.whatSw).toBeLessThanOrEqual(m.whatCw + 1); // never clipped itself
      if (m.mono) expect(m.nameW, `${t.k}: some of the name still shows`).toBeGreaterThan(20);
      expect(m.tickerR).toBeLessThanOrEqual(m.vw);
      expect(m.offLine).toBeLessThan(6);
      expect(m.tall).toBeLessThan(2.2);
    }
  });
}
