// src/satRush/wholeLineCap.js — a capped, scrolling list that never shows HALF a line at its bottom edge (dec15).
// The case file is a list that scrolls inside its own panel; its CSS max-height ends wherever the column does, which could
// slice a definition line in half ("handing out jobs to relatives rather" with the bottom of the letters gone). capToWholeLines
// pulls that cap UP to the last whole text line (or row rule) that fits, so the panel ends on a clean line and the rest
// scrolls. Measured on mount / resize / content change only — never per frame. Returns nothing; no-op when nothing overflows.
export function capToWholeLines(box) {
  if (!box || typeof box.getBoundingClientRect !== 'function') return;
  box.style.maxHeight = '';
  if (box.scrollHeight <= box.clientHeight + 1) return;
  const cs = getComputedStyle(box);
  const top = box.getBoundingClientRect().top + (parseFloat(cs.borderTopWidth) || 0) - box.scrollTop;
  const limit = top + box.scrollTop + box.clientHeight; // the scroll clip is the PADDING box's edge: content scrolls under the padding
  let best = -Infinity;
  const consider = (b) => { if (b <= limit + 0.5 && b > best) best = b; };
  const range = document.createRange();
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const t = walk.currentNode;
    if (!t.nodeValue.trim()) continue;
    range.selectNodeContents(t);
    for (const r of range.getClientRects()) if (r.height > 0) consider(r.bottom);
  }
  for (const li of box.querySelectorAll('li')) consider(li.getBoundingClientRect().bottom);
  const cut = limit - best;
  if (!(best > top) || cut < 1) return; // the edge already falls between lines
  box.style.maxHeight = `${Math.max(0, parseFloat(cs.height) - cut)}px`;
}
