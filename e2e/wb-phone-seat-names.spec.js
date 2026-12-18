// e2e/wb-phone-seat-names.spec.js — WORD BOMB SEAT NAMES ON A PHONE (dec14, "nothing under 13px"). A 6+ player board sits its
// seats on plates; when the row between the prompt and the field was short (a watcher on a 360x640 phone, any phone with the
// keyboard up) the plates went to FOUR columns and an 8-player name drew at 6-10px. A phone now keeps TWO columns in every
// plan (wbRingSize.js seatPlan: full / wide / bare), and when not even the plates fit — a 360x640 or 375x667 phone with the
// keyboard up, where the four-column plates ran over the clock and the typing box — the seats become ONE line of chips above
// the field (`none`, dec17): whole names at 13px, the strip scrolling sideways. A name never clips or wraps: under the fallback
// font a too-long plate name is scaled down WHOLE (FitText), to no less than 11px (seat-names-fit's "nothing tiny").
// For every phone x role x lobby: each shown name draws >= 13px (a fallback-font plate >= 11px), no seat touches another seat / the prompt / the clock / the
// used words / the typing bar, the prompt + clock + field stay in the window, and a shown bomb is >= 40px wide.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';

// THE FALLBACK FONT (dec14: CI failed at 360 where the fonts fall back to DejaVu, ~15% wider than Space Mono): the 360 phone runs
// again with every Google family mapped to Verdana / DejaVu Sans (as e2e/fallback-font.spec.js) - a long plate name shrinks whole, never clips or wraps.
const BOLD = "local('Verdana Bold'),local('Verdana-Bold'),local('DejaVu Sans Bold'),local('DejaVuSans-Bold')";
const REG = "local('Verdana'),local('DejaVu Sans'),local('DejaVuSans')";
const FALLBACK_CSS = ['Bungee', 'Bungee Inline', 'Bungee Outline', 'Bangers', 'Dela Gothic One'].map((f) => `@font-face{font-family:'${f}';src:${BOLD};}`).join('')
  + `@font-face{font-family:'Space Mono';font-weight:400;src:${REG};}@font-face{font-family:'Space Mono';font-weight:700;src:${BOLD};}`;
const SHOTS = process.env.WB_SEAT_SHOTS || '';
const NAMES = ['A VERY LONG HOSTNAME', 'BETTERTHANANDYXX', '龍之谷の王様プレイヤー', 'MIA', 'SUPERCALIFRAGILI', '김민준최고수', 'ZED', 'XX_NOSCOPE_420XX'];
// keyboard heights as phone-keyboard.spec.js (Android resizes the page: emulated by shrinking the viewport)
const PHONES = [[360, 640, 280], [375, 667, 290], [390, 844, 336], [412, 915, 330], [360, 640, 280, 'fallback font']];

for (const [w, h, kb, font] of PHONES) {
  for (const n of [8, 6]) {
    for (const role of ['watch', 'wait', 'my turn + keyboard']) {
      test(`${w}x${h}${font ? ` ${font}` : ''} ${n} players, ${role}: names >= 13px, nothing overlaps`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
        const page = await ctx.newPage();
        const m = await installBackendMock(page);
        await page.addInitScript(() => {
          try { for (const k of ['taw.tut.pv10', 'taw.seenGameSpotlight', 'taw.seenMenu']) localStorage.setItem(k, '1'); } catch { /* storage blocked */ }
          window.__TAW_LUCKY = 'off';
        });
        if (font) await page.addInitScript((c) => { const put = () => { const st = document.createElement('style'); st.textContent = c; document.head.appendChild(st); }; if (document.head) put(); else document.addEventListener('DOMContentLoaded', put); }, FALLBACK_CSS);
        await page.goto('/?portal=1&season2=1');
        await menuReady(page);
        const watch = role === 'watch';
        const players = NAMES.slice(0, n).map((name, i) => ({ id: i === 0 && !watch ? 'e2e-player' : `p${i}`, name, lives: 3, isHost: i === 0 }));
        if (watch) m.pushToClient({ type: 'room_spectating', payload: { code: 'WXYZ' } });
        m.pushToClient({ type: 'room_update', payload: { code: 'WXYZ', gameType: 'word-bomb', hostId: players[0].id, difficultyKey: 'chill', players } });
        m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb', difficultyKey: 'chill', ...(watch ? { spectator: true, watchOnly: true } : {}) } });
        const mine = role.startsWith('my turn');
        m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: mine ? 'e2e-player' : 'p2', players, combo: 'ing', timerSeconds: 20, maxLives: 3, usedWords: ['SINGING', 'BREATHTAKING'] } });
        await page.locator('.wb-seat').first().waitFor({ state: 'attached', timeout: 20000 });
        await page.waitForTimeout(4500); // the 3-2-1 + the board settling
        if (mine) {
          await page.locator('.game-input').focus();
          await page.setViewportSize({ width: w, height: h - kb });
          await expect(page.locator('html')).toHaveAttribute('data-kb', /.*/);
          await page.waitForTimeout(800);
        }
        const r = await page.evaluate((fb) => {
          const plan = document.querySelector('.game-stage--wb').dataset.seats;
          const shown = (e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden'; };
          const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
          const meet = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
          const seats = [...document.querySelectorAll('.wb-seat')].filter(shown);
          const small = seats.map((s) => {
            const t = s.querySelector('.game-player-name-text');
            const fi = t && t.querySelector('.fit-in');
            const k = fi && fi.style.transform ? parseFloat(fi.style.transform.replace('scale(', '')) : 1;
            return t ? { name: t.textContent, px: parseFloat(getComputedStyle(t).fontSize) * k } : null;
          }).filter((x) => x && x.px < (fb && plan !== 'none' ? 10.95 : 12.95)).map((x) => `${x.name} ${x.px.toFixed(1)}px`);
          const others = [['prompt', '.game-combo'], ['clock', '.wb-timer-value'], ['used', '.game-used'], ['bar', '.wb-bottombar']]
            .map(([k, s]) => [k, document.querySelector(s)]).filter(([, e]) => e && shown(e)).map(([k, e]) => [k, box(e)]);
          const hits = [];
          seats.forEach((s, i) => {
            const a = box(s);
            seats.slice(i + 1).forEach((o, j) => { if (meet(a, box(o))) hits.push(`seat ${i} on seat ${i + j + 1}`); });
            others.forEach(([k, b]) => { if (meet(a, b)) hits.push(`seat ${i} on ${k}`); });
          });
          const inView = ['.game-combo', '.wb-timer-value', '.game-input'].map((s) => document.querySelector(s)).filter((e) => e && shown(e))
            .filter((e) => { const b = e.getBoundingClientRect(); return b.top < -1 || b.bottom > innerHeight + 1; }).map((e) => e.className);
          const bomb = document.querySelector('.wb-core');
          return { plan: document.querySelector('.game-stage--wb').dataset.seats, shownSeats: seats.length, small, hits, inView, bombW: bomb && shown(bomb) ? bomb.getBoundingClientRect().width : null };
        }, !!font);
        if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${w}${font ? '-fb' : ''}-${n}-${role.split(' ')[0]}.png` }); }
        expect(r.small, `names under 13px (plan ${r.plan})`).toEqual([]);
        expect(r.hits, `overlaps (plan ${r.plan})`).toEqual([]);
        expect(r.inView, 'prompt / clock / field leave the window').toEqual([]);
        expect(r.shownSeats, `every seat shows (plan ${r.plan})`).toBe(n); // `none` too: its one-line seat strip (dec17)
        if (r.bombW !== null) expect(r.bombW, 'the bomb stays readable').toBeGreaterThanOrEqual(40);
        await ctx.close();
      });
    }
  }
}
