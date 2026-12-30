// dockPack.js — WHEN the menu's boost dock packs its tiles two-up (dec29). The ONE place this rule lives: BoostDock sets
// data-pack from it and BoostDock.css styles [data-pack] with no thresholds of its own, so the two cannot drift apart.
// The dock shares the paged menu's cards-row cell with OPEN ROOMS (bottom-aligned under the panel); MenuRooms sizes its
// rows to whatever height the dock really takes, so packing earlier simply leaves more joinable rooms in view.
//   <= 690px tall: from 3 tiles  — 3 full tiles (186px) left no room row at 1280x610 / 1366x625
//   691-879px:     from 4 tiles  — 4 full tiles (250px) left none at 1200x700 / 1280x720
//   >= 880px:      from 6 tiles  — 6 full tiles (378px) left none at 1366x880, 7 none at 1920x1080
// Media queries only: nothing here reads layout.
export const PACK_BANDS = [
  { query: '(min-width: 1200px) and (max-height: 690px)', from: 3 },
  { query: '(min-width: 1200px) and (min-height: 691px) and (max-height: 879px)', from: 4 },
  { query: '(min-width: 1200px) and (min-height: 880px)', from: 6 },
];

const browserMatches = (q) => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(q).matches;

// the tile count from which this window packs (Infinity = never: under 1200px the dock is not in the menu grid)
export function packFrom(matches = browserMatches) {
  for (const b of PACK_BANDS) if (matches(b.query)) return b.from;
  return Infinity;
}

export const dockPacked = (n, matches = browserMatches) => n >= packFrom(matches);
