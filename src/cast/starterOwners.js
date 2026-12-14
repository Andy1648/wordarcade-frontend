// starterOwners.js — WHO ALREADY HAD RIOT / HYPE / BRAWL (dec10, Andy: "we should have a default avatar - like the black
// standard one. i dont like how everyones got avatars and its unearned"). Those three used to be free; now BOMB is the
// free one and they cost gems. Nobody loses a hero: a save that existed before the change gets all three written into its
// owned list, once. A brand-new save gets only the stamp.
// Runs FIRST in main.jsx (before any other code writes a save key, so "has a save" can't be fooled by this very visit)
// and again, harmlessly, from cast.js ownedHeroes(). A restored older save drops the stamp (saveBackup
// REMOVE_IF_ABSENT), so its owner is grandfathered on the reload. No imports: it sits in the first paint.
export const STARTERS = ['riot', 'hype', 'brawl'];
export const STARTER_STAMP = 'taw.s2.heroes.gf4';
const OWNED = 'taw.s2.heroes'; // cast.js HEROES_KEY
const MAIN = 'taw.main';
// what a played save holds (gemsMigrate stamps taw.gems on the first visit). Settings and the board name don't count:
// PROGRESS RESET keeps those, and a reset save starts over like a new one
const OLD_KEYS = [MAIN, 'taw.gems', 'taw.xp', 'taw.s2.xp', OWNED, 'taw.s2.heroes.gf', 'taw.s2.heroes.gf2', 'taw.s2.heroes.gf3', 'taw.s2.heroes.seen'];

export function keepStarters() {
  try {
    if (localStorage.getItem(STARTER_STAMP)) return;
    if (OLD_KEYS.some((k) => localStorage.getItem(k) != null)) {
      let v = [];
      try { v = JSON.parse(localStorage.getItem(OWNED) || '[]'); } catch { /* corrupt: start over */ }
      if (!Array.isArray(v)) v = [];
      localStorage.setItem(OWNED, JSON.stringify([...new Set([...v, ...STARTERS])]));
    }
    localStorage.setItem(STARTER_STAMP, '1');
  } catch { /* blocked storage */ }
}
