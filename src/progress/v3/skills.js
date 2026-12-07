// v3/skills.js — the ASCENSION SHOP (phase 2, dec6; design: proposal v2 nov13 "an ASCENSION SHOP of PERMANENT skills —
// tap, passive, HOLD-KEY, META"). INK is the shop's only currency: every ascension pays 2 + the new ★ (A1 3, A2 4 …),
// never bought, never dropped. A skill is PERMANENT once bought (no respec, Andy nov13). One new skill opens per world
// (its `star`), so the shop drips in slowly. LEAF-ish (storage only), season 2 only.
//
// Skills that exist now:
//   AUTO POWER  META   POWER buys itself every time you come back to the menu (the old AUTOMATION door, season 2).
//   OVERCHARGE  HOLD   hold SPACE on the menu (phone: hold the SPACE key by the XP bar): XP ×3 for 15 s, then a 90 s
//                      recharge. Average uplift ≈ ×1.29 if fired on every recharge — an active player's reward.

const INK_KEY = 'taw.s2.ink';
const OWNED_KEY = 'taw.s2.skills';
const OC_KEY = 'taw.s2.overcharge'; // { until, ready } ms timestamps

export const INK_PER_ASCEND = 2; // + the new ★
export const OVERCHARGE = Object.freeze({ mult: 3, activeMs: 15000, cooldownMs: 90000, chargeMs: 1200 });

export const SKILLS = Object.freeze([
  Object.freeze({ id: 'autoPower', kind: 'META', name: 'AUTO POWER', star: 1, cost: 2, line: 'POWER BUYS ITSELF', icon: '/icons/upgrades.webp' }),
  Object.freeze({ id: 'overcharge', kind: 'HOLD', name: 'OVERCHARGE', star: 1, cost: 3, line: 'HOLD SPACE: ×3 XP FOR 15 S', icon: '/icons/stats.webp' }),
  // the next worlds' picks show chained until their world (built one per world — Andy: "let it in slowly")
  Object.freeze({ id: 'slingshot', kind: 'HOLD', name: 'SLINGSHOT', star: 2, cost: 4, line: 'HOLD SPACE IN A GAME, LET GO TO FIRE', soon: true }),
  Object.freeze({ id: 'capsRage', kind: 'TAP', name: 'CAPS RAGE', star: 3, cost: 5, line: 'CAPS LOCK: ×3, FASTER FUSE', soon: true }),
]);

const int0 = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
// a small cache: overchargeMult runs on every credited letter, so it never re-parses storage (writes go through here)
const cache = new Map();
function read(key, fallback) {
  if (cache.has(key)) return cache.get(key);
  try {
    const v = localStorage.getItem(key);
    const out = v == null ? fallback : JSON.parse(v);
    cache.set(key, out);
    return out;
  } catch {
    return fallback;
  }
}
function write(key, v) {
  cache.set(key, v);
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* blocked */ }
}
/** Test / restore hook: forget the cache (a save import rewrites storage underneath). */
export function resetSkillsCache() {
  cache.clear();
}

export const SKILLS_CHANGE = 'taw:skills';
const tell = () => { try { window.dispatchEvent(new Event(SKILLS_CHANGE)); } catch { /* no window */ } };

/** INK balance. */
export function getInk() {
  return int0(Number(read(INK_KEY, 0)));
}
/** INK an ascension landing on `starsAfter` pays: 2 + the new ★. */
export function inkForAscend(starsAfter) {
  return INK_PER_ASCEND + int0(starsAfter);
}
export function grantInk(n) {
  write(INK_KEY, getInk() + int0(n));
  tell();
  return getInk();
}
function owned() {
  const o = read(OWNED_KEY, []);
  return Array.isArray(o) ? o : [];
}
export function hasSkill(id) {
  return owned().includes(id);
}
/** A skill's state for `stars`: 'owned' | 'buy' (open + affordable) | 'poor' (open, short of INK) | 'locked' | 'soon'. */
export function skillState(skill, stars) {
  if (hasSkill(skill.id)) return 'owned';
  if (int0(stars) < skill.star) return 'locked';
  if (skill.soon) return 'soon';
  return getInk() >= skill.cost ? 'buy' : 'poor';
}
/** Buy a skill (permanent). Returns { ok, reason? }. */
export function buySkill(id, stars) {
  const sk = SKILLS.find((s) => s.id === id);
  if (!sk) return { ok: false, reason: 'unknown' };
  const st = skillState(sk, stars);
  if (st === 'owned') return { ok: false, reason: 'owned' };
  if (st !== 'buy') return { ok: false, reason: st };
  write(INK_KEY, getInk() - sk.cost);
  write(OWNED_KEY, [...owned(), id]);
  tell();
  return { ok: true };
}

// ---- OVERCHARGE ---------------------------------------------------------------------------------------------------------
function oc() {
  const o = read(OC_KEY, null);
  return o && typeof o === 'object' ? { until: Number(o.until) || 0, ready: Number(o.ready) || 0 } : { until: 0, ready: 0 };
}
/** { phase: 'ready' | 'active' | 'cooldown', left (ms) } at `now`. */
export function overchargeState(now = Date.now()) {
  const o = oc();
  if (now < o.until) return { phase: 'active', left: o.until - now };
  if (now < o.ready) return { phase: 'cooldown', left: o.ready - now };
  return { phase: 'ready', left: 0 };
}
/** Fire it (owned + ready only). Returns true when it started. */
export function startOvercharge(now = Date.now()) {
  if (!hasSkill('overcharge') || overchargeState(now).phase !== 'ready') return false;
  write(OC_KEY, { until: now + OVERCHARGE.activeMs, ready: now + OVERCHARGE.activeMs + OVERCHARGE.cooldownMs });
  tell();
  return true;
}
/** The XP multiplier OVERCHARGE adds right now (×1 when idle). Read on every credited letter — one storage read. */
export function overchargeMult(now = Date.now()) {
  return hasSkill('overcharge') && overchargeState(now).phase === 'active' ? OVERCHARGE.mult : 1;
}
