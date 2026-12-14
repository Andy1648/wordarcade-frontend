// e2e/support/fitScan.js — page scans shared by the fit specs: tiny text + cut controls (from small-laptop.spec.js),
// and a BUTTON INVENTORY (the look of every visible button, grouped) to find odd ones out after a unification.
/** text under MIN_PX + controls cut by the window or by a clipping ancestor */
export async function smallAndClipped(page, root, MIN_PX = 13) {
  return page.evaluate(({ root, MIN }) => {
    const R = document.querySelector(root);
    if (!R) return { tiny: ['no root'], clipped: [] };
    const shown = (el) => {
      for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
        const c = getComputedStyle(a);
        if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05 || a.getAttribute('aria-hidden') === 'true') return false;
      }
      return true;
    };
    const label = (e) => `${e.tagName.toLowerCase()}.${String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).trim().split(/\s+/).slice(0, 2).join('.')}`;
    const tiny = [];
    const walk = document.createTreeWalker(R, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const p = n.parentElement;
      const t = n.textContent.trim();
      if (!t || !p) continue;
      const r = p.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) continue;
      if (p.closest('.rp-sr, .sr-only, .visually-hidden')) continue;
      if (!shown(p)) continue;
      const fs = parseFloat(getComputedStyle(p).fontSize);
      // the rendered size: a scaled ancestor (FitText, a fit-to-window stage) shrinks the glyphs below the computed size
      let scale = 1;
      for (let a = p; a && a !== document.documentElement; a = a.parentElement) {
        const c = getComputedStyle(a);
        if (c.transform && c.transform !== 'none') { const m = new DOMMatrixReadOnly(c.transform); scale *= Math.hypot(m.a, m.b); }
        if (c.scale && c.scale !== 'none') scale *= parseFloat(c.scale) || 1;
      }
      const px = fs * Math.min(1, scale);
      if (px < MIN - 0.25) tiny.push(`${label(p)} "${t.slice(0, 18)}" ${px.toFixed(1)}px`);
    }
    const clipped = [];
    for (const el of R.querySelectorAll('button, a[href], [role="button"], [role="tab"], input, select')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || !shown(el)) continue;
      let inScroller = false, pastX = false, pastY = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const c = getComputedStyle(a);
        // a scroller that actually scrolls on an axis makes the control reachable on it: ancestors outside it no
        // longer cut that axis (they clip the scroller's box, not the control)
        const scrollY = /(auto|scroll)/.test(c.overflowY) && a.scrollHeight > a.clientHeight + 1;
        const scrollX = /(auto|scroll)/.test(c.overflowX) && a.scrollWidth > a.clientWidth + 1;
        const clipsX = c.overflowX !== 'visible' && !pastX, clipsY = c.overflowY !== 'visible' && !pastY;
        if (scrollY || scrollX) inScroller = true;
        if (clipsX || clipsY) {
          const A = a.getBoundingClientRect();
          const cutX = clipsX && !scrollX && (r.left < A.left - 1 || r.right > A.right + 1);
          const cutY = clipsY && !scrollY && (r.top < A.top - 1 || r.bottom > A.bottom + 1);
          if (cutX || cutY) { clipped.push(`${label(el)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 18)}" cut by ${label(a)} (${Math.round(r.left - A.left)},${Math.round(r.top - A.top)},${Math.round(A.right - r.right)},${Math.round(A.bottom - r.bottom)})`); break; }
        }
        if (scrollX) pastX = true;
        if (scrollY) pastY = true;
        // a position:fixed box escapes its ancestors' overflow (none of the app's fixed layers sit under a transform)
        if (c.position === 'fixed') break;
      }
      if (!inScroller && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) {
        clipped.push(`${label(el)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 18)}" off the window (${Math.round(r.left)},${Math.round(r.top)}→${Math.round(r.right)},${Math.round(r.bottom)})`);
      }
    }
    return { tiny: [...new Set(tiny)], clipped: [...new Set(clipped)] };
  }, { root, MIN: MIN_PX });
}

/** every visible button in root: its look (font, size, radius, border, shadow, fill) — grouped by that look */
export async function buttonInventory(page, root) {
  return page.evaluate((root) => {
    const R = document.querySelector(root);
    if (!R) return [];
    const out = {};
    for (const b of R.querySelectorAll('button, [role="button"]')) {
      const r = b.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      const c = getComputedStyle(b);
      if (c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05) continue;
      const key = [c.fontFamily.split(',')[0].replace(/"/g, ''), c.borderTopWidth, c.borderTopLeftRadius, c.boxShadow.replace(/rgb\(0, 0, 0\)/g, '#000').slice(0, 30)].join(' | ');
      const name = `${String(b.className).split(/\s+/)[0]} "${(b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 14)}" h${Math.round(r.height)}`;
      (out[key] = out[key] || []).push(name);
    }
    return Object.entries(out).map(([look, els]) => ({ look, n: els.length, els: els.slice(0, 6) }));
  }, root);
}
