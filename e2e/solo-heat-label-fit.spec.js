// e2e/solo-heat-label-fit.spec.js — the CHAIN / FUSE feel labels never print over the HUD on a phone (dec26).
// On phones the HUD stacks, and the heat tag (HEATING UP / HOT / ON FIRE, said small when a rare word outranks the
// tier) hung 40px over the hero ring, which put it right on SCORE · BEST / WORDS · BEST. The RARE / OBSCURE flash had
// the same problem: its 80% rule was scoped under .solo-root, but the flash renders outside the card, so it landed at 30%.
// Every animation frame records the text rects of every visible label against the HUD's text rects and the typing box.
// Both word lists run: RARE words (the tag + the rarity flash) and COMMON ones (the big tier slam).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';

const list = (f, re) => fs.readFileSync(f, 'utf8').split(/\s+/).filter((x) => re.test(x));
const RARE = list('src/solo/words.accept.txt', /^[a-z]{4,8}$/).slice(0, 30000); // alphabetical: the front is obscure
const COMMON = list('src/solo/words.recall.txt', /^[a-z]{3,8}$/).slice(0, 30000); // frequency order
const SIZES = [[360, 640], [375, 667], [390, 844]];

for (const mode of ['chain', 'fuse']) for (const [w, h] of SIZES) for (const [kind, W] of [['rare', RARE], ['common', COMMON]]) {
  test(`${mode} ${kind} words @ ${w}x${h}: no feel label over the HUD`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await page.addInitScript(() => {
      localStorage.setItem('taw.seenMenu', '1');
      window.__TAW_NO_CONTRACTS = true;
      for (const m of ['chain', 'fuse']) localStorage.setItem(`taw.seenTeach.${m}`, '1');
    });
    await page.goto(`/?${mode}=1&portal=1&season2=1&soloms=60000`);
    const input = page.locator('.solo-input');
    await input.waitFor({ state: 'visible', timeout: 20000 });
    await page.evaluate(() => {
      window.__ov = [];
      window.__seen = new Set();
      const rects = (el) => { const r = document.createRange(); r.selectNodeContents(el); return [...r.getClientRects()].filter((x) => x.width > 1); };
      const vis = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; } return true; };
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const tick = () => {
        const labels = [...document.querySelectorAll('.tier-slam, .tier-slam-tag, .fx-tags, .solo-lv, .solo-shatter, .rarity-flash')].filter((e) => e.textContent.trim() && vis(e));
        const hud = [...document.querySelectorAll('.solo-hud *')].filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && vis(e));
        const box = document.querySelector('.solo-input');
        const ir = box && box.getBoundingClientRect();
        for (const l of labels) {
          const name = `${l.className.split(' ').pop()} "${l.textContent.trim()}"`;
          window.__seen.add(l.className.split(' ').pop());
          for (const lr of rects(l)) {
            if (ir && hit(lr, ir)) window.__ov.push(`${name} x the typing box`);
            for (const f of hud) for (const fr of rects(f)) if (hit(lr, fr)) window.__ov.push(`${name} x "${f.textContent.trim().slice(0, 24)}"`);
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const used = new Set();
    for (let i = 0; i < 8; i++) {
      let pick;
      if (mode === 'chain') {
        const need = (await page.locator('.solo-center .solo-cl').first().textContent()).trim().toLowerCase().slice(0, 1);
        pick = W.find((x) => !used.has(x) && x.startsWith(need)) || RARE.find((x) => !used.has(x) && x.startsWith(need));
      } else {
        const frag = (await input.getAttribute('placeholder')).match(/"([^"]+)"/)[1].toLowerCase();
        pick = W.find((x) => !used.has(x) && x.includes(frag)) || RARE.find((x) => !used.has(x) && x.includes(frag));
      }
      used.add(pick);
      await input.fill(pick);
      await input.press('Enter');
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(1200); // the last slam / tag / flash plays out
    const { ov, seen } = await page.evaluate(() => ({ ov: [...new Set(window.__ov)], seen: [...window.__seen] }));
    // the run must actually have shown a heat label (the slam for common words, the tag for rare ones)
    expect(seen.some((c) => c === 'tier-slam' || c === 'tier-slam-tag'), `no heat label played: ${seen}`).toBe(true);
    expect(ov, 'a feel label printed over the HUD or the typing box').toEqual([]);
  });
}
