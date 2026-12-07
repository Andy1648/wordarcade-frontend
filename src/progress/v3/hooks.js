// v3/hooks.js — the SEASON-2 versions of the live modules' functions (PROGRESSION v3). LAZY: v3/install.js (loaded
// before the first render only with the SEASON2 flag) swaps them in through each live module's `__v3` setter, so the
// live game's eager chunk carries no v3 logic at all (payload ratchet, e2e/payload-budget.spec.js). The setters take
// one-letter keys (that is what keeps them small); each swap object below names what it replaces. Imports the live
// modules it extends — this chunk loads after them, so there is no cycle at evaluation time.
import { powerPriceUnlockMult } from './unlocks.js';
import { keyTierCost as keyTierCostV, doRebirth, getRebirths, getKeyTier, saveRebirths, saveKeyTier, saveProgress, rebirthThreshold, rebirthMult, roundWordXp, finiteCap, clearGrandfatheredGate } from '../xp.js';
import { markRebirthWords } from '../rebirthWords.js';
import { MARK_TIERS } from '../marks.js';
import { POP_STYLES, SOUND_PACKS, getOwned, saveOwned, equip, itemById, isOwned } from '../shop.js';
import { getWins, saveWins } from '../wins.js';
import { loadGemState, saveGemState, tellBalance, grantGems } from '../gemsCore.js';
import { statOf, mainMultOf, loadRollState, wornMarkId, markBaseXp, TIER_MAIN, TIER_PCT, ROLL_MARKS, statBaseValue, statHits } from '../markRollsCore.js';
import { noteRebirthPerks } from '../markPerks.js'; // FIREBIRD's AFTERPARTY on the season-2 rebirth door
import {
  cosmeticGemPrice, popGemPrice, canAscend, starsForAscend, starMult, ascendHeadStart, xpPerLetter as xpPerLetterV3, WINS_BASE, WORD_REF, powerXpMult,
  rebirthMult as rebirthMultV3, rebirthGate, powerCostAt, rebirthGems, LEVEL_UP, DROP_CHANCE, DROP_MIN, DROP_MAX, BOT_WIN, BOT_WIN_BY_DIFF,
  winnerPot, ROLL_PRICE, STREAK_BONUS, modeMult, MARK_MULT,
} from './econ.js';
import { needV3, creditXpV3 } from './curve.js';
import { getStarsV3, saveStarsV3, getBestR, saveBestR, mark2Id, saveMark2Id, bumpCounter, maxCounter, S2_PREFIX } from './store.js';
import { bumpHeroWin } from '../../cast/heroWins.js';
import { featureOpen } from './unlocks.js';
import { unlistedEntry, ownsUnlistedId } from '../../unlisted/unlistedIds.js'; // a leaf
import { hardestBot } from '../botDiff.js';
import { liveRankV3 } from './ranks.js';
import { stockXpMult } from './stock.js'; // the SHOP's STOCK timed effects (P3)
import { overchargeMult, hasSkill, grantInk, inkForAscend } from './skills.js'; // the ASCENSION SHOP (phase 2)
import { takeLevelChests } from './levelChest.js'; // LEVEL CHESTS: every 5th level of a climb (Andy oct22)
import { readBoostSlot } from '../boost.js';
import { frenzyXpMult } from '../frenzy.js'; // FUSE FRENZY = ×5 XP per key for 5 min in season 2 (Andy oct8)

export const LV_GEMS_KEY = `${S2_PREFIX}lvgems`; // { r, peak }: the climb whose levels have paid LEVEL_UP gems (Andy oct10)
export const SERVER_FLAG_KEY = `${S2_PREFIX}server`; // the server hook's note (read at the NEXT boot)
const fin = (v, d) => (Number.isFinite(v) ? v : d);
const pos = (v, d) => (Number.isFinite(v) && v > 0 ? v : d);

// MARKS (PROGRESSION FINAL): the MAIN multiplier by tier — RARE ×1.4 (the floor — GEAR POOL v2 removed COMMON) · EPIC ×1.8 · LEGENDARY ×3 ·
// MYTHIC ×10 · SECRET ×25 (GEAR OP, Andy oct9 — was ×1.25 / 1.5 / 2 / 3 / 5; LEGENDARY+ raised to the live season oct11). marks.js MARK_TIERS holds the part above ×1 (the live season's LEGENDARY ×3 / MYTHIC ×10 /
// SECRET ×25); this lazy chunk loads only with the SEASON2 flag, so the live numbers are untouched with it off.
// The roll stats read the same ladder as a percent (markRollsCore TIER_PCT: +40 / +80 / +200 / +900 / +2,400 %).
// NUMBERS AUDIT (Andy item 5): every ROLLED mark's stat (markRollsCore ROLL_MARKS[].stat) was sized from TIER_PCT
// when that module LOADED — before this chunk re-tiered it — so in season 2 a LEGENDARY +% WINS / XP mark still paid
// +200% (×3, FINAL ×2), a SECRET +2,400% (×25, FINAL ×5) and a MYTHIC +90 BASE (×10, FINAL ×3), on the card AND in the
// payout. The pool's stats are re-sized here from the FINAL percents (`pool`; the shown stat, statOf and the payout all
// read them).
export function applyFinalMarkTiers(tiers = MARK_TIERS, main = TIER_MAIN, pct = TIER_PCT, pool = ROLL_MARKS) {
  for (const [t, m] of Object.entries(MARK_MULT)) {
    if (tiers[t]) tiers[t].bonus = +(m - 1).toFixed(4);
    if (main) main[t] = m;
    if (pct) pct[t] = Math.round((m - 1) * 100);
  }
  if (pool && pct === TIER_PCT) {
    for (const mk of pool) {
      if (mk && mk.stat) mk.stat = Object.freeze({ kind: mk.stat.kind, value: statBaseValue(mk.stat.kind, mk.tier) });
    }
  }
  return tiers;
}
applyFinalMarkTiers();

// ---- xp.js (__v3) ---------------------------------------------------------------------------------------------------
export const xpSwap = {
  a: needV3, // needAt: XP for the next level = 100 × 1.15^(level−1) (closed-form carry)
  b: powerXpMult, // keyXpMult: the KEY ladder ×1, 2, 5 … 1000, then ×2.15 a tier
  c: (rc) => rebirthMultV3(rc) * starMult(getStarsV3()), // rebirthPow: 3^R × 2^★ — the receipt's REBIRTH row (statBoard divides ★ back out for its STARS chip)
  /** levelXpPerLetter: (10 + mark base) × KEY × 3^R × MARK (× OVERDRIVE through the callers' boostMult). */
  d(keyTier, rebirthCount, markMult = 1, baseAdd) {
    return xpPerLetterV3({
      power: fin(keyTier, getKeyTier()),
      rebirths: fin(rebirthCount, getRebirths()),
      mark: pos(markMult, 1),
      markBase: baseAdd === undefined ? markBaseXp() : pos(baseAdd, 0),
    }) * starMult(getStarsV3()) * stockXpMult() * frenzyXpMult() * overchargeMult(); // ×2 per ★ (ascension), the STOCK's +25% XP · 10 MIN, a FRENZY's ×5, OVERCHARGE ×3
  },
  // modePower: the FINAL MODE table (WB / Blitz ×1 · RACE ×1.5 · CHAIN ×2 · SAT ×5 · FUSE ×1) — the receipt reads it
  j: (mode) => modeMult(mode),
  e: rebirthGate, // tableRebirthThreshold: LV ≥ 15 + 18·R (no grandfathering)
  f: () => (WINS_BASE * 10) / WORD_REF, // keyTierXp: 10 wins a 5-letter word = 20 a letter in the receipt's ×10 units
  g: (t) => { const c = powerCostAt(t); const k = powerPriceUnlockMult(); return k === 1 ? c : Math.round(c * k); }, // keyTierCostAt: T → T+1 costs 150 × 5^T wins (× 0.75 from R15 — REBIRTH ROAD)
  h: (state, gain) => creditXpV3(state, gain), // creditXp: O(1) carry
  /** xpPerInput (v4 "SIMPLE"): a MENU key pays the FULL rate — 1 × 2^T × 3^R × MARK (× BOOST / OVERDRIVE through the
   *  caller's markMult). No ×0.2 share, no rounding, no floor: T1 = 2 a key, T2 = 4. The ONLY source of XP. */
  k: ({ keyTier, rebirthCount, markMult = 1, baseAdd } = {}) => xpSwap.d(keyTier, rebirthCount, markMult, baseAdd),
  /** xpPerWord (×10 "XP" units): (10 + mark) × len/5 × MODE × 3^R × MARK × BOOST (× FRENZY on FUSE). */
  i({ mode = 'menu', rebirthCount, wordLength = 1, bonusMult = 1, baseWinsAdd = 0 } = {}) {
    const len = Math.floor(pos(wordLength, 1));
    // a worn +N BASE WINS mark scales the base by (10 + N) / 10, exactly as the live receipt shows it (wins.wordWinsBase)
    const base = ((WINS_BASE * 10) / WORD_REF) * ((10 + pos(baseWinsAdd, 0)) / 10);
    return roundWordXp(finiteCap(base * len * modeMult(mode) * rebirthMultV3(fin(rebirthCount, getRebirths())) * starMult(getStarsV3()) * pos(bonusMult, 1)));
  },
};

// ---- stars.js (__v3): a rebirth pays gems, never ★; ★ only from ASCENSION ----------------------------------------------
export const starsSwap = {
  a: () => 0, // starsForRebirth
  b: (level, rc) => ({ stars: 0, nextIn: Math.max(0, rebirthThreshold(rc) - level), badTime: false }), // rebirthAdvice
  c: () => ({ ok: false, locked: true }), // buyPerk: no star perks — ★ multiply XP and wins instead
  /** rebirthWithStars: ONE rebirth — back to LV 1, R + 1 (×3 forever), KEY kept, +rebirthGems(R) gems. No ★, no layer claim.
   *  (The server's lb_rebirth does the same on the stored row — 027.) */
  d() {
    const rc = doRebirth(); // R + 1 (and the run's peak into records); LV1
    bumpCounter('reb'); // ACHIEVEMENTS: REBIRTH (every climb)
    gemsSwap.d(rc); // GEMS: 25 × the new R (Andy oct11 — levels no longer pay)
    noteRebirthPerks(); // FIREBIRD's AFTERPARTY (GEAR EXPANSION oct21)
    return { rc, stars: 0 };
  },
  /** runAutomation: the ASCENSION SHOP's AUTO POWER buys POWER on every menu return (no AUTO-FORGE in season 2). */
  e: ({ buyKey, cap = 500 } = {}) => {
    if (!hasSkill('autoPower') || typeof buyKey !== 'function') return { keys: 0, forges: 0 };
    let keys = 0;
    while (keys < cap && buyKey().ok) keys += 1;
    return { keys, forges: 0 };
  },
};

// What an ASCENSION wipes besides level / R / POWER / wins (Andy nov13: "resets EVERYTHING except gear, gems and
// achievements"). Kept: gear + both slots, gems, achievements + counters, cosmetics, the daily streak / wheel / quests /
// contracts, the peak level (modes stay open) and the rebirth unlocks (open from ★1 — the approved v2 keep-list).
export const ASCEND_WIPE_KEYS = Object.freeze([
  'taw.winsCarry', // the wins tenths carry (→ taw.s2.winsCarry)
  'taw.boost', `${S2_PREFIX}boost2`, // running boosts
  'taw.overdrive', // OVERDRIVE timer + play meter (→ taw.s2.overdrive)
  `${S2_PREFIX}stockfx`, // the shop's timed STOCK effects
  'taw.frenzyUntil', // a running FUSE FRENZY
  LV_GEMS_KEY, // the climb's level-gems peak (a new climb)
]);

/**
 * ASCEND (dec6, Andy "build it"): R ≥ 10 + 5 × ★ → ★ + 1 (×2 XP and wins forever), a fresh climb — level 1, POWER 0,
 * wins 0, boosts / OVERDRIVE / FRENZY off — and a HEAD START of 1 rebirth per 3 past the gate (max R5).
 * `target` = the server's new ★ (local lands exactly on it), null = local. `rbTarget` = the server's head-start R
 * (null = computed here, the same rule as lb_ascend). Returns { ok, stars, added, rebirths, headStart }.
 */
export function ascend(target = null, rbTarget = null) {
  const rb = getRebirths();
  const before = getStarsV3();
  if (target == null && !canAscend(rb, before)) return { ok: false, stars: before, added: 0 };
  // a granted ascension never LOWERS ★ (a stale-low board row's answer — rebirthFlow.grantTarget, BETTERTHANANDY oct19)
  const after = Number.isFinite(target) && target >= 0 ? Math.max(Math.floor(target), before + 1) : before + starsForAscend(rb, before);
  const head = Number.isFinite(rbTarget) && rbTarget >= 0 ? Math.floor(rbTarget) : ascendHeadStart(rb, before);
  saveBestR(Math.max(getBestR(), rb)); // the climb being left: re-climbing to it pays no rebirth gems again
  saveStarsV3(after);
  saveRebirths(head);
  saveKeyTier(0); // POWER resets on ascension (it is kept through rebirths)
  saveProgress({ level: 1, intoLevel: 0 });
  saveWins(0);
  clearGrandfatheredGate();
  for (const k of ASCEND_WIPE_KEYS) { try { localStorage.removeItem(k); } catch { /* blocked */ } }
  try { markRebirthWords(); } catch { /* the words mark is a nicety */ }
  const ink = after > before ? inkForAscend(after) : 0; // the ASCENSION SHOP's INK: 2 + the new ★
  if (ink) grantInk(ink);
  return { ok: true, stars: after, added: after - before, rebirths: head, headStart: head, ink };
}

// ---- gemsCore.js (__v3): the v3 gem table --------------------------------------------------------------------------
// e (dropGemsForWord) is filled by install: it wraps the live drop (its rng is private there) and counts TYPE WORDS.
export const gemsSwap = {
  /** rollGemDrop: 1 in 15 accepted words drops 3–12 gems. */
  a(rng = Math.random, chance = DROP_CHANCE) {
    if (!(rng() < chance)) return 0; // FINAL: exactly 1 in 15 — nothing scales gems (Andy oct6)
    const v = rng();
    return DROP_MIN + Math.floor((v >= 0 && v < 1 ? v : 0) * (DROP_MAX - DROP_MIN + 1));
  },
  /** noteLevelReached (Andy oct10 "more ways to get gems"): LEVEL_UP gems for each level above THIS CLIMB's peak — a
   *  rebirth starts a new climb (levels pay again, bounded by the rebirth gate). The first sight of a climb (an
   *  existing save at install, or a fresh rebirth) only records the level — nothing is back-paid. */
  b(level) {
    const L = Number.isFinite(level) ? Math.floor(level) : 0;
    const rc = getRebirths();
    let st = null;
    try { st = JSON.parse(localStorage.getItem(LV_GEMS_KEY) || 'null'); } catch { st = null; }
    const save = (o) => { try { localStorage.setItem(LV_GEMS_KEY, JSON.stringify(o)); } catch { /* blocked */ } };
    if (!st || st.r !== rc) { save({ r: rc, peak: L }); return 0; } // a new climb: record, never back-pay
    if (L <= st.peak) return 0;
    const n = L - st.peak;
    const chest = takeLevelChests(st.peak, L); // oct22: a small gem chest on each 5th level reached (daily-capped)
    save({ r: rc, peak: L });
    const gems = (LEVEL_UP > 0 ? n * LEVEL_UP : 0) + chest;
    return gems > 0 ? grantGems(gems, 'level', { detail: `lv-${L}` }) : 0;
  },
  c: ROLL_PRICE, // ROLL_PRICE_GEMS: 75
  // noteRebirth: rebirthGems(rc) — 25 × R (Andy oct11); rebirthWithStars (xpSwap above) calls it
  // ASCENSION (v2 "no gem windfalls"): a re-climb pays rebirth gems only PAST the best R an earlier climb reached
  d: (rc) => (rebirthGems(rc) > 0 && !(Number.isFinite(rc) && rc <= getBestR()) ? grantGems(rebirthGems(rc), 'rebirth', { detail: Number.isFinite(rc) ? `rb-${rc}` : null }) : 0),
};
/** gems.gameResultPayout in season 2: the live payout re-priced on the v3 table. */
export const flatStreak = (livePayout) => (o) => {
  const p = livePayout(o);
  // the v3 table (Andy oct10): a bots-only win pays by the hardest bot (+15 / +30 / +60); a game with PEOPLE in it is
  // WINNER TAKES ALL — 30 × the people playing (you included), nothing for a loss; a FLAT +4 streak.
  const hb = hardestBot(o && o.rivals);
  const self = new Set((o && o.selfIds) || []);
  const people = ((o && o.rivals) || []).filter((r) => r && !r.isBot && !self.has(r.id)).length;
  const v3 = { bot: () => (hb && BOT_WIN_BY_DIFF[hb]) || BOT_WIN, streak: () => STREAK_BONUS };
  const lines = p.lines
    .filter((l) => l.reason !== 'placement')
    .map((l) => (v3[l.reason] ? { ...l, amount: v3[l.reason](l) } : l));
  if (people > 0 && o && o.iWon) lines.unshift({ reason: 'placement', amount: winnerPot(people + 1) });
  return { ...p, lines, total: lines.reduce((t, l) => t + l.amount, 0) };
};
/** gems.payGameResult in season 2: the live pay + the BEAT BOTS / WIN MULTIPLAYER counters on a win. */
export const countingResult = (livePay) => (o = {}) => {
  const p = livePay(o);
  const list = o.rivals || [];
  if (o.iWon && !p.repeat && list.length) {
    const self = new Set(o.selfIds || []);
    bumpCounter(list.some((r) => r && !r.isBot && !self.has(r.id)) ? 'mp' : 'bots');
    bumpHeroWin(); // GOLD variants: 100 wins with a hero (bots + online), counted for the equipped hero
  }
  return p;
};
/** bankWordWins in season 2: the live bank + the CHAIN achievement counter (the longest CHAIN run, in words). */
export const countingBank = (liveBank) => (o = {}) => {
  const n = liveBank(o);
  if (o.mode === 'chain') maxCounter('chain', o.nowWords);
  return n;
};
/** dropGemsForWord in season 2: the live drop (v3 table) + the TYPE WORDS counter (every accepted game word). */
export const countingDrop = (liveDrop) => (o = {}) => {
  const n = liveDrop(o);
  if (o.mode && o.mode !== 'menu') bumpCounter('words');
  return n;
};

// ---- shop.js (__v3): WINS BUY ONLY POWER — cosmetics cost GEMS --------------------------------------------------------
/** An item's price in GEMS — its rung among the PAID items of its own list (0 for a free one / unknown id). */
export function itemGemPrice(id) {
  const list = POP_STYLES.some((i) => i.id === id) ? POP_STYLES : SOUND_PACKS.some((i) => i.id === id) ? SOUND_PACKS : null;
  if (!list) return 0;
  const k = list.filter((i) => i.price > 0).findIndex((i) => i.id === id);
  if (k < 0) return 0;
  return list === POP_STYLES ? popGemPrice(k + 1) : cosmeticGemPrice(k + 1);
}
export const shopSwap = {
  /** buy: a cosmetic for GEMS (equips it). Returns { ok, reason?, wins, gems }. */
  a(id) {
    if (!itemById(id)) return { ok: false, reason: 'unknown', wins: getWins() };
    if (isOwned(id)) return { ok: false, reason: 'owned', wins: getWins() };
    const price = itemGemPrice(id);
    const g = loadGemState();
    if (g.bal < price) return { ok: false, reason: 'unaffordable', wins: getWins(), gems: g.bal };
    g.bal -= price;
    saveGemState(g);
    tellBalance(g.bal);
    saveOwned([...getOwned(), id]);
    equip(id);
    return { ok: true, wins: getWins(), gems: g.bal, equipped: true, spentGems: price };
  },
};
/** shop.canAffordAny in season 2: WINS BUY ONLY POWER (cosmetics cost gems, so wins never light the dot for them). */
export const powerAffordable = (wins = getWins()) => {
  const c = keyTierCostV(getKeyTier());
  return Number.isFinite(c) && wins >= c;
};
/** buyKeyPower in season 2: the live buy (POWER 100 × 4^P via the swapped xp prices) + the POWER LEVEL counter. */
export const countingPower = (liveBuy) => () => {
  const r = liveBuy();
  if (r.ok) maxCounter('power', r.tier);
  return r;
};

// ---- claims.js / achievements.js / rank.js (__v3): every claim lives in ACHIEVEMENTS; ranks by R then ★ ------------
const CUT = new Set(['achievement', 'rank', 'layer', 'collection', 'welcome']);
export const claimsSwap = {
  a: (kind) => (CUT.has(kind) ? 'cut' : 'instant'), // claimPolicy: no inbox in season 2 (codes / boosts / marks apply at once)
  // claimAmount: a per-level code scales with the rebirth multiplier (levels reach millions)
  b: (c) => (!c ? 0 : (pos(c.amount, 0)) * (c.meta && c.meta.perLevel ? rebirthMult(getRebirths()) : 1)),
};
export const achSwap = {
  a: () => [], // checkAchievements: the season's ACHIEVEMENTS are v3/achievements.js (gems, claimed on their screen)
  b: () => [], // checkRankClaims: no wins for ranking up
};
export const rankSwap = {
  a: () => liveRankV3().name, // rankTitle (the level is ignored)
  b: () => liveRankV3(), // rankFor
};

// ---- boost.js (__v3): the R3 unlock — a 2nd BOOST slot that runs alongside and multiplies ----------------------------
export const BOOST2_KEY = `${S2_PREFIX}boost2`;
const slot2Mult = (now) => {
  const b = readBoostSlot(BOOST2_KEY);
  return b && b.until > now ? b.mult : 1;
};
/** boost.js codeBoostMult / startBoost in season 2, wrapping the live ones (slot 1 stays theirs). */
export const boostSwap = (liveMult, liveStart) => ({
  a: (now = Date.now()) => liveMult(now) * slot2Mult(now), // the 2nd slot multiplies
  /** while slot 1 runs and R3 opened the 2nd slot, a new boost runs there (extended like slot 1) */
  b(mult, minutes, now = Date.now(), od = false) {
    if (!(liveMult(now) > 1 && featureOpen('boost2'))) return liveStart(mult, minutes, now, od);
    const m = Number(mult) > 1 ? Math.floor(Number(mult)) : 3;
    const min = Number(minutes) > 0 ? Number(minutes) : 10;
    const cur = readBoostSlot(BOOST2_KEY);
    const live = cur && cur.until > now;
    const next = { until: (live ? cur.until : now) + min * 60000, mult: live ? Math.max(cur.mult, m) : m };
    try {
      localStorage.setItem(BOOST2_KEY, JSON.stringify(next));
    } catch {
      /* blocked */
    }
    return { mult: next.mult, remaining: next.until - now, slot: 2 };
  },
});

// ---- the R5 unlock: a 2nd MARK slot (+N% WINS / +N% XP only — minimal model) -----------------------------------
/** Can this gear sit in the 2nd slot? An OWNED rolled gear, or an OWNED UNLISTED one (Andy oct19 "the unlisted gears
 *  i have i cant equip as 2nd gear") — it has a stat of its own now, so it pays through the same door. */
function owns2(id, s) {
  if (!id) return false;
  if (s && s.marks && s.marks[id]) return true;
  return !!unlistedEntry(id) && ownsUnlistedId(id);
}
export function mark2Factor(kind, opts, s, wornId) {
  if (opts.markId !== undefined || !featureOpen('mark2')) return 1;
  const id2 = mark2Id();
  if (!id2 || id2 === wornId || !owns2(id2, s)) return 1;
  const st2 = statOf(id2, s);
  const m = st2 ? (statHits(st2, kind, opts) ? 1 + st2.value / 100 : 1) : mainMultOf(id2, s); // a one-mode WINS gear pays in its mode
  return m > 0 ? m : 1;
}
/** CRIT (markRollsCore.critTotals reads it as V3.c2): the 2nd slot's gear id when it counts — the same door as
 *  mark2Factor (R5, an owned rolled gear that is not the worn MAIN) — else null. */
export function mark2For(s, wornId) {
  if (!featureOpen('mark2')) return null;
  const id2 = mark2Id();
  return id2 && id2 !== wornId && owns2(id2, s) ? id2 : null;
}
/** Wear `id` in the 2nd MARK slot (R5+, an owned rolled or UNLISTED gear, not the worn one; null empties it). */
export function equipMark2(id) {
  if (!featureOpen('mark2')) return false;
  if (id == null) return saveMark2Id(null);
  return owns2(id, loadRollState()) && id !== wornMarkId() && saveMark2Id(id);
}

// ---- the SERVER-FLAG hook (for later) ---------------------------------------------------------------------------
/** lb_caps may one day carry { season: 2 }: noted for the NEXT boot (season.js would read it once the hook goes live). */
export function noteServerSeason(caps) {
  try {
    if (caps && Number(caps.season) === 2) localStorage.setItem(SERVER_FLAG_KEY, '1');
    else if (caps && caps.season != null) localStorage.removeItem(SERVER_FLAG_KEY);
    else return false;
    return true;
  } catch {
    return false;
  }
}

// ---- SEASON 2 KEEPS ITS OWN SAVE: the storage-layer key map ----------------------------------------------------------
// The progression keys whose MEANING v3 changes are read and written under taw.s2.* while the flag is on — mapped HERE,
// at the storage layer, so the live modules carry no key logic (and the season-1 save is never touched). Patched once,
// by install, before anything reads them (main.jsx renders after install). Named-property access (localStorage['k'])
// and Object.keys see the raw keys (the e2e reads the season-1 save that way).
export const S2_KEYS = ['taw.xp', 'taw.xpv10', 'taw.rebirths', 'taw.keytier', 'taw.wins', 'taw.winsLifetime', 'taw.winsCarry', 'taw.gems', 'taw.records', 'taw.rbgate', 'taw.claims', 'taw.overdrive'];
const KEYSET = new Set(S2_KEYS);
export const s2MapKey = (k) => (KEYSET.has(k) ? S2_PREFIX + String(k).slice(4) : k);
/** Map the season-2 keys on `target` (default: Storage.prototype; the node shims pass their localStorage object). */
export function patchStorage(target) {
  const P = target || (typeof Storage !== 'undefined' ? Storage.prototype : null);
  if (!P || P.__s2) return false;
  const raw = {};
  for (const m of ['getItem', 'setItem', 'removeItem']) {
    const f = P[m];
    raw[m] = f;
    P[m] = function s2(k, ...rest) {
      return f.call(this, s2MapKey(k), ...rest);
    };
  }
  Object.defineProperty(P, '__s2', { value: true });
  Object.defineProperty(P, '__s2raw', { value: raw }); // the unmapped methods (the season-2 reset's wipe, season2Boot.js)
  return true;
}
/** `storage` with the RAW (unmapped) key methods — `taw.xp` means the season-1 key, not taw.s2.xp. */
export function rawStorage(storage = globalThis.localStorage) {
  const P = storage && (storage.__s2raw ? storage : Object.getPrototypeOf(storage));
  const raw = (P && P.__s2raw) || null;
  const call = (m, ...a) => (raw ? raw[m].call(storage, ...a) : storage[m](...a));
  return {
    getItem: (k) => call('getItem', k),
    setItem: (k, v) => call('setItem', k, v),
    removeItem: (k) => call('removeItem', k),
    key: (i) => storage.key(i),
    get length() { return storage.length; },
  };
}

// ---- AUTO REBIRTH (PROGRESSION FINAL — the R2 unlock): a toggle on the REBIRTH screen; Homepage runs it ------------------
export const AUTO_REBIRTH_KEY = `${S2_PREFIX}autoRebirth`;
/** Is AUTO REBIRTH on (and unlocked — R2)? */
export function autoRebirthOn() {
  try {
    return featureOpen('autoRebirth') && localStorage.getItem(AUTO_REBIRTH_KEY) === '1';
  } catch {
    return false;
  }
}
/** Turn AUTO REBIRTH on / off (refused below R2). Returns the new state. */
export function setAutoRebirth(on) {
  if (!featureOpen('autoRebirth')) return false;
  try {
    if (on) localStorage.setItem(AUTO_REBIRTH_KEY, '1');
    else localStorage.removeItem(AUTO_REBIRTH_KEY);
  } catch {
    /* blocked */
  }
  return autoRebirthOn();
}
