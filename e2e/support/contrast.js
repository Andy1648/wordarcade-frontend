// e2e/support/contrast.js — TEXT CONTRAST against the pixels actually behind it (dec14 theme contrast audit).
//
// CSS alone can't say what a label sits on: a card's painted art, a halftone, the theme's page colour showing through a
// transparent panel. So this takes TWO screenshots — the page as it is, then the page with every glyph made transparent
// (colour, fill, stroke, shadow) — and reads the second one under each text element: that is the real backdrop. The text
// colour is composited over each backdrop pixel with its alpha × every ancestor's opacity, and the WCAG ratio is taken per
// pixel. A label passes when 80 % of its backdrop does (the 20th percentile): one bright speck in a painting under a
// label doesn't fail it, a label half over a light patch does.
//
// A THICK OUTLINE (-webkit-text-stroke ≥ 2px, opaque) is the letter's own local backdrop — the house style's black-stroked
// Bungee reads as fill-on-stroke whatever is behind it — so such text scores max(fill vs backdrop, fill vs stroke).
//
// Thresholds (WCAG 1.4.3): body 4.5:1; LARGE (≥ 24px, or ≥ 18.66px bold — Bungee is a bold display face) 3:1.
// Not judged (WCAG's own exemptions): disabled controls and aria-hidden decoration.
//
// Pure reads and two screenshots; nothing in the app changes except the one temporary style tag.

const HIDE_ID = 'e2e-contrast-hide';

/** Collect every visible text element inside `rootSel` that is on top at its own centre. */
async function collect(page, rootSel) {
  return page.evaluate((sel) => {
    const roots = [...document.querySelectorAll(sel)];
    const out = [];
    const W = innerWidth;
    const H = innerHeight;
    const parse = (c) => {
      const m = String(c).match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    };
    const seen = new Set();
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement;
        if (!el || seen.has(el) || el.closest('svg, script, style, noscript')) continue;
        seen.add(el);
        const range = document.createRange();
        range.selectNodeContents(el);
        const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
        if (!rects.length) continue;
        const r = {
          l: Math.min(...rects.map((x) => x.left)), t: Math.min(...rects.map((x) => x.top)),
          r: Math.max(...rects.map((x) => x.right)), b: Math.max(...rects.map((x) => x.bottom)),
        };
        if (r.r <= 0 || r.b <= 0 || r.l >= W || r.t >= H) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility !== 'visible') continue;
        let op = 1;
        for (let a = el; a; a = a.parentElement) op *= Number(getComputedStyle(a).opacity);
        if (op < 0.05) continue;
        // on top at its own centre (a modal's backdrop or a sheet covers what's under it)
        const cx = Math.min(W - 1, Math.max(0, (r.l + r.r) / 2));
        const cy = Math.min(H - 1, Math.max(0, (r.t + r.b) / 2));
        const top = document.elementFromPoint(cx, cy);
        if (!top || !(top === el || el.contains(top) || top.contains(el))) continue;
        const fill = parse(cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color ? cs.webkitTextFillColor : cs.color);
        if (!fill || fill[3] === 0) continue;
        const sw = parseFloat(cs.webkitTextStrokeWidth) || 0;
        const stroke = sw > 0 ? parse(cs.webkitTextStrokeColor) : null;
        const fs = parseFloat(cs.fontSize);
        const wt = Number(cs.fontWeight) || 400;
        const bold = wt >= 700 || /bungee/i.test(cs.fontFamily);
        out.push({
          text: n.textContent.trim().slice(0, 40),
          cls: (typeof el.className === 'string' ? el.className : '').split(' ').filter(Boolean).slice(0, 2).join('.') || el.tagName.toLowerCase(),
          rect: { l: Math.max(0, r.l), t: Math.max(0, r.t), r: Math.min(W, r.r), b: Math.min(H, r.b) },
          fill, op, sw, stroke, fs,
          large: fs >= 24 || (fs >= 18.66 && bold),
          exempt: !!el.closest('[disabled], [aria-disabled="true"], [aria-hidden="true"]'),
        });
      }
    }
    return out;
  }, rootSel);
}

/** Read the backdrop pixels for every rect out of a PNG (decoded in the page, on a canvas). */
async function backdrops(page, png, rects) {
  return page.evaluate(async ({ src, rects: rs }) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const k = img.width / innerWidth;
    return rs.map((r) => {
      const x = Math.floor(r.l * k);
      const y = Math.floor(r.t * k);
      const w = Math.max(1, Math.floor((r.r - r.l) * k));
      const h = Math.max(1, Math.floor((r.b - r.t) * k));
      const d = g.getImageData(x, y, w, h).data;
      // at most ~400 samples, evenly strided
      const n = w * h;
      const step = Math.max(1, Math.floor(n / 400));
      const px = [];
      for (let i = 0; i < n; i += step) px.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]);
      return px;
    });
  }, { src: `data:image/png;base64,${png.toString('base64')}`, rects });
}

const lin = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const over = ([r, g, b, a], bg) => [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];

/**
 * Every text element under `rootSel` with its contrast. Returns { rows, fails } — fails are the judged rows under their
 * minimum. `rootSel` may list several roots ('.homepage-wrap, .mode-dialog-shell').
 */
export async function contrastAudit(page, rootSel) {
  // the menu's card acts and showcases are WAAPI one-shots on a timer: land any running one at its end state, and if one
  // starts between the measurement and the backdrop shot (a card moved under its own label), measure again
  const settle = () => page.evaluate(() => { for (const an of document.getAnimations()) { try { if (an.effect && an.effect.getTiming().iterations !== Infinity) an.finish(); } catch { /* ignore */ } } });
  const same = (x, y) => x.length === y.length && x.every((it, i) => Math.abs(it.rect.l - y[i].rect.l) < 1.5 && Math.abs(it.rect.t - y[i].rect.t) < 1.5);
  let items;
  let png;
  for (let tries = 0; tries < 4; tries++) {
    await settle();
    items = await collect(page, rootSel);
    png = await backdropShot(page);
    await settle();
    if (same(items, await collect(page, rootSel))) break;
  }
  const px = await backdrops(page, png, items.map((i) => i.rect));
  return score(items, px);
}

async function backdropShot(page) {
  await page.addStyleTag({
    content: `*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important;
      -webkit-text-stroke-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; }`,
  }).then((h) => h.evaluate((el, id) => { el.id = id; }, HIDE_ID));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const png = await page.screenshot();
  await page.evaluate((id) => document.getElementById(id)?.remove(), HIDE_ID);
  return png;
}

function score(items, px) {
  const rows = items.map((it, i) => {
    const fill = [it.fill[0], it.fill[1], it.fill[2], it.fill[3] * it.op];
    const per = px[i].map((bg) => ratio(over(fill, bg), bg)).sort((a, b) => a - b);
    let cr = per[Math.floor(per.length * 0.2)] || per[0] || 21;
    const thick = it.stroke && it.stroke[3] * it.op > 0.8 && it.sw >= 2;
    if (thick) cr = Math.max(cr, ratio(over(fill, it.stroke), it.stroke));
    const min = it.large ? 3 : 4.5;
    return { ...it, cr: Math.round(cr * 100) / 100, min, thick: !!thick };
  });
  return { rows, fails: rows.filter((r) => !r.exempt && r.cr < r.min) };
}

/** One-line form of a failing row for an assertion message. */
export const describe = (r) => `${r.cls} "${r.text}" ${r.cr}:1 < ${r.min} (${Math.round(r.fs)}px${r.large ? ' large' : ''})`;
