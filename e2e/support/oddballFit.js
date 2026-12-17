// e2e/support/oddballFit.js — runs in the page: ODDBALL's fit audit (dec14 pass). Text under 13px (drawn size), a button
// or field off screen / under 44px / cutting its label, and a page that scrolls. [] = clean.
export function oddballFit() {
  const out = [];
  const root = document.querySelector('.ob-root');
  if (!root) return out; // the room browser, not ODDBALL's own screen
  const seen = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  // text under 13px (the drawn size: computed size x the element's own scale)
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const small = new Set();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = n.textContent.trim();
    const el = n.parentElement;
    if (!t || !el || !seen(el) || el.closest('[aria-hidden="true"]')) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    const r = el.getBoundingClientRect();
    const k = el.offsetWidth ? r.width / el.offsetWidth : 1;
    if (fs * k < 12.95) small.add(`"${t.slice(0, 24)}" ${Math.round(fs * k * 10) / 10}px`);
  }
  out.push(...[...small].map((s) => `small text ${s}`));
  for (const e of root.querySelectorAll('button, input')) {
    if (!seen(e) || e.closest('.ob-scroll')) continue;
    const r = e.getBoundingClientRect();
    const name = (e.getAttribute('aria-label') || e.textContent || e.placeholder || e.tagName).trim().slice(0, 20);
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${name}: off screen`);
    if (r.height < 43.5) out.push(`${name}: ${Math.round(r.height)}px tall`);
    if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) out.push(`${name}: label cut`);
  }
  const d = document.scrollingElement;
  if (d.scrollWidth > innerWidth + 1 || d.scrollHeight > innerHeight + 1) out.push(`the page scrolls (${d.scrollWidth}x${d.scrollHeight})`);
  return out;
}
