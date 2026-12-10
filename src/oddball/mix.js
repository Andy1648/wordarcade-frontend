// oddball/mix.js — WHICH prompts a game of six deals ("you need to find balance between known and kind of niche", Andy
// dec10). PURE, and the backend's oddballMix.js is a verbatim port (the rooms deal by the same rule).
//
//   slots: known, known, kind, known, kind, any      (scripts/oddball-mix.json -> deck.js)
//   any = known 60 / kind 30 / fan 10, but never two kind-of-niche prompts in a row, and one fan prompt a game at most.
//   Slot 5 is always kind, so a "kind" roll on slot 6 falls back to known: in practice known 90 / fan 10.
import DECK from './deck.js';
import { dailyRng } from '../daily/dailySeed.js';

export const PER_GAME = DECK.slots.length;
export const LEVELS = ['known', 'kind', 'fan'];
const KIND = new Set(DECK.kind);
const FAN = new Set(DECK.fan);
/** 'known' | 'kind' (of niche) | 'fan' (you play it or you don't). */
export const levelOf = (name) => (FAN.has(name) ? 'fan' : KIND.has(name) ? 'kind' : 'known');
export const POOLS = Object.fromEntries(LEVELS.map((l) => [l, Object.keys(DECK.asks).filter((n) => levelOf(n) === l)]));

/** The level of prompt `i` (0-based; a longer run repeats the six). `before` = the levels already dealt this game. */
export function nextLevel(i, before, rng = Math.random) {
  const at = i % PER_GAME;
  let level = DECK.slots[at];
  if (level === 'any') {
    let r = rng() * LEVELS.reduce((s, l) => s + DECK.any[l], 0);
    level = LEVELS.find((l) => (r -= DECK.any[l]) < 0) || 'known';
    if (level === 'fan' && before.slice(i - at).includes('fan')) level = 'known';
  }
  return level === 'kind' && before[i - 1] === 'kind' ? 'known' : level;
}

/**
 * Deal one prompt at random. `used` (a Set of names) is what to avoid: every prompt seen lately; a level that runs out
 * starts again by itself, never with a prompt in `dealt` (this game's own). Adds the pick to both.
 */
export function dealNext(used, dealt, rng = Math.random) {
  const pool = POOLS[nextLevel(dealt.length, dealt.map(levelOf), rng)];
  let left = pool.filter((n) => !used.has(n) && !dealt.includes(n));
  if (!left.length) {
    for (const n of pool) used.delete(n);
    left = pool.filter((n) => !dealt.includes(n));
    if (!left.length) left = pool;
  }
  const name = left[Math.floor(rng() * left.length)];
  used.add(name);
  dealt.push(name);
  return name;
}

// ---- the daily: the same six for everyone ----
function shuffled(level, cycle) {
  const out = POOLS[level].slice().sort();
  const rnd = dailyRng(`cycle-${cycle}`, `oddball-${level}`);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
// the most a day can take from each level
const TAKE = Object.fromEntries(LEVELS.map((l) => [l, DECK.slots.filter((s) => s === l || (s === 'any' && l !== 'kind')).length]));
/**
 * Day `n`'s six. Each level walks a seeded shuffle of its pool, so nothing repeats until the pool has been round once.
 * CHANGING THE POOLS CHANGES EVERY DAY, past ones too (the answers pages): ship a pool change with a new MIX_FROM-style cut.
 */
export function mixForDay(n) {
  const day = Math.max(0, Math.floor(n) - 1);
  const rng = dailyRng(`day-${n}`, 'oddball-mix');
  const levels = [];
  for (let i = 0; i < PER_GAME; i++) levels.push(nextLevel(i, levels, rng));
  const taken = { known: 0, kind: 0, fan: 0 };
  return levels.map((l) => {
    const days = Math.max(1, Math.floor(POOLS[l].length / TAKE[l]));
    return shuffled(l, Math.floor(day / days))[(day % days) * TAKE[l] + taken[l]++];
  });
}
