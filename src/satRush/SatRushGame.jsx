// SatRushGame.jsx — SAT RUSH container. Owns nothing but layout + screen state;
// all game logic lives in useSatRushGame (which drives engine.js + input.js).
//
// ────────────────────────────────────────────────────────────────────────────
// MOBILE INPUT IS NOT SOLVED (intentionally — see the build spec). The layout is
// responsive and reads fine on a phone, but the mode is driven by physical
// `keydown` events, which a touch device doesn't have. What breaks on mobile,
// and why it's genuinely hard (not just unwired):
//   1. No hardware keyboard → nothing to type. The obvious fix (a hidden <input>
//      to summon the soft keyboard) fights the whole mechanic: the slot model
//      REJECTS invalid keys without advancing, but a native input/IME buffers
//      text, autocorrects, and predicts — you can't cleanly reject a keystroke
//      mid-composition.
//   2. Even with a soft keyboard, it covers ~half the screen, so the sentence +
//      ante + slots can't all stay visible — the core "read the sentence, watch
//      the multiplier, type" loop doesn't fit.
//   3. Typing `perspicacious` on glass against a dropping multiplier is just
//      miserable; a bespoke on-screen key grid is probably the real answer, and
//      that's a design project of its own.
// So: playable + laid out on mobile, but input is desktop-keyboard only for now.
// UPDATE (feat/sat-tap): SOLVED BY NOT TYPING. Andy: "SAT rush doesnt need typing just tapping the
// right answer is enough". A touch device answers by tapping one of the card's choices (engine.js
// buildChoices) — no field is mounted, so the keyboard never opens; eliminations replace the
// spell-along. A desktop still types, with the same choices clickable / on keys 1-N.
// ────────────────────────────────────────────────────────────────────────────
import { useGameXpRunMark } from '../components/xp/XpEarned';
import { useEffect, useRef, useState } from 'react';
import './SatRush.css';
import './satFonts.js'; // Dela Gothic One + Bangers ride this chunk, not index.html (dec12 cold load)
import './SatRushPlay.css';
import { bankWordWins, bankWeight, awardWordXp, perWordRateNow, subscribeWins } from '../progress/wins';
import { cappedWordMult, modePower } from '../progress/xp';
import { recordAcceptedWord } from '../progress/collection';
import { noteWord } from '../progress/records';
import { contractEvent } from '../progress/contracts/bus.js';
import { loadRarityIndex, rarityOf } from '../progress/rarityIndex';
import { satRarityMult } from '../progress/rarity';
import { freshCombo, comboAccept, comboBreak } from '../progress/combo';
import { makeLuckyOracle, luckyReward, randomSeed } from '../progress/luck';
import { wpmStart, wpmAddWord, wpmEnd } from '../progress/wpmLive';
import { formatRate, formatMultExact } from '../format';
// NOTE: the run's wins total IS shown on the results screen, but SatRushResults
// renders it in SAT Rush's own manga style (`+{winsEarned}` in .sr-winspanel) —
// deliberately NOT the neon house `WinsEarnedTotal` component (SAT Rush visual
// rule). So only WinsHudPill is imported here.
import { WinsHudPill } from '../components/WinsHud';
// The standing multiplier readout (item 3) — SAT Rush had no payout receipt at all.
import LiveStack from '../components/LiveStack';
import { useSatRushGame } from './useSatRushGame';
import { SAT_RUSH_DEV_TUNER, SAT_RUSH_SCENE } from './config';
import { setShakeTarget } from './juice';
import Hud from './Hud';
import { holdContractToasts } from '../progress/contracts/playHold.js';
import { SAT_JUICE, attachSatJuice, primeSatJuice, satBounty, satBountyBreak } from './satJuice';
import WordCard from './WordCard';
import CountIn from './CountIn';
import PosterSlide from './PosterSlide';
import SatRushResults from './SatRushResults';
import Briefing from './BriefingScreen';
import ModeSelect from './ModeSelect';
import CaseSetup from './CaseSetup';
import DevTuner from './DevTuner';
import SatKeyInput from './SatKeyInput';
import { LevelUpChip } from '../components/FeelLadder';
import { GemPop, useGemsRunMark } from '../components/gems/Gems';
import { usePlayClock } from '../progress/playClock.js';

export default function SatRushGame({ onExit, musicSetVolume, offerMenu = false, autoStart = false, startMode = null }) {
  usePlayClock(); // TIME PLAYED on the profile (visible time on a game screen only)
  const game = useSatRushGame();
  const { view } = game;
  const appRef = useRef(null);

  // DEEP LINK -> A PLAYABLE RUN, not a cover.
  //
  // CHAIN and FUSE hand a /chain/play visitor a live board on the first frame. SAT RUSH handed them
  // the COVER, and from there a stranger needed four more taps — PLAY, a mode, five briefing cards,
  // "Start the run" — before a single word appeared. On the one link we point acquisition traffic
  // at, that is four chances to leave. So a deep-landed session starts a run itself.
  //
  // LINEUP, not BRIEFING: it is the mode that "drops straight into the run" (the briefing is a
  // MANDATORY study screen by design and must not be auto-skipped past — see chooseMode). LINEUP is
  // also self-explanatory cold: a clue and six candidates, which needs no teaching screen. The mode
  // picker stays reachable — `autoStart` is retired the moment the player reaches the menu (App's
  // goHome), so entering SAT from its menu card afterwards shows the cover and the choice as usual.
  //
  // startGame() first, so the session counter still bumps exactly once per run start (the lexicon
  // scheduler reads it); it lands on 'mode' for one synchronous beat before chooseMode leaves it.
  const autoStartedRef = useRef(false);
  useEffect(() => {
    // the menu dialog's mode pick (startMode) opens that mode the same way — straight past the cover + picker
    const pick = startMode === 'briefing' || startMode === 'lineup' ? startMode : autoStart ? 'lineup' : null;
    if (!pick || autoStartedRef.current) return;
    if (view.phase !== 'start') return;
    autoStartedRef.current = true;
    game.startGame();
    // the menu dialog's pick goes to CASE SETUP; a cold deep link skips it (remembered/default
    // choices) so a stranger still lands on a playable board
    game.chooseMode(pick, { skipSetup: !startMode && !!autoStart });
    // game is a stable hook object; this fires once, guarded by the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, startMode, view.phase]);

  // WINS: BANK per cleared word as the run plays (§2) so leaving mid-run keeps what was
  // earned — no end-of-run payout (that would double-pay). `view.cleared` is the authoritative
  // running count; we bank the delta each time it climbs and reset the ledger when a fresh run
  // drops it back to 0. bankWordWins queues the "+N WINS" menu stamp and gates on 3 words.
  const satBankedWordsRef = useRef(0);
  const satRunIdRef = useRef(0); // the run the per-run ledger belongs to (view.runId; 0 = none started yet)
  const satWeightRef = useRef(0); // running sum of cleared words' reward weights
  // PARITY (feat/sat-parity): SAT was the ONLY mode without a combo or a lucky roll. Every other
  // mode banks rarity x combo x lucky; SAT banked rarity alone, which is why — once its rarity
  // DOUBLE COUNT was removed — it could not be seated anywhere near Blitz without blowing the
  // cross-mode spread. An exhaustive card-space search says so: with rarity alone there is NO
  // card assignment that satisfies "CHAIN and FUSE lead", "SAT within 20% of Blitz" and
  // "spread < 2.00x" at once. With parity there is, at 9.4% headroom.
  // The streak is the mode's own: SAT already tracks one (it drives the results
  // panel), so the combo is a payout reading of a thing the player can already see.
  const comboRef = useRef(freshCombo());
  const luckyOracleRef = useRef(makeLuckyOracle(randomSeed()));
  const satMissesRef = useRef(0);
  const [winsEarned, setWinsEarned] = useState(0);
  // BONUS CREDITS THIS RUN (H6/H15) — the same per-run ledger lines CHAIN/FUSE collect. A mastery
  // or collection milestone credited mid-run showed as a toast and then vanished from the results,
  // so the balance moved by more than "+N wins earned" claimed. Reset when a run starts playing.
  const [winsBonusLines, setWinsBonusLines] = useState([]);
  useEffect(() => subscribeWins((e) => {
    if (e && e.kind === 'bonus' && e.amount > 0) setWinsBonusLines((prev) => [...prev, e]);
  }), []);
  // GEMS: this run's ledger mark (taken as each run starts playing) — the results page's "+N gems" line
  const gemsSince = useGemsRunMark(view.phase === 'playing');
  // dec25: the contract toasts' right-edge spot is over the SUSPECTS on a PC — a finished contract waits for the run's
  // end, where the CASE CLOSED page's PROGRESS PARADE says it in the flow (left mid-run: it plays then)
  const phaseNow = useRef(view.phase);
  phaseNow.current = view.phase;
  const runLive = view.phase === 'playing' || view.phase === 'count';
  useEffect(() => {
    if (!runLive) return undefined;
    holdContractToasts(true);
    return () => holdContractToasts(false, { parade: phaseNow.current === 'over' });
  }, [runLive]);
  const xpSince = useGameXpRunMark(view.phase === 'playing'); // GAME XP (oct21): this run's words
  const satPrevPhaseRef = useRef(view.phase);
  useEffect(() => {
    if (view.phase === 'playing' && satPrevPhaseRef.current !== 'playing') setWinsBonusLines([]);
    satPrevPhaseRef.current = view.phase;
  }, [view.phase]);
  // Preload the rarity rank index + begin a WPM session; flush it on unmount (leave/exit).
  useEffect(() => {
    loadRarityIndex();
    wpmStart('satRush');
    return () => wpmEnd();
  }, []);
  useEffect(() => {
    const cleared = view.cleared || 0;
    // A FRESH RUN is a new run id (the hook bumps it when a run starts) — NOT the count dropping: a completed case has no
    // word on the page, so its results view carries no `cleared`, which used to read as a new run and wiped the WINS the
    // case had banked ("no wins earned" on a 10/10 case).
    if (view.runId !== satRunIdRef.current) {
      satRunIdRef.current = view.runId;
      // reset our per-run ledger + displayed total + rarity weight, and start a fresh WPM session (flushes the previous run's).
      satBankedWordsRef.current = 0;
      satWeightRef.current = 0;
      comboRef.current = freshCombo();
      satMissesRef.current = 0;
      wpmStart('satRush');
      setWinsEarned(0);
    }
    if (cleared > satBankedWordsRef.current) {
      // RARITY: score the just-cleared word (view.lastClearedWord is aligned with `cleared`).
      // A clear normally bumps the count by 1; if it ever jumps, credit the extra words at ×1.
      const delta = cleared - satBankedWordsRef.current;
      const prevWeight = satWeightRef.current;
      // Unified economy (Job 1): the per-word rarity weight (SAT has no combo/lucky) also grants XP,
      // so a SAT capture now levels you as well as banking wins.
      const rw = rarityOf(view.lastClearedWord);
      // THE SAME THREE FACTORS EVERY OTHER MODE BANKS: rarity x combo x lucky, capped at x40.
      // RARITY is normalised against the SAT deck (satRarityMult) so the mode collects the same
      // rarity per word as everyone else rather than a free ~2.79x nobody chose.
      // COMBO grows with consecutive clears and breaks on a miss (below).
      // LUCKY is the same 1-in-40 x5 roll CHAIN/FUSE/WB/Blitz get.
      comboRef.current = comboAccept(comboRef.current);
      const luck = luckyReward(luckyOracleRef.current.next());
      // SPAM PAYS NOTHING (fix/sat-spam): letters revealed by wrong keystrokes are not earned, so
      // the word's weight is scaled by the share the player actually typed (engine spamPaidFraction).
      const wWeight = cappedWordMult(
        satRarityMult(rw.mult),
        comboRef.current.mult,
        luck.winsWeight,
      ) * (Number.isFinite(view.lastClearedPaid) ? view.lastClearedPaid : 1);
      satWeightRef.current += bankWeight(wWeight, view.lastClearedWord || '') + Math.max(0, delta - 1); // + LETTER FORGE
      const xpRes = awardWordXp({ mode: 'sat-rush', wordLength: (view.lastClearedWord || '').length, weight: wWeight, word: view.lastClearedWord || '' });
      // SAT GAME (?satgame=1): the combo this capture pays at, and its XP, printed on the page (no-op off the flag)
      satBounty({ mult: comboRef.current.mult, xp: xpRes && xpRes.xp });
      if (view.lastClearedStage != null) contractEvent('sat', { stage: view.lastClearedStage }); // DAILY CONTRACTS: the capture's clue stage
      recordAcceptedWord(view.lastClearedWord, { mode: 'sat-rush', band: rw.band }); // Collection (Job 3)
      wpmAddWord(view.lastClearedWord); // WPM: count the cleared word's chars
      noteWord(view.lastClearedWord, rw); // permanent record: distinct / obscure / rarest-ever (guarded)
      const banked = bankWordWins({
        mode: 'satRush',
        wordLength: (view.lastClearedWord || '').length,
        prevWords: satBankedWordsRef.current,
        nowWords: cleared,
        prevWeight,
        nowWeight: satWeightRef.current,
      });
      satBankedWordsRef.current = cleared;
      if (banked > 0) setWinsEarned((prev) => prev + banked);
    }
  }, [view.cleared, view.runId]);

  // A MISS BREAKS THE COMBO, the same way a reject or a life-loss does in every other mode.
  // SAT's own signal is the run's miss count climbing; `cleared` does not move on a miss, so this
  // cannot live in the banking effect above. Nothing is banked here — a miss pays nothing — so
  // this only resets the multiplier the NEXT clear will be worth.
  useEffect(() => {
    const misses = view.missCount || 0;
    if (misses > satMissesRef.current) {
      comboRef.current = comboBreak(comboRef.current);
      satBountyBreak(); // SAT GAME: the BOUNTY tears off when the combo really breaks (no-op off the flag / with no combo)
    }
    satMissesRef.current = misses;
  }, [view.missCount]);

  // Live wins tally (item 2): what the run HAS BANKED so far — the same total the results show
  // (H6/H1: the old `awardWins(cleared)` estimate ignored rarity/combo/lucky/forge). 0 until the
  // 3-word payout gate.
  const winsTally = winsEarned;

  // HUD ✕ mid-run: clean abandon (stops the clock, fires run_abandoned, no results)
  // then go home. The hook's phase drop + unmount restore the music duck (see the
  // effect below) exactly like the results-screen exit does.
  function handleExitRun() {
    game.abandonRun();
    if (onExit) onExit();
  }

  // Own the screen-shake root while this mode is mounted (release on exit).
  useEffect(() => {
    setShakeTarget(appRef.current);
    return () => setShakeTarget(null);
  }, []);

  // Duck the background music while a run is live so the SFX cut through, then
  // bring it back at game over - mirroring GameScreen's music duck. 0.15 while
  // playing, 0.3 on the results screen, and restore 0.3 when leaving the mode.
  // Guarded for musicSetVolume being absent (the flag-gated dev route may not
  // pass it).
  useEffect(() => {
    if (!musicSetVolume) return undefined;
    musicSetVolume(view.phase === 'playing' || view.phase === 'count' ? 0.15 : 0.3);
    return () => musicSetVolume(0.3);
  }, [view.phase, musicSetVolume]);

  // a rare capture says so beside its points (it used to flash across the poster, over the WANTED banner)
  const rare = view.pending === 'clear' ? rarityOf(view.lastClearedWord) : null;
  const clearRarity = rare && rare.announce ? rare.band : '';

  // SAT JUICE (?satjuice=1): the prototype's FX layer rides this page; the strip + poster are measured when they appear
  useEffect(() => attachSatJuice(appRef.current), []);
  // …and re-measured once per CARD, after it lands (a phone's poster re-lays out with every question's length — rects cached
  // from the first card put the BOUNTY tag where that card's sentence was). One read per card, never per key or frame.
  useEffect(() => {
    if (!SAT_JUICE || !view.hasWord) return undefined;
    const id = requestAnimationFrame(primeSatJuice);
    const late = setTimeout(primeSatJuice, 300); // past the deal-in slide (ENTER_MS 240)
    return () => { cancelAnimationFrame(id); clearTimeout(late); };
  }, [view.hasWord, view.phase, view.wordNumber]);

  return (
    <div className="sr-app sat-app" ref={appRef}>
      {/* manga focus lines: hidden until the final stage (endgame treatment) */}
      <SpeedLines active={view.hasWord && view.atFinal} />
      {/* miss: a 2-frame page-tear flash, re-keyed per miss so it fires once */}
      {view.hasWord && view.stamp && view.stamp.kind === 'miss' && (
        <div className="sr-tear" key={`tear-${view.stamp.id}`} aria-hidden="true" />
      )}
      {/* Live "+N WINS" pill — shared component + position with every other mode (item 2). */}
      {view.hasWord && view.phase === 'playing' && (
        <WinsHudPill amount={winsTally} words={view.cleared || 0} />
      )}
      {/* The multiplier stack, standing and live. SAT Rush's own retro-print register owns the
          PAGE; this is app chrome in the shared house style, like the wins pill beside it, and it
          hides itself below 900px where there is no column for it. */}
      {view.hasWord && view.phase === 'playing' && (
        <div className="sr-stack-dock">
          <LiveStack mode="sat-rush" compact />
          {/* Mid-game LEVEL-UP: a small finite "LV n" punch, in ink. Renders nothing until a
              cleared word crosses a level; zero React state per key (input-latency budget). */}
          <LevelUpChip variant="ink" />
        </div>
      )}
      <div className="sr-stage">
        {view.hasWord && (
          <>
            <Hud
              score={view.score}
              streak={view.streak}
              wordNumber={view.wordNumber}
              settled={view.settled}
              caseSize={view.runTotal}
              lives={view.lives}
              maxLives={view.maxLives}
              onExit={handleExitRun}
              juice={SAT_JUICE}
            />
            <div className="sr-body">
              {/* The ante row + word panel are now ONE bounty poster (WordCard);
                  the multiplier lives in its REWARD footer. */}
              <PosterSlide leaving={view.leaving} wordNumber={view.wordNumber} onSkip={view.reEncode ? null : game.skipPause}>
                <WordCard view={view} onPick={game.pickChoice} onContinue={game.skipPause} rarity={clearRarity} />
              </PosterSlide>
              {/* GEMS: the drop pop on the poster — one pooled node inside this positioned body */}
              <GemPop />
              {/* The typing affordance. A phone has no physical keyboard, so without this the
                  board renders perfectly and cannot be played at all — see SatKeyInput. */}
              {/* TAP-TO-ANSWER: a touch device answers by tapping a choice, so no field is mounted and
                  the soft keyboard can never open (feat/sat-tap). */}
              {view.answerMode !== 'tap' && <SatKeyInput active={view.phase === 'playing'} typeKey={game.typeKey} />}
            </div>
          </>
        )}
        {/* 3, 2, 1 — stamped on a sheet over this same page, then pulled off word 1 */}
        <CountIn count={view.count} onSkip={game.skipCount} />
      </div>

      {view.phase === 'start' && <StartScreen onPlay={game.startGame} onExit={onExit} />}
      {view.phase === 'mode' && (
        <ModeSelect lastMode={view.lastMode} onChoose={game.chooseMode} onExit={onExit} />
      )}
      {view.phase === 'setup' && (
        <CaseSetup
          mode={view.mode}
          prefs={view.setupPrefs}
          knownCount={view.knownCount}
          packSize={view.packSize}
          onStart={game.confirmSetup}
          onBack={game.backToModes}
          onExit={onExit}
        />
      )}
      {view.phase === 'briefing' && <Briefing briefing={view.briefing} onStart={game.startRun} onExit={onExit} />}
      {view.phase === 'over' && (
        <SatRushResults
          results={view.results}
          winsEarned={winsEarned}
          winsBonusLines={winsBonusLines}
          gemsSince={gemsSince}
          xpSince={xpSince}
          onAgain={game.runItBack}
          onChangeSetup={game.startGame}
          onReplay={game.replayMisses}
          onExit={onExit}
          offerMenu={offerMenu}
        />
      )}

      {SAT_RUSH_DEV_TUNER && !SAT_RUSH_SCENE && (
        <DevTuner
          cfg={view.cfg}
          setStageMs={game.setStageMs}
          setSpellMs={game.setSpellMs}
          setKnob={game.setKnob}
          scene={game.scene}
          debugRevealTwo={game.debugRevealTwo}
        />
      )}
    </div>
  );
}

// The way out of the cover / mode-select / briefing screens. Labelled with its destination at
// >=44x44 (see .sr-exit-chip) — a bare "EXIT" told a deep-link visitor nothing about where it led.
function ExitLink({ onExit }) {
  if (!onExit) return null;
  return (
    <button type="button" className="sr-exit-chip" onClick={onExit} aria-label="Exit to menu">
      <span aria-hidden="true">←</span> MENU
    </button>
  );
}

// The cover is a manga PANEL, not a newspaper: the SAT RUSH masthead (Dela Gothic
// with a screentone off-plate) and the paper PLAY button on the torn page — the
// the old newsprint masthead / date row / shouty broadsheet furniture was cut
// (this is a manga page, not a printed newspaper).
function StartScreen({ onPlay, onExit }) {
  // Sell the mode the way the other modes' dialogs do: what it pays PER WORD (the SAT
  // ×2 rate, with the live rebirth boost annotated like the cards), the run framing, and
  // a worked example of the mechanic — kept in SAT RUSH's own retro-print manga language
  // (paper + ink + red accent), NOT the neon house dialog look.
  // The RESOLVED rate (same perWordRateNow the cards use), and SAT's POWER vs Word Bomb (Andy oct2:
  // the card's ×5 is real money per word here).
  const rate = perWordRateNow({ mode: 'sat-rush' }).rate;
  const power = modePower('sat-rush');
  return (
    <div className="sr-screen">
      <div className="sr-cover">
        <div className="sr-title sr-print" data-v={'SAT RUSH'}>
          SAT&nbsp;RUSH
        </div>
        <p className="sr-cover-tag">
          Read the clue. Type the word before it spells itself.
        </p>

        {/* Worked example — the mechanic, in one clue → answer beat. */}
        <div className="sr-cover-example">
          <div className="sr-cover-ex-label">EXAMPLE</div>
          <div className="sr-cover-ex-clue">lasting only a very short time</div>
          <div className="sr-cover-ex-arrow" aria-hidden="true">▼</div>
          <div className="sr-cover-ex-answer">EPHEMERAL</div>
        </div>

        {/* Per-word wins + run framing — the SAT equivalent of the dialogs' meta row. */}
        <div className="sr-cover-meta">
          <span className="sr-cover-pay">
            <b>{formatRate(rate)}</b> WINS / WORD
            <span className="sr-cover-mult"> · POWER ×{formatMultExact(power)}</span>
          </span>
          <span className="sr-cover-round">3 LIVES · 5–30 WORDS A CASE</span>
        </div>

        <button type="button" className="sr-btn" onClick={onPlay}>
          Play
        </button>
        <ExitLink onExit={onExit} />
      </div>
    </div>
  );
}

// SpeedLines — asymmetric manga focus lines converging on centre, cream + faint,
// rendered full-bleed on the void behind the page. Hidden until `active` (the
// final stage). Static: it's a state cue, not motion. Non-scaling strokes keep
// the varied widths crisp under the stretch-to-fill viewBox.
function SpeedLines({ active }) {
  const CX = 50;
  const CY = 50;
  // hand-tuned so the spacing/widths read asymmetric, not a clean starburst
  const angles = [-84, -61, -40, -12, 8, 33, 55, 78, 100, 128, 152, 168, -168, -140, -116];
  const widths = [2, 1.2, 3, 1.6, 2.4, 1, 3.2, 1.4, 2, 1.2, 2.8, 1.6, 1, 2.2, 1.4];
  const gap = [30, 40, 33, 44, 36, 30, 42, 34, 38, 31, 45, 33, 40, 36, 30]; // clear centre radius
  const OUT = 80; // reach past the edges for full bleed
  return (
    <svg
      className={`sr-speedlines${active ? ' is-final' : ''}`}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {angles.map((a, i) => {
        const rad = (a * Math.PI) / 180;
        const dx = Math.cos(rad);
        const dy = Math.sin(rad);
        return (
          <line
            key={i}
            x1={CX + dx * gap[i]}
            y1={CY + dy * gap[i]}
            x2={CX + dx * OUT}
            y2={CY + dy * OUT}
            strokeWidth={widths[i]}
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </svg>
  );
}
