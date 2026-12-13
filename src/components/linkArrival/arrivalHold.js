// arrivalHold.js — PAYMENT RECEIVED holds the gem fly (dec12). Back from Stripe the menu credits the gems and flies them
// into the pill (payReturn.js) — under the arrival screen, where nobody would see it. While the PAYMENT RECEIVED screen
// is up, the fly waits here; its COLLECT lets it go (like PATCH NOTES' COLLECT), and the screen shows the amount once
// it is known. Module state, no React: Homepage and LinkArrival never import each other.
let open = false;
let held = [];
let credited = 0;
const subs = new Set();
const tell = () => { for (const f of subs) { try { f(credited); } catch { /* a listener's own problem */ } } };

export function holdOpen() { open = true; }
export function holdRelease() {
  open = false;
  const run = held;
  held = [];
  for (const fn of run) { try { fn(); } catch { /* cosmetic */ } }
}
/** Run `fn` now, or when the PAYMENT RECEIVED screen closes. `amount` (gems) is shown on that screen meanwhile. */
export function whenArrivalClosed(fn, amount = 0) {
  if (amount > 0) { credited += amount; tell(); }
  if (open) held.push(fn); else fn();
}
export function onCredited(fn) { subs.add(fn); fn(credited); return () => subs.delete(fn); }
export function __resetHold() { open = false; held = []; credited = 0; subs.clear(); }
