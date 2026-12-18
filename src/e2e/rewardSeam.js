// e2e/rewardSeam.js — E2E ONLY (dec12 end-strip review). Loaded from main.jsx behind the build-time __KIT_GALLERY__
// constant, so it is compiled out of the production bundle. Lets a spec put EXTREME numbers on a real end card
// (999K XP, a 5-digit gem line) without playing a thousand words:
//   window.__TAW_REWARDS.xp(999000, 25)        → the game-XP ledger (the "+N XP" line; the bar is untouched)
//   window.__TAW_REWARDS.gems(9999, 'placement') → a real gem grant on the ledger (the "+N GEMS" line + its source chip)
//   window.__TAW_REWARDS.drops(false)           → no random per-word gem DROP (true restores the live roll)
// NO DROPS FROM BOOT (dec18): a spec that sets window.__TAW_NO_DROPS before load (e2e/support/firstRunServer.js
// pinGemDrops) gets a run with no drops at all — the 1-in-15, 3–12 gem drop is the only random gem source in a bot game,
// and three of them in six words (5 + 12 + 12) carried two bot wins (49) past the 75-gem roll: GEARS opened 1 run in ~20.
import { noteGameXp } from '../progress/gameXp.js';
import { grantGems, setGemRng } from '../progress/gemsCore.js';

const NEVER = () => 0.999; // ≥ every drop chance: the roll misses, every word

window.__TAW_REWARDS = {
  xp: (n, levels = 0) => noteGameXp(n, levels),
  gems: (n, reason = 'placement') => grantGems(n, reason),
  drops: (on = true) => setGemRng(on ? null : NEVER),
};
if (window.__TAW_NO_DROPS) setGemRng(NEVER);
