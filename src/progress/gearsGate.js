// gearsGate.js — the GEARS teaser's gate, as revealFor really opens it (kept out of reveal.js, which is frozen).
import { GEARS_LV } from './reveal.js';

const n0 = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0); // as reveal.js

/**
 * THE GEARS GATE, AS IT REALLY IS (dec13 first-ten-minutes pass): `revealFor` opens GEARS when a roll is affordable OR
 * the level reaches GEARS_LV — whichever comes first. The padlocked teaser used to say only "LV6", while a newcomer's
 * bot wins (30 gems each, a 75-gem roll) open it on the third game, long before LV6. This names the path the player is
 * CLOSER to (by fraction done; a tie → gems, the one a game moves fastest) and carries both for the preview.
 * PURE: { level, peak, gems, price } → { by: 'gems' | 'level', label, says, gems, price, gemsToGo, level, gateLv, levelsToGo }.
 */
export function gearsGate({ level = 1, peak = 0, gems = 0, price = 75 } = {}) {
  const lv = Math.max(n0(level), n0(peak), 1);
  const have = n0(gems);
  const cost = Math.max(1, n0(price));
  const gemFrac = Math.min(1, have / cost);
  const lvFrac = Math.min(1, (lv - 1) / Math.max(1, GEARS_LV - 1));
  const by = lvFrac > gemFrac ? 'level' : 'gems';
  return {
    by,
    label: by === 'gems' ? `${cost} GEMS` : `LV${GEARS_LV}`,
    says: by === 'gems' ? `${cost} gems` : `level ${GEARS_LV}`,
    gems: have,
    price: cost,
    gemsToGo: Math.max(0, cost - have),
    level: lv,
    gateLv: GEARS_LV,
    levelsToGo: Math.max(0, GEARS_LV - lv),
  };
}
