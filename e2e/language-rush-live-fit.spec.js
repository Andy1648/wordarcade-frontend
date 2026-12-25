// e2e/language-rush-live-fit.spec.js — the LIVE SWEEP's Rush defects (dec25, typeaword.com after 993–1002), held at the
// sweep's five sizes in every language. A NO TIMER LINEUP run of 10 (the first answer wrong, the rest right) is played to
// the shop and to the results, and measured:
//   1. the SHOP never covers a choice or a hint button (they step back while it is open), and stays off the meaning
//   2. each shop item's name / price stays inside its card (BOUCLIER's "200" ran 19px out at 360)
//   3. CASE SETUP prints nothing under 13px on a phone (DIFFICILE was a 10.1px fit-in shrink at 360)
//   4. the results' top block fits a phone: every button on screen, and only the word list scrolls
//   5. the HUD's sound button never overlaps its exit button (5–8px at every size)
// RUSH_FONTS=real,fallback picks the fonts (default: real at every size + the fallback at 360 and 1920).
// RUSH_SHOTS=<dir> saves the setup, the shop and the results.
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';

const LANGS = [
  { id: 'fr', name: 'french', dir: 'frenchRush' },
  { id: 'es', name: 'spanish', dir: 'spanishRush' },
  { id: 'it', name: 'italian', dir: 'italianRush' },
  { id: 'la', name: 'latin', dir: 'latinRush' },
  { id: 'zh', name: 'chinese', dir: 'chineseRush' },
];
const SIZES = [[360, 640], [390, 844], [1093, 614], [1366, 768], [1920, 1080]];
const FONTS = process.env.RUSH_FONTS ? process.env.RUSH_FONTS.split(',') : null;
const runs = [];
for (const s of SIZES) for (const f of ['real', 'fallback']) {
  if (FONTS ? FONTS.includes(f) : f === 'real' || s[0] === 360 || s[0] === 1920) runs.push([s, f]);
}
const SHOTS = process.env.RUSH_SHOTS || '';

// every element printing its own text, with its EFFECTIVE size (a FitText shrink is a transform: scale)
const smallText = (root) => {
  const out = [];
  for (const el of document.querySelectorAll(root)) {
    for (const e of [el, ...el.querySelectorAll('*')]) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const r = e.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1 || !e.offsetHeight) continue;
      const px = parseFloat(cs.fontSize) * (r.height / e.offsetHeight);
      if (px < 12.95) out.push(`${e.textContent.trim().slice(0, 30)} ${px.toFixed(1)}px`);
    }
  }
  return out;
};
// the LAYOUT boxes (the whole HUD is skewX(-6deg): two buttons that share a ruled edge have screen boxes that cross by
// h·tan 6° = 5–8px, which is what the live sweep measured — the drawn buttons only touch)
const hudOverlap = () => {
  const a = document.querySelector('.sr-hud-sound');
  const b = document.querySelector('.sr-hud-exit');
  if (!a || !b || a.offsetParent !== b.offsetParent) return 0;
  const x = Math.max(0, Math.min(a.offsetLeft + a.offsetWidth, b.offsetLeft + b.offsetWidth) - Math.max(a.offsetLeft, b.offsetLeft));
  const y = Math.max(0, Math.min(a.offsetTop + a.offsetHeight, b.offsetTop + b.offsetHeight) - Math.max(a.offsetTop, b.offsetTop));
  return x > 1 && y > 1 ? Math.round(x) : 0; // offsets are whole pixels: 1px is rounding
};

for (const L of LANGS) {
  const WORDS = JSON.parse(readFileSync(new URL(`../src/data/${L.dir}/words.json`, import.meta.url), 'utf8'));
  const byGloss = new Map(WORDS.map((r) => [r.gloss, r.word]));
  for (const [[w, h], font] of runs) {
    test(`${L.id} ${w}x${h} ${font}: shop, setup, results and HUD fit`, async ({ browser }) => {
      test.setTimeout(150_000);
      const phone = w < 900;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
      const page = await ctx.newPage();
      await installBackendMock(page);
      if (font === 'real') await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
      const where = `${L.id} ${w}x${h} ${font}`;
      const shot = async (name) => {
        if (!SHOTS) return;
        mkdirSync(SHOTS, { recursive: true });
        await page.screenshot({ path: `${SHOTS}/${L.id}-${w}-${font}-${name}.png` });
      };
      await page.goto(`/${L.name}-rush?tap=1&mode=lineup&level=hard&n=10&pace=self`);
      const go = page.locator('.fr-setup-foot .fr-go');
      await go.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      // 3. CASE SETUP: nothing under 13px (phones; a PC has the room)
      if (phone) expect.soft(await page.evaluate(smallText, '#root'), `${where}: setup text under 13px`).toEqual([]);
      await shot('setup');
      await go.click();

      let answered = 0;
      let shopSeen = false;
      for (let i = 0; i < 400; i += 1) {
        if (await page.locator('.sr-results').count()) break;
        if (await page.locator('.fr-shop').count()) {
          if (!shopSeen) {
            shopSeen = true;
            await page.waitForTimeout(450); // the shop's rise
            const bad = await page.evaluate(() => {
              const out = [];
              const shop = document.querySelector('.fr-shop').getBoundingClientRect();
              const hit = (r) => Math.min(r.right, shop.right) - Math.max(r.left, shop.left) > 0.5 && Math.min(r.bottom, shop.bottom) - Math.max(r.top, shop.top) > 0.5;
              const shown = (e) => { const cs = getComputedStyle(e); return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0 && !e.closest('[style*="visibility: hidden"]'); };
              // 1. no choice and no hint button under the shop
              for (const e of document.querySelectorAll('.sr-suspect, .sr-act')) if (shown(e) && hit(e.getBoundingClientRect())) out.push(`covers "${e.textContent.trim().slice(0, 20)}"`);
              // ... nor the meaning (the answer card's own text sits over the poster on a miss: not this case)
              if (!document.querySelector('.sr-reencode')) {
                for (const g of document.querySelectorAll('.sr-field.in')) if (shown(g) && hit(g.getBoundingClientRect())) out.push(`covers the clue "${g.textContent.trim().slice(0, 20)}"`);
              }
              if (shop.bottom > innerHeight + 0.5 || shop.right > innerWidth + 0.5 || shop.left < -0.5) out.push('shop off screen');
              // 2. every item's text inside its card
              for (const it of document.querySelectorAll('.fr-shop-item')) {
                const r = it.getBoundingClientRect();
                for (const c of it.children) {
                  const q = c.getBoundingClientRect();
                  if (q.right > r.right + 0.5 || q.left < r.left - 0.5 || q.bottom > r.bottom + 0.5) out.push(`${it.dataset.item}: "${c.textContent.trim()}" out by ${Math.round(Math.max(q.right - r.right, r.left - q.left, q.bottom - r.bottom))}px`);
                }
              }
              return out;
            });
            expect.soft(bad, `${where}: the shop`).toEqual([]);
            expect.soft(await page.evaluate(hudOverlap), `${where}: sound over exit (px)`).toBe(0);
            await shot('shop');
          }
          await page.getByTestId('fr-shop-skip').click();
          await page.waitForTimeout(150);
          continue;
        }
        const cont = page.locator('.sr-continue');
        if (await cont.isVisible().catch(() => false)) {
          await cont.click().catch(() => {});
          await page.waitForTimeout(150);
          continue;
        }
        const g = page.locator('.sr-field--gloss.in .sr-gloss');
        if ((await g.count()) && (await page.locator('.sr-suspect-btn:not(:disabled)').count())) {
          const ans = byGloss.get(((await g.first().textContent()) || '').trim());
          const ok = await page.evaluate(([a, right]) => {
            const lab = (b) => (b.getAttribute('aria-label') || '').replace(/^\d+: /, '');
            const bs = [...document.querySelectorAll('.sr-suspect-btn:not(:disabled)')];
            const b = right ? bs.find((x) => lab(x) === a) : bs.find((x) => lab(x) !== a);
            if (b) b.click();
            return !!b;
          }, [ans, answered > 0]);
          if (ok) answered += 1;
        }
        await page.waitForTimeout(120);
      }
      expect(shopSeen, `${where}: the shop opened`).toBe(true);
      await page.locator('.sr-results').waitFor({ timeout: 20_000 });
      await page.waitForTimeout(1500); // the results' rows rise
      // 4. the results: every button on screen; nothing but the word list scrolls
      const res = await page.evaluate(() => {
        const out = [];
        for (const b of document.querySelectorAll('.sr-results button, .sr-results a')) {
          const r = b.getBoundingClientRect();
          if (r.width < 1 || b.closest('.sr-casefile')) continue;
          if (r.bottom > innerHeight + 0.5 || r.top < -0.5) out.push(`"${b.textContent.trim().slice(0, 20)}" off screen`);
        }
        for (const e of document.querySelectorAll('.sr-results, .sr-results *')) {
          const cs = getComputedStyle(e);
          if (!/(auto|scroll)/.test(cs.overflowY) || e.scrollHeight <= e.clientHeight + 1) continue;
          if (!e.matches('.sr-casefile') && !e.closest('.sr-casefile')) out.push(`${String(e.className).slice(0, 30)} scrolls ${e.scrollHeight}/${e.clientHeight}`);
        }
        if (document.scrollingElement.scrollHeight > innerHeight + 1) out.push('page scrolls');
        // a phone's page clips (overflow: hidden) rather than scrolls: nothing above the word list may be cut by it, and the
        // list keeps a row's room (ACCUEIL was cut at 360 and the list had none)
        const page = document.querySelector('.sr-respage');
        if (page) {
          const pr = page.getBoundingClientRect();
          for (const c of page.children) {
            const r = c.getBoundingClientRect();
            if (r.height < 1 || c.matches('.sr-casefile')) continue;
            if (r.bottom > pr.bottom + 0.5) out.push(`"${c.textContent.trim().slice(0, 20)}" cut by the page by ${Math.round(r.bottom - pr.bottom)}px`);
          }
          const list = page.querySelector(':scope > .sr-casefile');
          if (list) {
            const r = list.getBoundingClientRect();
            const shownH = Math.min(r.bottom, pr.bottom) - r.top;
            if (shownH < 40) out.push(`the word list shows ${Math.round(shownH)}px`);
          }
        }
        return out;
      });
      expect.soft(res, `${where}: the results`).toEqual([]);
      await shot('results');
      await ctx.close();
    });
  }
}
