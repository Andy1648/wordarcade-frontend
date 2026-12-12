// ChainGame.jsx — CHAIN mode screen. Loads the (lazy) word data, builds the pure engine,
// and drives it through the shared clock hook + shell. All rules live in chain.js; this
// file is glue + presentation.
import { useRunAnnouncer } from '../a11y/useRunAnnouncer.js';
import { useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback } from 'react';
import { contractEvent } from '../progress/contracts/bus.js';
import { createChainEngine, DEAD_END_BELOW, FEW_LEFT_BELOW, heatMul } from './chain.js';
import { loadSoloWords, loadSoloAcceptExt } from './words.js';
import { exampleStartingWith } from '../progress/teachExample.js';
import { loadGlossary, glossFor } from '../progress/glossary.js';
import MissedWordHold from '../components/MissedWordHold.jsx';
import { useSoloGame } from './useSoloGame.js';
import { bankWordWins, bankWeight, awardWordXp, subscribeWins } from '../progress/wins.js';
import { cappedWordMult } from '../progress/xp.js';
import { formatMultExact, formatNum } from '../format.js';
import { recordAcceptedWord } from '../progress/collection.js';
import { noteWord } from '../progress/records.js';
import { loadRarityIndex, rarityOf } from '../progress/rarityIndex.js';
import { wpmStart, wpmAddWord, wpmEnd } from '../progress/wpmLive.js';
import { touchStreak } from '../progress/streak.js';
import { PB_KEYS, bumpChainRuns } from './shared.js';
import { ChainNormalCard, ChainFirstRunCard } from './chainCards.jsx';
import { createTravelFx } from './chainTravelFx.js';
import SoloShell from './SoloShell.jsx';
import SoloLoadState from './SoloLoadState.jsx';
import RarityFlash from '../components/RarityFlash.jsx';
import { soloWordSlot } from '../juice/effectSlot.js';
import { tierCrossed } from '../juice/ladder.js';
import { useLatched } from '../components/FeelLadder.jsx';
import TryModeRow from '../share/TryModeRow.jsx';
import ClaimPrompt from '../leaderboard/ClaimPrompt.jsx';
import NearMiss from '../components/NearMiss.jsx';

const ACCENT = '#2EFFE0'; // cyan
const ARM_HINT = 'EVERY WORD STARTS WITH THE LAST LETTER OF THE ONE BEFORE';

// Static backdrop motif: a horizontal row of interlocking rounded-rect chain links,
// teal stroke, no fill, NO animation. Purely decorative (opacity .07 via .solo-motif).
const CHAIN_MOTIF = (
  <svg
    className="solo-motif"
    viewBox="0 0 400 120"
    preserveAspectRatio="xMidYMid slice"
    fill="none"
    stroke={ACCENT}
    strokeWidth="8"
    aria-hidden="true"
  >
    {/* alternating horizontal / vertical links, overlapping so they interlock */}
    <rect x="-18" y="42" width="86" height="46" rx="23" />
    <rect x="50" y="26" width="50" height="78" rx="25" />
    <rect x="90" y="42" width="86" height="46" rx="23" />
    <rect x="158" y="26" width="50" height="78" rx="25" />
    <rect x="198" y="42" width="86" height="46" rx="23" />
    <rect x="266" y="26" width="50" height="78" rx="25" />
    <rect x="306" y="42" width="86" height="46" rx="23" />
  </svg>
);

export default function ChainGame({ onExit, offerMenu = false }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [loadKey, setLoadKey] = useState(0); // bump to retry the word-data fetch

  useEffect(() => {
    let live = true;
    setLoadError(false);
    // Edge state (Job 16): a failed word-data chunk fetch no longer strands the player on "…".
    loadSoloWords()
      .then((d) => {
        if (live) setData(d);
        // Andy oct8: solo takes the SAME dictionary as Word Bomb from the FIRST run — the big
        // acceptance extension used to wait for the first run to END, so a fresh player's first
        // game rejected ~185k real words Word Bomb accepts. Fetched once the base set is in (its
        // merge is sliced, a few ms per slice, so a running game never hitches).
        setTimeout(() => loadSoloAcceptExt(), 0);
      })
      .catch(() => {
        if (live) setLoadError(true);
      });
    return () => {
      live = false;
    };
  }, [loadKey]);

  const createEngine = useCallback(
    () => createChainEngine({ accept: data.accept, topCommon: data.topCommon }),
    [data]
  );

  const adapter = useMemo(
    () => ({
      budgetMs: (e) => e.currentTMax(),
      onTimeout: (e) => {
        e.timeout();
        return { dead: true };
      },
      getScore: (e) => e.state.score,
      getWords: (e) => e.state.k,
      rejectCtx: (e) => ({ letter: e.state.requiredLetter }),
    }),
    []
  );

  if (loadError || !data) {
    return (
      <SoloLoadState
        accent={ACCENT}
        error={loadError}
        onRetry={() => setLoadKey((k) => k + 1)}
        onExit={onExit}
      />
    );
  }
  return <ChainInner data={data} createEngine={createEngine} adapter={adapter} onExit={onExit} offerMenu={offerMenu} />;
}

function ChainInner({ data, createEngine, adapter, onExit, offerMenu }) {
  // Persisted all-time run count (modeAccess / nextMode read it). onRunStart fires from the hook
  // on the FIRST run (mount) and on every restart — button OR Enter — so both paths count.
  const g = useSoloGame({
    createEngine,
    adapter,
    pbKey: PB_KEYS.CHAIN,
    mode: 'chain', // lucky-word XP uses the mode's per-word XP multiplier
    onRunStart: () => { bumpChainRuns(); },
    // Each accepted CHAIN word counts toward the daily streak (this mode never calls addWords).
    onAccept: touchStreak,
  });
  const s = g.engine.state;
  // SCREEN READER (dec12): the start, each link / reject + why, the red-zone clock, the end + score (one pooled live node)
  const lastLink = s.lastLinks.length ? s.lastLinks[s.lastLinks.length - 1] : null;
  useRunAnnouncer({
    runKey: g.runIndex,
    startText: 'CHAIN. Each word starts with the last letter of the one before. The clock starts when you type.',
    prompt: g.phase === 'playing' ? `Next word starts with ${String(s.requiredLetter || '').toUpperCase()}.` : '',
    accepted: { count: s.k, word: lastLink && lastLink.word },
    rejectKey: g.sillKey,
    rejectText: g.reason,
    low: g.redZone,
    lowText: 'Clock running out.',
    over: g.phase === 'over',
    endText: `Run over. ${s.k} ${s.k === 1 ? 'link' : 'links'}, score ${formatNum(s.score)}.`,
  });

  // WINS (§2): BANK per completed link as the run plays so leaving mid-run keeps what was
  // earned — no end-of-run payout (that would double-pay). `s.k` is the running link count;
  // bank the delta as it climbs, reset the ledger when a fresh run drops it to 0. Gated on 3.
  const [winsEarned, setWinsEarned] = useState(0);
  // BONUS CREDITS THIS RUN (Batch G). A collection milestone can land mid-run — every solo mode
  // calls recordAcceptedWord, and collection.js grants the milestone through the wins ledger — and
  // the end card used to show only the per-word money. The balance then moved by far more than the
  // card claimed, which is exactly the report that produced no-hidden-wins.spec.js: "I be here
  // getting like 800 but it gives like over 2k". That fix reached Word Bomb and Category Blitz
  // (App.jsx collects the same lines for GameScreen) and never reached the solo modes.
  //
  // Subscribed per RUN rather than reusing App's winsBonusLines: App resets that array on
  // game_started / round_start, neither of which fires for a solo run, so reusing it would list a
  // WELCOME BACK bonus from page load — or a milestone from the previous run — on this run's card.
  const [winsBonusLines, setWinsBonusLines] = useState([]);
  useEffect(() => subscribeWins((e) => {
    if (e && e.kind === 'bonus' && e.amount > 0) setWinsBonusLines((prev) => [...prev, e]);
  }), []);

  const chainBankedRef = useRef(0);
  const chainWeightRef = useRef(0); // RARITY: running sum of linked words' rarity multipliers
  useEffect(() => {
    loadRarityIndex();
    wpmStart('chain');
    return () => wpmEnd();
  }, []);
  useEffect(() => {
    const k = s.k || 0;
    if (k < chainBankedRef.current) {
      chainBankedRef.current = 0;
      chainWeightRef.current = 0;
      wpmStart('chain'); // fresh run → fresh WPM session (flushes the previous)
      setWinsEarned(0);
      setWinsBonusLines([]); // fresh run → the card itemises THIS run only
    }
    if (k > chainBankedRef.current) {
      // RARITY: score the new link(s). s.lastLinks holds the most recent up-to-5 {word} (newest
      // last); the delta is normally 1. Any words beyond the kept window are credited at ×1.
      const delta = k - chainBankedRef.current;
      const newWords = (s.lastLinks || []).slice(-delta).map((l) => l.word);
      const prevWeight = chainWeightRef.current;
      for (const w of newWords) {
        // COMBO (Job 2) + LUCKY (Job 4) fold into the SAME per-word weight the banking already
        // sums: each word is worth rarity × the live combo multiplier × the word's lucky factor
        // (×5 on a 1/40 hit, else ×1), so a hot streak and a lucky word both pay more. Capped at
        // ×40 (Job 1). The SAME weight now also grants XP, so every link levels you (unified loop).
        const rw = rarityOf(w);
        const wWeight = cappedWordMult(rw.mult, g.combo.mult, g.luckyMult);
        chainWeightRef.current += bankWeight(wWeight, w || ''); // + LETTER FORGE (per word)
        awardWordXp({ mode: 'chain', wordLength: (w || '').length, weight: wWeight, word: w || '' });
        recordAcceptedWord(w, { mode: 'chain', band: rw.band }); // Collection (Job 3)
        wpmAddWord(w); // WPM: count each new link's chars
        noteWord(w, rw); // permanent record: distinct / obscure / rarest-ever (guarded)
      }
      if (newWords.length < delta) chainWeightRef.current += delta - newWords.length;
      const banked = bankWordWins({
        mode: 'chain',
        wordLength: (newWords[newWords.length - 1] || '').length,
        prevWords: chainBankedRef.current,
        nowWords: k,
        prevWeight,
        nowWeight: chainWeightRef.current,
      });
      chainBankedRef.current = k;
      if (banked > 0) setWinsEarned((prev) => prev + banked);
    }
  }, [s.k]);
  // Lazy-load the acceptance extension on run-over (never on mount) — unrelated to wins.
  useEffect(() => {
    if (g.phase === 'over') loadSoloAcceptExt();
    // QUESTS + CONTRACTS: a finished CHAIN run is a finished game (the quests settle their payout on it)
    if (g.phase === 'over') contractEvent('game', { mode: 'chain', won: false, rivals: 0 });
  }, [g.phase]);

  // Live wins tally (item 2): what the run HAS BANKED so far — the same running total the end
  // card shows (H6/H1: the old `awardWins(wordCount)` estimate priced every link as a 5-letter
  // common word and disagreed with the bank by 2-3×). 0 until the 3-word payout gate.
  const winsTally = winsEarned;

  // ---- OUT → IN travel FX (presentational) -------------------------------------
  // Pooled: one traveler + one fader, reused for every accept (never a node per accept).
  // Geometry is measured on mount/resize by the helper; the accept path does no reflow.
  const rootRef = useRef(null);
  const travelerRef = useRef(null);
  const faderRef = useRef(null);
  const fxRef = useRef(null); // the createTravelFx() controller
  const prevKRef = useRef(s.k); // last links count we animated from
  const prevReqRef = useRef(s.requiredLetter); // the IN letter before this accept

  useLayoutEffect(() => {
    fxRef.current = createTravelFx({
      root: rootRef.current,
      traveler: travelerRef.current,
      fader: faderRef.current,
    });
    fxRef.current.measure();
    // A second measure after layout/fonts settle keeps the cached centres accurate.
    const raf = requestAnimationFrame(() => fxRef.current && fxRef.current.measure());
    const onResize = () => fxRef.current && fxRef.current.measure();
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Fire the travel whenever a link is accepted (links count increased). The traveler
  // carries the accepted word's LAST letter (from lastLinks, since the input is cleared
  // by accept); the fader carries the letter that was required before this accept.
  useEffect(() => {
    if (s.k > prevKRef.current) {
      const links = s.lastLinks;
      const travelLetter = links.length ? links[links.length - 1].word.slice(-1) : s.requiredLetter;
      if (fxRef.current) fxRef.current.play(travelLetter, prevReqRef.current);
    }
    prevKRef.current = s.k;
    prevReqRef.current = s.requiredLetter;
  }, [s.k, s.requiredLetter]);

  const fxLayer = (
    <div className="solo-fx" aria-hidden="true">
      <span className="solo-fx-glyph" ref={travelerRef} />
      <span className="solo-fx-glyph" ref={faderRef} />
    </div>
  );
  const required = s.requiredLetter;
  const supply = g.engine.supply(required);

  // HERO SUPPLY STATE — was a separate OUT tile next to the input; it is now part of the
  // ONE hero (the ring's dashed rim + the bar along its base). Purely a read of state
  // chain.js already tracks: supply() for the FEW LEFT / DEAD END states and endCountOf()
  // for the heat. Recomputed every keystroke (onInput bumps `input` and re-renders), no
  // engine mutation, no input animation.
  const typed = g.input.trim().toLowerCase();
  const outLetter = typed.length ? typed[typed.length - 1] : '';
  const outSupply = outLetter ? g.engine.supply(outLetter) : null;
  const outState = outSupply
    ? outSupply.count < DEAD_END_BELOW
      ? 'dead' // < 3 unused common continuations → dead end
      : outSupply.count < FEW_LEFT_BELOW
        ? 'thin' // < 35 → few left
        : ''
    : '';
  const outCap = outState === 'dead' ? 'DEAD END' : outState === 'thin' ? 'FEW LEFT' : '';
  // Heat as a 0..1 fill: the heatMul ramp, normalised to its 0.95 cap (reads heatMul so the meter
  // follows the rule — grace included — instead of a copy of its constants).
  const outHeat = outLetter ? Math.min(1, (1 - heatMul(g.engine.endCountOf(outLetter))) / 0.95) : 0;

  // LOWER DECK (fill): the chain IS the composition — the recent accepted words run across
  // the lower half as linked chips, join-letters (the last letter of one = first of the next)
  // in cyan. Before the first word it shows the start letter as a ghost link + the rule, so
  // the deck is never a bare void. Static (no idle animation); pure read of engine state.
  const links = s.lastLinks || [];
  // Pad the trail to a consistent width with faint ghost slots, so the chain reads as a
  // full-width scaffold you fill in — never a lone chip in a void. Ghosts shrink as real
  // links land (5 words + the "next" chip fills it).
  const ghostCount = Math.max(0, 4 - links.length);
  const chainDeck = (
    <div className="solo-chain" aria-hidden="true">
      <div className="solo-chain-trail">
        {links.map((l, i) => {
          const w = (l.word || '').toUpperCase();
          return (
            <span className="solo-chain-node" key={`${i}-${w}`}>
              <b className="cx-join">{w.slice(0, 1)}</b>
              {w.slice(1, -1)}
              <b className="cx-join">{w.slice(-1)}</b>
            </span>
          );
        })}
        <span className="solo-chain-node is-next">
          <b className="cx-join">{required.toUpperCase()}</b>
          <span className="solo-chain-blank">···</span>
        </span>
        {Array.from({ length: ghostCount }).map((_, i) => (
          <span className="solo-chain-node is-ghost" key={`ghost-${i}`}>
            ···
          </span>
        ))}
      </div>
    </div>
  );

  const hud = (
    <>
      {/* H6: BEST is the SCORE personal best (getScore = state.score), so it sits under SCORE —
          beside LINKS it read as "a best of 1,840 links". */}
      <div className="solo-stat">
        <b>{formatNum(s.score)}</b>
        <span>SCORE · BEST {formatNum(g.best)}</span>
      </div>
      {/* H6: this multiplier feeds SCORE only (ending on a fresh letter); wins use the combo. */}
      <div className="solo-mult">SCORE ×{formatMultExact(g.engine.state.multiplier)}</div>
      <div className="solo-stat" style={{ textAlign: 'right' }}>
        <b>{s.k}</b>
        <span>LINKS</span>
      </div>
    </>
  );

  // Tutorial card: any run that ended under 3 words (nothing banked yet), where a how-to-play
  // card beats a score card. H6: it used to fire on run #1 too, so a first run of 6 links (wins
  // banked) got "FIRST TRY. GET 3 WORDS." and no WINS EARNED line.
  const firstRun = s.k < 3;
  // PAUSE TO LEARN. CHAIN does not end on a word the player got wrong — it ends on a LETTER it
  // could not continue. So the word held here is one they COULD have played: derived from that
  // final letter against the same frequency-ordered list the mode judges with, skipping every
  // word already linked. Real and checkable, not a canned example.
  // The gloss table is pulled lazily and only once a run has ENDED, so it never touches play.
  const missedWord = g.phase === 'over' && data
    ? exampleStartingWith(data.recall, s.killedLetter, (w) => s.used.has(w))
    : null;
  const [glossTick, setGlossTick] = useState(0);
  useEffect(() => {
    if (!missedWord) return;
    loadGlossary().then(() => setGlossTick((n) => n + 1));
  }, [missedWord]);
  // THE HOLD IS ON BOTH CARDS. It sits outside the first-run branch on purpose: a run that ends
  // under three words gets the TUTORIAL card, and that is exactly the player who most needs to be
  // shown a word that would have worked. Putting the lesson only on the score card would have
  // hidden it from every beginner — which is the same mistake the old one-flag teach made.
  const overCard = (
    <>
      {firstRun ? <ChainFirstRunCard /> : (
      <ChainNormalCard killedLetter={s.killedLetter} lastLinks={s.lastLinks} deadEnd={s.killedWasDeadEnd} />
      )}
      {/* The RESULT leads, the hint follows (fine-tune oct2: "you could have played" sat above
          the card's own title and outshouted it). */}
      <MissedWordHold
        key={glossTick}
        word={missedWord}
        gloss={glossFor(missedWord)}
        prompt={s.killedLetter}
        promptLabel="A WORD STARTING WITH"
      />
    </>
  );

  // RARITY (word-value): the most recent link's word, for the tier pop (re-keyed by link count).
  // JOB 8: the neutral "N common words start with X" subline is GONE — a constant line of noise
  // that only mattered in its two WARNING states, and those now read off the hero rim. Only the
  // warning survives, and only when it applies (see `supply` below).
  const chainLastWord = s.lastLinks && s.lastLinks.length ? s.lastLinks[s.lastLinks.length - 1].word : '';
  // THE LIGHT SLOT for the word just linked (juice/effectSlot.js): LUCKY > RARE > TIER-UP (CHAIN has
  // no clutch). One plays; the rest are said as a small tag. LATCHED per link count so a later
  // change (a reject, a timeout) can never mount a word's effect late.
  const chainRarity = chainLastWord ? rarityOf(chainLastWord) : null;
  const chainSlot = useLatched(s.k, () =>
    s.k > 0
      ? soloWordSlot({
          luckyMult: g.luckyMult,
          rarity: chainRarity,
          tierUp: tierCrossed(g.combo.streak - 1, g.combo.streak),
        })
      : { main: 'hype', tags: [], showRarity: false, labels: [] }
  );
  return (
    <>
    {chainSlot.showRarity && <RarityFlash key={s.k} rarity={chainRarity} />}
    <SoloShell
      mode="chain"
      accent={ACCENT}
      title="Type a word starting with the letter"
      hud={hud}
      center={required.toUpperCase()}
      motif={CHAIN_MOTIF}
      supply={
        supply.count < FEW_LEFT_BELOW ? (
          <span className={supply.count < DEAD_END_BELOW ? 'is-dead' : ''}>{supply.label}</span>
        ) : null
      }
      clock={{ remaining: g.remaining, tMax: g.tMax, redZone: g.redZone, armed: g.armed }}
      outState={outState}
      outCap={outCap}
      outHeat={outHeat}
      deck={chainDeck}
      input={g.input}
      onInput={g.onInput}
      onSubmit={g.onSubmit}
      sillKey={g.sillKey}
      reason={g.reason}
      placeholder={`START WITH "${required.toUpperCase()}" · 3+ LETTERS`}
      maxLength={data.maxAcceptLen}
      armHint={ARM_HINT}
      /* FIRST-RUN TEACH (per mode). The example is computed from the letter ON SCREEN against the
         same frequency-ordered list the mode judges with, and skips words already linked — so a
         player can copy it and be accepted, every time. A canned example would be a word for a
         DIFFERENT letter, i.e. a suggestion the teach itself rejects. */
      teachMode="chain"
      teachRule="START WITH THE LETTER SHOWN"
      teachExample={data ? exampleStartingWith(data.recall, required, (w) => s.used.has(w)) : null}
      rootRef={rootRef}
      fx={fxLayer}
      phase={g.phase}
      winsTally={winsTally}
      winsWords={s.k}
      comboMult={g.combo.mult}
      comboBreaks={g.combo.breaks}
      comboStreak={g.combo.streak}
      luckyKey={g.luckyKey}
      bestBefore={g.bestBefore}
      bestPassKey={g.bestPassKey}
      slotMain={chainSlot.main}
      slotTags={chainSlot.labels}
      slotKey={s.k}
      over={{
        score: s.score,
        best: g.best,
        restartArmed: g.restartArmed,
        restart: g.restart,
        card: overCard,
        bare: firstRun, // tutorial card: no SCORE/BEST line
        restartLabel: firstRun ? 'PLAY AGAIN' : 'RESTART',
        winsEarned,
        winsBonusLines,
        tryRow: (
          <>
            <ClaimPrompt />
            <NearMiss mode="chain" onPlay={g.restart} />
            <TryModeRow current="chain" />
          </>
        ),
      }}
      onExit={onExit}
      offerMenu={offerMenu}
    />
    </>
  );
}
