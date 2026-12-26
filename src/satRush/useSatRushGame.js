// useSatRushGame.js — the game loop. Owns the wall clock (stage timers, grace,
// between-word pauses) and the keyboard, and drives engine.js + input.js. It
// reimplements NO game rule: every score/tier/streak/revenant decision comes from
// the engine, every slot/alt decision from input.js. Timing constants that ARE
// rules (deep-cut interval scale, grace length) are read from engine.config; the
// only thing this hook decides is the base stage interval (dev-tunable).
import { RUSH_LANGS, RUSH_RUN, RUSH_COINS, RUSH_LOOP, LANGUAGE_PACK_IDS } from './rushLang';
import * as coins from './rushCoins';
import { noteAcceptedWord } from '../unlisted/acceptedWords.js';
import { useReducer, useRef, useEffect, useCallback } from 'react';
import { createSatRushEngine, DEFAULT_CONFIG, effectiveStageIntervalMs, lineupWindowMs } from './engine';
import { createSlotInput } from './input';
import { clearRunTimers } from './runTimers';
import { readRecentWords, pushRecentWord } from './recentWords';
import * as lexicon from './lexicon';
import { pickBriefing } from './briefing';
import { suspectsStanding } from './suspects';
import { loadPack } from './packWords';
import { getPack, posLabelOf, playRoot } from './packs';
import { normalizeSpec, buildRunQueue, LENGTHS, studyPool } from './runSpec';
import { track } from '../lib/analytics';
import { wpmKeyStroke } from '../progress/wpmLive';
import { addWords } from '../wordCount';
import {
  SAT_RUSH_STAGE_MS,
  stageMs as stageMsForCard,
  SAT_RUSH_LINEUP_SCALE,
  SAT_RUSH_SCENE,
  SAT_RUSH_DEV_TUNER,
  SAT_RUSH_FREEZE,
  SAT_RUSH_LOCK,
} from './config';
import { isStreakMilestone } from './milestones';
import * as juice from './juice';
import { formatNum } from '../format';
import { noteLetters } from '../progress/letterXp.js';
import { detectTapMode } from './tapMode';
import { reduceMotion } from '../lib/reduceMotion.js';
import { SAT_FIRST, TRAINING_CARDS, TRAINING_STAGE_SCALE, trainingHint } from './satFirst.js';

// The pack this mode plays (packs.js). FRENCH RUSH will pass its own id through the RunSpec.
// The SAT pack is the default; FRENCH RUSH passes { packId: 'fr' } (its words are attached by its
// own lazy entry before it mounts). loadPack('sat') here is what bundles the SAT words.
loadPack('sat');
// FINITE runs (oct17) use the DROPOUT schedule: a miss or a shaky clear comes back this many words
// later (the endless default, 6, is longer than half a 10-word case file).
const FINITE_RETURN_GAP = 3;

// part-of-speech labels come from the pack (full, and the phone case id's dictionary short form)

const CLEAR_PAUSE_MS = 850;
// THE MISS TEACHES, SO IT HAS TO BE READABLE. The re-encode card carries four things — the
// word, the sentence with the answer filled in, the definition, and a root cousin. 1800ms was
// never enough time to read that; a player reporting that "the modes move too fast to learn
// anything" is describing exactly this number. Any key still skips it (see the keydown handler),
// so nobody fast is held.
const MISS_PAUSE_MS = 3200;
// AND THE MISS THAT ENDS THE RUN HOLDS LONGER STILL. This is Andy's ask: when the run ends on a
// word you failed, stay on that word. It is also the one pause with NO pacing cost — nothing
// follows it but the results screen, so the only thing a short hold buys is losing the last word
// you got wrong, which is the one most worth learning. Still dismissible by any key.
const FINAL_MISS_PAUSE_MS = 6000;
// A clear that leaned on more than the free first letter didn't really land — it
// gets the same re-encode beat as a miss, over the (longer) heavy-clear pause.
const HEAVY_REVEAL_MIN = 2;
const HEAVY_CLEAR_PAUSE_MS = 1800;
// THE CASE BEAT (dec10, Andy: "have like a 3,2,1 or like some transition in between or it loses its feel"),
// for packs with `caseBeat`. The 3-2-1 stamps a number every COUNT_BEAT_MS, then the sheet is pulled off word 1;
// between words the settled poster leaves (LEAVE_MS) and the next slides in (ENTER_MS) with input already live.
// The clue clock starts only once the poster has landed. Any key or tap skips each wait.
export const COUNT_BEAT_MS = 600;
export const LEAVE_MS = 190;
export const ENTER_MS = 240;
// ...but not the tail of the answer just typed (or the tap that picked it): skips count from here on.
const SKIP_GUARD_MS = 250;

// localStorage, but access-safe: even reading window.localStorage can throw in a
// locked-down browser. lexicon.load/save also guard, so a null here just means
// "remember nothing" — the mode plays fully in memory.
function safeStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function useSatRushGame({ packId = 'sat' } = {}) {
  // THE PACK this hook plays (packs.js): its words, its memory keys, its clue order, its accents.
  const packRef = useRef(null);
  if (packRef.current === null) packRef.current = getPack(packId);
  // THE UNLISTED: which mode a find came from (LANGUAGE RUSH: the language's name — 'french', 'spanish', …)
  const ulModeRef = useRef(packId === 'sat' ? 'sat' : (RUSH_LANGS[packId] && RUSH_LANGS[packId].unlisted) || 'french');
  // (read through packRef.current inside callbacks: the pack is fixed for the hook's lifetime)
  const [, force] = useReducer((x) => x + 1, 0);

  const engineRef = useRef(null);
  const inputRef = useRef(null);
  const phaseRef = useRef('start'); // 'start' | 'mode' | 'setup' | 'briefing' | 'count' | 'playing' | 'over'
  // The current run's RunSpec (runSpec.js): { pack, mode, difficulty, length, category }. Set at
  // CASE SETUP (or from the remembered prefs on a deep link); a replay of misses keeps it.
  const specRef = useRef(normalizeSpec({}));
  // A REPLAY of the last run's unsettled words: their rows, played as the run's queue. null = a
  // normal run built from the spec.
  const replayRef = useRef(null);
  // PACE (FRENCH RUSH, Andy oct19: "REALLY slow things down - have user click to continue"):
  // 'self' = no clock at all — a clue only appears when the player asks (HINT), and every word ends on
  // a review card that waits for CONTINUE; 'timed' = the clue clock (the SAT game).
  const paceRef = useRef('timed');
  const selfPaced = () => paceRef.current === 'self';
  // The mode of the CURRENT run: 'briefing' (study screen + spell-along net) or
  // 'lineup' (suspect lineup, no spell-along). Chosen at mode-select and fixed for
  // the run; it drives the engine config, the final-stage endgame, and every event.
  const modeRef = useRef('briefing');
  const pendingRef = useRef('idle'); // 'idle' | 'clear' | 'miss' — the between-word pause
  const msgRef = useRef(null); // { text, kind }

  // ---- learning memory (lexicon) + THE BRIEFING ----
  const storageRef = useRef(null);
  if (storageRef.current === null) storageRef.current = safeStorage();
  const lexRef = useRef(null);
  const runIdRef = useRef(0); // which run this is (freshEngine bumps it)
  // THE GENTLE FIRST RUN (?satfirst=1, satFirst.js): how many of this run's first cards are TRAINING cards (0 = none).
  // Fixed at the run's start: a first-ever SAT run (the learning memory has no word on record yet), timed, not a class.
  const trainingRef = useRef(0);
  const isTraining = () => trainingRef.current > 0 && !!engineRef.current && engineRef.current.getState().wordNumber <= trainingRef.current;
  if (lexRef.current === null) lexRef.current = lexicon.load(storageRef.current, packRef.current.storageKey);
  const briefingRef = useRef(null); // the current run's { words, familyMorpheme, reviewCount, reviewWords }
  const briefedSetRef = useRef(new Set()); // word strings briefed this run (for wasBriefed analytics)
  const dwellStartRef = useRef(null); // performance.now() when the briefing screen opened
  // The re-encode BEAT shown during the between-word pause on a miss (or a clear
  // that leaned on the spell-along): sentence filled in + definition + one cousin.
  // { word, context, gloss, cousin, kind: 'miss' | 'weak' } | null
  const reEncodeRef = useRef(null);
  const fxRef = useRef({ shake: 0, badIndex: -1, badKey: 0 }); // transient visual cues
  // The paper stamp shown on the page's top corner. One at a time; set at each
  // event (clear/miss/revenant entry), cleared at the next fresh word. `id` bumps
  // per set so the component re-keys and the PUNCH-in replays.
  const stampRef = useRef(null); // { text, tone, kind, id } | null
  const stampSeq = useRef(0);
  const pauseTimer = useRef(null);
  const stageTimer = useRef(null);
  // The full spell-along drain window (ms), fixed at final-stage entry so the
  // AnteMeter's drain bar spans the whole endgame without restarting per reveal.
  const graceMsRef = useRef(0);
  // THE CASE BEAT: the count-in on screen ({ n, label }), whether the settled poster is on its way out,
  // when the word settled, and the new poster's landing time (added to its FIRST stage only).
  const countRef = useRef(null);
  const coldRef = useRef(false); // a cold /sat-rush/play visit: its first run starts with no count-in
  const leavingRef = useRef(false);
  const settledAtRef = useRef(0);
  const leadRef = useRef({ stage: -1, ms: 0 });
  const hasBeat = () => !!packRef.current.caseBeat;
  // CLASS ROOM (FRENCH RUSH, src/satRush/class/): the teacher's console drives the run. Set by
  // startClassRun: { onSettle(outcome, hints) } — every word's end is reported, and CONTINUE belongs
  // to the teacher (classAdvance), never to the student. null = a normal solo run.
  const classRef = useRef(null);
  const hintsRef = useRef(0); // HINTs used on the current word (CLASS ROOM's clean / hinted split)
  // TAP-TO-ANSWER (feat/sat-tap): a touch device answers by tapping a choice — no text field, no
  // letter reveals, and the endgame ELIMINATES choices instead of spelling the word (engine.js
  // buildChoices / tapEndgame). Fixed for the hook's lifetime. A desktop types, with the same
  // choices clickable / on keys 1-N.
  const tapRef = useRef(null);
  if (tapRef.current === null) tapRef.current = detectTapMode();
  const isTap = () => tapRef.current === true;
  // The choice the player picked on this word ({ word, ok }) — the button's own one-shot feedback.
  const pickedRef = useRef(null);

  // Dev-tunable settings. Stage/spell intervals seed from the config defaults (the
  // stage interval also honours the ?stage= override) and can be changed live
  // without restarting; the structural knobs apply on next game. deepEvery/climb
  // mirror the engine's deepCutEvery/tierEvery defaults so the tuner starts in
  // sync with the shipped values.
  // A pack may carry its own TIMED cadence (FRENCH RUSH is far slower than SAT — Andy: "timer goes too
  // quickly"); SAT keeps the shipped defaults (and the ?stage= / tuner overrides).
  const packTiming = (packRef.current && packRef.current.timing) || null;
  const cfgRef = useRef({
    stageMs: packTiming ? packTiming.stageMs : SAT_RUSH_STAGE_MS,
    spellMs: packTiming ? packTiming.spellMs : DEFAULT_CONFIG.spellAlongMs,
    // LINEUP-only stage-cadence multiplier (seeds from the ?lineupx= escape hatch,
    // live-tunable). Applied to the stage delay in lineup runs only — never to the
    // last-call window, never in briefing.
    lineupScale: packTiming ? packTiming.lineupScale : SAT_RUSH_LINEUP_SCALE,
    deepEvery: DEFAULT_CONFIG.deepCutEvery,
    revGap: DEFAULT_CONFIG.revenantOffset,
    climb: DEFAULT_CONFIG.tierEvery,
  });

  // Cancel both run-clock timers (see runTimers.js). The single stop path used by
  // abandon + unmount, so no queued doMiss / stage tick fires after a run ends.
  const clearTimers = () => clearRunTimers(pauseTimer, stageTimer);

  // Persist the learning memory (fire-and-forget, guarded). Called after each
  // recorded outcome and on unmount, so a mid-run exit is never lost.
  const persistLexicon = useCallback(() => {
    lexicon.save(storageRef.current, lexRef.current, packRef.current.storageKey);
  }, []);

  // Fire-and-forget analytics. Every SAT RUSH event carries `game:'sat-rush'` (the
  // stable namespace so the shared event names never collide with other modes) AND
  // `mode:'briefing'|'lineup'` — the sub-mode is THE experiment: cleared-rate and
  // 7-day return, briefing vs lineup. `word_resolved`'s `stage`/`suspectsStanding`
  // answer whether players are actually anteing (answering early).
  const trackSR = useCallback((event, props = {}) => {
    track(event, { game: packRef.current.id === 'sat' ? 'sat-rush' : (RUSH_LANGS[packRef.current.id] || RUSH_LANGS.fr).slug, mode: modeRef.current, ...props });
  }, []);

  const trackRunEnd = useCallback(() => {
    const r = engineRef.current.results();
    trackSR('run_end', {
      score: r.score,
      cleared: r.cleared,
      bestStreak: r.bestStreak,
      avgAnte: r.avgAnte,
      mastered: lexicon.masteredCount(lexRef.current),
    });
    persistLexicon();
  }, [persistLexicon, trackSR]);

  // ---- engine/input orchestration (no rules here) ----
  // THE RUN'S COINS (dec20): a solo LANGUAGE RUSH run's wallet, the pay clock, the last pay and the shop. A class run
  // (TEAM RACE scores on the server) and SAT RUSH have none.
  const walletRef = useRef(null);
  const wordAtRef = useRef(0);
  const coinPopRef = useRef(null);
  const coinSeq = useRef(0);
  const shopRef = useRef(null);
  const hiddenRef = useRef(new Set());
  const coinsOn = () => LANGUAGE_PACK_IDS.has(packRef.current.id) && !classRef.current;
  // THE ONE-SECOND LOOP (rushLang RUSH_LOOP): every solo language run; class runs keep the teacher's pace
  const fastOn = () => LANGUAGE_PACK_IDS.has(packRef.current.id) && !classRef.current;
  const openShopIfDue = useCallback(() => {
    const eng = engineRef.current;
    if (!coinsOn() || !walletRef.current || !eng) return false;
    const st = eng.getState();
    const over = st.gameOver || st.complete || st.runRemaining === 0;
    if (!coins.shopDue(walletRef.current, RUSH_COINS, over)) return false;
    walletRef.current = coins.markShop(walletRef.current);
    shopRef.current = { at: walletRef.current.answers };
    force();
    return true;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- refs only (coinsOn reads refs)

  const beginWord = useCallback(() => {
    const eng = engineRef.current;
    const cur = eng.nextWord();
    clearTimeout(pauseTimer.current);
    leavingRef.current = false;
    // THE RUN'S COINS: the pay clock starts on the word's first frame; a bought 50/50 takes two wrong choices away
    shopRef.current = null;
    wordAtRef.current = Date.now();
    hiddenRef.current = new Set();
    if (cur && coinsOn() && walletRef.current && cur.choices) {
      const s = coins.startWord(walletRef.current, cur.choices.choices.map((c) => c.word), cur.word);
      walletRef.current = s.wallet;
      hiddenRef.current = new Set(s.hide);
    }
    if (!cur) {
      trackRunEnd(); // pool exhausted — the run ends
      phaseRef.current = 'over';
      force();
      return;
    }
    // Remember every FRESHLY drawn word (not revenant re-entries) so future runs
    // deprioritize it. Persisted immediately, so a mid-run quit still counts.
    if (!cur.isRevenant) pushRecentWord(cur.word, packRef.current.recentKey);
    trackSR('word_served', {
      tier: cur.tier,
      isDeepCut: cur.isDeepCut,
      isRevenant: cur.isRevenant,
      wasBriefed: !!cur.isBriefed,
    });
    // LINEUP mode: report the served lineup (size + which fallback rung fired) —
    // this is where the mode's honesty lives. A widened lineup (rung 3) means the
    // pool is too thin at that exact length: a CONTENT problem, so warn LOUDLY
    // (always, not just dev). Lesser fallbacks get a dev-only info note.
    if (cur.suspects) {
      trackSR('suspects_served', {
        count: cur.suspects.count,
        fallbackTier: cur.suspects.fallbackTier,
      });
      if (cur.suspects.widened) {
        // eslint-disable-next-line no-console
        console.warn(
          `[satRush] LINEUP CONTENT GAP: "${cur.word}" (${cur.word.length} letters, ${cur.pos}) has no same-length suspects — widened the letter count (fake suspects). Add more ${cur.word.length}-letter words to the pool.`
        );
      } else if (
        (cur.suspects.fallbackTier > 0 || cur.suspects.reducedCount) &&
        typeof import.meta !== 'undefined' &&
        import.meta.env &&
        import.meta.env.DEV
      ) {
        // eslint-disable-next-line no-console
        console.info(
          `[satRush] lineup fallback: ${cur.word} → ${cur.suspects.count} suspects (rung ${cur.suspects.fallbackTier})`
        );
      }
    }
    inputRef.current = createSlotInput({ target: cur.word, accentFold: packRef.current.accentFold });
    hintsRef.current = 0;
    pickedRef.current = null;
    leadRef.current = { stage: cur.stage, ms: hasBeat() && !reduceMotion() ? ENTER_MS : 0 };
    pendingRef.current = 'idle';
    msgRef.current = null;
    reEncodeRef.current = null; // a fresh word clears the previous re-encode beat
    fxRef.current = { shake: 0, badIndex: -1, badKey: 0 };
    // A fresh word clears the previous clear/miss stamp. A revenant shows the
    // ESCAPED overprint across the poster header (view-driven, held for the whole
    // word) rather than a corner stamp; a deep cut shows the MOST WANTED header.
    stampRef.current = null;
    // Entry juice (real play only — dev scenes set state without calling this).
    if (cur.isRevenant) juice.revenantEnter();
    else if (cur.isDeepCut) juice.deepCutEnter();
    else juice.cardIn(); // a plain card slides onto the desk
    force();
  }, [trackRunEnd, trackSR]);

  // Leave the settled word: the poster slides off first (THE CASE BEAT), then the next is served.
  const serveNext = useCallback(() => {
    if (!hasBeat() || reduceMotion() || leavingRef.current) {
      beginWord();
      return;
    }
    leavingRef.current = true;
    force();
    clearTimeout(pauseTimer.current);
    pauseTimer.current = setTimeout(beginWord, LEAVE_MS);
  }, [beginWord]);

  // RARITY (word-value): the most recently cleared word + a monotonic id, surfaced on the view
  // so SatRushGame can score/bank it and pop its tier. A ref (not state) — it rides the existing
  // re-render that state.cleared triggers, adding no render of its own.
  const lastClearedRef = useRef({ word: '', id: 0 });

  // `opts.revealed` overrides the letters-revealed count for a PICKED clear (a choice tapped / clicked
  // / keyed): its "revealed" is the help eliminations it saw (engine tapRevealed), not letters.
  const resolveClear = useCallback(
    (opts) => {
      const picked = !!(opts && Number.isFinite(opts.revealed));
      const eng = engineRef.current;
      const cw = eng.getState().current;
      const word = cw ? cw.word : '';
      const wasBriefed = cw ? !!cw.isBriefed : false;
      // RARITY (word-value): remember the word just cleared + a monotonic id so the banking
      // effect can score it and the pop can announce its tier. Set BEFORE submitCorrect bumps
      // state.cleared, so the next render's view carries the matching cleared word.
      lastClearedRef.current = { word, id: lastClearedRef.current.id + 1, stage: cw ? cw.stage : null };
      // How many letters were revealed at completion — decides whether the word comes back for a
      // second look, and tells PostHog whether players ante early or ride the spell-along.
      const revealed = picked ? opts.revealed : inputRef.current ? inputRef.current.getState().revealed : 0;
      const r = eng.submitCorrect({ revealed });
      if (!r) return;
      // What this clear actually earned (fix/sat-spam): letters revealed by wrong keys pay nothing.
      lastClearedRef.current = { ...lastClearedRef.current, paid: r.paidFraction };
      // THE UNLISTED (oct20): a word YOU spelled (at most the free first letter shown) is an accepted word, any mode.
      // (a PICKED word was recognised, not spelled — it is not an accepted word)
      if (revealed <= 1 && !picked) noteAcceptedWord(word, { mode: ulModeRef.current });
      // Lifetime WORDS TYPED: a cleared word is the local player's own accepted
      // word (SAT Rush is solo). Same spot the word_resolved analytic fires below.
      addWords('sat-rush');
      // Learning memory: a clear promotes the word's Leitner box.
      lexicon.recordResult(lexRef.current, word, {
        cleared: true,
        stage: r.breakdown.stage,
        revealedCount: revealed,
      });
      // A word you GOT counts as studied the moment you get it — saved now, so leaving mid-run (or
      // mid-class) never loses it (Andy oct20). A miss stays "learning": it comes back for review.
      lexicon.markStudied(lexRef.current, [word]);
      persistLexicon();
      const rec = lexRef.current.records[word];
      trackSR('word_resolved', {
        stage: r.breakdown.stage, // THE key metric — are players anteing early?
        revealed,
        // LINEUP: how many suspects were still standing when they answered — the
        // recognition analogue of "anteing early" (more standing = harder call).
        suspectsStanding: cw && cw.suspects ? suspectsStanding(cw.suspects.lineup, r.breakdown.stage) : null,
        multiplier: r.breakdown.effectiveMultiplier,
        outcome: 'exact', // only the target's own letters can complete a word now
        via: picked ? 'pick' : 'type', // TAP-TO-ANSWER: answered by a choice, or typed out
        answerMode: isTap() ? 'tap' : 'type',
        wasBriefed,
        box: rec ? rec.box : 0,
      });
      // A clear that leaned on the spell-along (more than the free first letter)
      // didn't really land — give it the same re-encode beat a miss gets, so the
      // word gets a proper second look instead of vanishing.
      if (fastOn()) {
        // THE ONE-SECOND LOOP: a right answer never stops on a card — the verdict is on the tapped button
      } else if (revealed >= HEAVY_REVEAL_MIN && cw) {
        reEncodeRef.current = buildReEncode(cw, 'weak');
      } else if (selfPaced() && cw) {
        // self-paced: every word ends on its review card (meaning, example, translation, 🔊)
        reEncodeRef.current = buildReEncode(cw, 'got');
      }
      pendingRef.current = 'clear';
      settledAtRef.current = Date.now();
      // The clear SFX (tone 'capture'): "CAPTURED!!", or the streak count on a milestone.
      stampSeq.current += 1;
      const streakNow = eng.getState().currentStreak;
      // THE RUN'S COINS: faster pays more, × the streak; the +N pops on the answer
      if (coinsOn() && walletRef.current) {
        const e = coins.earn(walletRef.current, Date.now() - wordAtRef.current, streakNow, RUSH_COINS);
        walletRef.current = e.wallet;
        coinSeq.current += 1;
        coinPopRef.current = { id: coinSeq.current, amount: e.amount, doubled: e.doubled, mult: Math.min(Math.max(1, streakNow), RUSH_COINS.streakCap) };
      }
      const milestone = isStreakMilestone(streakNow);
      const ST = (packRef.current.ui && packRef.current.ui.stamps) || {};
      stampRef.current = {
        text: milestone ? `${ST.streak || 'STREAK ×'}${streakNow}!` : ST.got || 'CAPTURED!!',
        tone: 'capture',
        kind: milestone ? 'streak' : 'got',
        id: stampSeq.current,
      };
      // Clear juice: the stamp, its pitch rising with the streak.
      juice.answerCorrect({ streak: streakNow, gained: r.gained });
      const bonus = r.breakdown.deepCutBonus ? ' · DEEP CUT BONUS' : '';
      const back = r.requeued ? ' · back for a second look' : '';
      // a pack without the bounty theme (FRENCH RUSH) keeps the poster quiet: the review card says it
      msgRef.current = packRef.current.ui && packRef.current.ui.stamps
        ? null
        : {
            text: `+${formatNum(r.gained)}${bonus}${back}`,
            kind: 'good',
          };
      force();
      clearTimeout(pauseTimer.current);
      if (classRef.current) classRef.current.onSettle(hintsRef.current ? 'hinted' : 'clean', hintsRef.current);
      const shop = openShopIfDue();
      if (fastOn()) {
        // the next word NEXT_MS after the verdict; an open shop holds it (timed: its beat, NO TIMER: a buy or a skip)
        if (shop && selfPaced()) return;
        pauseTimer.current = setTimeout(serveNext, shop ? RUSH_COINS.shopMs : RUSH_LOOP.nextMs);
        return;
      }
      if (selfPaced()) return; // waits for CONTINUE (button / Enter / Space)
      const pause = reEncodeRef.current ? HEAVY_CLEAR_PAUSE_MS : CLEAR_PAUSE_MS;
      pauseTimer.current = setTimeout(serveNext, shop ? Math.max(pause, RUSH_COINS.shopMs) : pause);
    },
    [serveNext, persistLexicon, trackSR, openShopIfDue]
  );

  const doMiss = useCallback(() => {
    const eng = engineRef.current;
    const cw = eng.getState().current;
    const word = cw ? cw.word : '';
    const wasBriefed = cw ? !!cw.isBriefed : false;
    const stage = cw ? cw.stage : 0;
    const revealed = inputRef.current ? inputRef.current.getState().revealed : 0;
    // THE RUN'S COINS: a miss pays nothing; a bought SHIELD is spent and the streak survives
    let shielded = false;
    if (cw && !cw.resolved && coinsOn() && walletRef.current) {
      const m = coins.missWith(walletRef.current);
      walletRef.current = m.wallet;
      shielded = m.shielded;
      if (shielded) {
        coinSeq.current += 1;
        coinPopRef.current = { id: coinSeq.current, shield: true };
      }
    }
    const training = isTraining(); // a TRAINING card's miss costs no life (the word still comes back)
    const r = eng.miss({ keepStreak: shielded, free: training });
    if (!r) return;
    // Learning memory: a miss drops the word to box 0 (due again soon).
    lexicon.recordResult(lexRef.current, word, { cleared: false, stage, revealedCount: revealed });
    persistLexicon();
    trackSR('word_missed', { missCount: r.missCount, wasBriefed });
    if (r.gameOver) trackRunEnd();
    // The miss now TEACHES: the sentence filled in + definition + one cousin.
    // THE ONE-SECOND LOOP: the miss card is the only card, so it carries the example (class runs keep theirs lean)
    if (cw) reEncodeRef.current = { ...buildReEncode(cw, 'miss'), example: fastOn() };
    pendingRef.current = 'miss';
    settledAtRef.current = Date.now();
    // The miss stamp = the fugitive got away (drives the page-tear too, via
    // kind === 'miss').
    stampSeq.current += 1;
    const STM = (packRef.current.ui && packRef.current.ui.stamps) || {};
    stampRef.current = { text: STM.miss || 'ESCAPED?!', tone: 'escape', kind: 'miss', id: stampSeq.current };
    if (r.gameOver) juice.death();
    else juice.miss();
    msgRef.current = null; // the re-encode card names the word
    force();
    clearTimeout(pauseTimer.current);
    if (classRef.current) classRef.current.onSettle('miss', hintsRef.current);
    const shop = openShopIfDue();
    if (selfPaced()) return; // waits for CONTINUE
    pauseTimer.current = setTimeout(() => {
      if (r.gameOver) {
        phaseRef.current = 'over';
        force();
      } else {
        serveNext();
      }
    }, r.gameOver ? FINAL_MISS_PAUSE_MS : (() => { const base = fastOn() ? RUSH_LOOP.missMs : MISS_PAUSE_MS; return shop ? Math.max(base, RUSH_COINS.shopMs) : base; })());
  }, [serveNext, trackRunEnd, persistLexicon, trackSR, openShopIfDue]);

  // ---- the stage clock: advance reveals, then run the grace window ----
  const state = engineRef.current ? engineRef.current.getState() : null;
  const cur = state ? state.current : null;
  const stageForEffect = cur ? cur.stage : -1;
  const wordForEffect = cur ? cur.word : '';
  const phase = phaseRef.current;
  const pending = pendingRef.current;

  useEffect(() => {
    clearTimeout(stageTimer.current);
    if (phase !== 'playing' || pending !== 'idle' || SAT_RUSH_FREEZE) return;
    if (selfPaced()) return; // no clue clock: HINT advances the clues
    const eng = engineRef.current;
    const c = eng.getState().current;
    if (!c || c.resolved) return;

    const lastStage = eng.config.stageMultipliers.length - 1;
    // Effective stage delay: deep-cut and LINEUP scales stack multiplicatively on
    // the base. lineupScale is read LIVE from cfgRef (dev-tunable), so it overrides
    // the value baked into eng.config at engine creation.
    // PER-CARD BASE (fix/sat-ante-fairness): the beat scales with this card's build-time
    // read+type cost, so the x5 window is proportional to what the card asks of you instead of
    // flat across a 5s..12s spread. The dev/live ?stage= override still wins when it has been
    // moved off the shipped default — otherwise tuning the slider would do nothing.
    const base = baseStageMs(cfgRef.current.stageMs, modeRef.current, c);
    // BA1 (oct2): the per-card cost lives on the RAW row — `c` is the engine's presentation object,
    // which carries no costMs, so passing `c` silently fell back to the flat default on every card
    // (x5 was unreachable on words a median player knows cold). LINEUP keeps the flat base: its x3
    // stage scale on a per-card beat would make 24 s stages.
    // a TRAINING card's clues come slower (stage cadence only — the spell-along tick is never scaled)
    const interval = effectiveStageIntervalMs(
      base,
      { isDeepCut: c.isDeepCut, mode: modeRef.current },
      { ...eng.config, lineupStageScale: cfgRef.current.lineupScale }
    ) * (isTraining() ? TRAINING_STAGE_SCALE : 1);
    // LINEUP mode has NO spell-along: the narrowed lineup (2 suspects, differing at
    // the first letter) is the aid, so the final stage is a plain decision window
    // then a walked-away miss — and the free first letter is NOT revealed (it would
    // give away which of the two remaining suspects is the answer).
    const spellAlong = modeRef.current !== 'lineup';
    // TAP-TO-ANSWER: the spell-along's job is done by eliminating choices (engine tapEndgame).
    const tap = isTap() && !!c.choices;

    // The whole spell-along drain window from RIGHT NOW: one final-hold plus one
    // tick per remaining auto-reveal. Fixed into graceMsRef at final-stage entry
    // so the AnteMeter drain bar spans the endgame in a single sweep. tickMs is
    // the live spell cadence (never deep-cut-scaled).
    const spellWindowMs = () => {
      const tickMs = cfgRef.current.spellMs;
      if (tap) {
        const tg = eng.tapEndgame();
        const ticks = eng.getState().current ? eng.getState().current.elimTicks : 0;
        return tg ? Math.max(0, tg.autoElimMax - ticks) * tickMs + 2 * tickMs : 0;
      }
      const eg = eng.endgame();
      if (!eg) return 0;
      const revealedNow = inputRef.current ? inputRef.current.getState().revealed : 0;
      return Math.max(0, eg.autoRevealMax - revealedNow) * tickMs + 2 * tickMs;
    };
    // LINEUP's final-stage decision window: a base beat plus a little per-letter
    // typing time, so long fugitives are still reachable once you've spotted them.
    // CRITICAL: computed from the UNSCALED base cfgRef.current.stageMs — the
    // lineupScale must never stretch the last-call coin flip (a 3x window = 12s+).
    // (TAP: no letters to type once the suspect is spotted, so no per-letter typing allowance)
    const lineupWindow = (len) => lineupWindowMs(cfgRef.current.stageMs, tap ? 0 : len);

    if (c.stage < lastStage) {
      stageTimer.current = setTimeout(() => {
        eng.advanceStage();
        const now = eng.getState().current;
        // PRIORITY 1: the multiplier drop — punch the number + a DESCENDING tick.
        juice.multiplierDrop(now.stage, lastStage);
        // Entering the final stage fixes the drain window for the meter. Briefing
        // also reveals the FREE first letter (only if none revealed yet); lineup
        // does not (see above).
        if (now.stage >= lastStage) {
          if (spellAlong) {
            // TAP: no letters at all (a revealed letter would pick the answer out of same-length
            // choices) — the free help is the stage-2 elimination the engine's schedule already made
            if (!tap && inputRef.current.getState().revealed === 0) inputRef.current.revealNextLetter();
            graceMsRef.current = spellWindowMs();
          } else {
            graceMsRef.current = lineupWindow(now.length);
          }
        }
        force();
      }, interval + (c.stage === leadRef.current.stage ? leadRef.current.ms : 0));
    } else if (!spellAlong) {
      // Final stage, LINEUP — hold the decision window, then a walked-away miss.
      // Completing at any point runs the normal clear path (keyboard effect);
      // Escape still skips. No auto-reveal.
      graceMsRef.current = lineupWindow(c.length);
      stageTimer.current = setTimeout(doMiss, graceMsRef.current);
    } else if (tap) {
      // Final stage, TAP — the spell-along's twin: cross out one choice every tickMs until only two
      // stand (engine.eliminateNext caps it), one final hold, then a "walked away" miss. A pick at
      // any point runs pickChoice; the multiplier is already 1x.
      graceMsRef.current = spellWindowMs();
      const tickMs = cfgRef.current.spellMs;
      const finalHoldMs = 2 * tickMs;
      const elimTick = () => {
        if (pendingRef.current !== 'idle') return;
        const t = eng.eliminateNext();
        if (t.eliminated) juice.strike(); // a choice crossed out
        force();
        stageTimer.current = t.exhausted ? setTimeout(doMiss, finalHoldMs) : setTimeout(elimTick, tickMs);
      };
      const tg = eng.tapEndgame();
      const ticksNow = eng.getState().current.elimTicks;
      stageTimer.current = tg && ticksNow < tg.autoElimMax ? setTimeout(elimTick, tickMs) : setTimeout(doMiss, finalHoldMs);
    } else {
      // Final stage — the SPELL-ALONG endgame. Instead of a silent grace then a
      // miss, keep auto-revealing one letter every tickMs until only the last
      // letter is missing (autoRevealMax = length - 1), re-rendering each tick, so
      // the player always gets to finish the word. Completing at any point runs
      // the normal clear path (keyboard effect); Escape still skips. After the
      // last possible reveal, one final hold, then it's a "walked away" miss.
      graceMsRef.current = spellWindowMs();
      const tickMs = cfgRef.current.spellMs;
      const finalHoldMs = 2 * tickMs;
      const autoRevealMax = eng.endgame().autoRevealMax;
      const tick = () => {
        if (pendingRef.current !== 'idle') return;
        const input = inputRef.current;
        if (!input) return;
        const rev = input.revealNextLetter(); // locks the next target letter
        eng.eliminateNext(); // the choices beside the slots narrow on the same beat (desktop)
        if (!rev.complete) juice.strike(); // a letter pencilled in (a completing one gets the stamp)
        force();
        if (rev.complete) {
          resolveClear();
          return;
        }
        if (input.getState().revealed < autoRevealMax) {
          stageTimer.current = setTimeout(tick, tickMs);
        } else {
          stageTimer.current = setTimeout(doMiss, finalHoldMs);
        }
      };
      if (inputRef.current.getState().revealed < autoRevealMax) {
        stageTimer.current = setTimeout(tick, tickMs);
      } else {
        stageTimer.current = setTimeout(doMiss, finalHoldMs);
      }
    }
    return () => clearTimeout(stageTimer.current);
  }, [phase, pending, stageForEffect, wordForEffect, doMiss, resolveClear]);

  // ---- player-paced actions (HINT / SKIP / CONTINUE buttons; Enter + Escape on a keyboard) ----
  // CONTINUE: leave the review card for the next word (or the results, after the last miss).
  const continueRun = useCallback((opts) => {
    // CLASS ROOM: the teacher advances everyone (classAdvance) — the student's CONTINUE does nothing
    if (classRef.current && !(opts && opts.fromClass === true)) return;
    if (pendingRef.current === 'idle') return;
    clearTimeout(pauseTimer.current);
    if (pendingRef.current === 'miss' && engineRef.current.getState().gameOver) {
      reEncodeRef.current = null;
      phaseRef.current = 'over';
      force();
    } else {
      serveNext();
    }
  }, [serveNext]);
  // ANY KEY / TAP between words (THE CASE BEAT): move on now. The tail of the answer just given is not a skip.
  const skipPause = useCallback(() => {
    if (pendingRef.current === 'idle') return;
    if (hasBeat() && Date.now() - settledAtRef.current < SKIP_GUARD_MS) return;
    continueRun();
  }, [continueRun]);
  const skipPauseRef = useRef(skipPause);
  skipPauseRef.current = skipPause;
  // HINT: the next clue stage; at the last stage, the next letter (which can finish the word). It costs
  // what waiting costs on the clock — the multiplier drops a stage, a revealed letter makes it shaky.
  const hint = useCallback(() => {
    if (phaseRef.current !== 'playing' || pendingRef.current !== 'idle') return;
    const eng = engineRef.current;
    const input = inputRef.current;
    const c = eng && eng.getState().current;
    if (!c || c.resolved || !input) return;
    const lastStage = eng.config.stageMultipliers.length - 1;
    if (c.stage < lastStage) {
      hintsRef.current += 1;
      clearTimeout(stageTimer.current);
      eng.advanceStage();
      const now = eng.getState().current;
      juice.multiplierDrop(now.stage, lastStage);
      if (now.stage >= lastStage && modeRef.current !== 'lineup' && !isTap() && input.getState().revealed === 0) {
        input.revealNextLetter(); // the free first letter, as on the clock
      }
      force();
      return;
    }
    if (isTap() && c.choices) {
      // TAP: the final-stage hint crosses out a choice (never below two) instead of a letter
      if (eng.eliminateNext().eliminated) {
        hintsRef.current += 1;
        juice.strike();
        force();
      }
      return;
    }
    hintsRef.current += 1;
    const rev = input.revealNextLetter();
    eng.eliminateNext();
    if (rev.complete) resolveClear();
    else {
      juice.strike();
      force();
    }
  }, [resolveClear]);
  // PICK A CHOICE (tap / click / keys 1-N): the engine judges it, then the normal clear or miss path
  // runs — a wrong pick is a MISS (a life, the word comes back as a revenant). A pick on
  // a crossed-out choice, or between words, does nothing.
  const pickChoice = useCallback((word) => {
    if (phaseRef.current !== 'playing' || pendingRef.current !== 'idle') return;
    const eng = engineRef.current;
    if (!eng) return;
    juice.unlockAudio();
    if (hiddenRef.current.has(word)) return; // taken away by a 50/50
    const j = eng.judgeChoice(word);
    if (!j.valid) return;
    pickedRef.current = { word, ok: j.correct };
    if (j.correct) resolveClear({ revealed: j.revealed });
    else doMiss();
  }, [resolveClear, doMiss]);
  const pickRef = useRef(pickChoice);
  pickRef.current = pickChoice;
  // SKIP: give up on this word — see the answer now (a miss: it comes back later in the run).
  const skip = useCallback(() => {
    if (phaseRef.current !== 'playing' || pendingRef.current !== 'idle') return;
    doMiss();
  }, [doMiss]);
  const continueRef = useRef(continueRun);
  continueRef.current = continueRun;
  const hintRef = useRef(hint);
  hintRef.current = hint;

  // ---- keyboard ----
  //
  // TWO SOURCES, ONE PATH. A physical keyboard arrives as a window `keydown`; a TOUCH device has
  // no physical keyboard, so SatKeyInput (a focusable off-screen <input>) translates the soft
  // keyboard's `beforeinput` into the same calls. Both end up in `handleKey` below, so the slot
  // model — accept only the target's next letter, never advance on a reject — is written once and
  // cannot drift between the two. `keyHandlerRef` is what the component reaches through.
  const keyHandlerRef = useRef(null);
  useEffect(() => {
    if (phase !== 'playing') {
      keyHandlerRef.current = null;
      return undefined;
    }
    // `key` is a KeyboardEvent.key value ('a', 'Backspace', 'Escape'); `preventDefault` is the
    // originating event's, so the soft-keyboard path can suppress the character it would insert.
    const handleKey = (key, preventDefault) => {
      const e = { key, preventDefault: preventDefault || (() => {}) };
      juice.unlockAudio(); // a real key/tap is a valid gesture to start the audio context
      if (pendingRef.current !== 'idle') {
        // A re-encode teaching beat (miss / heavy clear) is showing: any key skips
        // it so fast players aren't held on the second look they don't need. Self-paced, only
        // Enter / Space continue — a stray letter from the word just typed never skips the card.
        if (hasBeat()) {
          e.preventDefault();
          skipPauseRef.current();
          return;
        }
        if (reEncodeRef.current) {
          if (selfPaced() && e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          continueRef.current();
        }
        return;
      }
      const eng = engineRef.current;
      const input = inputRef.current;
      const c = eng.getState().current;
      if (!c || c.resolved || !input) return;

      if (e.key === 'Escape') {
        doMiss();
        return;
      }
      // Enter = HINT (the next clue, or the next letter) — the keyboard twin of the HINT button. Only
      // where there IS a hint button (FRENCH RUSH); in SAT a habitual Enter must not cost a stage.
      if (e.key === 'Enter' && packRef.current.id !== 'sat') {
        e.preventDefault();
        hintRef.current();
        return;
      }
      if (e.key === 'Backspace') {
        input.backspace();
        force();
        return;
      }
      // keys 1-N pick the Nth choice on the card (its number badge)
      if (/^[1-9]$/.test(e.key) && c.choices) {
        const ch = c.choices.choices[Number(e.key) - 1];
        if (ch) {
          e.preventDefault();
          pickRef.current(ch.word);
        }
        return;
      }
      if (!/^\p{L}$/u.test(e.key)) return;
      e.preventDefault();
      wpmKeyStroke(); // WPM (§2): a letter keystroke opens this word's active-typing span

      const res = input.typeLetter(e.key);
      if (res.reason === 'ignored') return; // the e of a typed-out œ (accent folding) — no-op
      if (res.accepted) {
        noteLetters(1, 'sat-rush'); // v11: an accepted LETTER fills the bar (batched, rate-capped)
        if (res.complete) resolveClear();
        else force();
      } else {
        // Rejected key: engine bleeds score / decides the every-3rd reveal.
        // a TRAINING card's wrong key is only a shake: no bleed, no spam reveal, never the spam miss
        const k = eng.registerWrongKeystroke({ free: isTraining() });
        // The word's second spam reveal is a MISS (fix/sat-spam): mashing does not solve words.
        if (k && k.spamMiss) {
          juice.wrongKey();
          doMiss();
          return;
        }
        if (k && k.revealedLetter) {
          const rev = input.revealNextLetter();
          if (rev.complete) {
            resolveClear();
            return;
          }
        }
        juice.wrongKey();
        fxRef.current = {
          shake: fxRef.current.shake + 1,
          badIndex: input.getState().typed.length,
          badKey: fxRef.current.badKey + 1,
        };
        force();
      }
    };
    keyHandlerRef.current = handleKey;
    const onKey = (ev) => {
      // A soft keyboard typing into SatKeyInput ALSO fires keydown here (Android reports the
      // letter, iOS reports 'Unidentified'), which would double-count every letter. When the event
      // came from a text field, the beforeinput path owns it — except Escape, which produces no
      // beforeinput at all and would otherwise be swallowed while the field has focus.
      const t = ev.target;
      const isTextEntry =
        t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (isTextEntry && ev.key !== 'Escape') return;
      handleKey(ev.key, () => ev.preventDefault());
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      keyHandlerRef.current = null;
    };
  }, [phase, doMiss, resolveClear, beginWord]);

  // The soft-keyboard bridge's single entry point. Stable across renders (it reads the ref), so
  // SatKeyInput's listeners never need re-binding.
  const typeKey = useCallback((key, preventDefault) => {
    const fn = keyHandlerRef.current;
    if (fn) fn(key, preventDefault);
  }, []);

  // Persist the learning memory on unmount (a mid-run exit still counts).
  useEffect(() => () => {
    clearTimers();
    persistLexicon();
  }, [persistLexicon]);
  // …and when the page goes away without unmounting (a closed tab, a Chromebook lid, a phone that
  // switches apps): pagehide / hidden are the last reliable moments to write.
  useEffect(() => {
    const flush = () => persistLexicon();
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [persistLexicon]);

  // ---- public actions ----
  // THE SHOP: one tap buys and the run moves straight on (timed) — never a wait on a choice
  const buyItem = useCallback((id) => {
    if (!shopRef.current || !walletRef.current || phaseRef.current !== 'playing') return;
    const r = coins.buy(walletRef.current, id, RUSH_COINS);
    if (!r.ok) return;
    walletRef.current = r.wallet;
    shopRef.current = null;
    trackSR('rush_shop_buy', { item: id });
    if (selfPaced() || pendingRef.current === 'idle') {
      force();
      return;
    }
    clearTimeout(pauseTimer.current);
    serveNext();
  }, [serveNext, trackSR]);

  const freshEngine = useCallback((briefed = [], mode = 'briefing', queue = null, extra = null) => {
    runIdRef.current += 1; // a REAL new run (the page keys its per-run ledgers on this, never on a count dropping)
    clearTimers();
    walletRef.current = coins.createWallet(); // THE RUN'S COINS live and die with the run
    coinPopRef.current = null;
    shopRef.current = null;
    hiddenRef.current = new Set();
    const { stageMs, spellMs, lineupScale, deepEvery, revGap, climb } = cfgRef.current;
    const finite = Array.isArray(queue);
    const lexRecords = lexRef.current && lexRef.current.records ? Object.keys(lexRef.current.records).length : 0;
    trainingRef.current = SAT_FIRST && packRef.current.id === 'sat' && !classRef.current && paceRef.current !== 'self' && lexRecords === 0 ? TRAINING_CARDS : 0;
    engineRef.current = createSatRushEngine({
      words: packRef.current.words,
      recent: readRecentWords(packRef.current.recentKey), // cross-run memory: deprioritize recently-served words
      briefed, // THE BRIEFING's words, served first this run (briefing mode only)
      queue, // FINITE run: the run's own words (null = the endless dev draw)
      config: {
        requeueShaky: finite, // the dropout schedule: shaky clears come back too
        meaningFirst: !!packRef.current.meaningFirst, // FRENCH RUSH leads with the English meaning
        // a LANGUAGE RUSH has no lives at all (rushLang RUSH_RUN, dec20): a run ends when its words are done; a word
        // that gets away too often stops coming back (listed in the results, with its meaning, to study). SAT RUSH:
        // self-paced = nobody "dies" either; timed keeps its lives.
        ...(LANGUAGE_PACK_IDS.has(packRef.current.id)
          ? { lives: RUSH_RUN.lives, maxMissReturns: RUSH_RUN.missReturns }
          : paceRef.current === 'self' ? { lives: 999, maxMissReturns: 2 } : {}),
        playRoot: packRef.current.playRoot !== false, // FRENCH RUSH keeps word families for the review
        ...(finite ? { revenantOffset: Math.min(revGap, FINITE_RETURN_GAP) } : {}),
        mode, // 'briefing' (spell-along net) | 'lineup' (suspect lineup, no spell-along)
        choices: true, // TAP-TO-ANSWER: every word carries its choice set (tapped on touch, clickable / 1-N on desktop)
        stageIntervalMs: stageMs,
        spellAlongMs: spellMs,
        lineupStageScale: lineupScale, // LINEUP stage-cadence multiplier (mode-agnostic in the engine)
        deepCutEvery: deepEvery,
        ...(finite ? {} : { revenantOffset: revGap }),
        tierEvery: climb,
        // LANGUAGE RUSH (nov24): more choices per word (packs.js)
        ...(packRef.current.lineupSize ? { lineupSize: packRef.current.lineupSize } : {}),
        ...(packRef.current.briefingChoices ? { briefingChoices: packRef.current.briefingChoices } : {}),
        ...(packRef.current.plausibleDistractors ? { plausibleDistractors: true } : {}),
        // THE ONE-SECOND LOOP: 4 choices, the 4 most plausible (buildChoices / generateSuspects rank them)
        ...(fastOn() ? { lineupSize: RUSH_LOOP.choices, briefingChoices: RUSH_LOOP.choices } : {}),
        ...(extra || {}),
      },
    });
  }, []);

  // ---- CLASS ROOM (src/satRush/class/) ----
  // Play the teacher's words, in the teacher's order, from `startAt` (a student who rejoins mid-class
  // picks up at the class's current word). Nothing comes back later in the run — the whole class is
  // on the same word — so the dropout schedule is off, and the student's pace is the teacher's.
  const startClassRun = useCallback(({ rows, mode = 'lineup', startAt = 0, onSettle }) => {
    classRef.current = { onSettle: typeof onSettle === 'function' ? onSettle : () => {} };
    paceRef.current = 'self';
    modeRef.current = mode === 'briefing' ? 'briefing' : 'lineup';
    replayRef.current = null;
    briefingRef.current = null;
    briefedSetRef.current = new Set();
    reEncodeRef.current = null;
    freshEngine([], modeRef.current, rows.slice(Math.max(0, startAt)), { requeueShaky: false, maxMissReturns: 0 });
    phaseRef.current = 'playing';
    trackSR('class_run_start', { words: rows.length, startAt });
    beginWord();
  }, [beginWord, freshEngine, trackSR]);
  // The teacher revealed the word: a student still working on it sees its review card (a miss).
  const classReveal = useCallback(() => {
    if (!classRef.current || phaseRef.current !== 'playing' || pendingRef.current !== 'idle') return;
    doMiss();
  }, [doMiss]);
  // The teacher pressed NEXT: close this word if it is still open, then serve the next one (or the
  // results, after the last word).
  const classAdvance = useCallback(() => {
    if (!classRef.current || phaseRef.current !== 'playing') return;
    if (pendingRef.current === 'idle') doMiss();
    continueRun({ fromClass: true });
  }, [doMiss, continueRun]);
  // Leaving the class: the hook goes back to solo rules.
  const endClassRun = useCallback(() => {
    classRef.current = null;
  }, []);

  // THE COUNT-IN: 3, 2, 1, then word 1. No word is served until it ends, so no clock can run under it.
  const endCount = useCallback(() => {
    if (phaseRef.current !== 'count') return;
    clearTimeout(pauseTimer.current);
    countRef.current = null;
    juice.countGo();
    phaseRef.current = 'playing';
    beginWord();
  }, [beginWord]);
  const startCount = useCallback((label) => {
    const beat = (n) => {
      if (n < 1) {
        endCount();
        return;
      }
      countRef.current = { n, label };
      juice.countBeat(n);
      force();
      pauseTimer.current = setTimeout(() => beat(n - 1), COUNT_BEAT_MS);
    };
    clearTimeout(pauseTimer.current);
    phaseRef.current = 'count';
    beat(3);
  }, [endCount]);
  useEffect(() => {
    if (phase !== 'count') return undefined;
    const onKey = (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; // a held START key is not a skip
      e.preventDefault();
      endCount();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, endCount]);

  // Start the actual run in the given mode. BRIEFING serves the studied words first
  // (engine) and fires the dwell metric; LINEUP serves no briefed words. modeRef is
  // set here so every event and the final-stage endgame branch read the live mode.
  const startRun = useCallback(
    (mode) => {
      juice.unlockAudio();
      modeRef.current = mode;
      const briefed =
        mode === 'briefing' && briefingRef.current
          ? briefingRef.current.words.map((r) => r.word)
          : [];
      briefedSetRef.current = new Set(briefed);
      // the words on a study screen the player just went through count as STUDIED (not a replay's)
      if (mode === 'briefing' && briefed.length && !replayRef.current) {
        lexicon.markStudied(lexRef.current, briefed);
        persistLexicon();
      }
      trackSR('mode_start');
      if (mode === 'briefing' && dwellStartRef.current != null && typeof performance !== 'undefined') {
        const ms = Math.round(performance.now() - dwellStartRef.current);
        const words = briefed.length;
        trackSR('briefing_word_dwell_ms', { ms, words, perWord: words ? Math.round(ms / words) : ms });
      }
      dwellStartRef.current = null;
      // THE RUN'S WORDS. A replay plays the last run's unsettled words; BRIEFING hunts exactly the
      // studied deck (shuffled, so the hunt is not the study order); LINEUP builds a case file from
      // the spec + the learning memory (shaky words come back, unseen words lead).
      let queue;
      const isReplay = !!replayRef.current;
      if (isReplay) {
        queue = replayRef.current.slice();
      } else if (mode === 'briefing' && briefingRef.current) {
        queue = shuffleRows(briefingRef.current.words);
      } else {
        const lex = lexRef.current;
        queue = buildRunQueue({
          spec: specRef.current,
          words: packRef.current.words,
          lex,
          session: lex.session || 0,
          recent: readRecentWords(packRef.current.recentKey),
          rng: Math.random,
          deepCutEvery: cfgRef.current.deepEvery,
        }).rows;
      }
      replayRef.current = null;
      freshEngine(briefed, mode, queue);
      // A stranger on a cold link is promised a PLAYABLE board within 2 s (e2e/deep-link.spec.js), so that one run
      // skips the count; every run they start themselves gets it.
      const cold = coldRef.current;
      coldRef.current = false;
      if (hasBeat() && !cold) {
        startCount(isReplay ? `${queue.length} that got away` : `${queue.length} words`);
        return;
      }
      phaseRef.current = 'playing';
      beginWord();
    },
    [beginWord, freshEngine, persistLexicon, startCount, trackSR]
  );

  // Cover Play / results Run-it-back: bump the session counter once, then open the
  // mode picker (always shown, preselected to the last choice — see chooseMode).
  const startGame = useCallback(() => {
    juice.unlockAudio(); // Play click is a valid gesture to unlock the audio context
    const lex = lexRef.current;
    lex.session = (lex.session || 0) + 1; // one bump per run start (session-counter time)
    reEncodeRef.current = null;
    briefingRef.current = null;
    replayRef.current = null;
    phaseRef.current = 'mode';
    force();
  }, []);

  // From the mode picker (or the menu dialog). Remember the choice (so it preselects next time),
  // then CASE SETUP (difficulty + length); BRIEFING then shows the MANDATORY study screen, LINEUP
  // drops straight into the run.
  // Deal THE BRIEFING for the current spec (its length = how many words to study) and show it.
  const openBriefing = useCallback(() => {
    const lex = lexRef.current;
    const spec = specRef.current;
    if (replayRef.current) {
      // REPLAY: re-study exactly the words that got away (no new words, no family regrouping).
      const rows = replayRef.current;
      briefingRef.current = { words: rows, familyMorpheme: null, familyCount: 0, reviewCount: rows.length, reviewWords: new Set(rows.map((r) => r.word)), isReplay: true };
      dwellStartRef.current = typeof performance !== 'undefined' ? performance.now() : null;
      phaseRef.current = 'briefing';
      force();
      return;
    }
    // Exclude the last 3 decks so the briefing refreshes every time (never
    // re-deals a word from the recent window); then append THIS deck and keep only
    // the newest 3. lastBriefed is an array of decks (word-string arrays).
    const recentDecks = Array.isArray(lex.lastBriefed) ? lex.lastBriefed : [];
    briefingRef.current = pickBriefing({
      state: lex,
      session: lex.session,
      words: studyPool(packRef.current, spec, lex),
      rng: Math.random,
      count: spec.length,
      // "skip words I've studied" (FRENCH RUSH, on by default): studied words sit out like the recent
      // decks — pickBriefing backfills from them only if the pool runs short
      exclude: [
        ...recentDecks.flat(),
        ...(spec.skipStudied ? Object.keys(lex.studied || {}) : []),
      ],
    });
    const dealtDeck = briefingRef.current.words.map((r) => r.word);
    lex.lastBriefed = [...recentDecks, dealtDeck].slice(-3);
    persistLexicon();
    trackSR('briefing_shown', {
      familyMorpheme: briefingRef.current.familyMorpheme,
      reviewCount: briefingRef.current.reviewCount,
      words: dealtDeck.length,
      difficulty: spec.difficulty,
    });
    dwellStartRef.current = typeof performance !== 'undefined' ? performance.now() : null;
    phaseRef.current = 'briefing';
    force();
  }, [persistLexicon, trackSR]);

  // The remembered CASE SETUP choices, per mode: { difficulty, lineup: length, briefing: length }.
  const setupPrefs = () => {
    const p = lexRef.current.setup;
    const prefs = p && typeof p === 'object' ? p : {};
    // a pack's default level (LANGUAGE rushes: HARD, nov24 round 2) wins over a level remembered from before it
    // existed — once: the player's own pick after this (levelPicked) is remembered again
    const def = packRef.current.ui && packRef.current.ui.defaultDifficulty;
    return def && !prefs.levelPicked ? { ...prefs, difficulty: def } : prefs;
  };

  // TEACHER LINK (FRENCH RUSH ?mode=&level=&n=&theme=&pace=): preselect CASE SETUP with that set.
  const applyPreset = useCallback(({ mode, difficulty, length, category, pace } = {}) => {
    const lex = lexRef.current;
    const m = mode === 'briefing' ? 'briefing' : 'lineup';
    lex.setup = { ...setupPrefs(), difficulty, levelPicked: !!difficulty, [m]: Number(length) || undefined, category: category || null, pace };
    lex.mode = m;
    persistLexicon();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistLexicon]);

  // Where a word stands in the learning memory (WORD BANK): 'known' | 'learning' | 'new'.
  // Has the player studied this word on a study screen? (WORD BANK's studied filter)
  const studiedOf = useCallback((word) => lexicon.hasStudied(lexRef.current, word), []);

  const masteryOf = useCallback((word) => {
    const lex = lexRef.current;
    if (lexicon.isMastered(lex, word)) return 'known';
    return lexicon.hasSeen(lex, word) ? 'learning' : 'new';
  }, []);

  // CASE SETUP → go. Remembers the choice, then BRIEFING deals the study deck, LINEUP starts.
  const confirmSetup = useCallback(
    ({ difficulty, length, category = null, pace = null, skipStudied = null } = {}) => {
      juice.unlockAudio();
      const mode = modeRef.current;
      const spec = normalizeSpec({
        pack: packRef.current.id,
        mode,
        difficulty,
        length,
        category,
        pace: pace || packRef.current.defaultPace,
        skipStudied: skipStudied == null ? !!packRef.current.studyNonGuessable : skipStudied,
      });
      specRef.current = spec;
      paceRef.current = spec.pace;
      const lex = lexRef.current;
      lex.setup = { ...setupPrefs(), difficulty: spec.difficulty, levelPicked: true, [mode]: spec.length, category: spec.category, pace: spec.pace, skipStudied: spec.skipStudied };
      persistLexicon();
      trackSR('setup_confirmed', { difficulty: spec.difficulty, length: spec.length });
      if (mode === 'lineup') {
        briefingRef.current = null;
        startRun('lineup');
      } else {
        openBriefing();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openBriefing, persistLexicon, startRun, trackSR]
  );

  const chooseMode = useCallback(
    (mode, { skipSetup = false } = {}) => {
      juice.unlockAudio();
      const lex = lexRef.current;
      lex.mode = mode;
      persistLexicon();
      modeRef.current = mode;
      replayRef.current = null;
      trackSR('mode_selected');
      // CASE SETUP: difficulty + how many words. A cold deep link skips it (remembered or default
      // choices) so a stranger still lands on a playable board.
      coldRef.current = skipSetup;
      if (!skipSetup) {
        phaseRef.current = 'setup';
        force();
        return;
      }
      const prefs = setupPrefs();
      confirmSetup({ difficulty: prefs.difficulty, length: prefs[mode], category: prefs.category || null, pace: prefs.pace || null, skipStudied: prefs.skipStudied == null ? null : prefs.skipStudied });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [confirmSetup, persistLexicon, trackSR]
  );

  // RUN IT BACK (dec16 second-game loop): the results' main button plays ANOTHER case with the SAME mode + CASE SETUP as the
  // run just played - no mode picker, no setup. LINEUP deals a fresh case straight into the 3-2-1; BRIEFING deals a fresh
  // study deck (its study screen is mandatory by design, see chooseMode) and the 3-2-1 follows it. The picker stays one
  // tap away (results 'Change setup' -> startGame). With no run behind it (no spec yet) it falls back to the picker.
  const runItBack = useCallback(() => {
    const spec = specRef.current;
    const mode = modeRef.current;
    if (!spec || (mode !== 'lineup' && mode !== 'briefing')) { startGame(); return; }
    juice.unlockAudio();
    const lex = lexRef.current;
    lex.session = (lex.session || 0) + 1; // one bump per run start, as startGame does
    reEncodeRef.current = null;
    replayRef.current = null;
    coldRef.current = false; // a run the player starts gets the 3-2-1
    trackSR('run_it_back', { mode, difficulty: spec.difficulty, length: spec.length });
    if (mode === 'lineup') {
      briefingRef.current = null;
      startRun('lineup');
    } else {
      openBriefing();
    }
  }, [openBriefing, startGame, startRun, trackSR]);

  // From the results: play again on ONLY the words that did not settle clean last run (missed, or
  // captured only by leaning on the letters). Same mode + spec; BRIEFING re-studies them first.
  const replayMisses = useCallback(() => {
    const eng = engineRef.current;
    const log = eng ? eng.results().caseLog || [] : [];
    const byWord = new Map(packRef.current.words.map((r) => [r.word, r]));
    const rows = log.filter((c) => !c.clean || c.misses > 0).map((c) => byWord.get(c.word)).filter(Boolean);
    if (!rows.length) return;
    const lex = lexRef.current;
    lex.session = (lex.session || 0) + 1;
    reEncodeRef.current = null;
    replayRef.current = rows;
    trackSR('replay_misses', { words: rows.length });
    if (modeRef.current === 'lineup') {
      briefingRef.current = null;
      startRun('lineup');
    } else {
      openBriefing();
    }
  }, [openBriefing, startRun, trackSR]);


  // The pack's own HOME (FRENCH RUSH's exits — Andy: "switch exit … to the actual menu"): stop any
  // run and show the cover.
  const backToStart = useCallback(() => {
    clearTimers();
    classRef.current = null;
    pendingRef.current = 'idle';
    reEncodeRef.current = null;
    replayRef.current = null;
    phaseRef.current = 'start';
    force();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // CASE SETUP's back chip: return to the mode picker (no session bump — no run started).
  const backToModes = useCallback(() => {
    replayRef.current = null;
    phaseRef.current = 'mode';
    force();
  }, []);

  // From the briefing screen: begin the (briefing-mode) run. No skip path exists.
  const beginRunFromBriefing = useCallback(() => startRun('briefing'), [startRun]);

  // CLEAN mid-run abandon (the HUD exit ✕): stop the run without finishing it.
  //  - clearTimers() cancels the between-word pause + the stage/spell tick, so NO
  //    queued doMiss / stage tick fires after we leave (see runTimers.js).
  //  - drop out of 'playing' (→ 'start') so the stage effect can't reschedule and
  //    the music-duck effect restores the normal level BEFORE unmount — the same
  //    restore the results-screen exit gets (verified: phase ≠ 'playing' ⇒ 0.3,
  //    and the effect cleanup restores 0.3 again on unmount either way).
  //  - fire run_abandoned for analytics. NOT run_end: the run didn't finish.
  //  - lexicon/localStorage is already persisted at every outcome (and again on
  //    unmount), so there is nothing to save here — this only STOPS the clock.
  // The component follows this with onExit() (goHome); no results screen is shown.
  const abandonRun = useCallback(() => {
    clearTimers();
    const wordNumber = engineRef.current ? engineRef.current.getState().wordNumber : 0;
    trackSR('run_abandoned', { wordNumber });
    pendingRef.current = 'idle';
    phaseRef.current = 'start';
    force();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackSR]);

  const setStageMs = useCallback((ms) => {
    cfgRef.current.stageMs = ms;
    force(); // the running stage effect picks up the new value on its next schedule
  }, []);

  const setSpellMs = useCallback((ms) => {
    cfgRef.current.spellMs = ms;
    force(); // the spell-along endgame picks up the new cadence on its next tick
  }, []);

  const setKnob = useCallback((key, value) => {
    cfgRef.current[key] = value;
    force();
  }, []);

  // ---- dev-only scenes (drive the engine into a state via public methods only,
  // so nothing here is a rule shortcut — it's just fast-forwarded real play) ----
  const scene = useCallback(
    (which) => {
      // ?scenemode=lineup shoots the scene in a LINEUP run (suspects + no spell-along); the
      // default is a BRIEFING run. The mode is set explicitly so a remembered pick never leaks in.
      const sceneMode =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('scenemode') === 'lineup'
          ? 'lineup'
          : 'briefing';
      modeRef.current = sceneMode;
      freshEngine([], sceneMode);
      phaseRef.current = 'playing';
      const eng = engineRef.current;

      // 'results' synthesizes a finished run (varied ante clears + a hot streak,
      // then out of lives) and jumps to the results screen for the shot.
      if (which === 'results') {
        for (let i = 0; i < 14; i++) {
          eng.nextWord();
          const st = i % 3; // clears at stages 0/1/2 for a realistic avg ante
          for (let s = 0; s < st; s++) eng.advanceStage();
          eng.submitCorrect();
        }
        for (let i = 0; i < 3; i++) {
          eng.nextWord();
          eng.miss();
        }
        phaseRef.current = 'over';
        force();
        return;
      }

      const present = () => {
        const c = eng.getState().current;
        inputRef.current = createSlotInput({ target: c.word, accentFold: packRef.current.accentFold });
        pendingRef.current = 'idle';
        msgRef.current = null;
      };
      if (which === 'deep') {
        while (!eng.getState().current || !eng.getState().current.isDeepCut) eng.nextWord();
        present();
      } else if (which === 'revenant') {
        eng.nextWord();
        eng.miss();
        while (!eng.getState().current || !eng.getState().current.isRevenant) eng.nextWord();
        present();
      } else {
        beginWord();
      }
      // Advance to a representative stage so the card is populated for the shot.
      // In the 3-stage model stage 1 shows sentence + definition + aliases (a full,
      // pre-endgame clue stack) — the right "mid-word" look for a scene; stage 2 is
      // the final/spell-along stage, so scenes stop at 1. A ?lock= letter shot goes
      // to the final stage (usually paired with ?freeze=1 to hold it still).
      const maxStage = eng.config.stageMultipliers.length - 1;
      const target = Math.min(maxStage, SAT_RUSH_LOCK ? maxStage : 1);
      while (eng.getState().current.stage < target) eng.advanceStage();
      for (let i = 0; i < SAT_RUSH_LOCK && inputRef.current; i++) {
        inputRef.current.revealNextLetter();
      }
      // Event framing is view-driven on the poster now (revenant = ESCAPED
      // overprint, deep cut = MOST WANTED header), so no corner stamp is set here.
      stampRef.current = null;
      force();
    },
    [beginWord, freshEngine]
  );

  // Dev/QA: jump straight into a scene on load when `?scene=` is set.
  useEffect(() => {
    if (SAT_RUSH_DEV_TUNER && SAT_RUSH_SCENE) scene(SAT_RUSH_SCENE);
  }, [scene]);

  // Reveal a couple of letters on the current word (for the mid-word shot).
  const debugRevealTwo = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    input.revealNextLetter();
    input.revealNextLetter();
    engineRef.current.advanceStage();
    engineRef.current.advanceStage();
    force();
  }, []);

  // ---- derived view model for the components ----
  const view = buildView(state, cur, engineRef.current, inputRef.current, {
    phase,
    runId: runIdRef.current,
    pending,
    msg: msgRef.current,
    training: isTraining(), // a first run's TRAINING card (satFirst.js): the slower stage beat + the one-line hint
    fx: fxRef.current,
    cfg: cfgRef.current,
    graceMs: graceMsRef.current, // spell-along drain window, fixed at final-stage entry
    stamp: stampRef.current, // paper stamp for the top corner (or null)
    reEncode: reEncodeRef.current, // the teaching beat shown during a miss/heavy-clear pause
    briefing: briefingRef.current,
    lex: lexRef.current,
    mode: modeRef.current, // the current run's mode (drives the lineup UI / spell block)
    lastMode: lexRef.current.mode, // remembered choice, for the picker's preselect
    lastCleared: lastClearedRef.current, // {word,id} — RARITY scoring + pop
    spec: specRef.current,
    setupPrefs: lexRef.current.setup || null,
    pack: packRef.current,
    pace: paceRef.current,
    answerMode: tapRef.current ? 'tap' : 'type',
    picked: pickedRef.current,
    count: countRef.current,
    leaving: leavingRef.current,
    lead: leadRef.current,
    // THE RUN'S COINS (a solo LANGUAGE RUSH run; null otherwise)
    wallet: walletRef.current && (coinsOn() || (phase === 'over' && walletRef.current.answers > 0)) ? walletRef.current : null,
    coinsLive: coinsOn(),
    coinPop: coinPopRef.current,
    shop: shopRef.current,
    hidden: hiddenRef.current,
  });

  return {
    view,
    typeKey,
    pickChoice,
    buyItem,
    startGame,
    runItBack,
    chooseMode,
    confirmSetup,
    replayMisses,
    backToModes,
    hint,
    skip,
    continueRun,
    skipPause,
    skipCount: endCount,
    startClassRun,
    classReveal,
    classAdvance,
    endClassRun,
    backToStart,
    applyPreset,
    masteryOf,
    studiedOf,
    startRun: beginRunFromBriefing,
    abandonRun,
    setStageMs,
    setSpellMs,
    setKnob,
    scene,
    debugRevealTwo,
  };
}

// Pure: one stage's base length. The per-card read+type beat in BRIEFING, the flat base in LINEUP, and a live
// ?stage= / tuner value over both. The stage timer and the drain bar both read it, so they end together.
function baseStageMs(tuned, mode, c) {
  if (tuned !== SAT_RUSH_STAGE_MS) return tuned;
  return mode === 'lineup' ? SAT_RUSH_STAGE_MS : stageMsForCard(c.row || c);
}

// Pure: a shuffled copy of a row list (the briefing deck → the hunt order).
function shuffleRows(rows, rng = Math.random) {
  const a = rows.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Pure: the end screen's CASE FILE — each distinct word of the run with how it went this run
// (captured clean / leaned on the letters / got away) and where it now stands in the learning
// memory (lexicon box: KNOWN at box >= 3, LEARNING once seen, NEW otherwise).
function buildCaseFile(results, lex, pack) {
  const log = Array.isArray(results.caseLog) ? results.caseLog : [];
  return log.map((c) => {
    const rec = lex && lex.records ? lex.records[c.word] : null;
    const mastery = lexicon.isMastered(lex, c.word) ? 'known' : rec && rec.seen > 0 ? 'learning' : 'new';
    // clean = caught without help first time; recaptured = got away, caught on its return;
    // shaky = only ever caught leaning on the letters; escaped = never caught
    const outcome = !c.captured ? 'escaped' : c.misses > 0 ? 'recaptured' : c.clean ? 'clean' : 'shaky';
    return { word: c.word, pos: posLabelOf(pack, c), rawPos: c.pos, gender: c.gender || null, gloss: c.gloss, context: c.context, contextEn: c.contextEn || null, outcome, mastery, misses: c.misses };
  });
}

// Pure: the data for the re-encode teaching beat — the sentence (the UI fills the
// blank with the answer and highlights it), the definition, and ONE cousin from
// the root if there is one. Built from the live presentation at the moment of a
// miss or a heavy-reveal clear.
function buildReEncode(cw, kind) {
  const cousin = cw.root && Array.isArray(cw.root.cousins) && cw.root.cousins.length ? cw.root.cousins[0] : null;
  return { word: cw.word, pos: cw.pos, gender: cw.gender || null, falseFriend: !!(cw.row && cw.row.falseFriend), context: cw.context, contextEn: cw.contextEn || null, gloss: cw.gloss, root: cw.root, cousin, kind };
}

// Pure: build the per-card data THE BRIEFING renders — the filled sentence is the
// encode step, so it's front and centre; cousins the player has already met get a
// "you know this one" tick (the transfer moment made visible).
function buildBriefingView(briefing, lex, pack) {
  if (!briefing) return null;
  const cards = briefing.words.map((row) => ({
    word: row.word,
    pos: posLabelOf(pack, row),
    rawPos: row.pos,
    gender: row.gender || null,
    contextEn: row.contextEn || null,
    length: row.word.length,
    context: row.context,
    gloss: row.gloss,
    root: row.root,
    isReview: briefing.reviewWords.has(row.word),
    knownCousins:
      row.root && Array.isArray(row.root.cousins)
        ? row.root.cousins.filter((c) => lexicon.hasSeen(lex, c))
        : [],
  }));
  return { familyMorpheme: briefing.familyMorpheme, familyCount: briefing.familyCount, reviewCount: briefing.reviewCount, isReplay: !!briefing.isReplay, cards };
}

// Pure: assemble everything the components render from the engine/input state.
// a bought 50/50: its two wrong choices read as crossed out (the engine never knows; the hook ignores a tap on them)
function withHidden(view, hidden) {
  if (!view || !hidden || !hidden.size) return view;
  const list = view.list.map((c) => (hidden.has(c.word) ? { ...c, eliminated: true } : c));
  return { ...view, list, standing: list.filter((c) => !c.eliminated).length };
}

function buildView(state, cur, eng, input, extra) {
  const base = {
    phase: extra.phase,
    runId: extra.runId, // bumps once per started run (freshEngine) — present on every view, the results included
    pending: extra.pending,
    // a TRAINING card says what to do on the message line until the word has something else to say
    msg: extra.msg || (extra.training && extra.pending === 'idle' && cur && eng
      ? { kind: 'train', text: trainingHint(state.wordNumber, cur.stage >= eng.config.stageMultipliers.length - 1) }
      : null),
    training: !!extra.training,
    fx: extra.fx,
    cfg: extra.cfg,
    stamp: extra.stamp,
    count: extra.count, // THE COUNT-IN ({ n, label }) or null
    leaving: extra.leaving, // the settled poster is sliding off
    reEncode: extra.reEncode,
    briefing: buildBriefingView(extra.briefing, extra.lex, extra.pack),
    mode: extra.mode, // 'briefing' | 'lineup' — the current run's mode
    lastMode: extra.lastMode, // remembered choice, for the picker's preselect
    // RARITY: the last cleared word + its monotonic id (aligned with `cleared`), for scoring/pop.
    lastClearedWord: extra.lastCleared ? extra.lastCleared.word : '',
    clearId: extra.lastCleared ? extra.lastCleared.id : 0,
    lastClearedStage: extra.lastCleared && Number.isFinite(extra.lastCleared.stage) ? extra.lastCleared.stage : null, // DAILY CONTRACTS (5x = stage 0)
    spec: extra.spec, // the run's RunSpec (CASE SETUP / results)
    pace: extra.pace, // 'self' (no clock: HINT / CONTINUE) | 'timed'
    answerMode: extra.answerMode, // 'tap' (touch: pick a choice, no field) | 'type' (keyboard + clickable choices)
    setupPrefs: extra.setupPrefs, // remembered CASE SETUP choices (preselect)
    knownCount: lexicon.masteredCount(extra.lex), // words at the mastery box (CASE SETUP line)
    packSize: extra.pack.words.length,
    pack: extra.pack,
    lengths: LENGTHS,
    // The share of that clear's wins/XP it earned (1 unless letters were revealed by wrong keys).
    lastClearedPaid: extra.lastCleared && Number.isFinite(extra.lastCleared.paid) ? extra.lastCleared.paid : 1,
  };
  // Results live outside the per-word view: a finite run that COMPLETES has no current word. Built
  // only once the run is over (a keystroke re-renders this view; the results never change mid-word).
  // THE RUN'S COINS on the view: the balance (HUD), the last pay (the pop), the shop when it is open
  base.coins = extra.wallet ? { coins: extra.wallet.coins, earned: extra.wallet.earned } : null;
  base.coinPop = extra.wallet && extra.coinsLive ? extra.coinPop : null;
  base.shop =
    extra.wallet && extra.coinsLive && extra.shop
      ? { open: true, items: RUSH_COINS.items.map((i) => ({ ...i, affordable: extra.wallet.coins >= i.price })) }
      : null;
  if (eng && extra.phase === 'over') {
    const r = eng.results();
    base.results = {
      ...r,
      coins: extra.wallet ? extra.wallet.earned : null,
      mastered: lexicon.masteredCount(extra.lex),
      keepMissing: lexicon.mostMissed(extra.lex, 6),
      caseFile: buildCaseFile(r, extra.lex, extra.pack),
      spec: extra.spec,
    };
  }
  if (!state || !cur || !eng) return { ...base, hasWord: false };

  // The drain-bar animation must match the ACTUAL stage timer, so it carries the
  // same deep-cut × lineup scaling (lineupScale read live from cfg). atFinal words
  // drain over graceMs instead (the lineup last-call / spell-along window).
  const interval = effectiveStageIntervalMs(
    baseStageMs(extra.cfg.stageMs, extra.mode, cur),
    { isDeepCut: cur.isDeepCut, mode: extra.mode },
    { ...eng.config, lineupStageScale: extra.cfg.lineupScale }
  ) * (extra.training ? TRAINING_STAGE_SCALE : 1);
  const atFinal = cur.stage >= eng.config.stageMultipliers.length - 1;

  // Which state the card is in (for the tag + styling).
  // The poster also reads the raw booleans directly: a revenant that is ALSO a
  // deep cut wears the MOST WANTED header AND the ESCAPED overprint.
  let kind = 'normal';
  if (cur.isRevenant) kind = 'rev';
  else if (cur.isDeepCut) kind = 'deep';

  return {
    ...base,
    hasWord: true,
    revenant: cur.isRevenant,
    deepCut: cur.isDeepCut,
    missCount: cur.missCount,
    score: state.score,
    streak: state.currentStreak,
    bestStreak: state.bestStreak,
    wordNumber: state.wordNumber,
    cleared: state.cleared, // running count of cleared words (drives the live wins pill)
    lives: state.lives,
    maxLives: eng.config.lives,
    kind,
    multiplier: eng.currentMultiplier(),
    stage: cur.stage,
    maxStage: eng.config.stageMultipliers.length - 1,
    atFinal,
    interval,
    leadMs: cur.stage === extra.lead.stage ? extra.lead.ms : 0, // the poster's landing: the drain waits for it
    graceMs: extra.graceMs, // full spell-along window (fixed at final-stage entry)
    meta: `${posLabelOf(extra.pack, cur)} · ${cur.length} letters · tier ${cur.tier}`,
    pos: posLabelOf(extra.pack, cur),
    posShort: posLabelOf(extra.pack, cur, true),
    tier: cur.tier,
    reveals: cur.reveals.map((r) => ({ type: r.type, stage: r.stage, visible: r.stage <= cur.stage })),
    context: cur.context,
    gloss: cur.gloss,
    root: playRoot(cur.root, cur.word), // never prints the answer (see playRoot)
    wordLength: cur.length,
    slots: input ? input.getSlots() : [],
    // LINEUP mode: the suspect lineup for the current word, each marked eliminated
    // once its stage is reached. `isAnswer` is deliberately NOT exposed — the UI can
    // never reveal which suspect is the fugitive. null in briefing mode.
    suspects: cur.suspects
      ? {
          count: cur.suspects.count,
          standing: suspectsStanding(cur.suspects.lineup, cur.stage),
          lineup: cur.suspects.lineup.map((s) => ({
            word: s.word,
            eliminated: s.eliminatedAtStage != null && cur.stage >= s.eliminatedAtStage,
          })),
        }
      : null,
    // TAP-TO-ANSWER: the card's choices in their fixed display order, crossed out as the stage /
    // endgame narrows them (isAnswer stays inside the engine), + the pick this word got.
    // a bought 50/50's two wrong choices read as crossed out
    choices: withHidden(eng.choiceView(), extra.hidden),
    picked: extra.picked,
    // Results carry the mastered count (box ≥ 3) so the end screen can headline it
    // as the number that makes the mode legibly a study tool, and the persistent
    // WORDS YOU KEEP MISSING list (top sticky misses) so the end screen can point
    // the player straight at what to study next.
    lastWord: !!state.finite && state.runTotal > 1 && state.runRemaining === 0, // nothing left in the case after this
    isReturn: !!cur.isReturn, // a SECOND LOOK (shaky clear brought back)
    // the word's theme (packs with categories — FRENCH RUSH prints it where SAT prints WANTED)
    theme: ((extra.pack.categories || []).find((c) => c.id === (cur.row && cur.row.category)) || {}).label || null,
    // FINITE run progress for the HUD: words settled / the run's length.
    runTotal: state.runTotal || 0,
    settled: state.settled || 0,
    // the run's answers so far (the solo BEST lane races `cleared` against the record at the same point)
    answered: (state.cleared || 0) + (state.missed || 0),
  };
}
