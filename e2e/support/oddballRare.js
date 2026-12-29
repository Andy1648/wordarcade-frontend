// e2e/support/oddballRare.js — a LONGSHOT answer that is really rare, judged by the game's own judge.
// The list's last answer (L.d[L.n - 1]) is NOT always one: "Shoes" closes UNDER YOUR BED but folds into "Shoe" (#3, a
// COMMON that costs an ENDLESS life), and "TV" closes THINGS THAT BEEP but is 2 letters, which a fresh save's game-word
// XP rounds to 0 (no end-card XP line). Walk back from the deepest answer to the first that scores the top tier band
// (points >= 85) and has 3+ letters.
import { judge } from '../../src/oddball/judge.js';
import { priorPoints } from '../../src/oddball/engine.js';

export function rareAnswer(L) {
  for (let i = L.n - 1; i >= 0; i -= 1) {
    const a = L.d[i];
    const r = judge(L, a);
    if (r.ok && r.idx === i && priorPoints(r.pct) >= 85 && a.replace(/[^a-z]/gi, '').length >= 3) return a;
  }
  throw new Error(`no rare 3+ letter answer on "${L.ask}"`);
}
