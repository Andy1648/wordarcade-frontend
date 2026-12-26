// satJuice.js — THE SAT JUICE PROTOTYPE (dec25, Andy: "sat rush could use a bit more gamify/animation (like other ones)").
// Flag-gated: `?satjuice=1` turns it on for the tab (kept in sessionStorage so the SPA's own navigation keeps it;
// `?satjuice=0` turns it off). Off = nothing loads and nothing changes. On = the FX layer (satJuiceFx.js + its CSS, a
// lazy chunk) is attached to the SAT RUSH page only (never the LANGUAGE rushes, which share the poster) and the hook's
// verdicts are forwarded to it. Every call here is a no-op until the chunk has landed, so a verdict never waits on it.
const KEY = 'taw.satjuice';

// a tab flag from the URL the tab was OPENED with (App strips query params on its first URL sync, so the navigation
// entry is read too), kept in sessionStorage so a reload / the SPA's own navigation keeps it; =0 turns it off
function tabFlag(name, key) {
  if (typeof window === 'undefined') return false;
  try {
    const nav = typeof performance !== 'undefined' && performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
    const q = new URLSearchParams(window.location.search).get(name) ?? (nav ? new URL(nav.name).searchParams.get(name) : null);
    if (q === '1') sessionStorage.setItem(key, '1');
    else if (q === '0') sessionStorage.removeItem(key);
    return sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

// SAT GAME (dec26, ?satgame=1): the two per-capture beats CHAIN / FUSE have and SAT lacked — the real WINS combo as a
// BOUNTY ×N tag (slammed in red at each tier, torn on a break) and the real +N XP — on top of the juice layer, so it
// turns that on too.
export const SAT_GAME = tabFlag('satgame', 'taw.satgame');
export const SAT_JUICE = tabFlag('satjuice', KEY) || SAT_GAME;

let fx = null;
let loading = null;

/** Attach the layer to the SAT page (SatRushGame's mount effect). Returns the detach. */
export function attachSatJuice(appEl) {
  if (!SAT_JUICE || !appEl) return () => {};
  document.documentElement.dataset.satjuice = '';
  let live = true;
  if (!loading) loading = import('./satJuiceFx.js').then((m) => (fx = m));
  loading.then(() => live && fx.attach(appEl, { game: SAT_GAME }));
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
/** SAT GAME: a capture's combo (the WINS multiplier) + XP; a miss that broke a live combo. */
export const satBounty = (o) => SAT_GAME && fx && fx.bounty(o);
export const satBountyBreak = () => SAT_GAME && fx && fx.bountyBreak();
