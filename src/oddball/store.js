// oddball/store.js — what ODDBALL keeps in this browser: TODAY's run (so a reload resumes it and a
// finished day shows its results instead of a replay) and the STREAK. Storage is injected (defaults to
// localStorage) and every read/write is try/caught — a blocked store just means nothing persists.
//
// ONE RUN A DAY: each prompt is saved the moment it starts. A reload mid-prompt resumes at the NEXT prompt
// and the interrupted one counts as a miss, so refreshing can't buy a second look at a prompt.
//
// The streak math is the shared, tested one (daily/streak.js recordDailyResult / displayStreak — integer
// day numbers, a replayed day never double-counts), under ODDBALL's own key. (Moved from dailyBlitz/store.js with DAILY BLITZ's screen, dec6.)
import { recordDailyResult, displayStreak, emptyDailyState } from '../daily/streak.js';
import { DAILY_COUNT as PROMPTS } from './engine.js';
import { METRES } from './flight.js';

const RUN_KEY = 'taw.oddball.run';
const STREAK_KEY = 'taw.oddball.streak';

function store(s) {
  if (s) return s;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}
function read(s, key) {
  try {
    const raw = store(s) && store(s).getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function write(s, key, value) {
  try {
    if (store(s)) store(s).setItem(key, JSON.stringify(value));
  } catch {
    /* quota / private mode — this tab still works */
  }
}

/** A fresh run for `day`. rows[i] = { key, pct, display, typed, idx, got (metres, bounces in), b (bounces) } once answered, { key: null } once missed. */
export function newRun(day) {
  return { v: 1, mix: 1, day, started: 0, rows: [], done: false, sent: false, tallies: null };
}

/** Today's run (or a fresh one when the stored run is another day's / corrupt). */
export function loadRun(day, s) {
  const r = read(s, RUN_KEY);
  if (!r || r.v !== 1 || r.day !== day || !Array.isArray(r.rows)) return newRun(day);
  return r;
}

export function saveRun(run, s) {
  write(s, RUN_KEY, run);
}

/**
 * The prompt to play next on load: a prompt that was STARTED but never answered (a reload mid-prompt)
 * is recorded as a miss first. Pure — returns { run, at }, at === PROMPTS when the day is over.
 */
export function resumeAt(run) {
  const rows = run.rows.slice(0, PROMPTS);
  if (run.started > rows.length) {
    while (rows.length < Math.min(run.started, PROMPTS)) rows.push({ key: null, display: null, pct: null, typed: '' });
  }
  const next = { ...run, rows }; // done stays finish()'s call: a day whose last prompts were all interrupted closes out on load
  return { run: next, at: rows.length };
}

export function loadStreak(s) {
  const st = read(s, STREAK_KEY);
  return st && Number.isInteger(st.streak) ? st : emptyDailyState();
}

/** Fold a finished day in (same-day replays never double-count) and persist. Returns the new state. */
export function finishDay(day, total, s) {
  const next = recordDailyResult(loadStreak(s), day, total);
  write(s, STREAK_KEY, next);
  return next;
}

/** The streak to show today (0 once a day was skipped). */
export function currentStreak(today, s) {
  return displayStreak(loadStreak(s), today);
}

const BEST_KEY = 'taw.oddball.best2'; // metres (v2)
const OLD_BEST_KEY = 'taw.oddball.best'; // v1 kept points: the same run is points x 10 metres
const DAY_BEST_KEY = 'taw.oddball.bestDay';
const asBest = (b) => (b && Number.isFinite(b.total) ? { total: b.total, answers: b.answers || 0 } : null);
/** The best ENDLESS run this browser has had ({ total (metres), answers }). */
export function loadBest(s) {
  const b = asBest(read(s, BEST_KEY));
  if (b) return b;
  const old = asBest(read(s, OLD_BEST_KEY));
  return old ? { total: old.total * METRES, answers: old.answers } : { total: 0, answers: 0 };
}
/** Keep an endless run if it beats the best. Returns { best, isNew }. */
export function recordEndless(total, answers, s) {
  const best = loadBest(s);
  if (total <= best.total) return { best, isNew: false };
  const next = { total, answers };
  write(s, BEST_KEY, next);
  return { best: next, isNew: true };
}
/** The furthest a DAILY has flown, in metres (the BEST flag in the world). */
export function loadDayBest(s) {
  const b = asBest(read(s, DAY_BEST_KEY));
  return b ? b.total : 0;
}
export function recordDayBest(total, s) {
  const best = loadDayBest(s);
  if (total <= best) return { best, isNew: false };
  write(s, DAY_BEST_KEY, { total });
  return { best: total, isNew: true };
}
