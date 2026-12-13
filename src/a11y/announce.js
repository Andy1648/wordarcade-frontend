// a11y/announce.js — ONE pooled screen-reader live region for play (dec12). A polite `role="status"` node, created once on the
// first announcement and reused for every line after; never one node per event. Lines that arrive in the same tick are
// joined into one update (a turn change + a lost life read as one sentence), and a repeat of the same text still reads
// (the node is cleared, then refilled on the next frame). Writes happen only on GAME EVENTS — never per keystroke — and
// nothing here reads layout.
let node = null;
let queue = [];
let timer = 0;
let lastText = '';

function ensure() {
  if (node && node.isConnected) return node;
  node = document.createElement('div');
  node.setAttribute('role', 'status');
  node.setAttribute('aria-live', 'polite');
  node.setAttribute('aria-atomic', 'true');
  node.setAttribute('data-announcer', '');
  // visually hidden, still read (the standard clip pattern — no layout effect on the page)
  node.style.cssText = 'position:fixed;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;';
  document.body.appendChild(node);
  return node;
}

function flush() {
  timer = 0;
  const text = queue.join(' ');
  queue = [];
  if (!text) return;
  const n = ensure();
  if (text === lastText) {
    // the same line twice (two rejects in a row): clear, then refill next frame so it is read again
    n.textContent = '';
    requestAnimationFrame(() => { n.textContent = text; });
  } else {
    n.textContent = text;
  }
  lastText = text;
}

/** Queue one line for the screen reader. Lines from one tick are read as one update. */
export function announce(text) {
  if (typeof document === 'undefined' || !text) return;
  const t = String(text).trim();
  if (!t) return;
  if (!queue.includes(t)) queue.push(t);
  if (!timer) timer = setTimeout(flush, 60);
}

/** Tests: the node's current text, or '' when nothing was announced yet. */
export function announcedText() {
  return node ? node.textContent : '';
}
