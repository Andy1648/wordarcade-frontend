// satJuice.js — THE SAT JUICE PROTOTYPE (dec25, Andy: "sat rush could use a bit more gamify/animation (like other ones)").
// Flag-gated: `?satjuice=1` turns it on for the tab (kept in sessionStorage so the SPA's own navigation keeps it;
// `?satjuice=0` turns it off). Off = nothing loads and nothing changes. On = the FX layer (satJuiceFx.js + its CSS, a
// lazy chunk) is attached to the SAT RUSH page only (never the LANGUAGE rushes, which share the poster) and the hook's
// verdicts are forwarded to it. Every call here is a no-op until the chunk has landed, so a verdict never waits on it.
const KEY = 'taw.satjuice';

export const SAT_JUICE = (() => {
  if (typeof window === 'undefined') return false;
  try {
    const q = new URLSearchParams(window.location.search).get('satjuice');
    if (q === '1') sessionStorage.setItem(KEY, '1');
    else if (q === '0') sessionStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();

let fx = null;
let loading = null;

/** Attach the layer to the SAT page (SatRushGame's mount effect). Returns the detach. */
export function attachSatJuice(appEl) {
  if (!SAT_JUICE || !appEl) return () => {};
  document.documentElement.dataset.satjuice = '';
  let live = true;
  if (!loading) loading = import('./satJuiceFx.js').then((m) => (fx = m));
  loading.then(() => live && fx.attach(appEl));
  return () => {
    live = false;
    delete document.documentElement.dataset.satjuice;
    if (fx) fx.detach();
  };
}

/** The strip and the poster have (re)appeared: measure them once, outside every verdict path. */
export const primeSatJuice = () => fx && fx.prime();
export const satCapture = (o) => fx && fx.capture(o);
export const satMiss = (o) => fx && fx.miss(o);
