// e2e/flat-ui.spec.js — dec12 FLAT ART RULE, measured (mission control: "the in-game HUD chips and K.O./WIN banners
// across modes at 1920x743 … any other soft glows/blurs/gradients left in the app … flatten them").
//
// CLAUDE.md: flat colours only — no gradients, no blur, no glow; depth is a HARD offset shadow. This walks every
// screen in the shared SCREENS map (the menu, dialogs, rooms, every in-game HUD and every game-over card, solo and
// multiplayer) at 1920x743 and reads the COMPUTED style of every visible element on the page (a HUD chip can sit outside the screen's root):
//   - box-shadow / text-shadow with a blur radius > 0
//   - filter: blur(), or a drop-shadow() with a blur radius > 0
//   - backdrop-filter: blur()
//   - a background-image gradient whose colour stops do not meet (a soft ramp — a hard-stop stripe is flat)
// The documented exceptions are skipped: .homepage-beat-glow (menu frame pulse), the rare-gear aura (.gfx*, baked
// PNG art, not CSS) and SAT RUSH's one halftone dot screen (DESIGN.md retro-print sub-style). The arcade's painted art (<img>) carries its own pixels — only CSS is judged.
import { test, expect } from '@playwright/test';
import { SCREENS, bootRoom, wbPlayers, ME } from './support/screens.js';
import { layoutDefects } from './support/overlap.js';

// the K.O. card (a LOSS) — SCREENS has only the WIN; the in-game HUD + both banners are the brief's focus
const KO = {
  name: 'gameover-word-bomb-ko', root: '.game-over-overlay',
  nav: async (page) => {
    const m = await bootRoom(page, 'word-bomb', [{ id: ME, name: 'YOU', lives: 0, isHost: true }, { id: 'p2', name: 'RIVAL', lives: 3 }]);
    await page.waitForTimeout(80);
    m.pushToClient({ type: 'game_started', payload: { gameType: 'word-bomb' } });
    await page.waitForTimeout(80);
    m.pushToClient({ type: 'turn_update', payload: { currentPlayerId: 'p2', players: wbPlayers, combo: 'at', usedWords: [], timerSeconds: 30 } });
    await page.waitForTimeout(80);
    m.pushToClient({ type: 'game_over', payload: { winnerId: 'p2' } });
    await page.locator('.game-over-overlay').waitFor({ state: 'visible' });
    await page.waitForTimeout(500);
  },
};
// the screens whose LAYOUT is also judged here (the HUDs and the end cards): nothing overlaps, nothing off the side
const GAME = /^(ingame|gameover)-/;

const SIZE = { width: 1920, height: 743 };
const SHOTS = process.env.SHOTS;
const ONLY = process.env.FLAT_ONLY ? new RegExp(process.env.FLAT_ONLY) : null;

test.use({ reducedMotion: 'reduce' }); // judge the resting look, not a mid-flight one-shot

async function softStyles(page, root) {
  return page.evaluate((rootSel) => {
    // the documented exceptions: the menu frame's beat glow, the baked rare-gear aura, and SAT RUSH's retro-print page
    // (DESIGN.md "SAT RUSH — retro-print sub-style": ONE halftone dot screen — a printed texture, not a glow)
    const EXEMPT = '.homepage-beat-glow, [class*="gfx"]';
    const HALFTONE = (el) => el.matches('.sat-app, .sr-app, .sr-screen');
    const r = document.querySelector(rootSel) || document.body;
    const out = [];
    const blurOf = (list) => list.split(/,(?![^(]*\))/).some((one) => {
      if (/^\s*none\s*$/.test(one)) return false;
      const px = (one.replace(/rgba?\([^)]*\)/g, '').match(/-?[\d.]+px/g) || []).map(parseFloat);
      return px.length >= 3 && px[2] > 0.5;
    });
    const softGradient = (bg) => {
      if (!/gradient\(/.test(bg)) return false;
      // each gradient: a hard stripe repeats its position for the next colour ("red 50%, blue 50%"); a soft ramp doesn't
      for (const g of bg.match(/(?:repeating-)?(?:linear|radial|conic)-gradient\((?:[^()]|\([^()]*\))*\)/g) || []) {
        const stops = g.replace(/^[^(]*\(/, '').replace(/\)$/, '').split(/,(?![^(]*\))/).map((s) => s.trim())
          .filter((s) => /rgb|#|transparent/.test(s));
        if (stops.length < 2) continue;
        const cols = stops.map((s) => (s.match(/rgba?\([^)]*\)|transparent|#[\da-f]+/i) || [''])[0]);
        const pos = stops.map((s) => (s.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+(px|%)/g) || []));
        let soft = false;
        for (let i = 1; i < stops.length; i++) {
          if (cols[i] === cols[i - 1]) continue; // same colour: a flat band
          const a = pos[i - 1][pos[i - 1].length - 1];
          const b = pos[i][0];
          if (!(a && b && parseFloat(a) >= parseFloat(b))) { soft = true; break; }
        }
        if (soft) return true;
      }
      return false;
    };
    for (const el of [r, ...r.querySelectorAll('*')]) {
      if (el.closest(EXEMPT)) continue;
      const b = el.getBoundingClientRect();
      if (b.width < 2 || b.height < 2 || b.bottom < 0 || b.top > innerHeight) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) continue;
      const why = [];
      if (cs.boxShadow !== 'none' && blurOf(cs.boxShadow)) why.push(`box-shadow ${cs.boxShadow}`);
      if (cs.textShadow !== 'none' && blurOf(cs.textShadow)) why.push(`text-shadow ${cs.textShadow}`);
      if (/blur\(/.test(cs.filter)) why.push(`filter ${cs.filter}`);
      for (const d of cs.filter.match(/drop-shadow\([^)]*\)[^)]*\)?/g) || []) if (blurOf(d.replace(/^drop-shadow\(/, ''))) why.push(`filter ${d}`);
      const bdf = cs.backdropFilter || cs.webkitBackdropFilter || '';
      if (/blur\(/.test(bdf)) why.push(`backdrop-filter ${bdf}`);
      if (!HALFTONE(el) && softGradient(cs.backgroundImage)) why.push(`gradient ${cs.backgroundImage.slice(0, 120)}`);
      if (why.length) {
        const cls = (typeof el.className === 'string' ? el.className : el.getAttribute('class') || '').trim().split(/\s+/).slice(0, 2).join('.');
        out.push(`${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}: ${why.join(' | ')}`);
      }
    }
    return [...new Set(out)];
  }, root);
}

for (const s of [...SCREENS, KO]) {
  if (ONLY && !ONLY.test(s.name)) continue;
  test(`flat @1920x743 ${s.name}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.route('**/umami.is/**', (r) => r.abort());
    await page.setViewportSize(SIZE);
    await s.nav(page);
    await page.waitForTimeout(400);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${s.name}.png` });
    expect.soft(await softStyles(page, 'body'), `${s.name}: soft glow / blur / gradient`).toEqual([]);
    if (GAME.test(s.name)) {
      const d = await layoutDefects(page, { scope: s.root });
      // the letters of one WOBBLE word (the GAME OVER title) are kerned into each other on purpose
      const overlaps = d.overlaps.filter((o) => !/^span\.wobble-letter .* × span\.wobble-letter /.test(o));
      expect.soft(overlaps, `${s.name}: overlaps`).toEqual([]);
      expect.soft(d.offscreen, `${s.name}: off the screen`).toEqual([]);
      expect.soft(d.spills, `${s.name}: text spills out of its card`).toEqual([]);
      expect(d.hscroll, `${s.name}: sideways scroll`).toBe(false);
    }
  });
}
