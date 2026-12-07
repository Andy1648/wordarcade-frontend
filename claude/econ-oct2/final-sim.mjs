#!/usr/bin/env node
// final-sim.mjs — PROGRESSION v4 "SIMPLE" (Andy Oct 7 23:20: games pay WINS only, wins buy POWER, POWER gives more XP
// a KEY — the menu is the only XP source) on top of FINAL v3 (claude/progression-FINAL.md v3, Andy Oct 7 21:27) on the REAL
// modules — the CI port of claude/progression-final-sim.py (v2's structure; v3 changed constants only). Turns the
// SEASON2 flag on before the economy loads, so every number comes from the shipped code behind the flag:
//   game letters → letterXp.creditLetterXp (v4: 0 XP — only OVERDRIVE's play clock; the HARD CHECK asserts the game
//     share never moves the bar); wins → wins.awardWordXp + wins.bankWordWins; KEY → shop.buyKeyPower (×2^T, 150 × 5^T
//     wins); menu keys → xp.xpPerInput (v4: the FULL 1 × 2^T × 3^R a key, ANY key, no cap) through xp.creditXp;
//   every rebirth → the app's client flow (rebirthFlow.performRebirth, season 2) against the JS model of the server
//     (rebirthRules.decideRebirth + finalRules.decideSubmitFinal on an in-memory econ-13 row, on the sim clock) — so the
//     12-an-hour pace cap and the LV 18 + 20·R → LV 1 rule are the real ones (029).
//
//   node claude/econ-oct2/final-sim.mjs                 # all bots, 10 h, table + HARD CHECK, exit 1 on any miss
//   node claude/econ-oct2/final-sim.mjs --hours=4 --bots=median,fast --no-gate
//   node claude/econ-oct2/final-sim.mjs --quests=off|real|max   # QUESTS (nov13, progression phase 1) — default real
//
// QUESTS (progress/quests.js, the shipped pure engine): the bot's own day is dealt (3 dailies + the weekly, seeded per
// bot), every game word / run / finished game (a RUN_WORDS run = one game, won half the time vs one rival) is folded in,
// and every finish is PAID the way questsLive pays it — +50% of that game's wins (capped at 2× the daily average) through
// wins.grantWins, + XP_FRAC of the current level's bar through xp.creditXp. `real` = only what the bot's play finishes
// (the sim plays ONE mode, so a quest for another mode never finishes — a floor); `max` = every daily finishes by the
// day's 2nd / 5th / 10th game and the weekly by the week's 30th (the ceiling: a player who clears every quest every day).
// The HARD CHECK below runs on whichever mode is chosen; CI runs `real` (what ships for a one-mode player) and prints
// the `max` R1 / R3 / R5 beside it as a report line.
//
// ----------------------------------------------------------------------------- MODEL (the python's, stated)
// BOTS: lpm_game · wpm_game · share of play in games (unchanged) + v4's MENU keys a minute, typed BETWEEN games over the
//   whole session (Andy 23:20): casual 60 · 8 · 60% + 20/min | median 100 · 14 · 70% + 60/min | fast 160 · 26 · 75% +
//   150/min | menu masher 0 · 0 · 0% + 500/min
// GAMES: FUSE (MODE ×1, no rarity/combo weight) with FRENZY off; real words of mean length 5.5 (the python's ×1.1 =
//   length/5); every typed game letter pays ×1 (the python credits lpm_game × 10 × KEY × 3^R).
// MENU: ANY key at the full rate (xpPerInput) at the bot's menu keys / min (mkpm), every step, on top of the game share.
// STEP: 10 s (python: 5 s) — game, menu, then the menu return (KEY greedily, REBIRTH whenever the level reaches the gate).
// NO MARKS, no rolls, no gems spent, no boosts, no OVERDRIVE, no achievements (the md: "no marks/overdrive").
// SPAMMER: the median's exact dice, plus every 10 min 1,000 rebirth calls through the client flow (half at once, half in a
//   row) and a replay of every old request id straight at the server — must end exactly level with the median.
// HARD CHECK (exit 1 → CI fails): every doc-table cell (R1 / R3 / R5 first times, the R reached at 10 h) within ±20%
//   (a "—" cell: not reached before 75% of the horizon; a range cell R6–R7: ±20% of its nearest end). MEDIAN R1 = Andy's
//   18–25 min hold (v3.1); every other cell = the v3.1 sim table (regression guards); FAST ≤ 2.5× the median's pace to every milestone both reach;
//   SPAMMER's final R / level = the median's; no server grant below the v3 gate, not to LV 1, > 1 per call, or by a
//   replay; no ascension (the R10 gate is far past the 10 h horizon — claude/ascension/ascend-sim.mjs measures the climbs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

globalThis.location = { search: '?season2=1' }; // BEFORE any economy module loads (season.js reads it once)

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] ?? true] : [a, true];
}));
const SRC = path.resolve(process.env.SIM_SRC || args.src || path.join(HERE, '..', '..', 'src'));
const HOURS = Number(args.hours) || 10;
const TAG = typeof args.tag === 'string' ? args.tag : 'final';
const GATE = !args['no-gate'];
// The mode every game word is played in. The table was cut on FUSE at MODE ×1; FUSE pays ×6 since Andy oct13 (the
// LV50 lock pays), so the baseline is now an UNGATED ×1 mode — the same numbers the table was cut on. --mode=fuse etc.
const SIM_MODE = typeof args.mode === 'string' ? args.mode : 'category-blitz';
const QUESTS_MODE = ['off', 'real', 'max'].includes(args.quests) ? args.quests : 'real';

// ----------------------------------------------------------------------------- STORAGE SHIM + CLOCK
function makeStore() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}
globalThis.localStorage = makeStore();
const T0 = Date.UTC(2026, 9, 7, 14);
let SIM_NOW = T0;
Date.now = () => SIM_NOW;
globalThis.performance = { now: () => SIM_NOW };

const imp = (rel) => import(pathToFileURL(path.join(SRC, rel)).href);
const SEASON = await imp('progress/season.js');
if (!SEASON.SEASON2) throw new Error('final-sim: the SEASON2 flag did not turn on');
await imp('progress/v3/install.js');
const XP = await imp('progress/xp.js');
const WINS = await imp('progress/wins.js');
const SHOP = await imp('progress/shop.js');
const STARS = await imp('progress/stars.js');
const LX = await imp('progress/letterXp.js');
const GXP = await imp('progress/gameXp.js'); // oct21 GAME XP: the ledger of XP accepted game words credited
const LUCK = await imp('progress/luck.js');
const ECON = await imp('progress/v3/econ.js');
const STORE = await imp('progress/v3/store.js');
const RBRULES = await imp('leaderboard/rebirthRules.js');
const RBFLOW = await imp('leaderboard/rebirthFlow.js');
const FRULES = await imp('leaderboard/finalRules.js');
const QUESTS = await imp('progress/quests.js'); // QUESTS (nov13): the shipped pure engine

// ----------------------------------------------------------------------------- WORDS
const readWords = (f) => fs.readFileSync(path.join(SRC, 'solo', f), 'utf8').split(/\s+/).filter(Boolean);
const recall = readWords('words.recall.txt');
const GAME_POOL = new Map(); // length → words (top 9k)
for (const w of recall.slice(0, 9000)) {
  if (!/^[a-z]+$/.test(w) || w.length < 3 || w.length > 12) continue;
  if (!GAME_POOL.has(w.length)) GAME_POOL.set(w.length, []);
  GAME_POOL.get(w.length).push(w);
}

// ----------------------------------------------------------------------------- THE FINAL v3 TABLE (md "Sim", minutes)
const H = 60;
// v4 "SIMPLE" (Andy Oct 7 23:20): XP from MENU keys only (full rate), games pay wins only. Gate 18 + 20R → 15 + 18R (the
// floor Andy allowed) to bring the median's first rebirth from 31.8 min back into 18–25; POWER cost unchanged. Every row
// is the v4 sim table (regression guards); the median's R1 is also held to 18–25 min below.
// oct20 NO RANDOM OVERDRIVE (Andy: "i dont want it to randomly appear", then "no need for random overdrive - just get
// rid of it" — he chose the slower pace over a compensating boost): the random ×5 for 5 min every 30–60 min of play is
// gone, so the later rebirths are re-baselined to the measured run — casual R3 5.81 → 6.70 h, median R3 137.3 → 151.8
// min and R5 8.91 h → past 10 h (R4 at 10 h), fast R5 3.75 → 4.61 h. R1 is unchanged for every bot.
// oct21 GAME XP (Andy: "fine with games giving xp … start noticeably less than spamming keys … we can afford under but
// not over"): an ACCEPTED game word now pays GAME_WORD_XP_SHARE (0.2) menu keys a letter — 1 key for a 5-letter word.
// Re-baselined to the measured run at 0.2 (0.4 put casual R1 −29 %, 0.25 −21 %): casual R1 60 → 49.5 min, R3 6.70 →
// 5.83 h; median R1 21.5 → 19.0 min (still inside the 18–25 hold), R3 151.8 → 131.2 min, R5 9.49 h (R5 at 10 h);
// fast R1 9.3 → 8.5 min, R3 62.8 → 56.8 min, R5 4.61 → 4.15 h. The game share of all XP is held under
// GAME_XP_MAX_SHARE below, so a later change cannot quietly turn games into the main XP source.
const FINAL = {
  casual: { R1: 49.5, R3: 5.83 * H, R5: null, END: 3 },
  median: { R1: 19.0, R3: 131.2, R5: 9.49 * H, END: 5 }, // R1 held at 18–25 min (Andy 22:31 / 23:20)
  fast: { R1: 8.5, R3: 56.8, R5: 4.15 * H, END: 8 }, // END 6 → 8 (Andy oct13): the R5 JACKPOT ×15 speeds R6+ on purpose
  // 074 (Andy oct28 "people deserve to rebirth if they can rebirth"): no game-words gate, so the 0-game menu masher
  // rebirths on level alone (was null / END 0 under 035/037's words gate)
  menu: { R1: 8.2, R3: 3.45 * H, R5: null, END: 3 },
};
const BOTS = [
  { id: 'casual', lpm: 60, wpm: 8, mkpm: 20, game: 0.6, seed: 1 },
  { id: 'median', lpm: 100, wpm: 14, mkpm: 60, game: 0.7, seed: 2 },
  { id: 'fast', lpm: 160, wpm: 26, mkpm: 150, game: 0.75, seed: 3 },
  { id: 'menu', lpm: 0, wpm: 0, mkpm: 500, game: 0, seed: 4 },
  { id: 'spammer', lpm: 100, wpm: 14, mkpm: 60, game: 0.7, seed: 2, spam: true },
];
const TOL = 0.2;
const PACE_LIMIT = 2.5; // v4: was 2 — FAST types 150 menu keys/min vs the median's 60 (Andy's bot spec), and keys are now the only XP
const MEDIAN_R1_MIN = 18; // v3.1: the median's first rebirth, minutes (Andy Oct 7 22:31)
const MEDIAN_R1_MAX = 25;
const SPAM_EVERY_MIN = 10;
const SPAM_CALLS = 1000;
const RUN_WORDS = 18; // a FUSE run (bankWordWins' 3-word gate per run)
const DT = 1 / 6; // minutes per step: 10 s, the python sim's tick (menu returns are checked every step)

// ----------------------------------------------------------------------------- THE SERVER (one per bot)
function makeSimServer() {
  const S = { row: { level: 1, rebirths: 0, stars: 0, lifetime_words: 0, lifetime_letters: 0, submitted_at: null, econ: 13 }, recent: [], byId: new Map(), ids: [], calls: 0, grants: 0, ascends: 0, replays: 0, violations: [], refusals: {} };
  S.submit = (sub) => {
    const rb0 = S.row.rebirths;
    const st0 = S.row.stars;
    const d = FRULES.decideSubmitFinal(S.row, sub, SIM_NOW);
    if (d.row) S.row = { ...S.row, ...d.row };
    if (S.row.rebirths > rb0) S.violations.push({ t: SIM_NOW, kind: 'submit-raised' });
    if (S.row.stars !== st0) S.violations.push({ t: SIM_NOW, kind: 'submit-stars' });
    return d;
  };
  S.rpc = (fn, body) => {
    S.calls += 1;
    while (S.recent.length && S.recent[0].created_at <= SIM_NOW - RBRULES.RB_WINDOW_SECS * 1000) S.recent.shift();
    const prev = S.byId.get(body.p_request_id);
    const log = prev && !S.recent.includes(prev) ? [prev, ...S.recent] : S.recent;
    const rb0 = S.row.rebirths;
    const lv0 = S.row.level;
    const decide = fn === 'lb_ascend' ? RBRULES.decideAscend : RBRULES.decideRebirth;
    const out = decide(S.row, { requestId: body.p_request_id, season: body.p_season }, log, SIM_NOW);
    S.row = { ...S.row, ...out.row };
    if (out.entry) { S.recent.push(out.entry); S.byId.set(out.entry.request_id, out.entry); S.ids.push(out.entry.request_id); }
    const r = out.result;
    if (r.replay) S.replays += 1;
    if (!r.ok) S.refusals[r.reason] = (S.refusals[r.reason] || 0) + 1;
    if (fn === 'lb_ascend' && r.ok && !r.replay) { S.ascends += 1; S.violations.push({ t: SIM_NOW, kind: 'ascended' }); }
    if (fn === 'lb_rebirth' && S.row.rebirths > rb0) {
      S.grants += 1;
      const gate = ECON.rebirthGate(rb0); // the CLIENT's FINAL v3 rule, independent of the server model
      if (!(lv0 >= gate)) S.violations.push({ t: SIM_NOW, kind: 'below-gate', rebirths: rb0, level: lv0 });
      if (S.row.level !== 1) S.violations.push({ t: SIM_NOW, kind: 'not-lv1', from: lv0, to: S.row.level });
      if (S.row.rebirths - rb0 !== 1) S.violations.push({ t: SIM_NOW, kind: 'more-than-one' });
      if (r.replay) S.violations.push({ t: SIM_NOW, kind: 'replay-moved' });
    }
    return r;
  };
  return S;
}
function makeSimFlow(S, statsNow) {
  let k = 0;
  return RBFLOW.makeRebirthFlow({
    serverEnabled: async () => true,
    pushStats: async () => { S.submit(statsNow()); return true; },
    call: async (fn, body) => S.rpc(fn, body),
    secret: () => 'sim',
    storage: { get: (key) => localStorage.getItem(key), set: (key, v) => localStorage.setItem(key, v), remove: (key) => localStorage.removeItem(key) },
    localRebirths: () => XP.getRebirths(),
    localReady: () => XP.loadProgress().level >= XP.rebirthThreshold(XP.getRebirths()),
    applyLocal: (target) => {
      if (Number.isFinite(target) && target >= 1) XP.saveRebirths(target - 1);
      return STARS.rebirthWithStars();
    },
    newId: () => `00000000-0000-4000-8000-${(++k).toString(16).padStart(12, '0')}`,
    season: () => 2,
    localAscendReady: () => ECON.canAscend(XP.getRebirths(), STORE.getStarsV3()),
    applyAscend: (target) => SEASON.V3.hooks.ascend(target),
  });
}

// ----------------------------------------------------------------------------- ONE BOT
function freshSave(seed) {
  globalThis.localStorage = makeStore();
  SEASON.V3.hooks.patchStorage(globalThis.localStorage);
  SIM_NOW = T0;
  WINS.resetWinsLedger();
  WINS.consumePendingWinsStamp();
  LX.resetLetterXp();
  Math.random = LUCK.mulberry32(4242 + seed * 31);
  return LUCK.mulberry32(1648 + seed * 7919);
}
const lv = () => XP.loadProgress().level;

async function simulate(bot, hours = HOURS) {
  const rng = freshSave(bot.seed);
  const srv = makeSimServer();
  let words = 0;
  let letters = 0;
  const flow = makeSimFlow(srv, () => ({ level: lv(), rebirths: XP.getRebirths(), words, letters }));
  const first = {};
  const sampleWord = () => {
    const g = Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    const L = Math.max(3, Math.min(8, Math.round(5.5 + 1.2 * g)));
    const arr = GAME_POOL.get(L);
    return arr[Math.floor(rng() * arr.length)];
  };
  let minute = 0;
  const note = (key) => { if (first[key] == null) first[key] = +(minute).toFixed(2); };
  let runWords = 0;
  let runWeight = 0;
  let gameCarry = 0;
  let letterCarry = 0;
  let menuCarry = 0;
  let menuXp = 0;
  const spam = { calls: 0, ok: 0, replaysSent: 0 };
  let lastSpam = 0;
  const totalMin = hours * 60;
  let gameXpSteps = 0; // steps where the typed-letter credit alone moved the bar — must stay 0 (only accepted words pay)
  const gxMark = GXP.gameXpMark();
  // ---- QUESTS: the bot's board, its game ends, the payouts (the questsLive rules, on the sim clock)
  const qrng = LUCK.mulberry32(777 + bot.seed * 13);
  const ALL = ['wb', 'blitz', 'sat', 'chain', 'fuse', 'race'];
  let qs = QUESTS_MODE === 'off' ? null : QUESTS.deal(null, SIM_NOW, ALL, qrng);
  let qEndMark = WINS.winsLedgerMark();
  const qDay = { day: null, games: 0 };
  let qWeekGames = 0;
  let qWeek = null;
  const qStat = { done: 0, wins: 0, xp: 0, capped: 0 };
  const qEvent = (ev) => { if (qs) qs = QUESTS.applyEvent(QUESTS.deal(qs, SIM_NOW, ALL, qrng), ev).state; };
  const qForce = (id) => { if (qs && QUESTS.BY_ID[id] && !qs.done.includes(id)) qs = { ...qs, done: [...qs.done, id], pending: [...(qs.pending || []), id] }; };
  const qGameEnd = () => {
    if (!qs) return;
    qs = QUESTS.deal(qs, SIM_NOW, ALL, qrng);
    if (qDay.day !== qs.day) { qDay.day = qs.day; qDay.games = 0; }
    if (qWeek !== qs.week) { qWeek = qs.week; qWeekGames = 0; }
    qDay.games += 1;
    qWeekGames += 1;
    qEvent({ type: 'game', mode: SIM_MODE, won: rng() < 0.5, rivals: 1 });
    if (QUESTS_MODE === 'max') {
      [2, 5, 10].forEach((g, i) => { if (qDay.games === g) qForce(qs.picks[i]); });
      if (qWeekGames === 30) qForce(qs.wpick);
    }
    const gameWins = WINS.winsLedgerSince(qEndMark).filter((e) => e.mode === SIM_MODE && !/QUESTS? DONE$/.test(e.label)).reduce((a, e) => a + e.amount, 0);
    const p0 = XP.loadProgress();
    const { state, payouts } = QUESTS.settleGame(qs, { mode: SIM_MODE, gameWins, now: SIM_NOW, need: XP.need(p0.level) });
    qs = state;
    const w = payouts.reduce((a, p) => a + p.wins, 0);
    if (w > 0) WINS.grantWins(w, payouts.length > 1 ? `${payouts.length} QUESTS DONE` : 'QUEST DONE', { mode: SIM_MODE });
    for (const p of payouts) {
      if (p.xp > 0) XP.saveProgress(XP.creditXp(XP.loadProgress(), p.xp).state);
      qStat.done += 1; qStat.wins += p.wins; qStat.xp += p.xp; qStat.capped += p.capped ? 1 : 0;
    }
    qEndMark = WINS.winsLedgerMark();
  };
  while (minute < totalMin) {
    // ---- the game share of this step: words bank wins; typed letters pay 0 XP (v4)
    const xpBefore = XP.loadProgress();
    gameCarry += bot.wpm * bot.game * DT;
    const n = Math.floor(gameCarry);
    gameCarry -= n;
    for (let i = 0; i < n; i++) {
      const word = sampleWord();
      WINS.awardWordXp({ mode: SIM_MODE, wordLength: word.length, word });
      const prev = runWords;
      runWords += 1;
      WINS.bankWordWins({ mode: SIM_MODE, wordLength: word.length, prevWords: prev, nowWords: runWords, prevWeight: runWeight, nowWeight: (runWeight += 1) });
      qEvent({ type: 'word', mode: SIM_MODE, word, len: word.length });
      qEvent({ type: 'run', mode: SIM_MODE, n: runWords });
      if (runWords >= RUN_WORDS) { runWords = 0; runWeight = 0; qGameEnd(); }
      words += 1;
    }
    letterCarry += bot.lpm * bot.game * DT;
    const typed = Math.floor(letterCarry);
    letterCarry -= typed;
    const xpWords = XP.loadProgress();
    if (typed) LX.creditLetterXp(typed, { mode: SIM_MODE }); // typed letters: 0 XP (OVERDRIVE's play clock only)
    letters += typed;
    const xpAfter = XP.loadProgress();
    if (xpAfter.level !== xpWords.level || xpAfter.intoLevel !== xpWords.intoLevel) gameXpSteps += 1;
    void xpBefore;
    // ---- the menu share: ANY key at the full rate (xpPerInput), no cap, between games
    menuCarry += bot.mkpm * DT;
    const keys = Math.floor(menuCarry);
    menuCarry -= keys;
    if (keys) {
      const xp = keys * XP.xpPerInput({ mode: 'menu' });
      menuXp += xp;
      XP.saveProgress(XP.creditXp(XP.loadProgress(), xp).state);
    }
    minute += DT;
    SIM_NOW = T0 + Math.round(minute * 60000);
    // ---- the menu return: KEY, REBIRTH (one server call each)
    for (let g = 0; g < 200; g++) if (!SHOP.buyKeyPower().ok) break;
    for (let g = 0; g < 20 && lv() >= XP.rebirthThreshold(XP.getRebirths()); g++) {
      const r = await flow.performRebirth();
      if (!r.ok) break;
      note(`R${r.rc}`);
    }
    if (bot.spam && minute - lastSpam >= SPAM_EVERY_MIN) {
      lastSpam = minute;
      const half = SPAM_CALLS / 2;
      const burst = await Promise.all(Array.from({ length: half }, () => flow.performRebirth()));
      for (const r of burst) if (r.ok) { spam.ok += 1; note(`R${r.rc}`); }
      for (let i = 0; i < half; i++) {
        const r = await flow.performRebirth();
        if (r.ok) { spam.ok += 1; note(`R${r.rc}`); }
      }
      spam.calls += SPAM_CALLS;
      for (const rid of srv.ids.slice(-200)) srv.rpc('lb_rebirth', { p_secret: 'sim', p_request_id: rid, p_season: 2 });
      spam.replaysSent += Math.min(200, srv.ids.length);
      // an ascension attempt below the R10 gate is refused and applies nothing
      await flow.performAscend();
    }
  }
  return {
    bot: bot.id, hours,
    times: { R1: first.R1 ?? null, R3: first.R3 ?? null, R5: first.R5 ?? null, R6: first.R6 ?? null, R7: first.R7 ?? null },
    final: { level: lv(), rebirths: XP.getRebirths(), stars: STORE.getStarsV3(), power: XP.getKeyTier(), wins: WINS.getWins() },
    all: first, words, letters, menuXp, gameXp: GXP.gameXpSince(gxMark).xp, gameXpSteps, quests: qStat,
    server: { calls: srv.calls, grants: srv.grants, ascends: srv.ascends, replays: srv.replays, refusals: srv.refusals, violations: srv.violations.slice(0, 10), violationCount: srv.violations.length, stored: { rebirths: srv.row.rebirths, stars: srv.row.stars, level: srv.row.level } },
    spam: bot.spam ? spam : null,
  };
}

// ----------------------------------------------------------------------------- RUN
const fmt = (m) => (m == null ? '—' : m < 150 ? `${Math.round(m * 10) / 10} min` : `${(m / 60).toFixed(2)} h`);
const want = typeof args.bots === 'string' ? args.bots.split(',') : BOTS.map((b) => b.id);
const results = [];
for (const b of BOTS.filter((x) => want.includes(x.id))) {
  const t = process.hrtime.bigint();
  const r = await simulate(b);
  results.push(r);
  console.log(`=== FINAL ${b.id.toUpperCase()} (${b.lpm}/${b.wpm} game · ${b.mkpm} menu keys/min · ${Math.round(b.game * 100)}% games) ${(Number(process.hrtime.bigint() - t) / 1e9).toFixed(1)}s`);
  console.log(`  first: ${Object.entries(r.times).map(([k, v]) => `${k} ${fmt(v)}`).join(' · ')}`);
  if (QUESTS_MODE !== 'off') console.log(`  quests (${QUESTS_MODE}): ${r.quests.done} done · +${r.quests.wins} wins · +${Math.round(r.quests.xp)} XP · ${r.quests.capped} capped`);
  console.log(`  at ${HOURS} h: R${r.final.rebirths} ★${r.final.stars} KEY T${r.final.power} LV${r.final.level} · ${r.words} game words · menu XP ${Math.round(r.menuXp)} · server ${r.server.grants} grants / ${r.server.ascends} ascends, refused ${JSON.stringify(r.server.refusals)}, violations ${r.server.violationCount}${r.spam ? ` · spam ${r.spam.calls} calls → ${r.spam.ok} ok, ${r.spam.replaysSent} replays` : ''}`);
  if (args.ladder) { // --ladder: every rebirth's arrival + the gap since the last one (the late-R wall)
    let prev = 0;
    const rows = Object.entries(r.all).filter(([k]) => /^R\d+$/.test(k)).sort((a, b) => a[1] - b[1]);
    console.log(`  ladder: ${rows.map(([k, v]) => { const g = v - prev; prev = v; return `${k} ${fmt(v)} (+${fmt(g)})`; }).join(' · ')}`);
  }
}

// ---- THE TABLE vs FINAL v3 (markdown rows start with '|': the CI job copies them into the summary) -------------------
const KEYS = ['R1', 'R3', 'R5', 'END'];
const LABEL = { R1: 'R1', R3: 'R3', R5: 'R5', END: `R at ${HOURS} h` };
const misses = [];
const cellOf = (bot, key) => {
  const r = results.find((x) => x.bot === bot);
  if (!r) return '—';
  const want = FINAL[bot][key];
  if (key === 'END') {
    const got = r.final.rebirths;
    const [lo, hi] = Array.isArray(want) ? want : [want, want];
    const label = lo === hi ? `R${lo}` : `R${lo}–R${hi}`;
    if (HOURS !== 10) return `R${got} (FINAL ${label} is the 10 h end — not checked at ${HOURS} h)`;
    const dev = got < lo ? got / lo - 1 : got > hi ? got / hi - 1 : 0;
    const ok = Math.abs(dev) <= TOL;
    if (!ok) misses.push(`${bot} ${LABEL[key]}: R${got} vs FINAL ${label}`);
    return `R${got} (FINAL ${label}, ${dev >= 0 ? '+' : ''}${Math.round(dev * 100)}%)${ok ? '' : ' **MISS**'}`;
  }
  const got = r.times[key];
  if (want == null) {
    const ok = got == null || got >= 0.75 * HOURS * 60;
    if (!ok) misses.push(`${bot} ${LABEL[key]}: ${fmt(got)} vs FINAL — (not before ${fmt(0.75 * HOURS * 60)})`);
    return `${fmt(got)} (FINAL —)${ok ? '' : ' **MISS**'}`;
  }
  const dev = got == null ? null : got / want - 1;
  const ok = dev != null && Math.abs(dev) <= TOL;
  if (!ok) misses.push(`${bot} ${LABEL[key]}: ${fmt(got)} vs FINAL ${fmt(want)}`);
  return `${fmt(got)} (FINAL ${fmt(want)}, ${dev == null ? 'never' : `${dev >= 0 ? '+' : ''}${Math.round(dev * 100)}%`})${ok ? '' : ' **MISS**'}`;
};
const table = [];
const tbots = ['casual', 'median', 'fast', 'menu'].filter((b) => results.some((r) => r.bot === b));
table.push(`| FINAL v3 (${HOURS} h, real modules) | ${tbots.join(' | ')} |`);
table.push(`|---|${tbots.map(() => '---').join('|')}|`);
for (const k of KEYS) table.push(`| ${LABEL[k]} | ${tbots.map((b) => cellOf(b, k)).join(' | ')} |`);

// ---- HARD CHECK ------------------------------------------------------------------------------------------------------
const med = results.find((r) => r.bot === 'median');
const fast = results.find((r) => r.bot === 'fast');
const sp = results.find((r) => r.bot === 'spammer');
const paceRows = [];
if (med && fast) {
  for (const k of ['R1', 'R3', 'R5']) {
    const m = med.times[k];
    const f = fast.times[k];
    if (m == null || f == null) continue;
    const ratio = m / f;
    paceRows.push(`${LABEL[k]} ×${ratio.toFixed(2)}`);
    if (ratio > PACE_LIMIT) misses.push(`FAST ${LABEL[k]} is ×${ratio.toFixed(2)} the median's pace (limit ×${PACE_LIMIT})`);
  }
}
// v3.1 HOLD (Andy Oct 7 22:31): the median's first rebirth stays 18–25 min, whatever the ±20% band above allows
if (med && !(med.times.R1 >= MEDIAN_R1_MIN && med.times.R1 <= MEDIAN_R1_MAX)) misses.push(`median R1 ${fmt(med.times.R1)} is outside the ${MEDIAN_R1_MIN}–${MEDIAN_R1_MAX} min hold`);
if (sp && med && (sp.final.rebirths !== med.final.rebirths || sp.final.level !== med.final.level)) misses.push(`SPAMMER ended R${sp.final.rebirths} LV${sp.final.level} vs the median's R${med.final.rebirths} LV${med.final.level}`);
// oct21 GAME XP: typed letters still pay nothing, and games stay the SMALLER XP source for every bot that plays them
const GAME_XP_MAX_SHARE = 0.35;
for (const r of results) {
  if (r.gameXpSteps) misses.push(`${r.bot}: TYPED game letters moved the level bar in ${r.gameXpSteps} steps (only accepted words pay)`);
  const all = (r.gameXp || 0) + (r.menuXp || 0);
  const share = all > 0 ? (r.gameXp || 0) / all : 0;
  console.log(`  ${r.bot}: game XP share ${(share * 100).toFixed(1)}% of all XP`);
  if (share > GAME_XP_MAX_SHARE) misses.push(`${r.bot}: games paid ${(share * 100).toFixed(1)}% of all XP (cap ${GAME_XP_MAX_SHARE * 100}%)`);
}
const stars = results.reduce((a, r) => a + r.final.stars + r.server.stored.stars, 0);
if (stars) misses.push(`${stars} ★ granted — no bot reaches the R10 ascension gate inside the CI horizon`);
const violations = results.reduce((a, r) => a + r.server.violationCount, 0);
if (violations) misses.push(`${violations} server violations (grant below the v3 gate / not to LV 1 / > 1 per call / by a replay / an ascension)`);

table.push(`| FAST ÷ MEDIAN pace (≤ ×${PACE_LIMIT}) | ${paceRows.join(' · ') || '—'} |${tbots.slice(1).map(() => '').join(' |')}`);
table.push(`| SPAMMER vs MEDIAN | ${sp && med ? `R${sp.final.rebirths} LV${sp.final.level} vs R${med.final.rebirths} LV${med.final.level} · ${sp.spam.calls} spam calls → ${sp.spam.ok} granted` : '—'} |${tbots.slice(1).map(() => '').join(' |')}`);
console.log(`\n=== FINAL v3 TABLE (claude/progression-FINAL.md "Sim", ±20%) — QUESTS ${QUESTS_MODE}`);
for (const l of table) console.log(l);
const pass = misses.length === 0;
console.log(`\n=== FINAL HARD CHECK: ${pass ? 'PASS' : `FAIL (${misses.length})`}`);
for (const m of misses) console.log(`  MISS ${m}`);
fs.writeFileSync(path.join(HERE, `final-sim-${TAG}.json`), JSON.stringify({ hours: HOURS, final: FINAL, results, table, misses, pass }, null, 1));
if (GATE && !pass) process.exitCode = 1;
