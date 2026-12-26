// contracts/live.js — DAILY CONTRACTS, the live half (lazy: bus.js loads it on the first game event; the menu's
// DAILY tile loads it on mount). Storage, the local-midnight reset, the gem grants and the toasts — the rules are
// pool.js's.
//
// Store: taw.contracts = pool.freshDay's shape, for TODAY only (a new local day replaces it; nothing carries over).
// Grants go through gemsCore.grantGems with reason 'contract' (detail = the task id, or 'sweep') — so the round's
// end card can say "CONTRACT DONE +N" from the gem ledger it already reads, and the gem pill hears it.
//
// THE STREAK is streak.js's, untouched: one accepted word a day keeps it (Duolingo: "one lesson keeps the streak" —
// the bar stays tiny). The contracts only SHOW it: the first task finished each day plays the STREAK KEPT moment.
import { freshDay, applyEvent, rerollSlot, allDone, BY_ID, TIER_GEMS, SWEEP_GEMS, MODES, modeOf } from './pool.js';
import { grantGems } from '../gemsCore.js';
import { getStreak } from '../streak.js';
import { rarityOf } from '../rarityIndex.js';
import { GAMES } from '../../gameData.js';
import { isModeLocked } from '../modeAccess.js';

import { CONTRACTS_KEY, CONTRACTS_CHANGE, dayKey } from './bus.js';

export { CONTRACTS_KEY, CONTRACTS_CHANGE, dayKey };
/** ms to the next local midnight. */
export function msToReset(now = Date.now()) {
  const m = new Date(now);
  m.setHours(24, 0, 0, 0);
  return Math.max(0, m.getTime() - now);
}

/** The contract modes the player can play right now (a locked CHAIN / FUSE is never dealt). */
export function openModes() {
  try {
    const open = GAMES.filter((g) => !isModeLocked(g, 0)).map((g) => modeOf(g.id)).filter(Boolean);
    return open.length ? open : MODES;
  } catch {
    return MODES;
  }
}

let mem = null; // the session copy when storage is blocked
function read() {
  try {
    const raw = localStorage.getItem(CONTRACTS_KEY);
    return raw ? JSON.parse(raw) : mem;
  } catch {
    return mem;
  }
}
function write(s) {
  mem = s;
  try { localStorage.setItem(CONTRACTS_KEY, JSON.stringify(s)); } catch { /* memory only */ }
  try { window.dispatchEvent(new CustomEvent(CONTRACTS_CHANGE)); } catch { /* node */ }
}
const valid = (s) => s && s.v === 1 && Array.isArray(s.picks) && Array.isArray(s.done) && s.prog && typeof s.prog === 'object';

/** Today's contracts (deals a new day on first sight after local midnight). */
export function today(now = Date.now()) {
  const day = dayKey(now);
  const s = read();
  if (valid(s) && s.day === day) return { seen: {}, ...s };
  const fresh = freshDay(day, openModes());
  write(fresh);
  return fresh;
}

/** The one daily reroll of `slot`. Returns true when it swapped. */
export function reroll(slot) {
  const next = rerollSlot(today(), slot, openModes());
  if (!next) return false;
  write(next);
  return true;
}

// ---- the toasts (lazy: the first tick loads them) -------------------------------------------------------------------
let toastMod = null;
function toast(t) {
  if (toastMod) { toastMod.pushContractToast(t); return; }
  import('../../components/contracts/ContractToast.jsx').then((m) => { toastMod = m; m.pushContractToast(t); }, () => {});
}
// A long count would toast every word; it speaks at each quarter instead (and always on a finish).
function worthSaying(t) {
  if (t.done || t.target <= 5) return true;
  const q = (n) => Math.floor((n / t.target) * 4);
  return q(t.to) > q(t.from);
}

// QUESTS (progression phase 1) ride the same events: every bus event is forwarded, in arrival order, to the lazy quests
// half (one dynamic import, then a resolved promise — .then callbacks run in registration order, so FIFO holds).
let questsMod = null;
function forwardToQuests(e) {
  if (!questsMod) questsMod = import('../questsLive.js');
  questsMod.then((m) => m.handle(e), () => { questsMod = null; });
}

// ---- the toasts hold while an end card's PROGRESS PARADE plays it in the flow (results/ResultsParade.jsx sets the flag)
const paradeUp = () => {
  try { return typeof document !== 'undefined' && !!document.documentElement.dataset.paradeUp; } catch { return false; }
};

// ---- ...and while a CATEGORY BLITZ round is live (GameScreen's CategoryBlitzScreen sets data-blitz-live): on a PC every
// spot beside the round is the play surface — the toast slid in over YOUR ANSWERS (dec12). A finished contract waits for the
// round's break ('taw:blitz-break') and plays then; a progress tick is stale by then and is dropped.
// ...and while any other run whose play surface reaches the toast's spot is live (dec25: SAT RUSH's SUSPECTS, CHAIN /
// FUSE's field — playHold.js sets data-play-live and fires PLAY_END when the run is over).
const roundLive = () => {
  try { const d = typeof document !== 'undefined' && document.documentElement.dataset; return !!d && (!!d.blitzLive || !!d.playLive); } catch { return false; }
};
let held = [];
if (typeof window !== 'undefined') {
  const release = (e) => {
    if (roundLive()) return; // another live round still holds them
    const h = held;
    held = [];
    if (paradeUp() || (e && e.detail && e.detail.parade)) return; // the game ended: the parade says it in the flow
    for (const t of h) toast(t);
  };
  window.addEventListener('taw:blitz-break', release);
  window.addEventListener('taw:play-end', release); // playHold.js PLAY_END (a literal: this file is first-paint)
}

/** Handle one bus event. */
export function handle(ev) {
  const e = { ...ev };
  if (e.type === 'word' && !e.band && e.word) {
    try { e.band = rarityOf(String(e.word).trim().toLowerCase()).band; } catch { /* unknown → no band */ }
  }
  forwardToQuests(e);
  // e2e: a layout spec that measures an end card sets this so today's random contracts can't add a CONTRACT DONE line mid-run
  // (mirrors window.__TAW_NO_ACHIEVEMENT_GRANT)
  if (typeof window !== 'undefined' && window.__TAW_NO_CONTRACTS) return;
  const cur = today();
  const { state, ticks } = applyEvent(cur, e);
  if (!ticks.length) return;
  let next = state;
  const said = [];
  for (const t of ticks) {
    const c = BY_ID[t.id];
    if (t.done) {
      const gems = grantGems(TIER_GEMS[c.tier], 'contract', { detail: t.id, mode: c.mode });
      if (!next.kept) {
        next = { ...next, kept: true };
        said.push({ kind: 'kept', streak: Math.max(1, getStreak().count), goal: c.goal, gems });
      } else {
        said.push({ kind: 'done', goal: c.goal, gems });
      }
    } else if (worthSaying(t)) {
      said.push({ kind: 'tick', goal: c.goal, to: t.to, target: t.target });
    }
  }
  if (allDone(next) && !next.sweep) {
    next = { ...next, sweep: true };
    const gems = grantGems(SWEEP_GEMS, 'contract', { detail: 'sweep' });
    said.push({ kind: 'sweep', gems });
  }
  write(next);
  if (paradeUp()) return; // the end card's parade shows the CONTRACT / STREAK KEPT row instead (in the flow, not on top)
  if (roundLive()) { held.push(...said.filter((t) => t.kind !== 'tick')); return; }
  for (const t of said) toast(t);
}
