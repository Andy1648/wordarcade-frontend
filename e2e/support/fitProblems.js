// Runs in the page: what on a game screen overlaps, leaves the window, is cut by its box, or is too small to read.
// [] = all clear. Measures TEXT by its glyph run (a Range), not its box, so padding never counts as an overlap; inputs
// and buttons count by their box. Text that is aria-hidden (decoration, ghost layers) and anything faded out is skipped.
// `rootSel` scopes it to one screen; `skip` lists selectors whose text is allowed to sit on others (e.g. a flying score pop).
export function fitProblems({ rootSel = 'body', skip = [], minFont = 12, boxSel = '.combo-badge, [class*="-badge"]' } = {}) {
  const root = document.querySelector(rootSel);
  if (!root) return [`${rootSel} is not on screen`];
  const shown = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false;
      if (e.getAttribute('aria-hidden') === 'true') return false;
    }
    return true;
  };
  const skipped = (el) => skip.some((s) => el.closest(s));
  const name = (el, text) => {
    const c = (el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/)[0]}` : el.tagName.toLowerCase());
    return text ? `${c} "${text.slice(0, 24)}"` : c;
  };
  // the part of a rect its SCROLLING ancestors let through (a list row half scrolled away is fine, not "cut")
  const clipTo = (el, r) => {
    let { left, top, right, bottom } = r;
    for (let e = el.parentElement; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (!/(auto|scroll)/.test(s.overflowX + s.overflowY)) continue;
      const q = e.getBoundingClientRect();
      left = Math.max(left, q.left); top = Math.max(top, q.top); right = Math.min(right, q.right); bottom = Math.min(bottom, q.bottom);
    }
    return right - left > 1 && bottom - top > 1 ? { left, top, right, bottom, width: right - left, height: bottom - top } : null;
  };
  // a big layer drawn over it (the results card or its scrim over the game behind) = not on screen. A SMALL thing on top
  // (a badge on the word) is exactly the overlap we hunt, so it never hides what it covers.
  const onTop = (el, r) => {
    const x = (r.left + r.right) / 2;
    const y = (r.top + r.bottom) / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true; // off screen is reported, not hidden
    const top = document.elementFromPoint(x, y);
    if (!top || el.contains(top) || top.contains(el)) return true;
    for (let a = top; a && a !== document.documentElement; a = a.parentElement) {
      if (a.contains(el)) return true;
      const q = a.getBoundingClientRect();
      if (q.width * q.height >= 0.25 * innerWidth * innerHeight && q.left <= r.left && q.right >= r.right && q.top <= r.top && q.bottom >= r.bottom) return false;
    }
    return true;
  };
  const items = [];
  const range = document.createRange();
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const t = walk.currentNode;
    const text = t.textContent.trim();
    if (!text) continue;
    const el = t.parentElement;
    if (!el || skipped(el) || !shown(el)) continue;
    range.selectNodeContents(t);
    const r = range.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (el.closest('.sr-only, .visually-hidden') || /(^|\s)\S*-sr(\s|$)/.test(el.className)) continue;
    const seen = clipTo(el, r);
    if (!seen || !onTop(el, seen)) continue; // scrolled out of its list, or under a card that covers it
    const font = parseFloat(getComputedStyle(el).fontSize);
    // the INK of each line: a line box carries the font's ascent / descent and the leading, so two stacked lines with tight
    // leading "touch" without a single pixel of glyph on glyph. Keep the middle 0.8 em of each line.
    const lines = [...range.getClientRects()].filter((q) => q.width >= 1 && q.height >= 1).map((q) => {
      const c = (q.top + q.bottom) / 2;
      const half = Math.min(q.height, font * 0.8) / 2;
      return clipTo(el, { left: q.left, right: q.right, top: c - half, bottom: c + half });
    }).filter(Boolean);
    items.push({ el, r: seen, raw: r, lines, label: name(el, text), font });
  }
  for (const el of root.querySelectorAll(`input, button, textarea, ${boxSel}`)) {
    if (skipped(el) || !shown(el)) continue;
    const raw = el.getBoundingClientRect();
    if (raw.width < 1 || raw.height < 1) continue;
    const r = clipTo(el, raw);
    if (!r || !onTop(el, r)) continue;
    items.push({ el, r, raw, label: name(el, el.value || el.getAttribute('aria-label') || ''), box: true });
  }
  const out = [];
  const add = (s) => { if (!out.includes(s)) out.push(s); };
  items.forEach((a, i) => {
    const p = a.r;
    const o = a.raw || p;
    // off screen is judged on the part its scroll box shows: the rest of a scrolling list is reached by scrolling it
    if (p.left < -1 || p.top < -1 || p.right > innerWidth + 1 || p.bottom > innerHeight + 1) add(`${a.label} is off screen`);
    if (!a.box && a.font < minFont - 0.05) add(`${a.label} is ${a.font}px`);
    if (!a.box) {
      for (let e = a.el; e && e !== root.parentElement; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) break; // a list: scrolling is how it shows the rest
        const q = e.getBoundingClientRect();
        if (q.width <= 2 || q.height <= 2) break; // screen-reader-only text
        if (o.right > q.right + 2 || o.left < q.left - 2 || o.bottom > q.bottom + 2 || o.top < q.top - 2) add(`${a.label} is cut by ${name(e)}`);
        break;
      }
    }
    for (const b of items.slice(i + 1)) {
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      // one word set a letter per span (the WB prompt glyphs, a wobble title): its letters kern into each other by design
      const glyph = (x) => !x.box && (x.el.textContent || '').trim().length <= 1;
      const near = (x, y) => [x.parentElement, x.parentElement?.parentElement].some((p) => p && p.contains(y));
      if (glyph(a) && glyph(b) && near(a.el, b.el) && near(b.el, a.el)) continue;
      let worst = null;
      for (const x of a.lines || [p]) {
        for (const y of b.lines || [b.r]) {
          const w = Math.min(x.right, y.right) - Math.max(x.left, y.left);
          const h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
          if (w > 2 && h > 2 && (!worst || w * h > worst[0] * worst[1])) worst = [w, h];
        }
      }
      if (worst) add(`${a.label} is on ${b.label} (${Math.round(worst[0])}x${Math.round(worst[1])})`);
    }
  });
  const d = document.scrollingElement;
  if (d.scrollWidth > innerWidth + 1) add(`the page scrolls sideways (${d.scrollWidth})`);
  return out;
}
