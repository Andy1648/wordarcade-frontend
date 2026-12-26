// satFirst.js — the GENTLE FIRST RUN prototype (dec26 addictiveness audit), behind ?satfirst=1 (?satfirst=0 turns it off
// for the tab). A player's first-ever SAT RUSH run opens on TRAINING cards: the first TRAINING_CARDS words cost no life (a
// miss still sends the word back as a revenant), a wrong key is only a shake (no score bleed, no spam reveal, never the
// spam miss), the stage clues come TRAINING_STAGE_SCALE× slower, and the poster's message line says one thing to do. The
// spell-along endgame is untouched (the last two letters stay the player's). The engine stays pure: it only takes
// `free` on miss / registerWrongKeystroke; the hook decides which cards are training cards.
//
// The flag is read from the URL the tab was OPENED with (the navigation entry): App strips query params on its first
// URL sync, before this lazy chunk loads. Kept in sessionStorage so a reload keeps it.
const KEY = 'taw.satfirst';
export const SAT_FIRST = (() => {
  try {
    const nav = performance.getEntriesByType('navigation')[0];
    const q = new URLSearchParams(nav ? new URL(nav.name).search : window.location.search).get('satfirst');
    if (q === '1') sessionStorage.setItem(KEY, '1');
    else if (q === '0') sessionStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();

export const TRAINING_CARDS = 3;
export const TRAINING_STAGE_SCALE = 1.5;
// the poster's message line on a training card: ONE short line (fits 360px) — the card's promise while the clues come in, then
// the spell-along's one rule once the letters start filling in (the mechanic first-timers missed)
export function trainingHint(n, atFinal) {
  return atFinal ? 'NOW TYPE THE LAST LETTERS' : `TRAINING ${n}/${TRAINING_CARDS} · LIVES SAFE`;
}
