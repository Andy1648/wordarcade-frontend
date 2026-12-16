// readBudget.js — THE BOARD'S READ BUDGET (dec16). Prod Supabase (free NANO) ran out of disk IO on dec15: every read of
// public.leaderboard_s2 ranks the WHOLE board (a window over every row + the bot arithmetic), so even "my rank" costs
// ~85–100 ms of database time, and a player asked for it three times per game (the end screen's climb, the end screen's
// league line, the menu coming back) plus a stats push each time the menu mounted.
// The rules, all client-side (pure here, wired in client.js):
//   * MY RANK is remembered with the stats push it was read after. Same push + under RANK_FRESH_MS = the same answer, no
//     read (other players moving is all that can change it, and that waits a few minutes). A new push = a new read.
//   * A PUSH of the exact numbers the last push carried (THIS page load, under SAME_PUSH_MS, and that push was not
//     swallowed by the DB's own 5 s throttle) is not sent again: the end screen already pushed this game, so the menu
//     mount has nothing new. A page load always pushes once (it may be the first after a reset on another device).
//   * lb_caps (what the DB can do) is kept CAPS_FRESH_MS across page loads; it only changes when Andy runs a migration.
// Pure: storage and clock are passed in, so the unit test drives it.

export const RANK_FRESH_MS = 3 * 60 * 1000;
export const SAME_PUSH_MS = 5 * 60 * 1000;
export const CAPS_FRESH_MS = 30 * 60 * 1000;
export const RANK_MEMO_KEY = 'taw.lb.rankMemo';
export const CAPS_KEY = 'taw.lb.caps';

const store = (s) => s || (typeof localStorage !== 'undefined' ? localStorage : null);
export function readJson(key, storage) {
  try { const v = JSON.parse(store(storage).getItem(key) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; }
}
export function writeJson(key, value, storage) {
  try { store(storage).setItem(key, JSON.stringify(value)); } catch { /* blocked storage: no memo, every read goes out */ }
}

/** What one push carries, as one comparable string (the profile id first: a new name is a new push). */
export function statsSig(id, s, econ) {
  if (!id || !s) return '';
  return [id, s.level, s.rebirths, s.lifetimeWords, s.lifetimeLetters, s.winsPerWord, econ].join('|');
}
const fresh = (at, now, ms) => Number.isFinite(at) && now - at >= 0 && now - at < ms;

/** true when `sig` is exactly what the last landed push carried, recently enough to skip sending it again. */
export function samePush(pushed, sig, now) {
  return !!(sig && pushed && pushed.sig === sig && fresh(pushed.at, now, SAME_PUSH_MS));
}
/** The remembered rank when it was read after the same push as now and is still fresh, else null. */
export function memoRank(memo, { id, sig, now }) {
  if (!memo || !id || memo.id !== id || (memo.sig || '') !== (sig || '') || !fresh(memo.at, now, RANK_FRESH_MS)) return null;
  const r = Number(memo.rank);
  return Number.isFinite(r) && r > 0 ? r : null;
}
/** The cached lb_caps answer when still fresh, else null. */
export function memoCaps(memo, now) {
  return memo && memo.c && typeof memo.c === 'object' && fresh(memo.at, now, CAPS_FRESH_MS) ? memo.c : null;
}
