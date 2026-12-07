// recentFrags.js — CROSS-RUN MEMORY for FUSE (Andy nov4: "fuse can feel too repetitive sometimes"): the fragments your
// LAST FEW runs served, so the next run's bags skip them while anything else is left (fuse.js createFragmentBag draw(avoid)).
// Within a run the bags already never repeat; this stops a fresh run reopening on fragments you played minutes ago.
// dec6: the window was the last run only (60), and a 10-run session still re-served 15% of its fragments (17% of the openings,
// where every run lives in the small easy tier). It now ROLLS: each run's fragments join the list (moved to the newest end if
// already there) and the newest RECENT_CAP stay — about the last ten runs, a whole easy tier's cycle (claude/variety/fuse-repeat.mjs).
// LEAF: localStorage only (blocked storage = no memory, never an error).
export const RECENT_KEY = 'taw.fuse.recent';
export const RECENT_CAP = 240;

/** The recent runs' fragments (a Set; empty when there is none or storage is blocked). */
export function readRecent() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY));
    return new Set(Array.isArray(v) ? v.filter((f) => typeof f === 'string').slice(-RECENT_CAP) : []);
  } catch {
    return new Set();
  }
}

/** The rolled window: `prev` (oldest first) plus this run's `frags` (serve order), newest RECENT_CAP kept, no duplicates. */
export function rollRecent(prev, frags) {
  const now = [...frags].filter((f) => typeof f === 'string');
  const fresh = new Set(now);
  return [...[...prev].filter((f) => !fresh.has(f)), ...now].slice(-RECENT_CAP);
}

/** Remember a finished run's served fragments on top of the earlier runs'. */
export function writeRecent(frags) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(rollRecent(readRecent(), frags)));
  } catch {
    /* blocked storage: the next run simply has no memory */
  }
}
