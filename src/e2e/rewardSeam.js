// e2e/rewardSeam.js — E2E ONLY (dec12 end-strip review). Loaded from main.jsx behind the build-time __KIT_GALLERY__
// constant, so it is compiled out of the production bundle. Lets a spec put EXTREME numbers on a real end card
// (999K XP, a 5-digit gem line) without playing a thousand words:
//   window.__TAW_REWARDS.xp(999000, 25)        → the game-XP ledger (the "+N XP" line; the bar is untouched)
//   window.__TAW_REWARDS.gems(9999, 'placement') → a real gem grant on the ledger (the "+N GEMS" line + its source chip)
import { noteGameXp } from '../progress/gameXp.js';
import { grantGems } from '../progress/gemsCore.js';

window.__TAW_REWARDS = {
  xp: (n, levels = 0) => noteGameXp(n, levels),
  gems: (n, reason = 'placement') => grantGems(n, reason),
};
