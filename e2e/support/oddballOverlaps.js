// Runs in the page: which of ODDBALL's boxes sit on each other, leave the screen, or cut their own text. [] = all clear.
export function oddballOverlaps() {
  const root = document.querySelector('.ob-root');
  const boxes = ['.ob-bar', '.ob-msg', '.ob-prompt', '.ob-live', '.ob-card', '.ob-back', '.ob-run', '.ob-audio', '.ob-vs']
    .map((s) => [s, root.querySelector(s)])
    .filter(([s, e]) => e && e.offsetParent && Number(getComputedStyle(e).opacity) > 0.05 && (s !== '.ob-msg' || e.textContent))
    .map(([s, e]) => [s, e.getBoundingClientRect(), e]);
  const toast = document.querySelector('.cxt-card'); // the site's contract toast: it slides, so being half off screen is fine
  if (toast) boxes.push(['.cxt-card', toast.getBoundingClientRect(), toast]);
  const out = [];
  boxes.forEach(([a, p, el], i) => {
    if (a !== '.cxt-card' && (p.left < -1 || p.top < -1 || p.right > innerWidth + 1 || p.bottom > innerHeight + 1)) out.push(`${a} is off screen`);
    if ((a === '.ob-msg' || a === '.ob-bar') && el.scrollWidth > el.clientWidth + 1) out.push(`${a} is cut`);
    for (const [b, q] of boxes.slice(i + 1)) {
      const w = Math.min(p.right, q.right) - Math.max(p.left, q.left);
      const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (w > 1 && h > 1) out.push(`${a} is under ${b} (${Math.round(w)}x${Math.round(h)})`);
    }
  });
  return out;
}
