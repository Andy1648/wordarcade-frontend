// e2e/pc-room-host.spec.js — THE HOST'S SIDE OF A ROOM on a PC laptop/monitor and a phone (dec12 PC host pass).
// Mocked socket, render/layout only. Every host state: ALONE with the ADD BOT picker open, a solo BOT seated (its
// "BOT · MEDIUM" tag + the ✕ remove), BLITZ alone (PLAY SOLO), a FULL 8-seat room of bots with long / CJK / Hangul
// names, the same room counting down to an AUTO-START, and the 3-2-1 after START.
// Holds: no overlap / spill / off-screen, nothing under the 13px floor (the lobby's fit-zoom included), and on a
// short-wide desktop (1920x743, 1366x625, 1280x650) the box FILLS the width instead of sitting in the middle at 54%,
// the bot's tag and ✕ share one line, and STARTS IN sits beside START (it used to push the box into a 0.75 zoom).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';

const SIZES = [[1920, 743], [1366, 625], [1280, 650], [390, 844]];
const ME = 'e2e-player';
const NAMES = ['BETTERTHANANDYXX', '龍之谷の王様プレイヤー', 'xX_SPEEDDEMON_Xx', '김민준최고수가되자', 'NOBUFFCOOKIES', 'ZED', 'LONGNAMEPLAYER20'];
const you = { id: ME, name: 'YOU', lives: 3, isHost: true };
const full = () => [you, ...NAMES.map((name, i) => ({ id: `p${i}`, name, lives: 3, isBot: true, lobbyBot: true }))];
const soloBot = { id: 'b1', name: 'BOT', isBot: true, botDifficulty: 'medium', lives: 3 };
const room = (extra) => ({ type: 'room_update', payload: { code: 'WXYZ', gameType: 'word-bomb', hostId: ME, difficultyKey: 'chill', players: [you], ...extra } });

const STATES = {
  'add-bot picker': async (page, m) => { m.pushToClient(room({})); await page.locator('.room-addbot-btn').click(); await page.locator('.room-addbot-diff').first().waitFor(); },
  'solo bot seated': async (page, m) => { m.pushToClient(room({ players: [you, soloBot] })); await page.locator('.room-bot-remove').waitFor(); },
  'blitz alone': async (page, m) => { m.pushToClient(room({ gameType: 'category-blitz' })); },
  'full 8 seats': async (page, m) => { m.pushToClient(room({ players: full() })); },
  'full 8 auto-start': async (page, m) => { m.pushToClient(room({ players: full(), autoStartInMs: 9000 })); await page.getByTestId('room-autostart').waitFor(); },
};

const isShortWide = (w, h) => w >= 1200 && w / h >= 17 / 9;

async function boot(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  const m = await installBackendMock(page);
  await page.addInitScript(() => {
    for (const k of ['taw.seenMenu', 'taw.seenMenuSpotlight', 'taw.seenGameSpotlight']) localStorage.setItem(k, '1');
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  return m;
}

// let the seats' slam-in and the fit-zoom settle (finite animations only)
const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations()
  .filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && t.endTime !== Infinity && t.endTime < 3000; })
  .map((a) => a.finished.catch(() => {}))));

for (const [w, h] of SIZES) {
  for (const [name, go] of Object.entries(STATES)) {
    test(`room host: ${name} @ ${w}x${h}`, async ({ page }) => {
      test.setTimeout(60000);
      const m = await boot(page, w, h);
      await go(page, m);
      await page.locator('.room-box').waitFor();
      await page.waitForTimeout(900);
      await settle(page);

      const d = await layoutDefects(page);
      expect(d.overlaps, 'no overlaps').toEqual([]);
      expect(d.spills, 'no text spills').toEqual([]);
      expect(d.offscreen, 'nothing off screen').toEqual([]);
      expect(d.hscroll, 'no sideways scroll').toBe(false);

      const r = await page.evaluate(() => {
        const box = document.querySelector('.room-box');
        const b = box.getBoundingClientRect();
        const tiny = [...box.querySelectorAll('*')]
          .filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
            && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
          .map((e) => {
            // rendered size = font-size × every zoom up the tree × any transform scale
            let z = 1; for (let p = e; p; p = p.parentElement) z *= parseFloat(getComputedStyle(p).zoom) || 1;
            const sx = e.offsetWidth ? e.getBoundingClientRect().width / (e.offsetWidth * z) : 1;
            return { t: e.textContent.trim().slice(0, 16), px: +(parseFloat(getComputedStyle(e).fontSize) * z * sx).toFixed(1) };
          })
          .filter((x) => x.px < 12.9);
        const rect = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.getBoundingClientRect().toJSON() : null; };
        return { box: b.toJSON(), tiny, badge: rect('.room-bot-badge'), x: rect('.room-bot-remove'), auto: rect('[data-testid="room-autostart"]'), start: rect('.room-start-btn') };
      });
      expect(r.tiny, 'nothing under the 13px floor').toEqual([]);
      expect(r.box.top >= 0 && r.box.bottom <= h + 1 && r.box.left >= 0 && r.box.right <= w + 1, 'the room card is on screen').toBe(true);
      expect(r.start && r.start.bottom <= h + 1, 'START on screen').toBe(true);

      if (isShortWide(w, h)) {
        expect(r.box.width / w, 'the room fills the width of a short-wide desktop').toBeGreaterThan(0.8);
        if (r.badge && r.x) expect(Math.abs((r.badge.top + r.badge.bottom) / 2 - (r.x.top + r.x.bottom) / 2), "the bot's tag and ✕ share a line").toBeLessThan(12);
        if (r.auto) expect(r.auto.top < r.start.bottom && r.auto.bottom > r.start.top && r.auto.right <= r.start.left + 1, 'STARTS IN sits beside START').toBe(true);
      }
    });
  }

  test(`room host: start countdown @ ${w}x${h}`, async ({ page }) => {
    test.setTimeout(60000);
    const m = await boot(page, w, h);
    const four = full().slice(0, 4);
    m.pushToClient(room({ players: four }));
    await page.locator('.room-start-btn').waitFor();
    m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: ME, players: four, combo: 'ing', timerSeconds: 20, maxLives: 3, usedWords: [] } });
    const num = page.locator('.countdown-text').first();
    await num.waitFor({ timeout: 8000 });
    const b = await num.boundingBox();
    expect(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= w + 1 && b.y + b.height <= h + 1, 'the 3-2-1 is on screen').toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll').toBe(true);
  });
}
