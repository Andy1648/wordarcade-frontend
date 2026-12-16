// SW REGISTRATION, DEFERRED (dec16, first-30s films). The worker's install precaches ~250 KB of mascot art
// (*.avif/*.webp) plus the shell; registered at window load (vite-plugin-pwa's registerSW.js) that download raced the
// Word Bomb chunks on a brand-new visitor's Fast 3G link. Now a FIRST visit registers only once the app has settled:
// no boot / splash / intro / knife-split on screen, not in a game, tab visible, for CALM_MS in a row, then an idle slot.
// A returning visitor (a worker already controls the page) registers at load exactly as before (update checks).
const BUSY = '.loading-wrap, .splash-screen, .intro-overlay, .knife-split';
const CALM_MS = 3000;
const POLL_MS = 1000;

export function appBusy(doc) {
  if (!doc) return false;
  if (doc.hidden) return true;
  if (doc.documentElement && doc.documentElement.getAttribute('data-view') === 'game') return true;
  return !!doc.querySelector(BUSY);
}

export function registerSwWhenSettled({ nav = globalThis.navigator, doc = globalThis.document, win = globalThis.window } = {}) {
  const sw = nav && nav.serviceWorker;
  if (!sw || !win) return 'none';
  const go = () => { try { sw.register('/sw.js', { scope: '/' }).catch(() => {}); } catch { /* blocked */ } };
  if (sw.controller) {
    if (doc && doc.readyState === 'complete') go(); else win.addEventListener('load', go, { once: true });
    return 'returning';
  }
  let calm = 0;
  const tick = () => {
    calm = appBusy(doc) ? 0 : calm + POLL_MS;
    if (calm < CALM_MS) { win.setTimeout(tick, POLL_MS); return; }
    if (typeof win.requestIdleCallback === 'function') win.requestIdleCallback(go, { timeout: 5000 }); else go();
  };
  win.setTimeout(tick, POLL_MS);
  return 'deferred';
}
