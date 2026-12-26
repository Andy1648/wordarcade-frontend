// wins.js — the WINS currency + per-mode round counters. localStorage-backed, every access
// wrapped (a blocked/absent store degrades to 0, never throws). Wins are a SPENDABLE
// balance (taw.wins); taw.winsLifetime is a never-decremented all-time total tracked
// separately; taw.rounds.{wordBomb,blitz,satRush} counts completed rounds per mode.
//
// A round only "counts" (pays wins + bumps its mode counter) when the player got at least
// MIN_WORDS accepted — a sub-3 round is treated as not-really-played.

import {
  rebirthMult,
  getRebirths,
  round10,
  loadProgress,
  xpPerWord,
  roundWordXp,
  keyTierXp,
  getKeyTier,
  modePower,
} from './xp.js';
import { forgeMultForWord, forgeAvgMult, forgeBuys } from './forge.js';
import { addMarkWord } from './marks.js';
import { markMult, markWinsMult, markBaseWins, markLongWinsPct, LONG_WORD_LETTERS } from './markRollsCore.js'; // THE MARK STATS (wins here; XP in letterXp.js)
import { addMasteryWord, masteryXpMult, isMasteryMilestone, MASTERY_MILESTONE_WORDS } from './mastery.js';
import { getStreakMult } from './streak.js';
import { frenzyMult } from './frenzy.js';
import { boostMult } from './boost.js';
import { starPowerMult } from './stars.js';
import { setRateBoost, setRebirthKeyKeep } from './xp.js';
import { addLetters } from './letters.js';
import { rebirthKeyKeep, wordPerkMult } from './markPerks.js';
import { creditAcceptedWordLetters } from './letterXp.js';
import { dropGemsForWord } from './gemsCore.js';
import { contractEvent } from './contracts/bus.js';
// PROGRESSION v3 (SEASON2, default OFF): the season's own balance keys (mapped at the storage layer, v3/install.js), the (1 + ★) row on the
// receipt and the ACHIEVEMENTS counters. OFF = every key, number and call exactly as before.

// Prices are in words at the player's FULL rate (xp.js priceRateBoost): forge + STAR POWER + the
// worn MARK (markMult — the same number the payout reads).
setRateBoost(() => forgeAvgMult(forgeBuys()) * starPowerMult() * markMult());
// HEIRLOOM perk (ORIGIN, SECRET): a rebirth keeps 3 KEY tiers. Injected — xp.js sits under this module.
setRebirthKeyKeep(rebirthKeyKeep);

export const WINS_KEY = 'taw.wins';
export const WINS_LIFETIME_KEY = 'taw.winsLifetime';
// One-time flag: has the "WINS BUY UPGRADES IN THE SHOP" first-earn explainer been shown yet?
export const WINS_HINT_KEY = 'taw.seenWinsHint';
export const ROUNDS_KEY = 'taw.rounds';
export const ROUND_MODES = ['wordBomb', 'blitz', 'satRush'];
// The payout gate: a round pays nothing until this many words are accepted. Exported
// so the in-game HUD pill can show the gate ("3 WORDS TO EARN") before it's crossed.
// MIN_WORDS is the BASE (rebirth 0). REBIRTH-SCALED GATE (Andy oct16 "make the required number of words scale up
// with rebirths"): +1 word per MIN_WORDS_EVERY rebirths, at most +MIN_WORDS_EXTRA_CAP — 3 at R0-4, 4 at R5, 5 at
// R10 … 8 from R25. Read the live gate through minWordsFor(), never MIN_WORDS directly.
export const MIN_WORDS = 3;
export const MIN_WORDS_EVERY = 5;
export const MIN_WORDS_EXTRA_CAP = 5;
/** The words a round needs before it pays, at `rebirthCount` (default: the player's own). */
export function minWordsFor(rebirthCount) {
  const rc = Number.isFinite(rebirthCount) ? rebirthCount : getRebirths();
  return MIN_WORDS + Math.min(MIN_WORDS_EXTRA_CAP, Math.floor(Math.max(0, rc) / MIN_WORDS_EVERY));
}

function readInt(key) {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return 0;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}
function writeInt(key, n) {
  try {
    localStorage.setItem(key, String(n));
  } catch {
    /* storage blocked */
  }
}

// The TENTHS of a win a word earned beyond the whole wins it banked (0-9, in XP units — a tenth of
// a win is one XP). Carried into the next bankWordWins so fractional per-word rates are paid in
// full over a run instead of rounded away each word. See bankWordWins.
export const WINS_CARRY_KEY = 'taw.winsCarry';
export function getWinsCarry() {
  const n = readInt(WINS_CARRY_KEY);
  return n > 9 ? 9 : n;
}
function saveWinsCarry(n) {
  writeInt(WINS_CARRY_KEY, Math.max(0, Math.min(9, Math.floor(n))));
}

export function getWins() {
  return readInt(WINS_KEY);
}
// THE ONE WINS-BALANCE CHANNEL (W, Andy oct2 22:28): every write of the spendable balance — a credit,
// a claim, a code, a purchase, a refund, a migration — goes through saveWins, and saveWins tells every
// subscriber the new balance. The menu chip used to snapshot getWins() on mount and refresh only on a
// menu keystroke, so a claim from STATS (an overlay over the still-mounted menu) never reached it.
const balanceSubs = new Set();
export function saveWins(n) {
  writeInt(WINS_KEY, n);
  const v = getWins();
  for (const fn of balanceSubs) {
    try { fn(v); } catch { /* a bad subscriber must never break a write */ }
  }
}
/** Subscribe to the spendable balance: fn(newBalance) after every change. Returns an unsubscribe. */
export function subscribeBalance(fn) {
  if (typeof fn !== 'function') return () => {};
  balanceSubs.add(fn);
  return () => balanceSubs.delete(fn);
}
export function getWinsLifetime() {
  return readInt(WINS_LIFETIME_KEY);
}

// The one-time first-earn WINS explainer: read/set its "already shown" flag. Guarded like every
// other access — a blocked store simply never remembers, so the worst case is the tip re-showing.
export function hasSeenWinsHint() {
  try {
    return localStorage.getItem(WINS_HINT_KEY) === '1';
  } catch {
    return false;
  }
}
export function markWinsHintSeen() {
  try {
    localStorage.setItem(WINS_HINT_KEY, '1');
  } catch {
    /* storage blocked */
  }
}
export function saveWinsLifetime(n) {
  writeInt(WINS_LIFETIME_KEY, n);
}

export function getRounds() {
  const out = {};
  for (const m of ROUND_MODES) out[m] = 0;
  try {
    const raw = localStorage.getItem(ROUNDS_KEY);
    if (raw == null) return out;
    const o = JSON.parse(raw) || {};
    for (const m of ROUND_MODES) {
      const v = Number(o[m]);
      if (Number.isFinite(v) && v >= 0) out[m] = Math.floor(v);
    }
  } catch {
    /* fall through to zeroed out */
  }
  return out;
}
export function saveRounds(rounds) {
  try {
    localStorage.setItem(ROUNDS_KEY, JSON.stringify(rounds));
  } catch {
    /* storage blocked */
  }
}

// THE PER-MODE PAYOUT TABLE IS XP_MULTIPLIERS (xp.js) AND ONLY THAT.
// `WINS_MULT` used to live here — a SECOND per-mode table (WB 2 · Blitz 1.4 · SAT 1.6 · CHAIN 2.5
// · FUSE 2.5) that scaled wins while XP_MULTIPLIERS scaled XP, so the same word ranked the modes
// differently depending on which number you looked at. With one stack there can only be one
// table, and it is the XP one: menu 1 · WB 2 · Blitz 2 · SAT 3 · CHAIN 4 · FUSE 5.
/** Every mode that pays, in payout-key spelling. */
export const PAYOUT_MODES = ['wordBomb', 'blitz', 'satRush', 'chain', 'fuse', 'wordRace'];

// Difficulty multiplier for the modes that HAVE a difficulty (Word Bomb / Category Blitz).
// The engine's difficulty KEYS in ascending order are chill < easy < medium < hard (the
// player-facing labels are CHILL / HARD / CRAZY / HELL). We map that ladder onto the spec's
// 1.0 → 2.0 ramp, so the easiest tier pays base and the hardest (HELL) doubles. Modes with
// no difficulty (or an unknown/absent key) fall through to ×1.
export const DIFFICULTY_MULT = { chill: 1.0, easy: 1.25, medium: 1.5, hard: 2.0 };

// A representative round used ONLY to preview a mode's payout on its menu card. Ten accepted
// words at R0 / ×1 difficulty (post-rebalance: WB ~400, Blitz ~200, SAT ~100, CHAIN ~400, FUSE ~200).
export const TYPICAL_ROUND_WORDS = 10;

// ================================================================ ONE STACK, TWO READOUTS
//
// WINS ARE THE WORD'S XP DIVIDED BY TEN. That is the whole model, and it replaces a second,
// parallel multiplier stack that wins used to keep for itself.
//
// WHAT WAS WRONG. A word paid XP through one product (key tier × letters × XP_MULTIPLIERS ×
// rebirth × streak × mastery × the mark's xpMult) and wins through a DIFFERENT one
// (WORD_WINS_BASE 100 × WINS_MULT × difficulty × rebirth × momentum × level × the mark's
// winsMult). Two tables of per-mode multipliers, two bases, and four factors that appeared in
// exactly one of them. So the two numbers on screen for the same keystroke could not be reasoned
// about together, they drifted every time either table was retuned, and a shop item that said
// "+20% XP" silently did nothing to the currency the shop is priced in.
//
// NOW THERE IS ONE PRODUCT. xpPerWord() (xp.js) computes it; wins are that number ÷ 10. Because
// every XP grant is snapped to a multiple of ten, the division is exact — wins are an integer
// with nothing to round away, and the two readouts can never disagree by construction rather
// than by a test that watches them.
//
// WHAT MOVED, EXPLICITLY:
//   - WORD_WINS_BASE (100) is gone. The base is the word's LETTERS at the player's key tier
//     (keyTierXp × length ÷ 10 — see wordWinsBase), so KEY TIER now raises wins as well as XP.
//     That is the intended consequence: it was the one upgrade that bought income in a currency
//     it could not be spent on.
//   - WINS_MULT is gone as a payout input. XP_MULTIPLIERS is the only per-mode table.
//   - DIFFICULTY now applies to BOTH. It used to touch wins only, which meant playing on HELL
//     levelled you no faster than CHILL.
//   - WIN_LEVEL_STEP is gone FROM THE PER-WORD PAYOUT. A level term inside an award that also
//     buys levels is income chasing the curve — the exact compounding that produced the "stuck
//     at LV40" complaint. winLevelMult() itself is KEPT and still scales the flat one-off grants
//     (secret finds, secret achievements), which is what it is good for.
//   - MOMENTUM, the MARK and MASTERY are folded into ONE factor called `bonus`. All three are
//     still individually earnable and each still multiplies; they just stop being three rows of
//     "×1.03" in a breakdown. A mark's xpMult and winsMult are now the same lever, so both are
//     applied.
export const WORD_LEN_REF = 5; // the reference word a RATE is quoted for (cards, dialogs, LiveStack)

// ANDY (item 5): "Stuck at lvl 40", more than once.
// THE STRUCTURAL CAUSE, and it is one ratio. A level costs EARLY_CURVE_EXP more than the last
// while a word pays WIN_LEVEL_STEP more, so every level takes curve/income longer than the one
// before it, COMPOUNDING. Economy v8's answer is to take the level term out of the per-word award
// entirely (above): income per word is now flat in level and grows through KEY TIER, rebirth,
// mastery and momentum instead — levers the player buys, not ones that accrue for free and then
// race the curve. WIN_LEVEL_STEP survives here because the FLAT grants still want it: a secret
// found at LV80 should not pay what it paid at LV3.
export const WIN_LEVEL_STEP = 1.035; // per-level growth of the FLAT one-off grants
export function winLevelMult(level) {
  const lv = Number.isFinite(level) && level >= 1 ? Math.floor(level) : 1;
  return Math.pow(WIN_LEVEL_STEP, lv - 1);
}

// The payout keys ('wordBomb') and the gameData ids ('word-bomb') are both real and both used;
// XP_MULTIPLIERS and mastery are keyed by the id, DIFFICULTY and the mark's `mode` by the payout
// key. ONE map each way, rather than a per-call-site guess.
const GAME_KEY = {
  wordBomb: 'word-bomb',
  blitz: 'category-blitz',
  satRush: 'sat-rush',
  chain: 'chain',
  fuse: 'fuse',
  wordRace: 'word-race',
};
/** The gameData-style id ('word-bomb') for either spelling of a mode. */
export function gameKey(mode) {
  const k = modeKey(mode);
  return k ? GAME_KEY[k] || k : 'menu';
}

// The flat per-word BASE, before any multiplier: what this word's LETTERS are worth at the
// player's key tier, in wins. keyTierXp × length is the XP; ÷10 is the wins.
// MARKS v2: + the worn mark's +N BASE WINS/WORD (BASE 10 → 10 + N on a 5-letter word, scaled by length like the
// rest of the base), so the receipt's BASE row is the base the payout really used. `markId` as perWordFactors.
export function wordWinsBase({ keyTier, wordLength = WORD_LEN_REF, markId } = {}) {
  const kt = Number.isFinite(keyTier) ? keyTier : getKeyTier();
  const len = Number.isFinite(wordLength) && wordLength > 0 ? Math.floor(wordLength) : 1;
  const add = markBaseWins({ markId });
  return ((keyTierXp(kt) * len) / 10) * ((BASE_WINS + add) / BASE_WINS);
}
const BASE_WINS = 10;

/**
 * THE MULTIPLIER STACK, as named factors — the single definition, used by the XP award, by the
 * wins payout and by the receipt that explains them. The breakdown and the payment read the same
 * object, so the receipt cannot quote a number the player was not actually paid.
 *
 * `bonus` is momentum × the equipped mark × this mode's mastery, aggregated deliberately: three
 * separate near-1 rows taught nothing, and the player earns them in three different places
 * anyway. Each is still individually earnable and each still multiplies.
 */
export function perWordFactors({ mode, difficulty, rebirthCount, markId, masteryMult, streakMult, word } = {}) {
  const id = gameKey(mode);
  const rc = Number.isFinite(rebirthCount) ? rebirthCount : getRebirths();
  // The equipped MARK (MARKS v2): its +N% WINS stat (or a PERMANENT's MAIN) × the INDEX bonus (markWinsMult), and
  // its +N BASE WINS/WORD (`baseWins`, added to BASE 10 before every multiplier). `markId` undefined = the worn mark.
  // GEAR POOL v2: `mode` lets a one-mode WINS gear ("×1.5 WINS IN WORD BOMB") pay here, and only here.
  const mark = markWinsMult({ markId, mode: modeKey(mode) });
  const baseWins = markBaseWins({ markId });
  const mastery = Number.isFinite(masteryMult) && masteryMult > 0 ? masteryMult : masteryXpMult(id);
  const stm = Number.isFinite(streakMult) && streakMult > 0 ? streakMult : getStreakMult();
  // REBIRTH RUSH (FROZEN): WINS / word = BASE 10 × length/5 × MODE POWER × REBIRTH 5^R × MARK × BOOST (× FRENZY on
  // FUSE). Difficulty, streak, mastery, STAR POWER and the LETTER FORGE are no longer in the payout: they read ×1
  // here so every receipt row that names them shows ×1 (and is hidden as inactive). `mode` is the MODE POWER the
  // payout actually applies (WB ×1, RACE ×1.5, CHAIN ×2, SAT ×5) — the ×2-based XP_MULTIPLIERS table read ×2 for
  // WB on the receipt and on the card's BONUS tag, a factor xpPerWord never paid. (Display only: perWordXp does
  // not read f.mode; xpPerWord applies modePower itself.)
  void difficulty; void stm; void mastery;
  return {
    mode: modePower(id),
    difficulty: 1,
    rebirth: rebirthMult(rc),
    streak: 1,
    bonus: mark, // MARK (markRollsCore.markWinsMult)
    baseWins, // MARK +N BASE WINS/WORD — an ADDEND to BASE 10, not a multiplier (the receipt's base carries it)
    // FUSE FRENZY (frenzy.js): ×5 while its wall-clock timer runs, FUSE only. Its own named row so
    // the receipt and the HUD say WHY a FUSE word just paid five times its usual.
    frenzy: frenzyMult(id),
    // BOOST (boost.js, R10): a redeem code's wall-clock ×N on EVERY mode; stacks with FRENZY. Season 2 also folds the
    // SHOP's +25% WINS BOOST in here (winsBoostExtra, set by v3/install.js — ×1 otherwise).
    boost: boostMult() * winsBoostExtra(),
    // LETTER FORGE (forge.js, replaced MOMENTUM): +5% per forged level of each letter in THIS word.
    // Word-specific (×1 when no word is given — the card's reference rate is the base, and the
    // forge is one of the things that makes a real word worth MORE than it).
    forge: 1, // not in the Rebirth Rush formula (was LETTER FORGE +5% a forged letter)
  };
}

/**
 * A word's BANKING weight: its per-word multiplier (rarity × combo × lucky, already capped) × its
 * LETTER FORGE. Callers accumulate this into the running weight they hand bankWordWins, so every
 * word — including the ones the 3-word gate holds — banks at its own forge. (awardWordXp applies
 * the forge to XP itself, from `word`; pass it the UN-forged weight.)
 */
export function bankWeight(weight, word) {
  void word; // REBIRTH RUSH: the forge is out of the formula (bankWordWins pays this weight for WB + Blitz only)
  const w = Number.isFinite(weight) && weight > 0 ? weight : 1;
  return w;
}

/** One word's XP, with the whole stack resolved. The number wins are derived from. */
export function perWordXp(opts = {}) {
  const f = perWordFactors(opts);
  // LONGSHOT (GEAR EXPANSION oct21): +N% WINS on a REAL word of LONG_WORD_LETTERS+ letters — only when the caller names
  // the word's length (a card's reference rate never does, so it stays the base)
  const long = Number.isFinite(opts.wordLength) && opts.wordLength >= LONG_WORD_LETTERS ? 1 + markLongWinsPct({ markId: opts.markId }) / 100 : 1;
  return xpPerWord({
    mode: gameKey(opts.mode),
    keyTier: opts.keyTier,
    rebirthCount: opts.rebirthCount,
    wordLength: Number.isFinite(opts.wordLength) ? opts.wordLength : WORD_LEN_REF,
    weight: opts.weight,
    streakMult: f.streak,
    difficultyMult: f.difficulty,
    bonusMult: f.bonus * f.frenzy * f.boost * f.forge * long,
    baseWinsAdd: f.baseWins,
  });
}

/**
 * One word's WINS: its XP ÷ 10, EXACTLY — to the tenth. XP is whole (roundWordXp), so a word is
 * worth whole tenths of a win: 101 XP is 10.1 wins, not "10". Rounding this to an integer is what
 * made the first nine MOMENTUM marks pay nothing on a 10-win word. The balance is still an
 * integer; bankWordWins carries the tenths forward rather than dropping them.
 */
export function perWordWins(opts = {}) {
  return perWordXp(opts) / 10;
}

// Wins granted for a round (PURE given rebirthCount). <3 accepted words → 0; else
// (weighted or plain) word count × the per-word rate. Difficulty defaults to ×1 (unspecified /
// no-difficulty modes).
//
// `weightedWords` — an optional reward-weighted word count that REPLACES the raw count in the
// multiplication when positive. The <3-word GATE always uses the raw integer count, so a weight
// can't sneak a sub-3 run past the gate. Omitting it leaves the plain count × rate. NOTE: live
// gameplay no longer feeds this — COMBO (progress/combo.js) and LUCKY (progress/luck.js) fold
// their per-word multipliers into the per-word banking WEIGHT (bankWordWins) instead; this
// param is retained for the pure recordRound reference + its unit tests.
export function awardWins({ wordsAccepted, mode, difficulty, rebirthCount, weightedWords, wordLength } = {}) {
  const w = Number.isFinite(wordsAccepted) ? Math.floor(wordsAccepted) : 0;
  if (w < minWordsFor(rebirthCount)) return 0;
  const weight = Number.isFinite(weightedWords) && weightedWords > 0 ? weightedWords : w;
  // Math.round, not round10: wins are XP÷10 and no longer land on a multiple of ten, so snapping
  // the TOTAL to one would quietly disagree with the sum of the words that produced it.
  return Math.round(weight * perWordWins({ mode, difficulty, rebirthCount, wordLength }));
}

// The card's per-ROUND payout preview: a typical round's wins for this mode/difficulty
// (defaults to the easiest tier / ×1). Pure wrapper over awardWins.
export function roundWinsEstimate({ mode, difficulty } = {}) {
  return awardWins({ wordsAccepted: TYPICAL_ROUND_WORDS, mode, difficulty });
}

// TWO MAPS FOR ONE FACT, IN TWO KEY STYLES, IS HOW THEY DRIFT. The kebab-keyed per-mode table
// the menu card used was already MISSING 'category-blitz' entirely, so Blitz fell through to x1.
// There is now ONE table (XP_MULTIPLIERS) and a key normaliser.
const MODE_KEY_ALIAS = {
  'word-bomb': 'wordBomb',
  'category-blitz': 'blitz',
  'sat-rush': 'satRush',
  chain: 'chain',
  fuse: 'fuse',
  'word-race': 'wordRace',
};
/** Canonical mode key, accepting either the gameData id ('word-bomb') or the payout key. */
export function modeKey(mode) {
  if (!mode) return null;
  return MODE_KEY_ALIAS[mode] || (PAYOUT_MODES.includes(mode) ? mode : null);
}
/** @deprecated kept for callers/tests; the alias map is the only per-mode key table left. */
export const WORD_WINS_MULT = MODE_KEY_ALIAS;

// The BASE per-word rate: mode × difficulty on a reference word, with NO earned multipliers —
// no rebirth, no momentum, no mark, no mastery, no streak. Kept because the mode DIALOG and the
// sims want the stable number. (Key tier is read live: it is the base now, not a multiplier.)
export function wordWinsEstimate({ mode, difficulty, keyTier, wordLength } = {}) {
  return (
    xpPerWord({
      mode: gameKey(mode),
      keyTier,
      rebirthCount: 0,
      wordLength: Number.isFinite(wordLength) ? wordLength : WORD_LEN_REF,
      weight: 1,
      streakMult: 1,
      difficultyMult: DIFFICULTY_MULT[difficulty] ?? 1,
      bonusMult: 1,
    }) / 10
  );
}

/**
 * WHAT A WORD IS ACTUALLY WORTH IN THIS MODE, RIGHT NOW.
 *
 * ANDY: "Multipliers should SHOW." The menu card used to print the BASE rate and then append the
 * rebirth multiplier as a separate "(x3)" — leaving the player to do the multiplication, and
 * silently omitting momentum and the equipped mark from BOTH numbers. So the card said
 * "200 WINS / WORD (x3)" while a word was really paying, say, 763.
 *
 * This returns the resolved rate and the factors behind it, so the card can print the number the
 * player will actually receive and name what got it there. It is the SAME perWordFactors() the
 * payout uses — the card cannot quote a rate the game will not pay.
 *
 * BOTH CURRENCIES COME OUT OF THE ONE CALL. The card shows XP above WINS, and they are two
 * readings of a single number (`wins = xp / 10`) — so they are returned together rather than
 * computed twice at the call site, where the second one could drift.
 *
 * @returns {{ rate:number, xp:number, base:number, xpBase:number, mult:number, factors:object }}
 *   rate   — WINS for one COMMON word at x1 rarity/combo/lucky, all permanent multipliers applied
 *            (exact to a tenth: 10.1 — print it with formatRate, never formatNum)
 *   xp     — the same word's WINS product in XP units, i.e. rate × 10
 *   base   — the reference word's letters at the player's key tier, the floor everything scales from
 *   xpBase — that same base in XP
 *   mult   — rate / base, i.e. everything the player has built, as one number
 */
export function perWordRateNow({ mode, difficulty, rebirthCount, markId, keyTier, wordLength } = {}) {
  const key = modeKey(mode);
  const opts = { mode: key, difficulty, rebirthCount, markId, keyTier, wordLength };
  const factors = perWordFactors(opts);
  const xp = perWordXp(opts);
  const rate = xp / 10; // exact to the tenth — the same division bankWordWins pays out
  const base = wordWinsBase({ keyTier, wordLength, markId });
  return { rate, xp, base, xpBase: base * 10, mult: base > 0 ? rate / base : 1, factors };
}

// The player's live rebirth WINS multiplier (same ladder as XP), 1 at R0. Exposed so the menu
// card + mode-dialog copy can annotate the per-word rate with the active rebirth boost. Reads
// taw.rebirths unless a count is passed (keeps it pure/testable).
export function currentRebirthMult(rebirthCount) {
  const rc = Number.isFinite(rebirthCount) ? rebirthCount : getRebirths();
  return rebirthMult(rc);
}

// A finite "+N WINS" menu stamp is queued here when a round pays out, and consumed by the
// homepage on the next menu visit (so returning to the menu shows one stamp for the total).
let pendingStamp = 0;
export function consumePendingWinsStamp() {
  const s = pendingStamp;
  pendingStamp = 0;
  return s;
}

// ================================================================ THE WINS LEDGER
//
// ANDY, REPEATEDLY: "I be here getting like 800 but it gives like over 2k — idk where the thing
// comes from." / "Every single win he earns, no random hidden wins."
//
// HE WAS RIGHT, AND HERE IS THE MEASUREMENT. A scripted 20-word Word Bomb run with the collection
// sitting at 99 words: `taw.wins` moved 10,000 -> 30,010 (delta 20,010) while the game-over card
// said **+15,010**. Five thousand wins appeared in the balance with nothing on screen accounting
// for them — the 100-word COLLECTION MILESTONE, granted through `grantWins` from
// `collection.js:137`, whose return value every single call site discards.
//
// THE CAUSE WAS STRUCTURAL, not a missing `<div>`. There were two ways to credit wins:
//   bankWordWins()  per-word, fed `pendingStamp`, and IS shown (the +N pill / WINS EARNED)
//   grantWins()     a bare number with NO label, NO stamp, and no obligation to be rendered
// and three callers on the second path (achievements, collection milestones, the return bonus).
// Only the return bonus happened to have a card. So the defect was not "somebody forgot a toast";
// it was that the API made forgetting the default.
//
// THE FIX IS THAT THERE IS NOW ONE DOOR. Every win that enters the balance goes through
// `credit(amount, label)`, and a label is MANDATORY. Each credit becomes a ledger ENTRY that the
// UI can render and a test can sum. Nothing can be credited anonymously any more, because the
// only function that writes the balance refuses to do it without a reason.
//
// The ledger is in-memory and per-session ON PURPOSE: it is a feed of "what just happened to your
// balance", not a persisted transaction log. A reload starts a fresh feed; the balance itself is
// the persisted truth.
let ledger = [];
let ledgerSeq = 0;
const ledgerSubs = new Set();

/** The label used when a caller credits without saying why. It is deliberately loud, and
 *  `e2e/no-hidden-wins.spec.js` fails on any entry carrying it. */
export const UNATTRIBUTED = 'UNATTRIBUTED';

/**
 * THE ONE PLACE WINS ENTER THE BALANCE. Everything else in this file routes through here.
 *
 * @param {number} amount  wins to credit (<=0 is a no-op)
 * @param {string} label   what the player did to earn it, in player-facing words. REQUIRED.
 * @param {object} [meta]  { kind: 'word'|'bonus', mode, detail } — `kind` decides whether the UI
 *                         folds it into the per-word total or gives it its own named line.
 * @returns {number} the amount actually credited
 */
function credit(amount, label, meta = {}) {
  const amt = Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
  if (amt <= 0) return 0;
  saveWins(getWins() + amt);
  saveWinsLifetime(getWinsLifetime() + amt);
  pendingStamp += amt;
  const entry = {
    id: ++ledgerSeq,
    amount: amt,
    label: label || UNATTRIBUTED,
    kind: meta.kind || 'bonus',
    mode: meta.mode || null,
    at: Date.now(),
  };
  ledger.push(entry);
  for (const fn of ledgerSubs) {
    try { fn(entry); } catch { /* a bad subscriber must never break a payout */ }
  }
  return amt;
}

/** Subscribe to every credit as it happens. Returns an unsubscribe. */
export function subscribeWins(fn) {
  if (typeof fn !== 'function') return () => {};
  ledgerSubs.add(fn);
  return () => ledgerSubs.delete(fn);
}

/** Every credit this session, oldest first. */
export function winsLedger() {
  return ledger.slice();
}

/** Credits since a given ledger id (0 = everything) — what one run earned, in named lines. */
export function winsLedgerSince(id = 0) {
  return ledger.filter((e) => e.id > id);
}

/** The newest ledger id, so a caller can mark the start of a run. */
export function winsLedgerMark() {
  return ledgerSeq;
}

/** Test/teardown only. */
export function resetWinsLedger() {
  ledger = [];
  ledgerSeq = 0;
}

// Grant wins directly (no round gating) into BOTH the spendable balance and the never-
// decremented lifetime total. Returns the new balance.
//
// `label` IS REQUIRED and is what the player will read. Callers that omit it still credit — a
// missing label must never cost a player money — but the entry is stamped UNATTRIBUTED and the
// no-hidden-wins gate goes red on it, which is the loudest safe failure.
export function grantWins(n, label, meta = {}) {
  credit(n, label, { kind: 'bonus', ...meta });
  return getWins();
}

// Bank wins INCREMENTALLY as accepted words climb, so leaving mid-round never forfeits what
// was already earned (§2). Called once per accepted word with the round's running accept count
// BEFORE (prevWords) and AFTER (nowWords) this word. Pays perWordWins for every word past the
// MIN_WORDS gate: word 3 banks 3×perWord RETROACTIVELY (the round crosses the gate), words 4+
// bank 1×perWord each, words 1-2 bank nothing (still gated). Grants into balance + lifetime +
// the menu stamp, and bumps the mode's round counter ONCE (the first crossing). Returns the
// wins granted THIS call. Pure given rebirthCount (only side effect is localStorage).
//
// This REPLACES the end-of-round recordRound() payout in every mode — the two must never both
// run for the same round or wins double-pay. recordRound is kept (tested, pure) but no longer
// called from gameplay; the per-word ledger is now the single source of the payout.
// RARITY (word-value): the gate is on the COUNT of accepted words (still MIN_WORDS), but the
// PAYOUT is on a rarity WEIGHT — the running SUM of each word's rarity multiplier (see rarity.js:
// COMMON ×1 … OBSCURE ×4, + length bonus, capped ×4.5). Callers pass the cumulative weight BEFORE
// (prevWeight) and AFTER (nowWeight) this word alongside the counts. Because the paid weight is
// zero until the COUNT clears the gate, the first three words' full rarity is released
// RETROACTIVELY the instant word 3 lands (paidNow jumps from 0 to the whole cumulative weight),
// and words 4+ each release exactly their own weight — full per-word fidelity, no caller-side
// buffer. prevWeight/nowWeight DEFAULT to the counts (every word ×1) when omitted, so any caller
// that doesn't pass a weight behaves byte-identically to the pre-rarity payout.
// The modes whose per-word weight (rarity × combo × lucky) pays, as part of BOOST. Payout-key spelling.
export const WEIGHTED_MODES = new Set(['wordBomb', 'blitz']);
export function bankWordWins({ mode, difficulty, prevWords, nowWords, prevWeight, nowWeight, rebirthCount, wordLength } = {}) {
  const iCount = (x) => (Number.isFinite(x) ? Math.floor(x) : 0);
  const prevN = iCount(prevWords);
  const nowN = iCount(nowWords);
  if (nowN > prevN) contractEvent('run', { mode, n: nowN }); // DAILY CONTRACTS: the round's running count (a CHAIN's length)
  // REBIRTH RUSH: the FROZEN formula pays every word at BASE 10 × length/5 × MODE × 5^R × MARK × BOOST.
  // WORD BOMB + BLITZ (Andy oct5, feat/wb-bonus-boost): the per-word WEIGHT (rarity × combo × lucky, capped at
  // PER_WORD_MULT_CAP — xp.cappedWordMult) is a BOOST factor again, so for those two modes the banked unit is
  // the cumulative weight; every other mode stays count-based (its callers' weights are ignored). WINS ONLY:
  // XP per LETTER stays BASE 10 × KEY × 5^R × MARK × code-boost × OVERDRIVE (letterXp.js) — these are per-WORD
  // bonuses, so they never touch the bar. (Paid weight is ZERO until the COUNT clears the gate.)
  const weighted = WEIGHTED_MODES.has(modeKey(mode));
  const prevW = weighted && Number.isFinite(prevWeight) ? prevWeight : prevN;
  const nowW = weighted && Number.isFinite(nowWeight) ? nowWeight : nowN;
  const gate = minWordsFor(rebirthCount);
  const paidPrev = prevN >= gate ? prevW : 0;
  const paidNow = nowN >= gate ? nowW : 0;
  const deltaWeight = paidNow - paidPrev;
  if (deltaWeight <= 0) return 0;
  // `wordLength` is THIS word's letters — the same count the XP award used, so the two readouts
  // stay the same event. On the gate-crossing word the released weight covers words 1-3 and they
  // are all valued at this word's length, exactly as they are already all valued at this word's
  // difficulty and rebirth count.
  //
  // TENTHS ARE CARRIED, NOT ROUNDED AWAY (fix/payout-honesty). A word is worth whole tenths of a
  // win (its XP ÷ 10), the balance is whole wins. Worked in XP units: this word's XP joins the
  // carried remainder, whole wins are paid, the leftover 0-9 tenths wait for the next word. So
  // ten words at 10.1 bank exactly 101 — the card's rate × words, to the win — where rounding
  // each word would have banked 100 and made +1% momentum worth nothing.
  // LETTER FORGE is NOT applied here: it is word-specific, so it rides each word's WEIGHT
  // (bankWeight below), the way rarity does — the gate-crossing word then releases words 1-3 each
  // at their OWN forge rather than all at this word's.
  // GEAR EXPANSION perks (oct21 — TRIPLE THREAT, FORTUNE, BIG WORDS, NIGHT OWL): counted per RELEASED word (the
  // gate-crossing call releases words 1…nowN at once)
  const released = prevN < gate ? nowN : nowN - prevN;
  const perk = wordPerkMult({ released, nowWords: nowN, wordLength });
  const xpOwed = roundWordXp(deltaWeight * perWordXp({ mode, difficulty, rebirthCount, wordLength }) * perk) + getWinsCarry();
  const granted = Math.floor(xpOwed / 10);
  saveWinsCarry(xpOwed - granted * 10);
  // Through the ONE door, like every other credit — so the per-word money and the bonus money are
  // summable by the same test and renderable by the same component.
  credit(granted, 'WORDS', { kind: 'word', mode });
  // First time this round crosses the gate → count the round (mode counters only).
  if (prevN < gate && nowN >= gate && mode && ROUND_MODES.includes(mode)) {
    const r = getRounds();
    r[mode] += 1;
    saveRounds(r);
  }
  return granted;
}

// ---- THE AWARD ------------------------------------------------------------------------------
// One accepted word's bookkeeping. PROGRESSION v11 (amended oct3 18:15) — ANDY: "GAME WORDS GIVE WINS ONLY.
// No XP/bar progress from accepted game words." The bar fills from LETTERS (letterXp.js, wired into every game
// input) — typed letters at the menu's ×0.2 share, so the ONLY bar credit here is the accepted word's LETTER
// TOP-UP to the full rate (creditAcceptedWordLetters: (1 − 0.2) × length × XP per letter). No per-word XP. It
// still returns { state, level, leveledUp:
// false, gain, mastery, mark } so its callers are unchanged: `gain` is the word's WINS product in XP units
// (perWordXp; wins = gain ÷ 10 — bankWordWins pays them), and the mastery / mark / letters bookkeeping and
// the mastery wins milestone happen here exactly as before. Mastery is read BEFORE the word is credited to
// the mastery track, so a word never retroactively boosts itself.
export function awardWordXp(opts = {}) {
  const mode = opts.mode || 'menu';
  const gain = perWordXp({ ...opts, mode });
  const state = loadProgress();
  const mastery = addMasteryWord(mode); // credit this accepted word to the mode's mastery track
  // MASTERY MILESTONE (STEP 19): every 5th mastery level pays MASTERY_MILESTONE_WORDS words' worth of
  // THIS mode's wins (flat since fine-tune loop 1 — the per-word rate already grows), through the
  // labelled door so it is drawn wherever bonuses are.
  if (mastery && mastery.leveledUp && isMasteryMilestone(mastery.level)) {
    const words = MASTERY_MILESTONE_WORDS;
    const amount = Math.round(words * perWordWins({ ...opts, mode, word: undefined })); // the BASE word, not this one
    if (amount > 0) {
      grantWins(amount, `MASTERY — ${modeLabel(mode)} M${mastery.level}`, { detail: `mastery-${mode}-${mastery.level}`, mode });
      mastery.milestoneWins = amount;
    }
  }
  // The worn MARK grows with play (STEP 21). After the gain is computed, like mastery, so a word
  // never retroactively boosts itself. Menu typing doesn't count — marks grow in games.
  const mark = mode !== 'menu' ? addMarkWord() : null;
  // LIFETIME LETTERS (leaderboard main stat): every accepted letter in a game.
  if (mode !== 'menu' && Number.isFinite(opts.wordLength) && opts.wordLength > 0) addLetters(opts.wordLength);
  // The accepted word's letters top up from the typed ×0.2 to the full rate (the anti-gibberish rule). The
  // MID-GAME LEVEL-UP chip fires from letterXp.js when this (or typed letters) crosses a level.
  const credited = creditAcceptedWordLetters(opts.wordLength, mode); // { xp } — the +N XP pop on a solo word (dec25)
  // GEMS: this is the one door every mode's accepted word passes, so the word DROP rolls here (game words only —
  // menu typing never drops). `gems` is what dropped (0 most words); the GemPop on the word hears the grant.
  const gems = dropGemsForWord({ mode });
  // DAILY CONTRACTS: every mode's accepted word (contracts/pool.js 'word'); a no-op in node
  if (mode !== 'menu') contractEvent('word', { mode, word: opts.word, len: opts.wordLength, gems });
  return { state, level: state.level, leveledUp: false, gain, mastery, mark, gems, xp: (credited && credited.xp) || 0 };
}

// Apply a completed round: grant wins (balance + lifetime) and bump the mode's round
// counter — but ONLY when wordsAccepted >= MIN_WORDS. Returns the wins granted. `difficulty`
// (Word Bomb / Category Blitz tier key) scales the payout via DIFFICULTY_MULT.
// NOTE: superseded by bankWordWins() for live gameplay (kept for its unit tests / as the pure
// reference for the total a full round pays). Do NOT call this AND bankWordWins for one round.
export function recordRound({ mode, wordsAccepted, difficulty } = {}) {
  const granted = awardWins({ wordsAccepted, mode, difficulty });
  const counts = (Number.isFinite(wordsAccepted) ? wordsAccepted : 0) >= minWordsFor();
  if (counts) {
    credit(granted, 'WORDS', { kind: 'word', mode });
    if (mode && ROUND_MODES.includes(mode)) {
      const r = getRounds();
      r[mode] += 1;
      saveRounds(r);
    }
  }
  return granted;
}

const MODE_LABELS = { 'word-bomb': 'WORD BOMB', 'category-blitz': 'BLITZ', 'sat-rush': 'SAT RUSH', chain: 'CHAIN', fuse: 'FUSE', 'word-race': 'WORD RACE' };
function modeLabel(mode) {
  return MODE_LABELS[mode] || String(mode || '').toUpperCase();
}

// v3 (SEASON2): v3/install.js wraps bankWordWins (the CHAIN achievement counter); never called with the flag OFF.
let winsBoostExtra = () => 1;
export function __v3(o) {
  // eslint-disable-next-line no-func-assign
  ({ a: bankWordWins } = o);
  if (typeof o.w === 'function') winsBoostExtra = o.w; // the SHOP's +25% WINS BOOST (v3/stock.js stockWinsMult)
}
