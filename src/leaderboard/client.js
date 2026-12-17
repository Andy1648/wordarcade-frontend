// client.js — the leaderboard's data layer (STEP 24; Andy A13: username only, no sign-in).
//
// Talks to Supabase over plain fetch + PostgREST (no supabase-js: ~0 bytes of new dependency on the
// menu path). The URL + anon key come from Vite env (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY, set
// in Vercel for Production + Preview); with either missing, the feature is OFF and every call is a
// harmless no-op, so local dev and forks never break.
//
// IDENTITY: no accounts. The browser holds a random SECRET (localStorage taw.lb.secret); the DB
// stores only its SHA-256 and every write goes through a SECURITY DEFINER function that checks it
// (supabase/migrations/001_leaderboard.sql). Lose the secret (clear storage) and the name stays on
// the board, owned by nobody — exactly what a guest handle should do.
import { getRebirths, saveRebirths, storedLevel } from '../progress/xp.js';
// PROGRESSION v3 (SEASON2, default OFF; 022_season2_board.sql): the season-2 client submits econ 13 ONLY when lb_caps
// says season2 (never season-2 numbers onto the season-1 board), reads public.leaderboard_s2 (★ → R → level), and
// backs the save up once the season-2 reset has run (Andy oct17: a second device with the same name started fresh — the
// cloud save was off in season 2 — and its LV 1 push reset the shared board row). lb_rebirth / lb_ascend name season 2
// in the lazy serverRebirth.js.
import { SEASON2, V3 } from '../progress/season.js';
import { GAME_WORD_MODES, masteryWords } from '../progress/mastery.js';
import { perWordRateNow } from '../progress/wins.js';
import { getLetters } from '../progress/letters.js';
import { backupNow, restoreIfAhead, parseRecoveryCode, wipeProgressKeys, localScore, DEV_RESET_NOTICE_KEY, ECON_RPC_VERSION_V10, econRpcArg, resetOutcome, isMissingRpc } from '../save/cloudSave.js';
import { exportSave } from '../save/saveBackup.js';
// lazy: keeps the gzip codec out of the initial bundle (payload ratchet)
const packBlob = async (code) => (await import('../save/cloudCodec.js')).packBlob(code);
import { queueClaim } from '../progress/claims.js';
import { flagOn, flagDefaultOn } from '../lib/featureFlags.js';
import { rankChange, ownDropSince, rivalPing, nextRivalLog, RIVAL_MAX_RANK } from './rival.js';
import { OVERDRIVE_MULT } from '../progress/overdrive.js';
import { installClimbPush } from './climbPush.js';

const RAW_URL = (import.meta.env && import.meta.env.VITE_SUPABASE_URL) || '';
const KEY = (import.meta.env && import.meta.env.VITE_SUPABASE_ANON_KEY) || '';
const BASE = RAW_URL.replace(/\/+$/, '').replace(/\/rest\/v1$/, '');

// THE FLAG. On whenever the env is configured (Production + Preview); off otherwise.
export const LEADERBOARD_ENABLED = !!(BASE && KEY);

const SECRET_KEY = 'taw.lb.secret';
const PROFILE_KEY = 'taw.lb.profile';
export const BOARD_SIZE = 100; // Andy oct28: the TOP 100 (50 oct14, 20 oct13, 10 oct2); anyone below gets a pinned row with their real rank
/** The board's BANDS (Andy oct14 "separators … so people feel special"): a rank's band, or null past the board. */
export const BOARD_BANDS = [{ top: 10, tone: 'gold' }, { top: 25, tone: 'cyan' }, { top: 50, tone: 'violet' }, { top: 100, tone: 'stone' }];
export function rankBand(rank) {
  const r = Number(rank);
  return BOARD_BANDS.find((b) => r >= 1 && r <= b.top) || null;
}
const SUBMIT_EVERY_MS = 30 * 1000;
// THE READ BUDGET (dec16, readBudget.js): my rank is remembered per push, an unchanged push is not re-sent, lb_caps is kept
import { statsSig, samePush, memoRank, memoCaps, readJson, writeJson, RANK_MEMO_KEY, CAPS_KEY } from './readBudget.js';
// the last landed push, THIS page load only: a reload always pushes once (it may be the first after a reset elsewhere)
let lastPushed = null;
// The board view this client reads: the season-2 board (022 — ★ → R → level, econ-13 rows) with the SEASON2 flag.
const BOARD_VIEW = SEASON2 ? 'leaderboard_s2' : 'leaderboard';

function headers() {
  return { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
}

export async function rpc(fn, body, { keepalive = false } = {}) {
  // keepalive (climbPush.js): the request outlives the page (a push sent from pagehide / a hidden tab)
  const r = await fetch(`${BASE}/rest/v1/rpc/${fn}`, { method: 'POST', headers: headers(), body: JSON.stringify(body), ...(keepalive ? { keepalive: true } : {}) });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) {
    let code = (data && data.message) || `http_${r.status}`;
    // a same-name race that reached the unique index (older DB functions) is still "taken"
    if (data && (data.code === '23505' || /duplicate key/i.test(code))) code = 'username_taken';
    const err = new Error(code);
    err.code = code;
    err.status = r.status; // daan oct27: a 4xx is the server's ANSWER (no_profile …), only a 5xx / no response is "offline"
    throw err;
  }
  return data;
}

// ---- local identity --------------------------------------------------------------------------
// STEP 52: the secret is mirrored in a long-lived first-party cookie, so a wipe of localStorage alone
// does not lose the identity the cloud save is tied to.
const SECRET_COOKIE = 'taw_lb';
function readSecretCookie() {
  try {
    const m = document.cookie.match(/(?:^|;\s*)taw_lb=([0-9a-f]{32,64})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}
function writeSecretCookie(s) {
  try {
    document.cookie = `${SECRET_COOKIE}=${s}; max-age=${400 * 24 * 3600}; path=/; samesite=lax; secure`;
  } catch {
    /* no cookies */
  }
}
/** The secret if this browser has one (localStorage, else the cookie) — never mints a new one. */
export function peekSecret() {
  try {
    const s = localStorage.getItem(SECRET_KEY);
    if (s && s.length >= 32) return s;
  } catch {
    /* blocked */
  }
  const c = readSecretCookie();
  if (c) {
    try {
      localStorage.setItem(SECRET_KEY, c);
    } catch {
      /* blocked */
    }
  }
  return c;
}
export function getSecret() {
  try {
    let s = peekSecret();
    if (!s || s.length < 32) {
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      s = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(SECRET_KEY, s);
      // Two tabs minting at once: whichever write landed LAST is the one every later call reads, so
      // re-read rather than trusting the value this tab generated.
      s = localStorage.getItem(SECRET_KEY) || s;
    }
    writeSecretCookie(s);
    return s;
  } catch {
    return null; // storage blocked: the player can still READ the board, just not claim
  }
}

export function getMyProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
    return p && typeof p.username === 'string' ? p : null;
  } catch {
    return null;
  }
}

function saveMyProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ id: p.id, username: p.username })); } catch { /* ignore */ }
}
/** SIGN IN WITH GOOGLE's restore (auth.js, 085): this device now holds `secret` — a NEW device secret the server added
 *  to the signed-in account's board row — and that row's name. Every later call proves the row with it. */
export function adoptSecret(secret, profile) {
  try { localStorage.setItem(SECRET_KEY, secret); } catch { /* blocked */ }
  writeSecretCookie(secret);
  if (profile && profile.id) saveMyProfile(profile);
  boardChecked = false;
  lastSubmit = 0;
}

// ---- what the board shows about me -----------------------------------------------------------
// PV10: the AUTHORITATIVE level (xp.js resolves the v10 shape, converts a legacy one, and ignores a
// stale old-bundle write) — never a raw read of taw.xp.lv.
function readLevel() {
  try {
    return Math.max(1, Math.floor(storedLevel() || 1));
  } catch {
    return 1;
  }
}

/** The numbers this browser reports: level, rebirths, lifetime words + LETTERS (STEP 51), WINS/WORD. */
export function myStats() {
  let words = 0;
  for (const m of GAME_WORD_MODES) words += masteryWords(m) || 0; // WORD RACE included (oct14) — the server's rebirth gate counts these
  let wpw = 0;
  try { wpw = perWordRateNow({ mode: 'word-bomb' }).rate || 0; } catch { wpw = 0; }
  let letters = 0;
  try { letters = getLetters(); } catch { letters = 0; }
  return { level: readLevel(), rebirths: getRebirths() || 0, lifetimeWords: words, lifetimeLetters: letters, winsPerWord: Math.round(wpw * 10) / 10 };
}

// ---- what the DB can do (STEP 51) ------------------------------------------------------------
// supabase/migrations/005_letters_cjk.sql adds LETTERS + Chinese names and a lb_caps() probe. Until
// it is applied the probe 404s and everything below keeps the v1 behaviour (words, ASCII names).
let capsPromise = null;
export function boardCaps() {
  if (!LEADERBOARD_ENABLED) return Promise.resolve({ letters: false, cjk: false });
  if (!capsPromise) {
    const held = memoCaps(readJson(CAPS_KEY), Date.now());
    capsPromise = (held ? Promise.resolve(held) : rpc('lb_caps', {}).then((c) => { if (c && typeof c === 'object') writeJson(CAPS_KEY, { at: Date.now(), c }); return c; }))
      // econ: the p_econ to send (cloudSave econRpcArg) — 12 once 018_rebirth_rush.sql runs, 10 with only 016/017
      // (the version-gated lb_submit3 / lb_save2 / lb_load2 exist), 0 = neither (old RPCs)
      // boardEcon: 017_board_reality.sql — the board views carry `econ` (which economy a row last submitted on)
      .then((c) => ({ letters: !!(c && c.letters), cjk: !!(c && c.cjk), cloud: SEASON2 ? !!(c && c.cloud && c.season2_reset) : !!(c && c.cloud), weekly: !!(c && c.weekly), econ: SEASON2 ? +(c && c.econ2) || 0 : econRpcArg(c && c.econ), boardEcon: !!(c && c.board_econ), season2Reset: SEASON2 && !!(c && c.season2_reset) }))
      .catch(() => ({ letters: false, cjk: false, cloud: false, weekly: false, econ: 0, boardEcon: false }));
  }
  return capsPromise;
}

// ---- API -------------------------------------------------------------------------------------
/** 'ok' | 'shape' | 'blocked' | 'taken' — the server's verdict on a name (no secret needed). */
export async function nameStatus(username) {
  if (!LEADERBOARD_ENABLED) return 'ok';
  return rpc('lb_name_status', { p_username: username });
}

/** Claim (or rename to) `username`. Resolves to the profile; rejects with err.code in
 *  username_taken | username_blocked | username_shape | bad_secret | rate_limited | rename_cooldown
 *  | http_*. Pushes stats at once. */
export async function claimName(username) {
  const secret = getSecret();
  if (!LEADERBOARD_ENABLED || !secret) throw Object.assign(new Error('unavailable'), { code: 'unavailable' });
  const row = await rpc('lb_claim', { p_secret: secret, p_username: username });
  saveMyProfile(row);
  // SIGN IN WITH GOOGLE (085): signed in before there was a name to link — the new name links now (lazy, never awaited)
  try { if (localStorage.getItem('taw.auth')) import('./auth.js').then((m) => m.linkThisDevice()).catch(() => {}); } catch { /* blocked */ }
  lastSubmit = 0;
  const pushed = await submitStats(true);
  // Seed the rank-up baseline with where the claim landed — but only if my stats actually reached
  // the board: a failed push leaves the row at LV1 and would stage a fake "#57 → #3" later.
  if (pushed) {
    const rank = await fetchMyRank();
    if (rank) setLastRank(rank);
  }
  return row;
}

let lastSubmit = 0;
let boardChecked = false; // SEASON2: this page load's save is not behind its own board row (submitStats)
// 021: what the last push carried and whether the DB's 5 s throttle would have taken it — so the server-checked
// rebirth pushes fresh stats only when they changed, and waits out the throttle instead of being silently dropped.
// pushMeta.last = { at, level, rebirths, words, likely } — read (and marked stale) by the lazy serverRebirth.js
export const pushMeta = { last: null };
/** Push my stats if I have a name. Throttled to once per 30 s unless forced; never throws.
 *  021: while a server rebirth is in flight (or one is still unanswered) the push waits for it — a push carrying
 *  the old, lower rebirth count would be read as a RESET and undo the server's rebirth. `internal` = the rebirth
 *  flow's own pre-rebirth push. */
let submitting = null; // the push in flight: a second caller (the end screen's climb + its league line) shares it
export function submitStats(force = false, opts = {}) {
  // keepalive = climbPush's pagehide push: its own request must outlive the page, so it never shares one in flight
  if (opts.internal || opts.keepalive) return submitStatsNow(force, opts);
  if (submitting) return submitting;
  const p = submitStatsNow(force, opts).finally(() => { if (submitting === p) submitting = null; });
  submitting = p;
  return p;
}
async function submitStatsNow(force = false, { internal = false, keepalive = false } = {}) {
  if (!LEADERBOARD_ENABLED || !getMyProfile()) return false;
  // 023 (SEASON2): the season-2 reset's boot check (v3/season2Boot.js) settles first — a push must never carry a
  // pre-wipe save; false = it is wiping and reloading (V3.boot is unset with the flag OFF).
  if (SEASON2 && V3.boot && !(await V3.boot.catch(() => true))) return false;
  if (!internal) {
    // a server rebirth in flight or unanswered (its request id is stored for that whole time — KEEP IN SYNC WITH
    // rebirthFlow.js PENDING_REBIRTH_KEY): settle it first (same id; settle refuses while one is in flight). Loads
    // the rebirth code only now.
    let settled = true;
    try { if (localStorage.getItem('taw.lb.rbreq')) settled = await (await import('./serverRebirth.js')).settlePendingRebirth(); } catch { settled = false; }
    if (!settled) return false;
  }
  const now = Date.now();
  if (!force && now - lastSubmit < SUBMIT_EVERY_MS) return false;
  let s = myStats();
  // the exact numbers the last landed push carried, minutes ago: nothing new to send (dec16 read budget). The rebirth
  // flow's own push (internal) always goes.
  if (!internal && samePush(lastPushed, statsSig((getMyProfile() || {}).id, s, (await boardCaps()).econ), now)) {
    if (SEASON2) import('./showcase.js').then((m) => m.pushShowcase({ rpc, secret: getSecret() })).catch(() => {}); // only sends on a change
    return true;
  }
  lastSubmit = now;
  // SECOND DEVICE (Andy oct17): the name is a device secret every device that holds it shares, so a browser whose save
  // is BEHIND the board row (a fresh device, a wiped one with no cloud copy yet) must not push — the server took a lower
  // push as a RESET and the account looked wiped everywhere. Checked once a page load (boardGuard.js is lazy — off the
  // menu's first load); a failed read skips this push.
  if (SEASON2 && !boardChecked) {
    let ok = false;
    // B3: a row AHEAD on rebirths is adopted (saveRebirths), then the push re-reads the numbers it sends
    try { ok = await (await import('./boardGuard.js')).pushAllowed({ base: BASE, headers: headers(), view: BOARD_VIEW, id: (getMyProfile() || {}).id, local: s, adopt: (n) => saveRebirths(n) }); } catch { ok = false; }
    if (!ok) return false;
    boardChecked = true;
    s = myStats();
  }
  try {
    const caps = await boardCaps();
    // v3 (SEASON2): caps.econ is lb_caps.econ2 = 13 once 022 runs (the season-2 board); before that it is 0 and the
    // old RPCs below are no-ops (016), so season-2 numbers never land on the season-1 board.
    if (caps.econ) {
      // PV10 (016): the version-gated submit — the old lb_submit2 / lb_submit are no-ops once 016 runs.
      await rpc('lb_submit3', {
        p_secret: getSecret(),
        p_level: s.level,
        p_rebirths: s.rebirths,
        p_lifetime_words: s.lifetimeWords,
        p_lifetime_letters: s.lifetimeLetters,
        p_wins_per_word: s.winsPerWord,
        p_econ: caps.econ,
      }, { keepalive });
    } else if (caps.letters) {
      await rpc('lb_submit2', {
        p_secret: getSecret(),
        p_level: s.level,
        p_rebirths: s.rebirths,
        p_lifetime_words: s.lifetimeWords,
        p_lifetime_letters: s.lifetimeLetters,
        p_wins_per_word: s.winsPerWord,
      });
    } else {
      await rpc('lb_submit', {
        p_secret: getSecret(),
        p_level: s.level,
        p_rebirths: s.rebirths,
        p_lifetime_words: s.lifetimeWords,
        p_wins_per_word: s.winsPerWord,
      });
    }
    const p = pushMeta.last;
    // `at` = when the push was ANSWERED (≥ the DB's own now()): stamping the moment it was SENT let a slow first push
    // land < 5 s before the rebirth's own push, which the DB then throttled (e2e season2 @390: "LV 99 / 100").
    pushMeta.last = { at: Date.now(), level: s.level, rebirths: s.rebirths, words: s.lifetimeWords, likely: !p || now - p.at > 5000 };
    // remembered only when the DB's 5 s throttle cannot have swallowed it (a swallowed push must be sent again)
    lastPushed = pushMeta.last.likely ? { sig: statsSig((getMyProfile() || {}).id, s, caps.econ), at: Date.now() } : null;
    // STEP 52: the cloud save rides the same push (throttled to once a minute; never lowers).
    if (caps.cloud) backupNow({ rpc, secret: getSecret(), econ: caps.econ });
    // 031 PROFILES: the card's gear / BASE / POWER ride the push (lazy; only when changed)
    if (SEASON2) import('./showcase.js').then((m) => m.pushShowcase({ rpc, secret: getSecret() })).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

/**
 * THE CLIMB PUSH (climbPush.js, dec12): keep the board row's level / rebirths current while this tab plays: at most one
 * push per 120 s (15 s for the first after a rebirth) and only on a change, visible tab only, plus one keepalive push when the page is hidden. Every push is
 * a plain submitStats (its B3 guards + the server's rules decide). Installed once, after the menu's own mount push.
 */
export function startClimbPush() {
  if (!LEADERBOARD_ENABLED || !getMyProfile() || typeof window === 'undefined') return;
  installClimbPush({
    read: () => ({ level: readLevel(), rebirths: getRebirths() || 0 }),
    // forced: climbPush throttles itself (120 s / 15 s after a rebirth); submitStats' own 30 s client throttle would hold
    // the post-rebirth push back. The B3 guards and the pending-rebirth settle still run (force skips neither).
    push: ({ keepalive }) => submitStats(true, { keepalive: !!keepalive }),
    meta: pushMeta,
  });
}

// ---- 021: SERVER-CHECKED REBIRTH lives in the LAZY ./serverRebirth.js (performRebirth / requestRebirth /
// requestAscend) — only needed when the player rebirths, so it stays out of the menu's eager chunk.

// ---- STEP 52: cloud save ----------------------------------------------------------------------
/**
 * On the menu: if this browser has a secret and the cloud save is AHEAD of local progress, import it
 * and report { restored: true } (the caller reloads). Also re-learns the profile after a wipe.
 */
export async function restoreFromCloud({ restore = true } = {}) {
  if (!LEADERBOARD_ENABLED) return { restored: false }; // (v3: caps.cloud waits for lb_caps.season2_reset — 023's lb_load2 takes econ 13)
  const secret = peekSecret();
  if (!secret) return { restored: false };
  const caps = await boardCaps();
  if (!caps.cloud) return { restored: false };
  // SEASON 2: the reset's boot wipe settles first — a restore imported before it would be wiped right back
  if (SEASON2 && V3.boot && !(await V3.boot.catch(() => true))) return { restored: false };
  const r = await restoreIfAhead({ rpc, secret, restore, econ: caps.econ });
  if (r.id && r.username && !getMyProfile()) saveMyProfile({ id: r.id, username: r.username });
  if (r.resetAll) return obeyDevReset(secret);
  return r;
}

/**
 * 012_admin_reset: the dev set profiles.reset_all for this name. Wipe like Stats → RESET ALL PROGRESS
 * but keep the claim + device secret, then lb_reset_ack stores the fresh save (the one time a LOWER
 * save is accepted), zeroes the board row and clears the flag. Leaves a notice for the reloaded menu.
 * Returns { reset: true } — the caller reloads so every module re-reads zeros. If the ack fails the
 * flag stays set and the next boot repeats this (the wipe is idempotent).
 */
export async function obeyDevReset(secret = peekSecret()) {
  wipeProgressKeys(localStorage, [SECRET_KEY, PROFILE_KEY]);
  let acked = false;
  try {
    const r = await rpc('lb_reset_ack', { p_secret: secret, p_blob: await packBlob(exportSave()), p_score: localScore().toString() });
    acked = !!(r && r.reset);
  } catch {
    acked = false;
  }
  try {
    localStorage.setItem(DEV_RESET_NOTICE_KEY, '1');
  } catch {
    /* blocked */
  }
  return { restored: false, reset: true, acked };
}
/**
 * N2 (Andy oct2): Stats → RESET ALL PROGRESS. With a claimed name the SERVER resets first (014 lb_self_reset — the
 * admin reset path from 012: the cloud save becomes the fresh one, the board row goes to zero) and only THEN is this
 * browser wiped, keeping the name + device secret.
 * daan (oct27): it used to wipe first and, when the server could not be reached, ALSO drop the name, the secret and its
 * cookie — the player lost the account for good (the row was orphaned; the next device had to claim a new name). Now a
 * server that can't be reached ABORTS the reset (nothing is wiped, { aborted: true }); only a server without 014 (the
 * RPC is missing) or a browser with no name falls back to the old local-only reset. Returns { server, aborted? }.
 */
export async function selfReset() {
  const secret = peekSecret();
  const named = !!(secret && LEADERBOARD_ENABLED && getMyProfile());
  let answer = null;
  let error = null;
  if (named) {
    try {
      answer = await rpc('lb_self_reset', { p_secret: secret, p_blob: await packBlob(exportSave(EMPTY_STORAGE)), p_score: '0' });
    } catch (e) {
      error = e;
    }
  }
  const plan = resetOutcome({ named, answer, error });
  if (plan === 'abort') return { server: false, aborted: true };
  if (plan === 'server') {
    wipeProgressKeys(localStorage, [SECRET_KEY, PROFILE_KEY]);
    return { server: true };
  }
  // 'local': the old local-only reset — and the secret's cookie mirror too, or the next boot re-adopts the secret
  // from it and restores the old cloud save (the server never reset it)
  wipeProgressKeys(localStorage, []);
  try {
    document.cookie = `${SECRET_COOKIE}=; max-age=0; path=/; samesite=lax; secure`;
  } catch {
    /* no cookies */
  }
  return { server: false };
}
// a fresh save (what a reset leaves): no keys at all
const EMPTY_STORAGE = { length: 0, key: () => null, getItem: () => null };
/** The one-shot "reset by the dev" notice (set by obeyDevReset before the reload): peek, then clear. */
export function hasDevResetNotice() {
  try {
    return localStorage.getItem(DEV_RESET_NOTICE_KEY) === '1';
  } catch {
    return false;
  }
}
export function clearDevResetNotice() {
  try {
    localStorage.removeItem(DEV_RESET_NOTICE_KEY);
  } catch {
    /* blocked */
  }
}
/** A recovery code typed on a new device: adopt that identity, then restore. */
export async function adoptRecoveryCode(code) {
  const secret = parseRecoveryCode(code);
  if (!secret) return { ok: false, error: 'bad_code' };
  const caps = await boardCaps();
  if (!caps.cloud) return { ok: false, error: 'unavailable' };
  let loaded;
  try {
    loaded = caps.econ ? await rpc('lb_load2', { p_secret: secret, p_econ: caps.econ }) : await rpc('lb_load', { p_secret: secret });
  } catch {
    return { ok: false, error: 'unknown_code' };
  }
  try {
    localStorage.setItem(SECRET_KEY, secret);
  } catch {
    /* blocked */
  }
  writeSecretCookie(secret);
  if (loaded && loaded.id) saveMyProfile({ id: loaded.id, username: loaded.username });
  const r = await restoreIfAhead({ rpc, secret, econ: caps.econ });
  return { ok: true, restored: r.restored, username: loaded && loaded.username };
}

/** The top of the board + (if I have a name and I'm below it) my own row, + the 2 players either side of it (`near`, null
 *  when they did not come along: ask fetchNeighbours). */
// 017: `econ` is selected only once lb_caps says the view has it — and a PostgREST 400 (unknown column, e.g.
// the view was rebuilt by an older migration after 017) falls back to the select without it, for the session.
let keepColBroken = false; // 028 (earned / s1_rank) not on the server yet
let econColBroken = false;
/** True when a board row's wins/word is from the CURRENT economy (or the DB can't say yet — pre-017). */
export function rowEconCurrent(row) {
  if (!row || row.econ === undefined || row.econ === null) return true; // pre-017: no econ column to judge by
  // v11 left WINS untouched, so a row last submitted on v10 still has a current wins/word. Rebirth Rush (econ 12)
  // deliberately keeps this at >= 10: RR wins only go UP (×5^R), so a 10/11 row shows a LOWER, never an inflated,
  // number until its next submit (the "—" exists for stale-high values like XAVI's 1e9); and an RR client on a
  // server without 018 writes RR numbers stamped econ 10, which gating on 12 would hide.
  return Number(row.econ) >= ECON_RPC_VERSION_V10;
}
export async function fetchBoard(limit = BOARD_SIZE) {
  if (!LEADERBOARD_ENABLED) return { rows: [], me: null };
  const caps = await boardCaps();
  // v3: the season-2 board carries ★ (its order is ★ → R → level; 022) and, from 028, `earned` + `s1_rank` (everyone
  // keeps their season-1 place until they earn something; a row that has not earned shows "—")
  const keep = SEASON2 && !keepColBroken ? ',earned,s1_rank' : '';
  const base = `rank,id,username,level,rebirths,lifetime_words,${caps.letters ? 'lifetime_letters,' : ''}wins_per_word${SEASON2 ? ',stars' : ''}`;
  let cols = `${caps.boardEcon && !econColBroken ? `${base},econ` : base}${keep}`;
  // ONE read (dec10): the top rows, my own row AND the places around where I last stood, in one select. Every read of this
  // view ranks the whole board (~1 s on the live DB in dec), and these were four reads, three of them one after another.
  const mine = getMyProfile();
  const one = SEASON2 && mine && mine.id;
  const at = one ? Number(getLastRank()) || 0 : 0;
  const pick = `${one ? `or=(rank.lte.${limit},id.eq.${encodeURIComponent(mine.id)}${at > limit ? `,and(rank.gte.${at - 8},rank.lte.${at + 8})` : ''})&` : ''}order=rank.asc&limit=${one ? limit + 18 : limit}`;
  const read = () => fetch(`${BASE}/rest/v1/${BOARD_VIEW}?select=${cols}&${pick}`, { headers: headers() });
  let r = await read();
  // the database stops a board read at ~3 s (500, code 57014), which a busy moment can reach: ask once more, quietly
  if (r.status >= 500) { await new Promise((ok) => setTimeout(ok, 800)); r = await read(); }
  if (!r.ok && r.status === 400 && keep) {
    keepColBroken = true; // 028 not run yet: 022's view has no earned / s1_rank
    cols = cols.slice(0, -keep.length);
    r = await read();
  }
  if (!r.ok && r.status === 400 && cols !== base) {
    econColBroken = true;
    cols = base;
    r = await read();
  }
  if (!r.ok) throw Object.assign(new Error(`http_${r.status}`), { code: `http_${r.status}` });
  let rows = await r.json();
  let me = null;
  let near = null;
  if (one) {
    const got = rows;
    rows = got.filter((x) => Number(x.rank) <= limit);
    me = got.find((x) => x.id === mine.id && Number(x.rank) > limit) || null;
    const by = (d) => me && got.find((x) => Number(x.rank) === Number(me.rank) + d);
    const [a, b, c, d] = [by(-2), by(-1), by(1), by(2)];
    if (a && b && c && d) near = { above: [a, b], below: [c, d] };
  } else if (mine && mine.id && !rows.some((x) => x.id === mine.id)) {
    const r2 = await fetch(`${BASE}/rest/v1/${BOARD_VIEW}?select=${cols}&id=eq.${encodeURIComponent(mine.id)}`, { headers: headers() });
    if (r2.ok) me = (await r2.json())[0] || null;
  }
  const meRow = mine && mine.id ? me || rows.find((x) => x.id === mine.id) : null;
  if (meRow) noteMyRank(meRow.rank);
  return { rows, me, near };
}

// THE OPEN READ (dec16, lib/screenPreload.js): a press on the menu's board button starts the board's first load — the same
// submit-then-read the screen runs — while its code is still downloading (on Fast 3G the read used to wait 3-4 s behind
// two chunks). The board's first load TAKES that promise (takeBoardOpen), once, so a press is still exactly one read; a
// press that never opened the board expires unused.
const OPEN_READ_MS = 15000;
let openRead = null;
export function prefetchBoardOpen() {
  if (!LEADERBOARD_ENABLED) return;
  if (openRead && Date.now() - openRead.at < OPEN_READ_MS) return;
  const p = submitStats().then(() => fetchBoard());
  p.catch(() => {}); // the screen sees the error when it takes it
  openRead = { at: Date.now(), p };
}
export function takeBoardOpen() {
  const r = openRead;
  openRead = null;
  return r && Date.now() - r.at < OPEN_READ_MS ? r.p : null;
}

/** How many players the all-time board holds (a HEAD count, no rows) — for YOUR row's "TOP n%" (Andy oct17). null when
 *  offline / off / the count fails; never throws. */
export async function fetchBoardCount() {
  if (!LEADERBOARD_ENABLED) return null;
  try {
    const r = await fetch(`${BASE}/rest/v1/${BOARD_VIEW}?select=id`, { method: 'HEAD', headers: { ...headers(), Prefer: 'count=exact' } });
    if (!r.ok) return null;
    const n = Number(String(r.headers.get('content-range') || '').split('/')[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}
/** "TOP n%" for a rank among `total` players: rounded UP, never below 1% (a #1 of 4,000 reads TOP 1%). */
export function topPercent(rank, total) {
  const r = Number(rank); const t = Number(total);
  if (!(r >= 1) || !(t >= 1) || r > t) return null;
  return Math.max(1, Math.ceil((r / t) * 100));
}

/** AROUND YOU (Andy oct14): the rows ranked `span` above and below `rank` on the all-time board — for a player past
 *  the top 20, who is otherwise only ever shown the top. [] when offline / off. */
export async function fetchAround(rank, span = 2) {
  const r0 = Math.floor(Number(rank) || 0);
  if (!LEADERBOARD_ENABLED || r0 < 1) return [];
  const cols = `rank,id,username,level,rebirths,lifetime_words${SEASON2 ? ',stars' : ''}`;
  try {
    const r = await fetch(`${BASE}/rest/v1/${BOARD_VIEW}?select=${cols}&rank=gte.${Math.max(1, r0 - span)}&rank=lte.${r0 + span}&order=rank.asc`, { headers: headers() });
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
}

// ---- BB3: THIS WEEK (013_weekly_board.sql) ------------------------------------------------------
/**
 * A rank-ordered board view + my own row when I am past `limit`. `filter` is extra PostgREST query (e.g. "&econ=eq.13").
 * A failure throws { code: 'http_<status>', status } (the season-2 board reads a 404 as "024 not run yet").
 */
export async function fetchView(view, cols, limit = BOARD_SIZE, filter = '') {
  if (!LEADERBOARD_ENABLED) return { rows: [], me: null };
  const q = `${BASE}/rest/v1/${view}?select=${cols}${filter}`;
  const r = await fetch(`${q}&order=rank.asc&limit=${limit}`, { headers: headers() });
  if (!r.ok) throw Object.assign(new Error(`http_${r.status}`), { code: `http_${r.status}`, status: r.status });
  const rows = await r.json();
  const mine = getMyProfile();
  let me = null;
  if (mine && mine.id && !rows.some((x) => x.id === mine.id)) {
    const r2 = await fetch(`${q}&id=eq.${encodeURIComponent(mine.id)}`, { headers: headers() });
    if (r2.ok) me = (await r2.json())[0] || null;
  }
  return { rows, me };
}
/** The weekly board (words typed this ET week; resets Monday 00:00 ET in the DB) + my own row. */
export function fetchWeekly(limit = BOARD_SIZE) {
  return fetchView('leaderboard_weekly', 'rank,id,username,level,rebirths,week_words', limit);
}

const DOW = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
/** ms until the weekly board resets: the next Monday 00:00 in America/New_York (DST-safe to the hour). */
export function weekResetInMs(now = Date.now()) {
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(now))) parts[p.type] = p.value;
  const since = (((DOW[parts.weekday] || 0) * 24 + Number(parts.hour) % 24) * 60 + Number(parts.minute)) * 60 + Number(parts.second);
  return Math.max(0, 7 * 24 * 3600 - since) * 1000;
}
/** "3D 4H" / "4H 12M" / "12M" — the reset countdown, coarse on purpose. */
export function formatResetIn(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `${d}D ${h}H`;
  if (h > 0) return `${h}H ${m % 60}M`;
  return `${Math.max(1, m)}M`;
}

// ---- STEP 47: pulling players in -------------------------------------------------------------
// The board's order, as a comparator: REBIRTHS desc, then LEVEL desc, then lifetime words desc
// (Andy oct3 19:55 — he ran this view on prod; 017_board_reality.sql carries it). A HYPOTHETICAL
// row (someone not on the board yet) loses every exact tie — the existing row got there first, the
// same rule the view's created_at tiebreak applies. KEEP IN SYNC WITH serverRankFor below.
export function ranksAhead(row, me) {
  const r = Number(row.rebirths) || 0;
  const l = Number(row.level) || 0;
  const w = Number(row.lifetime_words) || 0;
  const mr = Number(me.rebirths) || 0;
  const ml = Number(me.level) || 0;
  const mw = Number(me.lifetimeWords) || 0;
  if (r !== mr) return r > mr;
  if (l !== ml) return l > ml;
  return w >= mw;
}

/** The rank `stats` would take on a board whose top rows are `rows` (null if off the top-N). */
export function hypotheticalRank(rows, stats, size = BOARD_SIZE) {
  let ahead = 0;
  for (const row of rows) if (ranksAhead(row, stats)) ahead += 1;
  const rank = ahead + 1;
  return rank <= size ? rank : null;
}

const PROMPT_SESSION_KEY = 'taw.lb.promptShown'; // seen ON SCREEN this session
const PROMPT_CHECKED_KEY = 'taw.lb.promptChecked'; // the one board read this session already happened
const PROMPT_DISMISS_KEY = 'taw.lb.promptDismiss'; // { n, at } across sessions
const DISMISS_BACKOFF_MS = 7 * 24 * 3600 * 1000;
/** May the end-screen claim prompt run at all right now? (once per session; 3 ✕ → quiet for a week) */
export function claimPromptAllowed() {
  try {
    if (sessionStorage.getItem(PROMPT_SESSION_KEY) === '1') return false;
    if (sessionStorage.getItem(PROMPT_CHECKED_KEY) === '0') return false; // checked: off the board
    const d = JSON.parse(localStorage.getItem(PROMPT_DISMISS_KEY) || 'null');
    if (d && d.n >= 3 && Date.now() - d.at < DISMISS_BACKOFF_MS) return false;
    return true;
  } catch {
    return false; // no session storage → we can't keep "once per session", so never
  }
}
// The session's one board read, cached: the rank it found, or '0' for "not on the top N / failed".
function cachedPromptRank() {
  try { const v = sessionStorage.getItem(PROMPT_CHECKED_KEY); return v == null ? undefined : Number(v) || null; } catch { return null; }
}
function cachePromptRank(rank) {
  try { sessionStorage.setItem(PROMPT_CHECKED_KEY, String(rank || 0)); } catch { /* ignore */ }
}
export function markClaimPromptSeen() {
  try { sessionStorage.setItem(PROMPT_SESSION_KEY, '1'); } catch { /* ignore */ }
}
export function noteClaimPromptDismissed() {
  try {
    const d = JSON.parse(localStorage.getItem(PROMPT_DISMISS_KEY) || 'null') || { n: 0, at: 0 };
    const fresh = Date.now() - d.at >= DISMISS_BACKOFF_MS;
    localStorage.setItem(PROMPT_DISMISS_KEY, JSON.stringify({ n: (fresh && d.n >= 3 ? 0 : d.n) + 1, at: Date.now() }));
  } catch { /* ignore */ }
}

/** The PostgREST `or=` filter for "rows ranked ahead of (rebirths, level, words)" — ranksAhead, server-side. */
export function rankAheadFilter(rb, l, w) {
  return `(rebirths.gt.${rb},and(rebirths.eq.${rb},level.gt.${l}),and(rebirths.eq.${rb},level.eq.${l},lifetime_words.gte.${w}))`;
}

/**
 * The TRUE rank `stats` would take on the live board — counted on the SERVER (how many rows rank
 * ahead under the view's order: rebirths, then level, then words; an exact tie goes to the existing
 * row), so it is right past the visible top 10 (Andy oct2 LB10). null when offline.
 */
export async function serverRankFor(stats) {
  if (!LEADERBOARD_ENABLED || !stats) return null;
  const w = Math.max(0, Math.floor(Number(stats.lifetimeWords) || 0));
  const l = Math.max(1, Math.floor(Number(stats.level) || 1));
  const rb = Math.max(0, Math.floor(Number(stats.rebirths) || 0));
  const or = rankAheadFilter(rb, l, w);
  try {
    const r = await fetch(`${BASE}/rest/v1/${BOARD_VIEW}?select=id&or=${encodeURIComponent(or)}`, {
      method: 'HEAD',
      headers: { ...headers(), Prefer: 'count=exact' },
    });
    if (!r.ok) return null;
    const total = Number(String(r.headers.get('content-range') || '').split('/')[1]);
    return Number.isFinite(total) ? total + 1 : null;
  } catch {
    return null;
  }
}

/** The rank this browser's stats would claim right now — TRUE past the top 10 — or null (claimed
 *  already / offline). Never throws. */
export async function rankIfClaimed() {
  if (!LEADERBOARD_ENABLED || getMyProfile()) return null;
  // ONE rank read per session: a prompt that rendered below the fold and was never scrolled to can
  // come back on the next end screen with the cached rank, without asking the server again.
  const cached = cachedPromptRank();
  if (cached !== undefined) return cached;
  cachePromptRank(0); // claim the read before it starts (a second end screen mid-fetch won't refetch)
  try {
    const stats = myStats();
    let rank = await serverRankFor(stats);
    if (rank == null) {
      // the count endpoint failed: estimate from the top rows (a rank past them is unknown, not "unranked")
      const { rows } = await fetchBoard();
      rank = hypotheticalRank(rows, stats);
    }
    cachePromptRank(rank);
    return rank;
  } catch {
    return null;
  }
}

/** My current rank on the live board (claimed players only), or null. READ BUDGET (dec16): waits for a push in flight,
 *  then answers from the memo when it was read after that same push and is under RANK_FRESH_MS; two callers at once
 *  share one read. `fresh` forces the read (a remembered rank is never wrong by more than a few minutes of others). */
let rankReading = null;
export async function fetchMyRank({ fresh = false } = {}) {
  const mine = getMyProfile();
  if (!LEADERBOARD_ENABLED || !mine || !mine.id) return null;
  if (submitting) await submitting.catch(() => {});
  const pushed = lastPushed;
  const sig = (pushed && pushed.sig) || '';
  if (!fresh) {
    const held = memoRank(readJson(RANK_MEMO_KEY), { id: mine.id, sig, now: Date.now() });
    if (held) return held;
  }
  if (rankReading) return rankReading;
  rankReading = (async () => {
    try {
      let rank = await myRankRpc(mine.id);
      if (rank === undefined) {
        const r = await fetch(`${BASE}/rest/v1/${BOARD_VIEW}?select=rank&id=eq.${encodeURIComponent(mine.id)}`, { headers: headers() });
        if (!r.ok) return null;
        const row = (await r.json())[0];
        rank = row ? Number(row.rank) : null;
      }
      if (rank) writeJson(RANK_MEMO_KEY, { id: mine.id, sig, rank, at: Date.now() });
      noteRankAnswer(mine.id, rank); // a real answer (a rank, or 'not on the board') - not a failed read
      return rank;
    } catch {
      return null;
    } finally {
      rankReading = null;
    }
  })();
  return rankReading;
}
// 099 (rank cache): public.lb_my_rank counts my LIVE row against the cached board - fresh right after my own push, with
// no whole-board window. undefined = not there (099 not run, or a missing-function answer in the last 30 min): read the
// view instead.
const NO_MY_RANK_KEY = 'taw.lb.noMyRank';
async function myRankRpc(id) {
  if (!SEASON2) return undefined;
  const no = readJson(NO_MY_RANK_KEY);
  if (no && Date.now() - Number(no.at) < 30 * 60 * 1000) return undefined;
  try {
    const v = await rpc('lb_my_rank', { p_id: id });
    if (v === null) return null; // hidden / not on the board
    const n = typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v)) ? Number(v) : NaN;
    return n > 0 ? n : undefined; // anything but a rank: not the 099 function, read the view
  } catch (e) {
    if (isMissingRpc(e)) writeJson(NO_MY_RANK_KEY, { at: Date.now() });
    return undefined;
  }
}
/** The board read itself saw my row: that is a rank read too (the memo takes it, no extra read). */
function noteMyRank(rank) {
  const mine = getMyProfile();
  const r = Number(rank);
  if (!mine || !mine.id || !(r > 0)) return;
  noteRankAnswer(mine.id, r);
  const pushed = lastPushed;
  writeJson(RANK_MEMO_KEY, { id: mine.id, sig: (pushed && pushed.sig) || '', rank: r, at: Date.now() });
}

const LAST_RANK_KEY = 'taw.lb.lastRank';
const RANK_NEWS_KEY = 'taw.lb.rankNews';
// H2a: where an UNSEEN rise started. The menu's checkRankUp moves lastRank to the new rank, so by the
// time the board opens lastRank already equals it — this keeps the "from" for the board's ▲N slide.
// Held until the board has LOADED (the oldest unseen rank wins, so two rises read as one bigger one).
// It is independent of the trophy's news flag: the menu clears that flag the moment the trophy is
// tapped, before the board has read anything, so the board must not depend on it.
const RANK_FROM_KEY = 'taw.lb.rankFrom';
// Bumped every time the board is opened. A checkRankUp that STARTED before an open must not write
// when it lands after it — or a stale result would re-raise the news / rankFrom the board just
// consumed, and the next open would replay the same ▲N.
let boardSeenEpoch = 0;
export function markBoardSeen() { boardSeenEpoch += 1; }
export function getBoardSeenEpoch() { return boardSeenEpoch; }
export function getRankFrom() {
  try { const n = Number(localStorage.getItem(RANK_FROM_KEY)); return Number.isFinite(n) && n > 0 ? n : null; } catch { return null; }
}
export function clearRankFrom() {
  try { localStorage.removeItem(RANK_FROM_KEY); } catch { /* ignore */ }
}
/**
 * The board's rank move since it was last opened: { from, to } when `now` is better than the rank the
 * player last SAW (the pending rankFrom, else lastRank), else null. Pure read — the caller stores.
 */
export function rankMoveSinceSeen(now) {
  const to = Number(now);
  if (!Number.isFinite(to) || to <= 0) return null;
  const from = getRankFrom() || getLastRank();
  return from && to < from ? { from, to } : null;
}
export function getLastRank() {
  try { const n = Number(localStorage.getItem(LAST_RANK_KEY)); return Number.isFinite(n) && n > 0 ? n : null; } catch { return null; }
}
export function setLastRank(n) {
  try { if (Number.isFinite(n) && n > 0) { localStorage.setItem(LAST_RANK_KEY, String(n)); localStorage.removeItem(UNRANKED_KEY); emitRank(); } } catch { /* ignore */ }
}

// RANK STATUS (dec16 first-paint sweep): the menu plate and the profile showed UNRANKED on a first visit until the first rank
// read landed - a claimed player who is ranked read as unranked for a moment. Now they show a neutral '…' while PENDING:
//   'known'   - a rank is cached (lastRank) or answered;
//   'none'    - no claimed name / no board, or the board ANSWERED 'not on it' (cached per profile across reloads);
//   'pending' - a claimed player whose first answer has not come (a failed read stays pending: it is not an answer).
// No read of its own: fetchMyRank's read (the read budget above) and the board read (noteMyRank) answer it.
const UNRANKED_KEY = 'taw.lb.unranked';
// the plate / profile re-render on it (they read rankStatus / getLastRank at render; nothing else re-renders an idle menu)
function emitRank() { try { window.dispatchEvent(new Event('taw:rank')); } catch { /* no window */ } }
/** Re-render hook for anything that shows rankStatus / getLastRank: calls fn when a rank answer lands. */
export function onRankAnswer(fn) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('taw:rank', fn);
  return () => window.removeEventListener('taw:rank', fn);
}
function noteRankAnswer(id, rank) {
  const r = Number(rank);
  // a rank: lastRank is stored by its own callers (checkRankUp measures a rise FROM the old one first), so only the
  // unranked memo is dropped here
  if (r > 0) { try { localStorage.removeItem(UNRANKED_KEY); } catch { /* blocked */ } emitRank(); return; }
  try { localStorage.setItem(UNRANKED_KEY, String(id)); } catch { /* blocked */ }
  emitRank();
}
export function rankStatus() {
  const mine = getMyProfile();
  if (!LEADERBOARD_ENABLED || !mine || !mine.id) return 'none';
  if (getLastRank()) return 'known';
  try { if (localStorage.getItem(UNRANKED_KEY) === String(mine.id)) return 'none'; } catch { /* blocked */ }
  return 'pending';
}
export function hasRankNews() {
  try { return localStorage.getItem(RANK_NEWS_KEY) === '1'; } catch { return false; }
}
export function setRankNews(on) {
  try { if (on) localStorage.setItem(RANK_NEWS_KEY, '1'); else localStorage.removeItem(RANK_NEWS_KEY); } catch { /* ignore */ }
}

/**
 * Menu-mount check: compares my live rank with the last one this browser saw. Returns
 * { from, to } when it IMPROVED (and raises the trophy-badge flag), else null. Stores the new rank
 * either way, so a drop never shows a moment and the next rise is measured from the truth.
 */
export async function checkRankUp(epoch = boardSeenEpoch) {
  const now = await fetchMyRank();
  if (!now) return null;
  // the board was opened since this check began: it already took the baseline; this result is stale
  if (epoch !== boardSeenEpoch) return null;
  const before = getLastRank();
  const prev = getRankBaseline();
  const cur = { rb: getRebirths() || 0, lv: readLevel() };
  const up = applyRankCheck(now);
  setRankBaseline(cur); // every check re-baselines: a rebirth is measured against the visit before it
  if (up) return up;
  return rivalCheck({ before, now, prev, cur, epoch });
}

// ---- extensions-spec a: RIVAL PINGS (dormant, flagOn('rival')) ------------------------------------
// A DROP names who passed you — one extra board read, only on a drop that could ping. Never across my own
// rebirth / reset (the board ranks rebirths, then level: either moves me on its own, not a pass).
const LAST_RB_KEY = 'taw.lb.lastRb';
const LAST_LV_KEY = 'taw.lb.lastLv';
const RIVAL_LOG_KEY = 'taw.lb.rival'; // { day, n, last } — 3 a day, never the same passer twice in a row
export function getRankBaseline() {
  try {
    const rb = localStorage.getItem(LAST_RB_KEY);
    const lv = localStorage.getItem(LAST_LV_KEY);
    if (rb == null || lv == null) return null;
    return { rb: Number(rb), lv: Number(lv) };
  } catch {
    return null;
  }
}
export function setRankBaseline({ rb, lv }) {
  try {
    localStorage.setItem(LAST_RB_KEY, String(Number(rb) || 0));
    localStorage.setItem(LAST_LV_KEY, String(Number(lv) || 1));
  } catch { /* ignore */ }
}
function readRivalLog() {
  try { return JSON.parse(localStorage.getItem(RIVAL_LOG_KEY) || 'null'); } catch { return null; }
}
function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** The `n` rows ranked just below `rank` on the live board - the players you just passed (the end screen's climb, nov2).
 *  [] on any failure. One GET. */
export async function fetchRowsBelow(rank, n = 2) {
  if (!LEADERBOARD_ENABLED) return [];
  try {
    const r = await fetch(`${BASE}/rest/v1/${BOARD_VIEW}?select=rank,id,username&rank=gt.${Number(rank)}&order=rank.asc&limit=${Number(n)}`, { headers: headers() });
    return r.ok ? (await r.json()) || [] : [];
  } catch {
    return [];
  }
}
/** YOUR NEIGHBOURHOOD past the board (Andy nov2: "2 above, you, 2 below"): the `n` players ranked just above and just
 *  below `rank`, each list in board order (best first), never me. { above: [], below: [] } on any failure. One GET. */
export async function fetchNeighbours(rank, n = 2) {
  const out = { above: [], below: [] };
  if (!LEADERBOARD_ENABLED) return out;
  const mine = getMyProfile();
  const cols = `rank,id,username,level,rebirths,lifetime_words${SEASON2 ? ',stars' : ''}`;
  const r0 = Number(rank);
  try {
    // one read for both sides (dec10: each read of this view ranks the whole board): the ranks are gapless, so the players
    // around me are a rank range; one spare each side covers me having moved a place since
    const r = await fetch(`${BASE}/rest/v1/${BOARD_VIEW}?select=${cols}&rank=gte.${Math.max(1, r0 - n - 1)}&rank=lte.${r0 + n + 1}&order=rank.asc`, { headers: headers() });
    const rows = r.ok ? ((await r.json()) || []).filter((x) => !mine || x.id !== mine.id) : [];
    out.above = rows.filter((x) => Number(x.rank) < r0).slice(-n);
    out.below = rows.filter((x) => Number(x.rank) > r0).slice(0, n);
  } catch { /* offline: nobody to show */ }
  return out;
}
/** The row just above `rank` on the live board (not me), or null. One GET. */
export async function fetchRowAbove(rank) {
  if (!LEADERBOARD_ENABLED) return null;
  const mine = getMyProfile();
  try {
    const r = await fetch(`${BASE}/rest/v1/${BOARD_VIEW}?select=rank,id,username,level,rebirths${SEASON2 ? ',stars' : ''}&rank=lt.${Number(rank)}&order=rank.desc&limit=2`, { headers: headers() });
    if (!r.ok) return null;
    const rows = await r.json();
    return (rows || []).find((x) => !mine || x.id !== mine.id) || null;
  } catch {
    return null;
  }
}
/** { kind: 'passed', name, from, to, levels } when a rival ping should show, else null. Records it. */
export async function rivalCheck({ before, now, prev, cur, epoch = boardSeenEpoch }) {
  if (!flagDefaultOn('rival')) return null; // Andy oct14: ON for everyone (real players only — static bots never pass you)
  // cheap guards first: no board read unless this drop could ping
  if (rankChange(before, now) !== 'drop' || ownDropSince(prev, cur) || now > RIVAL_MAX_RANK) return null;
  const passer = await fetchRowAbove(now);
  if (epoch !== boardSeenEpoch) return null;
  const today = localDay();
  const ping = rivalPing({ before, now, prev, cur, passer, log: readRivalLog(), today });
  if (!ping) return null;
  try { localStorage.setItem(RIVAL_LOG_KEY, JSON.stringify(nextRivalLog(readRivalLog(), ping.name, today))); } catch { /* ignore */ }
  return { kind: 'passed', ...ping };
}

/** The storage half of checkRankUp, given the live rank (exported for the unit test). */
export function applyRankCheck(now) {
  const before = getLastRank();
  setLastRank(now);
  if (before && now < before) {
    try { if (!getRankFrom()) localStorage.setItem(RANK_FROM_KEY, String(before)); } catch { /* ignore */ }
    setRankNews(true);
    return { from: before, to: now };
  }
  return null;
}

// ---- STEP 61: redeem codes ---------------------------------------------------------------------
// Codes live server-side (supabase/migrations/007_redeem_codes.sql): Andy adds rows in the Table
// Editor; the server checks expiry, the use cap and one-per-player. A redeemed code's wins do NOT
// land directly — they queue as a claim (Andy oct2: everything outside a game is CLAIMED), so the
// REWARDS badge lights and the player taps it in.
// Returns { ok: true, code, wins, label } or { ok: false, reason } where reason is one of
// bad_code / expired / used_up / already_redeemed / rate_limited / not_ready (007 not applied) /
// offline.
export const REDEEM_REASONS = {
  bad_code: "THAT CODE DOESN'T EXIST",
  expired: 'THAT CODE HAS EXPIRED',
  used_up: 'THAT CODE HAS BEEN USED UP',
  already_redeemed: 'YOU ALREADY REDEEMED THAT CODE',
  rate_limited: 'TOO MANY TRIES — WAIT AN HOUR',
  not_ready: 'CODES AREN’T SWITCHED ON YET',
  offline: 'COULDN’T REACH THE SERVER — TRY AGAIN',
  need_name: 'CLAIM A NAME ON THE LEADERBOARD FIRST', // 035: a TESTER code flags a named player
};
export function normaliseCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
}
export async function redeemCode(raw) {
  const code = normaliseCode(raw);
  if (code.length < 3) return { ok: false, reason: 'bad_code' };
  if (!LEADERBOARD_ENABLED) return { ok: false, reason: 'not_ready' };
  const secret = getSecret();
  if (!secret) return { ok: false, reason: 'offline' };
  let res;
  try {
    res = await rpc('lb_redeem', { p_secret: secret, p_code: code });
  } catch (e) {
    const m = String((e && e.code) || '');
    if (/rate_limited/.test(m)) return { ok: false, reason: 'rate_limited' };
    if (/lb_redeem|PGRST202|http_404|Could not find the function/i.test(m)) return { ok: false, reason: 'not_ready' };
    return { ok: false, reason: 'offline' };
  }
  if (!res || res.error) return { ok: false, reason: (res && REDEEM_REASONS[res.error] && res.error) || 'bad_code' };
  // R10 (migration 010): a code may be a BOOST (×boost_mult on every mode for boost_min minutes) and a
  // wins code may be PER-LEVEL (wins × the player's level at claim). Before 010 runs the response has
  // none of these fields and this is exactly the old wins code. Floats are fine (no-caps).
  const wins = Math.max(0, Number(res.wins) || 0);
  const label = String(res.label || res.code).toUpperCase();
  // Andy oct10 (migration 030): a GEMS code pays gems now; an OVERDRIVE code starts OVERDRIVE (season 2's
  // OVERDRIVE is a BOOST timer — the same door the shop's OVERDRIVE card uses) for boost_min minutes.
  if (res.kind === 'gems') {
    const gems = Math.max(0, Math.floor(Number(res.gems) || 0));
    queueClaim({ id: `code:${res.code}`, kind: 'gemcode', label: `GEMS — ${label}`, amount: 0, meta: { gems } });
    return { ok: true, code: res.code, kind: 'gems', gems, wins: 0, label: res.label || res.code };
  }
  // 035: a TESTER code (the op code — it lives only in the redeem_codes table, never in this bundle) flagged this
  // player is_tester on the server; nothing to grant here
  if (res.kind === 'tester') return { ok: true, code: res.code, kind: 'tester', wins: 0, label: res.label || res.code };
  if (res.kind === 'overdrive') {
    const min = Number(res.boost_min) > 0 ? Number(res.boost_min) : 5;
    queueClaim({ id: `code:${res.code}`, kind: 'boost', label: `OVERDRIVE — ${label}`, amount: 0, meta: { mult: OVERDRIVE_MULT, min, od: true } });
    return { ok: true, code: res.code, kind: 'overdrive', mult: OVERDRIVE_MULT, min, wins: 0, label: res.label || res.code };
  }
  if (res.kind === 'boost') {
    const mult = Number(res.boost_mult) > 1 ? Math.floor(Number(res.boost_mult)) : 3;
    const min = Number(res.boost_min) > 0 ? Number(res.boost_min) : 10;
    queueClaim({ id: `code:${res.code}`, kind: 'boost', label: `BOOST — ${label}`, amount: 0, meta: { mult, min } });
    return { ok: true, code: res.code, kind: 'boost', mult, min, wins: 0, label: res.label || res.code };
  }
  const perLevel = res.per_level === true;
  queueClaim({ id: `code:${res.code}`, kind: 'code', label: `CODE — ${label}`, amount: wins, meta: perLevel ? { perLevel: true } : undefined });
  return { ok: true, code: res.code, wins, perLevel, label: res.label || res.code };
}

/** 050 TITLES: re-send the showcase now (the player just picked a title on their profile card). Lazy, best-effort. */
export function pushShowcaseNow() {
  if (!SEASON2) return;
  import('./showcase.js').then((m) => m.pushShowcase({ rpc, secret: getSecret() })).catch(() => {});
}

