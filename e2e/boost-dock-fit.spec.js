// e2e/boost-dock-fit.spec.js — the menu's boost timers never sit on anything (Andy oct19: "the boosters are overlapping
// on right side of screen … i hate when u unconsciously overlap"). Six boosts running at once (the most the shop + gear can
// stack) at the Chromebook sizes: no tile touches the profile chip, the corner icons or a game card, and none leave the
// screen.
import { test, expect } from '@playwright/test';
import { installBackendMock, gotoMenu, freezeAnimations } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

for (const [w, h] of [[1366, 768], [1280, 800], [1280, 720], [1536, 864]]) {
  test(`six boost timers overlap nothing at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(() => {
      const T = Date.now();
      try {
        localStorage.setItem('taw.boost', JSON.stringify({ mult: 10, until: T + 280000 }));
        localStorage.setItem('taw.s2.boost2', JSON.stringify({ mult: 3, until: T + 200000 }));
        localStorage.setItem('taw.frenzyUntil', String(T + 150000));
        localStorage.setItem('taw.s2.stockfx', JSON.stringify({ xp: T + 300000, wins: T + 240000, luck: T + 180000 }));
      } catch { /* storage blocked */ }
    });
    await installBackendMock(page);
    await page.addInitScript(() => { try { localStorage.removeItem('taw.season2.off'); } catch { /* storage blocked */ } });
    await gotoMenu(page);
    // the dock renders in two layout slots (one hidden per layout), so count the VISIBLE tiles
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.bd-tile')].filter((t) => t.getBoundingClientRect().width > 0).length), { timeout: 10000 }).toBe(6);
    const hits = await page.evaluate(() => {
      const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
      const tiles = [...document.querySelectorAll('.bd-tile')].filter(visible);
      const others = [...document.querySelectorAll('.hp-main, .hp-icons button, .hp-icons a, [class*="game-card"]')]
        .filter((e) => visible(e) && !e.closest('.hp-dock'));
      const meet = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
      const out = [];
      for (const t of tiles) {
        const r = t.getBoundingClientRect();
        if (r.bottom > innerHeight || r.right > innerWidth) out.push(`${t.className} off screen`);
        for (const o of others) if (meet(r, o.getBoundingClientRect())) out.push(`${t.className} x ${o.className}`);
      }
      return out;
    });
    expect(hits).toEqual([]);
  });
}

// dec29: the dock shares the paged menu's right-column cell with OPEN ROOMS (bottom-aligned under it). At 6 boosts it
// climbed over the panel and its CREATE ONE (1200–1366 wide, 1920x743), at 7 over the profile chip, and at 1366x625 even
// ONE boost met a full room list. 1, 3, 6 and 7 boosts (7 = every timer liveBoost.activeBoosts can show at once: BOOST,
// the 2nd BOOST slot, the Rebirth Rush OVERDRIVE, FRENZY, XP / WINS / LUCK) × an empty and a full room list: no tile on
// a button, card, room row, the room panel or a nav item, none off screen, and every clock ≥ 13px.
const ROOMS7 = Array.from({ length: 7 }, (_, i) => ({ code: `BDRM${i}`, gameType: ['word-bomb', 'category-blitz', 'word-race'][i % 3], playerCount: 1 + (i % 4), maxPlayers: 8, status: 'waiting', hostName: `HOST${i}` }));
const ALL7 = ['boost', 'boost2', 'frenzy', 'xp', 'wins', 'luck', 'rush'];
for (const [w, h] of [[1200, 700], [1280, 720], [1366, 625], [1366, 768], [1920, 743], [1920, 1080]]) {
  for (const n of [1, 3, 6, 7]) {
    for (const full of [false, true]) {
      test(`${n} boost timer${n > 1 ? 's' : ''} next to ${full ? 'a full' : 'an empty'} OPEN ROOMS list cover nothing at ${w}x${h}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.addInitScript((set) => {
          const T = Date.now();
          try {
            for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight', 'taw.tut.pv10', 'taw.tut.keyTier', 'taw.tut.gems']) localStorage.setItem(k, '1');
            if (set.includes('boost')) localStorage.setItem('taw.boost', JSON.stringify({ mult: 10, until: T + 280000 }));
            if (set.includes('boost2')) localStorage.setItem('taw.s2.boost2', JSON.stringify({ mult: 3, until: T + 200000 }));
            if (set.includes('frenzy')) localStorage.setItem('taw.frenzyUntil', String(T + 150000));
            const fx = {};
            if (set.includes('xp')) fx.xp = T + 300000;
            if (set.includes('wins')) fx.wins = T + 240000;
            if (set.includes('luck')) fx.luck = T + 180000;
            if (Object.keys(fx).length) localStorage.setItem('taw.s2.stockfx', JSON.stringify(fx));
            if (set.includes('rush')) {
              const od = JSON.stringify({ playMs: 0, nextMs: 9e9, until: T + 260000 });
              localStorage.setItem('taw.overdrive', od);
              localStorage.setItem('taw.s2.overdrive', od);
            }
          } catch { /* storage blocked */ }
        }, ALL7.slice(0, n));
        const mock = await installBackendMock(page);
        await page.addInitScript(() => { try { localStorage.removeItem('taw.season2.off'); } catch { /* storage blocked */ } });
        await page.goto('/?portal=1&season2=1');
        await menuReady(page);
        await mock.waitForSent('list_public_rooms', 10000);
        mock.pushToClient({ type: 'public_rooms', payload: { rooms: full ? ROOMS7 : [] } });
        await expect(page.getByTestId('menu-rooms')).toBeVisible({ timeout: 10000 });
        if (full) await expect(page.locator('.mr-total')).toHaveText('7');
        await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.bd-tile')].filter((t) => t.getBoundingClientRect().width > 0).length), { timeout: 10000 }).toBe(n);
        await page.waitForTimeout(500);
        await freezeAnimations(page);
        const r = await page.evaluate(() => {
          const visible = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 1 && b.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
          const tiles = [...document.querySelectorAll('.bd-tile')].filter(visible);
          const others = [...document.querySelectorAll('button, a[href], [role="button"], input, .mr-panel, .mr-row, [class*="game-card"], .hp-main, .hp-icons button, .hp-icons a')]
            .filter((e) => visible(e) && !e.closest('.hp-dock'));
          const meet = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          const out = [];
          let minClock = Infinity;
          for (const t of tiles) {
            const a = t.getBoundingClientRect();
            if (a.top < 0 || a.bottom > innerHeight + 1 || a.right > innerWidth + 1) out.push(`${t.className} off screen`);
            for (const o of others) if (meet(a, o.getBoundingClientRect())) out.push(`${t.className.split(' ')[1]} x ${String(o.className || o.tagName).split(' ')[0]}`);
            const c = t.querySelector('.bd-clock');
            if (c && visible(c)) minClock = Math.min(minClock, parseFloat(getComputedStyle(c).fontSize));
            else out.push(`${t.className} clock hidden`);
          }
          return { out, minClock };
        });
        expect(r.out).toEqual([]);
        expect(r.minClock, 'every time left reads at 13px or more').toBeGreaterThanOrEqual(13);
      });
    }
  }
}
