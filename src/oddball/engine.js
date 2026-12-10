// oddball/engine.js — ODDBALL (dec6, replaces MINER): "name the answer nobody else will". PURE: no React, no DOM, no
// timers, no storage. Everything here runs under `node --test`.
//
// THE GAME (v2, dec9: the cannon). A prompt ("PIZZA TOPPING"), a short clock, ONE answer. It must be on the curated
// Blitz list (judge.js); the RARER it is, the more points it is worth and the further it fires your hero (flight.js,
// points x 10 m) through a world with no end:
//   COMMON 10-29 · UNCOMMON 30-49 · RARE 50-69 · EPIC 70-84 · LEGENDARY 85-99 · ODDBALL 100
// RARITY: the answer's place in blitzCanon.json (best-known first). The DAILY adds what the crowd said once the day has
// players ("4% SAID IT", dailyBlitz's 062 tallies) as a fact beside the answer; the distance you flew never changes.
//
// TWO WAYS TO PLAY ALONE:
//   DAILY   — TODAY'S 6: the same six prompts for everyone (dailyBlitz/engine promptsForDay — the DAILY BLITZ pool, so
//             the 062 tallies and the /daily/answers pages keep lining up), 20 s each, one go per day, a spoiler-free
//             share (six tier squares + your FIRST answers' distance + link) and a streak.
//   ENDLESS — random prompts from the big deck, 3 lives: a COMMON answer, a skip or a blank costs one. The clock
//             shrinks from 20 s to 10 s. Never once-a-day.
import { formatNum } from '../format.js';
import { METRES } from './flight.js';
import { crowdPoints, crowdWeight, CROWD_MIN, promptsForDay, dayNumberFor } from '../dailyBlitz/engine.js';

export { dayNumberFor, CROWD_MIN };
export const DAILY_COUNT = 6;
export const DAILY_MS = 20000;
/** An endless prompt's clock: 20 s, a second less each prompt, never under 10. */
export const endlessMs = (prompt) => Math.max(10000, 20000 - 1000 * Math.max(0, prompt || 0));
/** Does this answer cost a life in ENDLESS? Everything under UNCOMMON does. */
export const costsLife = (points) => !(Number(points) >= 30);
export const LEAD_MS = 3000; // reading time before the clock starts (the first key starts it sooner)
export const ENDLESS_LIVES = 3;
export const MAX_POINTS = 100;

// The tiers. `min` = lowest points; `glyph` = the share square; `weight` = the payout weight banked on the Blitz
// rails (payout.js) — MINER's ×1..×8 range; `deep` = the shade that carries white text on the pixel screens.
export const TIERS = [
  { id: 'miss', name: 'MISS', min: -Infinity, glyph: '⬛', color: '#3a2a52', deep: '#4a3a66', ink: '#fff', weight: 0 },
  { id: 'common', name: 'COMMON', min: 1, glyph: '⬜', color: '#F0EAD9', deep: '#6b5a86', ink: '#1a0b2e', weight: 1 },
  { id: 'uncommon', name: 'UNCOMMON', min: 30, glyph: '🟩', color: '#2EFFE0', deep: '#0d9c8c', ink: '#06302b', weight: 2 },
  { id: 'rare', name: 'RARE', min: 50, glyph: '🟦', color: '#3DA8FF', deep: '#2467d8', ink: '#04203d', weight: 4 },
  { id: 'epic', name: 'EPIC', min: 70, glyph: '🟪', color: '#9A1AFF', deep: '#9a1aff', ink: '#fff', weight: 6 },
  { id: 'legendary', name: 'LEGENDARY', min: 85, glyph: '🟨', color: '#FFE94A', deep: '#b87400', ink: '#2a2100', weight: 8 },
  { id: 'oddball', name: 'ODDBALL', min: 100, glyph: '⭐', color: '#FF4FA3', deep: '#e0187a', ink: '#fff', weight: 8 },
];
export const TIER = Object.fromEntries(TIERS.map((t) => [t.id, t]));

/** The tier for a point value (0 = MISS). */
export function tierFor(points) {
  const p = Number(points) || 0;
  let t = TIERS[0];
  for (const x of TIERS) if (p >= x.min) t = x;
  return t;
}

// canon place (0 = best-known .. 1 = deepest) -> points, piecewise so each MINER-style band is one tier
const BANDS = [
  [0, 0.08, 10, 29],
  [0.08, 0.25, 30, 49],
  [0.25, 0.55, 50, 69],
  [0.55, 0.8, 70, 84],
  [0.8, 0.95, 85, 99],
];
/** Points from the rarity order. pct null = on the list but unranked (a mid-list deep cut, RARE 60). */
export function priorPoints(pct) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return 60;
  const p = Math.min(1, Math.max(0, pct));
  if (p >= 0.95) return 100;
  for (const [a, b, lo, hi] of BANDS) if (p < b) return Math.round(lo + ((p - a) / (b - a)) * (hi - lo));
  return 99;
}

/** "RARER THAN 83% OF ANSWERS" — the honest prior stat (no fake player %). null when unranked. */
export function rarerThan(pct) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return null;
  return Math.max(0, Math.min(99, Math.round(pct * 100)));
}

/**
 * One answer's points: the prior, blended into the crowd once the day has players. `crowd` = { count, plays } with
 * count INCLUDING this player. Only-you on a counted day (plays >= CROWD_MIN, count 1) is an ODDBALL (100).
 */
export function scoreAnswer(pct, crowd = null) {
  const prior = priorPoints(pct);
  if (!crowd || !(crowd.plays > 0)) return prior;
  if (crowd.plays >= CROWD_MIN && crowd.count <= 1) return 100;
  const w = crowdWeight(crowd.plays);
  if (w <= 0) return prior;
  return Math.min(99, Math.round(w * crowdPoints(crowd.count / crowd.plays) + (1 - w) * prior));
}

/**
 * Score a finished daily. rows[i] = { pct, key } (key null = a miss); tallies = dailyBlitz client shape
 * { plays, prompts: [{ mine }] } or null. -> { rows (+ points, tier, said), total, best } — said = the share of players
 * who gave that answer (null until the day has CROWD_MIN plays); best = index of the top answer (-1 if none).
 */
export function scoreDaily(rows, tallies = null) {
  const plays = tallies && tallies.plays > 0 ? tallies.plays : 0;
  const out = rows.map((r, i) => {
    if (!r || !r.key) return { ...r, points: 0, tier: TIER.miss, said: null };
    const t = tallies && tallies.prompts ? tallies.prompts[i] : null;
    const count = t && Number.isFinite(t.mine) ? Math.max(1, t.mine) : null;
    const crowd = plays && count ? { count, plays } : null;
    const points = scoreAnswer(r.pct, crowd);
    return { ...r, points, tier: tierFor(points), said: crowd && plays >= CROWD_MIN ? count / plays : null };
  });
  let best = -1;
  out.forEach((r, i) => {
    if (r.points > 0 && (best < 0 || r.points > out[best].points)) best = i;
  });
  return { rows: out, total: out.reduce((s, r) => s + r.points, 0), best };
}

/** The day's six list names (the DAILY BLITZ pool's rotation). */
export function dailyLists(dayNumber) {
  return promptsForDay(dayNumber);
}

/** The next endless list: a random deck name not used this run (the deck restarts once every list is used). */
export function nextEndless(deck, used, rng = Math.random) {
  let pool = deck.filter((n) => !used.has(n));
  if (!pool.length) {
    used.clear();
    pool = deck.slice();
  }
  return pool[Math.floor(rng() * pool.length)];
}

/** "4%" / "<1%" for a share 0..1. */
export function formatPct(p) {
  if (!Number.isFinite(p)) return '';
  const v = p * 100;
  if (v > 0 && v < 1) return '<1%';
  return `${Math.round(v)}%`;
}

// ---- share -------------------------------------------------------------------------------------------------

export const SHARE_PARAM = 's=share';
export function shareLink(origin = 'https://typeaword.com') {
  return `${String(origin).replace(/\/+$/, '')}/oddball?${SHARE_PARAM}`;
}

/**
 * The spoiler-free daily share: never names a prompt or an answer.
 *   TYPE A WORD · ODDBALL #340
 *   ⭐🟪⬜🟦⬛🟨 4,120 m      (FIRST answers only, so two players' lines compare; bounces stay on your own screen)
 *   🔥 3-DAY STREAK
 *   https://typeaword.com/oddball?s=share
 */
export function dailyShareText({ dayNumber, rows = [], total = 0, streak = 0, origin } = {}) {
  const squares = rows.map((r) => (r && r.tier ? r.tier : tierFor(r && r.points)).glyph).join('');
  const lines = [`TYPE A WORD · ODDBALL #${dayNumber}`, `${squares} ${formatNum(total * METRES)} m`];
  if (streak >= 2) lines.push(`🔥 ${streak}-DAY STREAK`);
  lines.push(shareLink(origin));
  return lines.join('\n');
}

/** The endless share: distance in metres, answers, the rarest tier hit. */
export function endlessShareText({ total = 0, answers = 0, bestTier = null, origin } = {}) {
  const lines = [`TYPE A WORD · ODDBALL ENDLESS`, `${formatNum(total)} m · ${answers} ANSWERS`];
  if (bestTier && bestTier.id !== 'miss') lines.push(`RAREST: ${bestTier.glyph} ${bestTier.name}`);
  lines.push(shareLink(origin));
  return lines.join('\n');
}
