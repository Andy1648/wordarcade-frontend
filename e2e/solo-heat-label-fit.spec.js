// e2e/solo-heat-label-fit.spec.js — the CHAIN / FUSE word moments never print over readable text on a phone (dec26).
// On phones the HUD stacks, and the heat tag (HEATING UP / HOT / ON FIRE, said small when a rare word outranks the
// tier) hung 40px over the hero ring, which put it right on SCORE · BEST / WORDS · BEST. The RARE / OBSCURE flash had
// the same problem: its 80% rule was scoped under .solo-root, but the flash renders outside the card, so it landed at 30%.
// Every animation frame records the text rects of every visible label (tier slam, tier tag, word tags, LV, shatter, the
// rarity flash, LUCKY!) against the text of the HUD, the ring's ✦ streak chip, the CHAIN word tiles + next slot, FUSE's letter tracker + its line,
// and the typing box. Both word lists run: RARE words (the tag + the rarity flash) and COMMON ones (the big tier slam).
// The phone fix puts all of them on the hero ring (FeelLadder.css --feel-y). LUCKY is 1/40 and the solo oracle has no
// test seam, so the last test mounts the real LUCKY markup in the live card, holds it at its peak keyframe, and measures that.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { installBackendMock } from './support/backendMock.js';

const list = (f, re) => fs.readFileSync(f, 'utf8').split(/\s+/).filter((x) => re.test(x));
const RARE = list('src/solo/words.accept.txt', /^[a-z]{4,8}$/).slice(0, 30000); // alphabetical: the front is obscure
const COMMON = list('src/solo/words.recall.txt', /^[a-z]{3,8}$/).slice(0, 30000); // frequency order
const SIZES = [[360, 640], [375, 667], [390, 844]];
// the readable text a word moment may never cover
const TEXT = '.solo-hud *, .solo-chain *, .solo-fusedeck *, .solo-streak *';
const LABELS = '.tier-slam, .tier-slam-tag, .fx-tags, .solo-lv, .solo-shatter, .rarity-flash, .solo-lucky-label';

// installs a per-frame recorder: window.__ov (overlaps) / window.__seen (label classes that played)
function record(TEXT, LABELS) {
  window.__ov = [];
  window.__seen = new Set();
  const rects = (el) => { const r = document.createRange(); r.selectNodeContents(el); return [...r.getClientRects()].filter((x) => x.width > 1); };
  const vis = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; } return true; };
  const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const tick = () => {
    const labels = [...document.querySelectorAll(LABELS)].filter((e) => e.textContent.trim() && vis(e));
    const text = [...document.querySelectorAll(TEXT)].filter((e) => !e.closest(LABELS) && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && vis(e));
    const box = document.querySelector('.solo-input');
    const ir = box && box.getBoundingClientRect();
    for (const l of labels) {
      const name = `${l.className.split(' ').pop()} "${l.textContent.trim()}"`;
      window.__seen.add(l.className.split(' ').pop());
      for (const lr of rects(l)) {
        if (ir && hit(lr, ir)) window.__ov.push(`${name} x the typing box`);
        for (const f of text) for (const fr of rects(f)) if (hit(lr, fr)) window.__ov.push(`${name} x "${f.textContent.trim().slice(0, 24)}"`);
      }
    }
    if (!window.__stop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function boot(page, mode, w, h) {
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
  return input;
}

for (const mode of ['chain', 'fuse']) for (const [w, h] of SIZES) for (const [kind, W] of [['rare', RARE], ['common', COMMON]]) {
  test(`${mode} ${kind} words @ ${w}x${h}: no word moment over readable text`, async ({ page }) => {
    test.setTimeout(60_000);
    const input = await boot(page, mode, w, h);
    await page.evaluate(({ T, L, src }) => new Function('T', 'L', `(${src})(T, L)`)(T, L), { T: TEXT, L: LABELS, src: record.toString() });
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
    if (kind === 'rare') expect(seen, 'no rarity flash played').toContain('rarity-flash');
    expect(ov, 'a word moment printed over readable text').toEqual([]);
  });
}

// LUCKY! (1/40, no solo test seam): the real markup, mounted where SoloShell mounts it (in .solo-hero), held at the label's peak (35%).
for (const mode of ['chain', 'fuse']) for (const [w, h] of SIZES) {
  test(`${mode} LUCKY @ ${w}x${h}: the burst stays on the ring`, async ({ page }) => {
    await boot(page, mode, w, h);
    const ov = await page.evaluate(({ T, L, src }) => {
      const root = document.querySelector('.solo-hero');
      const n = document.createElement('div');
      n.className = 'solo-lucky';
      n.innerHTML = '<span class="solo-lucky-ring"></span><span class="solo-lucky-label">LUCKY!</span>';
      root.appendChild(n);
      for (const a of n.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 800 * 0.35; }
      window.__stop = true;
      new Function('T', 'L', `(${src})(T, L)`)(T, L);
      return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res([...new Set(window.__ov)]))));
    }, { T: TEXT, L: LABELS, src: record.toString() });
    expect(ov, 'LUCKY! printed over readable text').toEqual([]);
  });
}
