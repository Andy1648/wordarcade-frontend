// a11y/focusManagerLoad.js — the eager trigger for the LAZY focus manager (focusManager.js; dec13, payload budget). Only this
// rides first paint: the manager loads on the first Tab / Enter / Space keydown or pointerdown (that event is handed over, so
// the control it pressed still counts as a popup's opener). Not at idle: nothing it does matters before the player's first
// Tab / Enter / Space / press, and a no-gesture visit (the payload budget, e2e/payload-budget.spec.js) never fetches it.
let started = false;
const KEYS = new Set(['Tab', 'Enter', ' ']);

function start(seed) {
  if (started) return;
  started = true;
  document.removeEventListener('keydown', onKey, true);
  document.removeEventListener('pointerdown', start, true);
  import('./focusManager.js').then((m) => m.installFocusManager(seed), () => { /* no manager: the browser's own focus */ });
}
function onKey(e) { if (KEYS.has(e.key)) start(e); }

export function loadFocusManager() {
  if (typeof document === 'undefined') return;
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', start, true);
}
