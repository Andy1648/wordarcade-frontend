// reelPlan.js — PURE numbers for the ROLL screen reel (Andy oct5: "Reel swings through marks and slowly decelerates
// onto the result (~2.5–4s). Rarer = longer slowdown … Reel shows real odds, no faked near-misses."). No DOM, no
// React, no storage: RollScreen.jsx / Reel.jsx play these numbers. Unit-tested in reelPlan.test.js.
//
// HONEST STRIP: every cell of the strip is an INDEPENDENT draw from the live roll table (markRolls.rollTable — the
// exact chance of every mark on the roll that was just paid for, luck and pity included). The landing cell is the
// real result. Nothing is inserted: the cells either side of the result are the same draws they would be for any
// other result (drawStrip never reads the result to pick a filler), so a "LEGENDARY just above the line" happens
// exactly as often as the odds say and never more.
// REEL SHOWCASE (Andy oct9): the reel now plays drawShowcaseStrip — the far filler cells show EPIC+ gears more often
// (decoration, a reminder of what's in the pool), while the ROLL itself, the landing cell, and the 3 cells either
// side of it stay exactly as above.
//
// FEEL: the reel position is land × (1 − (1 − t/D)^k). D is 2.4 s for every tier (NIGHT oct8) and k grows with rarity
// — a higher power spends a longer share of the spin crawling over the last few cells: rarer = longer slowdown.
// k stays ≤ 2 so the result only crosses the line at ≥ 85% of the spin ("will it tip over" stays open), and the reel
// rests at a random spot INSIDE the result cell (± REST_MAX of a cell), then settles to centre.

export const TIER_LADDER = ['rare', 'epic', 'legendary', 'mythic', 'secret'];
export const tierIndex = (t) => Math.max(0, TIER_LADDER.indexOf(t));

// ---- the strip ----
export const REEL_LEN = 44; // cells in the pool (fixed: the DOM pool never grows)
export const LAND_AT = 38; // the landing cell — six real draws stay visible past it
export const SHORT_FROM = 14; // a SHORT land starts this many cells before the result

/** The table as [{ id, p }] in table order, only p > 0. Accepts a Map (rollTable().probs) or an array. */
export function tableEntries(probs) {
  const out = [];
  const it = probs instanceof Map ? probs.entries() : (probs || []).map((e) => [e.id, e.p]);
  for (const [id, p] of it) if (p > 0) out.push({ id, p });
  return out;
}
/** One draw from the table by inverse CDF (the same walk markRolls.roll makes). */
export function drawOne(entries, rng = Math.random) {
  if (!entries.length) return null;
  let u = rng();
  if (!(u >= 0 && u < 1)) u = 0;
  for (const e of entries) {
    if (u < e.p) return e.id;
    u -= e.p;
  }
  return entries[entries.length - 1].id; // float dust
}
/**
 * The strip: `len` independent draws from the live table, with the REAL result written into `landAt`. The fillers
 * are drawn without looking at the result (no near-miss can be inserted). Returns an array of mark ids.
 */
export function drawStrip(probs, rng = Math.random, { resultId, len = REEL_LEN, landAt = LAND_AT } = {}) {
  const entries = tableEntries(probs);
  const out = new Array(len);
  for (let i = 0; i < len; i += 1) out[i] = drawOne(entries, rng);
  if (resultId != null && landAt >= 0 && landAt < len) out[landAt] = resultId;
  return out;
}

// ---- REEL SHOWCASE (Andy oct9: "when rolling, show epics, legendarys, mythics, and secrets a bit more often in the
// animation (still same probabilities) but to give user some hope and reminder of what they can get") ----
/**
 * VISUAL ONLY. The share of DECORATIVE filler cells that show an EPIC+ gear instead of a live-odds draw (~37.5% in
 * all; SECRET ≈ 1 in 30 cells). This never touches the roll: the result is still markRolls.roll's pick from the real
 * table (pity included) and is written into the landing cell. The SHOWCASE_GUARD cells either side of the landing
 * cell stay plain live-odds draws, so no showcase gear is ever parked next to the stop (no faked near-miss).
 */
export const SHOWCASE = { epic: 0.15, legendary: 0.11, mythic: 0.082, secret: 0.033 };
export const SHOWCASE_GUARD = 3;
/**
 * The showcase strip: like drawStrip, but each filler cell OUTSIDE landAt ± SHOWCASE_GUARD shows, with the SHOWCASE
 * chance, a gear of that tier (uniform among the tier's marks that are on the table, p > 0). Every other cell is an
 * independent live-odds draw. The fillers never read the result. `marks` is [{ id, tier }] (markRolls.ROLL_MARKS).
 */
export function drawShowcaseStrip(probs, rng = Math.random, { resultId, marks = [], len = REEL_LEN, landAt = LAND_AT, guard = SHOWCASE_GUARD, showcase = SHOWCASE } = {}) {
  const entries = tableEntries(probs);
  const onTable = new Set(entries.map((e) => e.id));
  const byTier = {};
  for (const m of marks) if (m && onTable.has(m.id) && showcase[m.tier] > 0) (byTier[m.tier] = byTier[m.tier] || []).push(m.id);
  const tiers = Object.keys(showcase).filter((t) => byTier[t]);
  const out = new Array(len);
  for (let i = 0; i < len; i += 1) {
    const near = Math.abs(i - landAt) <= guard;
    let id = null;
    if (!near && tiers.length) {
      let u = rng();
      if (!(u >= 0 && u < 1)) u = 1;
      for (const t of tiers) {
        if (u < showcase[t]) {
          const ids = byTier[t];
          let v = rng();
          if (!(v >= 0 && v < 1)) v = 0;
          id = ids[Math.floor(v * ids.length)];
          break;
        }
        u -= showcase[t];
      }
    }
    out[i] = id || drawOne(entries, rng);
  }
  if (resultId != null && landAt >= 0 && landAt < len) out[landAt] = resultId;
  return out;
}

// ---- timing ----
/**
 * Full spin length: 2.4 s for every tier (NIGHT oct8 #4, Andy: "the reel decelerates over 2.4 s") — the RARITY is in the
 * slowdown power below (a rarer result crawls longer over its last cells inside the same 2.4 s) and in the reveal
 * after the land, never in a longer wait.
 */
export const SPIN_MS = { rare: 2400, epic: 2400, legendary: 2400, mythic: 2400, secret: 2400 };
/** The last NEAR_MISS_TICKS cell crossings kick the pointer (a visible "tick … tick … tick" as the reel crawls). */
export const NEAR_MISS_TICKS = 3;
/** RARITY-SCALED REVEAL beats (NIGHT oct8 #4): RARE gets one flash; EPIC+ a rarity-colour wash over the dim; a
 *  LEGENDARY+ full reveal HOLDS 1.2 s before it asks for the tap. */
export const FLASH_TIERS = new Set(['rare']);
export const WASH_TIERS = new Set(['epic', 'legendary', 'mythic', 'secret']);
export const KEEP_HOLD_MS = 1200;
/** The deceleration power by tier: higher = a longer crawl over the last cells. */
export const EASE_POW = { rare: 1.76, epic: 1.82, legendary: 1.88, mythic: 1.94, secret: 2 };
/** The rest offset: the reel stops anywhere inside the result cell (± this much of a cell) — still the result. */
export const REST_MAX = 0.3;
export function restOffset(rng = Math.random) {
  let u = rng();
  if (!(u >= 0 && u < 1)) u = 0.5;
  return (u * 2 - 1) * REST_MAX;
}
/** A SHORT land (a reveal below the skip setting — RARE by default, so MOST rolls): a real little spin over the last
 *  SHORT_FROM cells (Andy oct11 "some rolls stop a bit too early" — it was a 520 ms snap over 6 cells). */
export const SHORT_MS = 1500;
export const SHORT_POW = 2.2;
/** LEGENDARY+ cutscene hold after the land (a tap skips it). */
export const CUTSCENE_MS = { legendary: 2200, mythic: 2600, secret: 3200 };
/** A tap mid-spin jumps to the land but still plays a SHORT cutscene ("1 IN X" huge); a second tap skips it. */
export const CUTSCENE_JUMP_MS = 1500;

export function spinMs(tier, mode = 'full') {
  if (mode === 'none') return 0;
  if (mode === 'short') return SHORT_MS;
  return SPIN_MS[tier] || SPIN_MS.rare;
}
export function easePow(tier, mode = 'full') {
  return mode === 'short' ? SHORT_POW : EASE_POW[tier] || EASE_POW.rare;
}
export const easeOut = (x, k) => 1 - (1 - Math.max(0, Math.min(1, x))) ** k;
/** Where the reel is at time t (ms since the spin started), in cells. Lands exactly on `land` at t ≥ dur. */
export function reelPos(t, { dur, land = LAND_AT, from = 0, pow = 3 }) {
  if (!(dur > 0) || t >= dur) return land;
  return from + (land - from) * easeOut(t / dur, pow);
}
/** The time (ms) at which the reel reaches cell position `pos` (inverse of reelPos). */
export function timeAt(pos, { dur, land = LAND_AT, from = 0, pow = 3 }) {
  if (!(dur > 0)) return 0;
  const f = (pos - from) / (land - from);
  if (f <= 0) return 0;
  if (f >= 1) return dur;
  return dur * (1 - (1 - f) ** (1 / pow));
}
/** The share of the spin before the result cell's edge crosses the line (the answer is under the frame after it). */
export function crossShare(tier, rest = 0, mode = 'full') {
  const land = LAND_AT + rest;
  const dur = spinMs(tier, mode);
  return timeAt(LAND_AT - 0.5, { dur, land, from: spinFrom(mode), pow: easePow(tier, mode) }) / dur;
}
/** The dim starts as the reel enters the last DIM_CELLS cells — not before (it must not spoil EPIC+ early). */
export const DIM_CELLS = 3.5;
/** The start cell of a spin (a SHORT land starts close to the result). */
export function spinFrom(mode, land = LAND_AT) {
  return mode === 'short' ? Math.max(0, land - SHORT_FROM) : 0;
}
/** The times (ms) at which each cell crosses the line — the reel's ticks. Gaps grow: the ticks slow with the reel. */
export function tickTimes({ dur, land = LAND_AT, from = 0, pow = 3 }) {
  const out = [];
  if (!(dur > 0)) return out;
  // invert reelPos: cell c is crossed at t where from + (land − from)·ease = c − 0.5
  for (let c = Math.ceil(from + 0.5); c <= land; c += 1) {
    const f = (c - 0.5 - from) / (land - from);
    if (f <= 0 || f >= 1) continue;
    out.push(dur * (1 - (1 - f) ** (1 / pow)));
  }
  return out;
}

// ---- which reveal plays ----
/**
 * 'none' (reduced motion: straight to the result card), 'short' (below the skip setting — a quick land), or 'full'.
 * A first-time mark ALWAYS plays the full reveal (Andy) — unless reduced motion asks for no motion at all.
 */
export function revealMode(result, { skipBelow = 'epic', reduced = false, autoUntil = null } = {}) {
  if (reduced) return 'none';
  if (!result) return 'none';
  // a first-time mark — the shown result OR a double roll's extra — always gets the full reveal
  if ([result, ...(result.extra || [])].some((r) => r && r.newMark)) return 'full';
  // the hit that stops AUTO ROLL always gets the full reveal
  if (autoUntil && autoShouldStop(result, autoUntil)) return 'full';
  return tierIndex(result.tier) < tierIndex(skipBelow) ? 'short' : 'full';
}
/** LEGENDARY+ on a full reveal gets the full-screen cutscene ("1 IN X" huge). */
export function hasCutscene(tier, mode = 'full') {
  return mode === 'full' && tierIndex(tier) >= tierIndex('legendary');
}
/** How dark the screen goes while the reel slows (EPIC+ only — rarer = darker). */
export const DIM = { rare: 0, epic: 0.5, legendary: 0.7, mythic: 0.8, secret: 0.88 };
export function dimFor(tier, mode = 'full') {
  return mode === 'full' ? DIM[tier] || 0 : 0;
}
/** The rarity light behind the landing cell (EPIC+ — glow belongs to EPIC up). */
export function hasLight(tier, mode = 'full') {
  return mode === 'full' && tierIndex(tier) >= tierIndex('epic');
}
/** Pooled particle burst size on the land (EPIC+). The pool holds BURST_POOL nodes. */
export const BURST_POOL = 18;
// LEGENDARY throws none (Andy nov3: never stack blades on a tier's own reveal — its idea is the rays + the slam)
export const BURST = { rare: 0, epic: 10, legendary: 0, mythic: 14, secret: 14 };
export function burstCount(tier, mode = 'full') {
  return mode === 'full' ? BURST[tier] || 0 : 0;
}
/** Shake amplitude (px) on the land — scales with rarity. */
export const SHAKE_PX = { rare: 2, epic: 5, legendary: 9, mythic: 12, secret: 16 };
export function shakePx(tier, mode = 'full') {
  return mode === 'short' ? 0 : SHAKE_PX[tier] || 0;
}
/** The shake's keyframes (finite, transform only). [] when there is no shake. */
export function shakeFrames(px) {
  if (!(px > 0)) return [];
  const s = [1, -0.8, 0.6, -0.4, 0.2, 0];
  return [{ transform: 'translate3d(0,0,0)' }, ...s.map((k, i) => ({ transform: `translate3d(${(k * px).toFixed(1)}px,${(((i % 2) ? 1 : -1) * k * px * 0.5).toFixed(1)}px,0)` }))];
}
/** Pooled particle vectors: deterministic angles/distances so a burst never reads layout. */
export function burstVectors(n, spread = 1) {
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / Math.max(1, n)) * Math.PI * 2 + (i % 3) * 0.21;
    const d = (110 + ((i * 37) % 70)) * spread;
    out.push({ x: Math.round(Math.cos(a) * d), y: Math.round(Math.sin(a) * d), r: ((i * 53) % 180) - 90, s: 0.7 + ((i * 17) % 6) / 10 });
  }
  return out;
}

// ---- HOLD TO ROLL (NIGHT oct8 R4 — Andy: "I liked hold-to-buy — greater satisfaction") ----
/** The charge: the ROLL button is HELD for CHARGE_MS (the fill crosses, the reel rattles harder), then the RELEASE
 *  is the spin (a slingshot: pull, let go). A release before full charge cancels (the fill drains, nothing is paid).
 *  A hold kept past full charge fires by itself after OVERHOLD_MS so the screen never feels stuck. */
export const CHARGE_MS = 500;
export const CHARGE_SHAKE_AT = 0.5; // the hard rattle starts at this share of the charge
export const OVERHOLD_MS = 1200;
/** The charge rattle on the reel (px): light while the fill crosses, hard once charged. Finite iterations. */
export const CHARGE_RATTLE = { light: 1.5, hard: 4 };
/**
 * THE TELL (research: Genshin's meteor colour / Overwatch's "late" hint): for EPIC+ the reel's last cells carry the
 * RARITY COLOUR before the card is shown — the pointer turns the tier colour and a flat plate over the band pulses it.
 * Honest: it never shows for RARE, it never lies about the colour, and it starts only once the reel is in
 * its last DIM_CELLS (the dim's own gate). Intensity encodes the tier: more pulses, a stronger peak, and LEGENDARY+
 * adds a low rumble under it.
 */
export const TELL = {
  epic: { pulses: 2, peak: 0.3, rumble: false },
  legendary: { pulses: 3, peak: 0.45, rumble: true },
  mythic: { pulses: 4, peak: 0.55, rumble: true },
  secret: { pulses: 5, peak: 0.65, rumble: true },
};
export function tellFor(tier, mode = 'full') {
  return mode === 'full' ? TELL[tier] || null : null;
}
/** The tell's opacity keyframes: `pulses` beats up to `peak`, ending high (the land's wash takes over). */
export function tellFrames(tier, mode = 'full') {
  const t = tellFor(tier, mode);
  if (!t) return [];
  const out = [{ opacity: 0, offset: 0 }];
  const n = t.pulses;
  for (let i = 0; i < n; i += 1) {
    const a = (i + 0.5) / n;
    const b = (i + 1) / n;
    out.push({ opacity: t.peak, offset: Math.min(0.999, a) });
    out.push({ opacity: i === n - 1 ? t.peak * 0.8 : t.peak * 0.25, offset: Math.min(1, b) });
  }
  return out;
}

// ---- auto roll ----
/** AUTO ROLL stops on a result (or its double-roll extra) at `until` or better. */
export function autoShouldStop(result, until = 'epic') {
  if (!result) return true;
  const goal = tierIndex(until);
  return [result, ...(result.extra || [])].some((r) => r && tierIndex(r.tier) >= goal);
}
/** The gap between AUTO ROLL spins after a land (ms) — enough to read the card. */
export const AUTO_GAP_MS = 420;

// ---- copy helpers (no new words) ----
/** The short-balance sentence, for screen readers only: "NEED 4 MORE GEMS" (the screen shows −4 + gem) (GEMS buy rolls — Andy oct5; wins never do). */
export function needMoreText(price, have, fmt = (n) => String(n)) {
  return `NEED ${fmt(Math.max(1, Math.ceil(price - have)))} MORE GEMS`;
}

// ---- ROLL v1 reveals (Andy oct5 mockup claude/mockups/roll-v1/Main.dc.html) ----
/**
 * Which reveal a landed roll gets — RARITY-SCALED: 'line' (every short / reduced-motion land: the result line under the
 * reel, no reveal), 'lite' (ROLL REVEAL v2: a RARE full reveal — the card flips over the reel and its stats
 * tick in, then it closes by itself), 'dim' (EPIC: the screen dims, "1 IN X" slams, the card flips), 'full'
 * (LEGENDARY+: full-screen rays, the rarity, "1 IN X" huge, the card, the screen shakes). 'dim' and 'full' stay up
 * until a tap. The layers each tier plays are revealPlan.js's.
 */
export function revealKind(tier, mode = 'full', { dupe = false, pipUp = false } = {}) {
  if (mode !== 'full') return 'line';
  const r = tierIndex(tier);
  if (r >= tierIndex('legendary')) return 'full';
  // the common copies skip the ceremony: a RARE / EPIC duplicate takes the short line path (the result line + its × copies
  // chip), unless it steps a ★ pip up. LEGENDARY+ is rare enough to keep its full reveal, copy or not.
  if (dupe && !pipUp) return 'line';
  return r === tierIndex('epic') ? 'dim' : 'lite';
}
/** THE REVEAL CARD'S WIDTH (design audit nov2: a ~250px card floating in a void lost the big stat hit Andy asked for
 *  oct14). The card DOMINATES: ~65% of the viewport height on desktop, ~75% of the width on a phone — always leaving
 *  room for what stacks with it ("1 IN X", the FULL reveal's tier banner, TAP TO CONTINUE, a perk/dupe plate).
 *  Pure: Reel.jsx measures the viewport once as a reveal opens (and on resize) and sets --mc-w / --mc-s from this. */
export const CARD_RATIO_H = 300 / 180;
// `frame`: a MYTHIC / SECRET card wears its frame variant 24 card-px outside it on each side (13% of the card's
// width a side) — on a phone at 75% its horns ran past the screen's own frame (nov4 gear-borders), so it takes 64%.
export function revealCardW({ vw, vh, kind = 'dim', plate = false, frame = false }) {
  const full = kind === 'full';
  let h;
  let w;
  if (vw >= 720) {
    // dec12: a MYTHIC / SECRET frame hangs its star + brackets past the card, and RollScreen.css makes room for them in
    // the stack (margins of 0.16 + 0.11 card widths = 0.162 of its height); a short screen's "1 IN N" stamp is 28px
    // smaller. At 1920x743 the frame ran 18px into "1 IN N" and TAP TO CONTINUE.
    const reserve = full ? (frame && vh <= 760 ? 272 : 300) : 200;
    h = frame ? Math.min(vh * 0.65, (vh - reserve - 16) / 1.162) : Math.min(vh * 0.65, vh - reserve);
    w = h / CARD_RATIO_H;
    w = Math.min(w, plate ? (vw - 500) : vw * 0.8); // a perk / dupe plate sits beside the card (≤ 380 + a 40 gap)
  } else {
    const reserve = (full ? 230 : 150) + (plate ? 130 : 0); // the plate stacks under the card on a phone
    w = Math.min(vw * (frame ? 0.64 : 0.75), (vh - reserve) / CARD_RATIO_H);
  }
  return Math.max(120, Math.round(w));
}
/** Under AUTO ROLL an EPIC dim reveal closes by itself after this long (the mockup's 1.3 s), then the next roll. */
export const AUTO_DIM_MS = 1300;
/** The rays turn only while a full reveal plays in (finite), then rest. */
export const RAYS_MS = 3200;
/**
 * The AUTO cycle (one button, Andy oct5 mockup): OFF → EPIC+ → LEGENDARY+ → OFF (GEAR POOL v2: RARE+
 * is gone — RARE is the floor, every roll is one). Each tap sets the target
 * (and starts rolling from OFF); a hit at the target or better stops it.
 */
export const AUTO_CYCLE = [null, 'epic', 'legendary'];
export function nextAutoTarget(cur) {
  const i = AUTO_CYCLE.indexOf(cur == null ? null : cur);
  return AUTO_CYCLE[i < 0 ? 1 : (i + 1) % AUTO_CYCLE.length];
}

// ---- THE HOLD (dec16, mission control: "start the spin after at most ~1 s … the deceleration must only begin once
// the landing cell + those last cells are decoded"): a spin starts at once. If the art of the cells the reel slows over
// is still on the wire, the reel first runs at its full launch speed over a LOOPING stretch of the strip (cells
// HOLD_FROM … HOLD_FROM + HOLD_LOOP, which loopStrip makes repeat, so the wrap is seamless) and eases out only once
// they are decoded — or after HOLD_CAP_MS on a stalled line. The blur may show placeholders; the slowdown never does.
export const HOLD_FROM = 5;
export const HOLD_LOOP = 12;
export const HOLD_CAP_MS = 12000;
/** The cells that must be decoded before the reel slows: the landing cell, NEED_BEFORE before it, NEED_AFTER after. */
export const NEED_BEFORE = 7;
export const NEED_AFTER = 4;
/** The strip with cells HOLD_LOOP… repeating cells 0… across the hold's visible span (the wrap point is invisible). */
export function loopStrip(strip, { from = HOLD_FROM, loop = HOLD_LOOP, span = 5 } = {}) {
  if (!strip) return strip;
  const out = strip.slice();
  for (let k = 0; k <= from + span && k + loop < out.length; k += 1) out[k + loop] = out[k];
  return out;
}
/** The fetch order: the landing cell, the cells before it nearest-first, the cells after it — then the rest in the
 *  order they reach the window. */
export function artOrder(strip, land = LAND_AT) {
  const need = [land];
  for (let i = 1; i <= NEED_BEFORE; i += 1) need.push(land - i);
  for (let i = 1; i <= NEED_AFTER; i += 1) need.push(land + i);
  const inNeed = new Set(need);
  const rest = [];
  for (let i = 0; i < strip.length; i += 1) if (!inNeed.has(i)) rest.push(i);
  const ids = (ix) => [...new Set(ix.filter((i) => i >= 0 && i < strip.length).map((i) => strip[i]).filter(Boolean))];
  return { need: ids(need), rest: ids(rest) };
}
/** The reel's launch speed (cells per ms) — the hold runs at exactly this, so the hand-off to the ease-out is seamless. */
export function launchSpeed({ dur, land = LAND_AT, from = 0, pow = 3 }) {
  return dur > 0 ? ((land - from) * pow) / dur : 0;
}
