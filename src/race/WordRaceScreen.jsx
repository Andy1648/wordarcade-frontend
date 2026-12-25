// WordRaceScreen.jsx — the live WORD RACE board: one lane per racer, the hero fragment, the input,
// and the results card. ENTIRE-WORD racing (Andy oct2 A6, race.variant 'words'): the hero is the
// WORD to type, lit letter by letter as you type it, with the next words queued beside it
// (monkeytype / TypeRacer); typing it exactly sends it at once and moves you to the next word
// without waiting for the server, which still decides progress and the winner. Everything it shows comes from the server's race_* frames (raceState.js);
// the only thing decided locally is the instant reject for the three rules the client can check
// from its own state (the same mirror Word Bomb uses), and the dictionary is always the server's.
//
// MOTION: finite and transform/opacity only — a runner slides (300ms) when its racer scores, a
// reject nudges the input. NO infinite animation: the mascot's idle breathe is switched off inside
// .wr-root (WordRace.css). Under reduced motion nothing moves and every fact is still on screen as
// text: the lane counts (7/12), the countdown number, the reject reason, the placings.
import { noteAcceptedWord } from '../unlisted/acceptedWords.js';
import { copyText } from '../share/copyText.js';
import UnlistedSlot from '../unlisted/UnlistedSlot.jsx';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithReload } from '../lib/chunkReload';
import Mascot from '../components/Mascot';
import LayeredWord from '../components/LayeredWord';
import NearMiss from '../components/NearMiss';
import MatchWinBanner, { hasHumanRival } from '../components/MatchWinBanner';
import { RACE_REASON_COPY, precheck, myFragment } from './raceState';
import { formatNum } from '../format';
import { flagOn } from '../lib/featureFlags';
import { track } from '../lib/analytics';
import { getMyProfile } from '../leaderboard/client';
import {
  readChallenge,
  saveChallenge,
  clearChallenge,
  chipText,
  challengeVerdict,
  senderResult,
  buildChallengeUrl,
  shareText,
  cleanName,
  FALLBACK_NAME,
} from './challenge';
import './WordRace.css';
import { noteTypedLetters } from '../progress/letterXp.js';
import RebirthReadyButton from '../components/RebirthReadyButton.jsx';
import { GemPop, GemsEarnedLine, useGemsRunMark } from '../components/gems/Gems';
import ContractDoneLine from '../components/contracts/ContractDoneLine.jsx';
import { XpEarnedLine, useGameXpRunMark } from '../components/xp/XpEarned';
import { payGameResult } from '../progress/gems';
import { grantGems } from '../progress/gemsCore';
import { V3 } from '../progress/season';
import { otherSeatIds } from '../progress/seats';
import { minWordsFor } from '../progress/wins';
import { usePlayClock } from '../progress/playClock.js';
import { WatchPill, WatchBar, WatchersChip } from '../components/watch/WatchBits.jsx';
import FitText from '../components/kit/FitText.jsx';
import ComboMeter from '../components/ComboMeter';
import { TierSlam } from '../components/FeelLadder';
import { heatTier } from '../juice/ladder';
import { recordBestStreak } from '../solo/bestStreak.js';
import CastArt from '../cast/CastArt.jsx';
import { wornMascotSrc } from '../cast/wornMascot.js';
import useSeatHeroes from '../cast/useSeatHeroes.js';

// H4: the WINNER popup — its own lazy chunk (shared with GameScreen), fetched only on a win.
// THE PROGRESS PARADE on the race-over (nov14: every mode's end screen; results/ResultsParade.jsx) — its own lazy chunk
const ResultsParade = lazyWithReload(() => import('../components/results/ResultsParade.jsx').catch(() => ({ default: () => null })), 'ResultsParade');
const WinnerPopup = lazyWithReload(() => import('../components/WinnerPopup'), 'WinnerPopup');

const ACCENT = '#FFE94A';
// the last count holds this long past goAt before WAITING FOR RACERS... (race_go is a round trip behind goAt)
const GO_GRACE_MS = 400;

function ordinal(n) {
  const s = ['TH', 'ST', 'ND', 'RD'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function clockText(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function useNow(active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/** A watcher's hero line: who leads and how far (a tie names the first). Pure. */
export function leaderLine(racers, target) {
  const live = (racers || []).filter((r) => !r.left);
  if (!live.length) return 'THE FIELD LEFT';
  const top = live.reduce((a, b) => (b.index > a.index ? b : a));
  return top.index > 0 ? `${String(top.name || '').toUpperCase()} LEADS · ${top.index}/${target}` : 'THEY ARE OFF';
}

export default function WordRaceScreen({
  race,
  myId,
  isHost,
  audioSlot,
  earned,
  winnerPay = null,
  rematchPending,
  onSubmit,
  onLocalReject,
  onClientReady,
  onRematch,
  onLeave,
  watchOnly = false, // SPECTATE (nov9): watching a public race from the room list - never a racer
  watchers = 0, // how many are watching (room_update.watchers)
  roomPlayers = null, // room_update.players: every player's equipped hero (set_hero)
}) {
  const heroOf = useSeatHeroes(roomPlayers, myId);
  usePlayClock(); // TIME PLAYED on the profile (Andy oct21: race time was never counted)
  const [text, setText] = useState('');
  const overRef = useRef(null); // the race-over panel: the parade's tap-to-skip surface + its fit box
  const [overNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 700);
  const [shakeSeq, setShakeSeq] = useState(0);
  const inputRef = useRef(null);
  const status = race ? race.status : 'countdown';
  const now = useNow(status === 'countdown' || status === 'racing');
  const target = race?.target || 12;
  const racers = race?.racers || [];
  const me = racers.find((r) => r.id === myId) || null;
  const result = race?.lastResult || null;
  const resultSeq = race?.resultSeq || 0;
  const wordsMode = race?.variant === 'words';
  // ENTIRE WORDS: the word I'm on runs AHEAD of the server by the words I've already sent, so I can
  // type straight into the next one (the server applies them in order; it never needs the dictionary).
  const [sentIndex, setSentIndex] = useState(0);
  const myIndex = me ? (wordsMode ? Math.max(me.index, sentIndex) : me.index) : 0;
  const fragment = wordsMode ? (race?.fragments[myIndex] || null) : myFragment(race, myId);
  const nextFragment = me && race ? race.fragments[myIndex + 1] || null : null;
  const upcoming = wordsMode && race ? race.fragments.slice(myIndex + 1, myIndex + 5) : [];
  const used = useMemo(() => new Set(race?.myWords || []), [race?.myWords]);

  // THE PERFECT STREAK (nov12, the Word Bomb pass — Andy: "they need to feel benefits of playing"): words in a row typed with
  // no wrong letter and no reject. A typo or a reject breaks it (the shatter says so at 4+). Local and display-only: it pays
  // nothing and never reaches the server. The race-over names the run's best and whether it beat your record.
  const [streak, setStreak] = useState(0);
  const [brk, setBrk] = useState({ key: 0, count: 0 });
  const streakRef = useRef(0);
  const dirtyRef = useRef(false); // a wrong letter was typed on the word in hand
  const peakRef = useRef(0);
  const setStreakTo = (n) => {
    const had = streakRef.current;
    streakRef.current = n;
    if (n > peakRef.current) peakRef.current = n;
    if (n === 0 && had >= 2) setBrk((b) => ({ key: b.key + 1, count: had }));
    setStreak(n);
  };
  const breakStreak = () => { if (streakRef.current > 0) setStreakTo(0); };

  // CHALLENGE LINK (race/challenge.js, spec challenge-link.md v1). A RECEIVED challenge always works
  // (no flag): read once from the boot stash. It lives for ONE race — the race it was opened for —
  // and is display only: never a racer, never in standings, never a rival for the winner bonus.
  const [challenge, setChallenge] = useState(() => readChallenge());
  const challengeSeedRef = useRef(null);
  const [shareLabel, setShareLabel] = useState(null);
  const shareTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(shareTimerRef.current), []);

  const goIn = race?.goAt ? race.goAt - now : 0;
  // GO ONLY ON race_go (dec16): the input opens when the SERVER says go, never on the local goAt clock - the server
  // holds go until every racer's board is live (capped at 8 s), and a word typed before it would only be rejected.
  // The last count (1) holds GO_GRACE_MS past goAt (race_go is a round trip behind it); after that, if go still hasn't
  // come, WAITING FOR RACERS... Against a backend without the hold, go lands at goAt as before.
  const counting = status === 'countdown' && goIn > -GO_GRACE_MS;
  const waitingGo = status === 'countdown' && !counting;
  const live = status === 'racing';
  const timeLeft = race?.endsAt ? race.endsAt - now : race?.capMs || 90000;
  const finished = me && myIndex >= target;
  // A new race (rematch) starts the local cursor over.
  const seed = race?.seed;
  // RACE READY (dec16): this racer's board is on screen for this race (seed) - the server holds race_go for it
  // (capped). Once per race; a watcher never sends.
  const readySeedRef = useRef(null);
  const amRacer = !!me;
  useEffect(() => {
    if (watchOnly || !amRacer || seed == null || status === 'over') return;
    if (readySeedRef.current === seed) return;
    readySeedRef.current = seed;
    if (onClientReady) onClientReady();
  }, [watchOnly, amRacer, seed, status, onClientReady]);
  useEffect(() => {
    setSentIndex(0);
    setText('');
    streakRef.current = 0;
    peakRef.current = 0;
    dirtyRef.current = false;
    setStreak(0);
    setBrk({ key: 0, count: 0 });
  }, [seed]);
  // A rejected word (only possible if the race ended under it) hands the cursor back to the server.
  useEffect(() => {
    if (wordsMode && result && !result.accepted && !result.local && me) setSentIndex(me.index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultSeq]);

  // A result for ME: clear the box on an accept; nudge it on a reject (the reason stays as text).
  useEffect(() => {
    if (!resultSeq || !result) return;
    // ENTIRE WORDS clear the box the moment the word is typed (sendWord), so a late accept must not
    // wipe the NEXT word already being typed.
    if (result.accepted) {
      if (!result.local) noteAcceptedWord(result.word, { mode: 'race' }); // THE UNLISTED (oct20): any mode
      if (!wordsMode) setText('');
      if (!wordsMode && !result.local) setStreakTo(streakRef.current + 1); // ENTIRE WORDS count at the send (sendWord)
    } else {
      setShakeSeq((n) => n + 1);
      breakStreak();
    }
    // Only a NEW result should act — resultSeq is the event counter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultSeq]);

  useEffect(() => {
    if (live && inputRef.current) inputRef.current.focus();
  }, [live]);

  function sendWord(word) {
    setStreakTo(dirtyRef.current ? 0 : streakRef.current + 1);
    dirtyRef.current = false;
    setSentIndex(myIndex + 1);
    setText('');
    onSubmit(word);
  }

  // ENTIRE WORDS: letters only; the exact word sends itself; SPACE / ENTER on a wrong word nudges.
  function onType(raw) {
    const hasBreak = /\s/.test(raw);
    const clean = raw.replace(/[^a-zA-Z]/g, '').slice(0, 30);
    if (!wordsMode) {
      setText(clean);
      return;
    }
    if (live && !finished && fragment && clean.toLowerCase() === fragment) {
      sendWord(fragment);
      return;
    }
    // a wrong letter breaks the streak the moment it is typed (fixing it does not mend it)
    if (live && fragment && clean && !fragment.startsWith(clean.toLowerCase()) && !dirtyRef.current) {
      dirtyRef.current = true;
      breakStreak();
    }
    setText(clean);
    if (hasBreak && clean) submitWord(clean);
  }

  function submitWord(raw) {
    const word = raw.trim().toLowerCase();
    if (!word || !live || finished) return;
    const reason = precheck(word, fragment, used, race?.variant);
    if (reason) {
      onLocalReject({ accepted: false, word, reason, fragment, index: myIndex });
      return;
    }
    if (wordsMode) sendWord(word);
    else onSubmit(word);
  }

  function submit(e) {
    e.preventDefault();
    const word = text.trim().toLowerCase();
    if (!word || !live || finished) return;
    if (wordsMode) {
      submitWord(word);
      return;
    }
    // Mirror of the server's own rules — surfaced same-frame; only the dictionary round-trips.
    const reason = precheck(word, fragment, used);
    if (reason) {
      onLocalReject({ accepted: false, word, reason, fragment, index: me ? me.index : 0 });
      return;
    }
    onSubmit(word);
  }

  const over = status === 'over' ? race.over : null;
  const standings = over?.standings || [];
  const myPlace = standings.find((s) => s.id === myId)?.place || null;
  const iWon = !!over && over.winnerId === myId;
  const [peak, setPeak] = useState(null);
  useEffect(() => { setPeak(over && !watchOnly ? recordBestStreak('race', peakRef.current) : null); }, [!!over, watchOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  // GEMS (Andy oct5): this race's ledger mark (taken as each race goes live) and ONE payout at race over — the
  // standings rank everyone, a racer placed below me is beaten. READ-ONLY on the race (gems.payGameResult dedupes).
  const gemsSince = useGemsRunMark(live);
  const xpSince = useGameXpRunMark(live); // GAME XP (oct21): this race's words
  const speedPaid = useRef(new Set());
  useEffect(() => {
    if (!over || watchOnly) return; // a watcher played nothing: no result, no speed gems
    const mine = standings.find((s) => s.id === myId);
    const myPl = mine ? mine.place : Infinity;
    const rivals = standings.filter((s) => s.id !== myId).map((s) => ({ id: s.id, isBot: !!s.isBot, beaten: Number.isFinite(s.place) && s.place > myPl }));
    const key = `race-${seed || ''}-${over.winnerId || ''}`;
    payGameResult({ key, iWon, rivals, selfIds: otherSeatIds(), mode: 'word-race' });
    // SPEED GEMS (season 2, Andy oct10 "for the word race it can be based on speed"): every racer, 1 gem per 2 words a
    // minute (v3/econ raceSpeedGems), timed from GO to the race's end. Once per race (the same key payGameResult dedupes).
    const E = V3.econ;
    if (E && E.raceSpeedGems && race?.goAt && !speedPaid.current.has(key)) {
      speedPaid.current.add(key);
      const min = Math.max(1 / 6, (Date.now() - race.goAt) / 60000); // never below 10 s (a dropped clock can't pay ×∞)
      const n = E.raceSpeedGems(((race.myWords || []).length) / min);
      if (n > 0) grantGems(n, 'speed', { mode: 'word-race' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  // Challenge lifetime: bind it to the first race seen; on that race's end clear the stash (the
  // verdict stays on screen); a later race (rematch) drops it.
  useEffect(() => {
    if (!challenge || !seed) return;
    if (challengeSeedRef.current == null) {
      challengeSeedRef.current = seed;
      if (!challenge.opened) {
        saveChallenge({ ...challenge, opened: true });
        track('challenge_open', { n: challenge.n, sameTarget: challenge.n === target });
      }
    } else if (challengeSeedRef.current !== seed) {
      setChallenge(null);
    }
  }, [challenge, seed, target]);
  useEffect(() => {
    if (challenge && status === 'over') clearChallenge();
  }, [challenge, status]);

  const myStanding = over ? standings.find((s) => s.id === myId) || null : null;
  const sent = senderResult(myStanding);
  const verdict = over && challenge
    ? challengeVerdict(challenge, { words: myStanding?.words || 0, ms: myStanding?.reachedAt || 0 }, target)
    : null;
  // The sender button is the only flag-gated piece; SEND IT BACK (a received link) always shows.
  const canChallenge = !!sent && (!!verdict || flagOn('challenge'));

  async function shareChallenge(source) {
    if (!sent) return;
    const profile = getMyProfile();
    const vs = cleanName(profile?.username) || FALLBACK_NAME;
    const url = buildChallengeUrl({ vs, t: sent.t, n: sent.n });
    if (!url) return;
    const text = shareText(sent, formatNum);
    track('challenge_share', { source, n: sent.n });
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ text, url });
        return;
      }
    } catch (err) {
      // a closed share sheet is the player's choice — don't also copy behind their back (dec12); anything else falls through
      if (err && err.name === 'AbortError') return;
    }
    // the clipboard (or the old execCommand copy); a failure SAYS so instead of doing nothing (dec12)
    const ok = await copyText(`${text} ${url}`);
    setShareLabel(ok ? 'COPIED' : 'COPY FAILED');
    clearTimeout(shareTimerRef.current);
    shareTimerRef.current = setTimeout(() => setShareLabel(null), 1600);
  }

  const rejectCopy = result && !result.accepted
    ? result.reason === 'missing_combo' && result.fragment
      ? `NEEDS "${result.fragment.toUpperCase()}"`
      : RACE_REASON_COPY[result.reason] || 'NOT ACCEPTED'
    : null;

  return (
    <div className="wr-root wall-surface" data-race-status={status} data-heat={live && !over ? heatTier(streak) : 0}>
      <div className="wr-heat" aria-hidden="true" />
      <header className="wr-head">
        <span className="wr-chip">WORD RACE</span>
        {challenge && (
          <span className="wr-chip wr-chip-challenge" data-testid="challenge-chip">
            {chipText(challenge, target, formatNum)}
          </span>
        )}
        <span className="wr-clock" aria-label="Time left">
          {status === 'over' ? 'FINISHED' : clockText(timeLeft)}
        </span>
        <div className="wr-head-actions">
          {watchOnly ? <WatchPill /> : null}
          <WatchersChip n={watchers} />
          {audioSlot}
          <button type="button" className="wr-btn wr-btn-ghost" onClick={onLeave}>
            LEAVE
          </button>
        </div>
      </header>

      <ol className="wr-lanes" aria-label="Race lanes">
        {racers.map((r) => {
          const isMe = r.id === myId;
          const won = over && over.winnerId === r.id;
          return (
            <li
              key={r.id}
              className={`wr-lane${isMe ? ' is-me' : ''}${r.left ? ' is-left' : ''}${won ? ' is-winner' : ''}`}
              data-racer-id={r.id}
              data-racer-index={r.index}
            >
              <span className="wr-lane-name">
                <FitText className="wr-lane-name-txt" translate="no">{r.name}</FitText>
                {isMe && <span className="wr-tag wr-tag-me">YOU</span>}
                {r.isBot && <span className="wr-tag">BOT</span>}
                {r.left && <span className="wr-tag">LEFT</span>}
              </span>
              <div className="wr-track" style={{ '--p': Math.min(1, r.index / target) }}>
                <div className="wr-ticks" aria-hidden="true">
                  {Array.from({ length: target }, (_, i) => (
                    <span key={i} className={`wr-tick${i < r.index ? ' is-done' : ''}`} />
                  ))}
                </div>
                <div className="wr-runner-slide" aria-hidden="true">
                  {/* each racer runs as THEIR hero (nov12: every lane wore the same mascot) */}
                  <CastArt className="wr-runner" id={heroOf(r.id)} live={false} sizes="48px" data-hero={heroOf(r.id)} />
                </div>
              </div>
              <span className="wr-lane-count">
                {r.index}/{target}
              </span>
            </li>
          );
        })}
      </ol>

      {!over && (
        <section className="wr-play">
          <div className="wr-hero" aria-live="polite">
            {/* GEMS: the drop pop — one pooled node inside this positioned hero (aria-hidden itself) */}
            <GemPop />
            {/* THE STREAK rides the word to type and grows with the tier; one pooled tier slam above it */}
            {!watchOnly && live && !finished ? (
              <>
                <div className="wr-streak"><ComboMeter count={streak} brk={brk} /></div>
                <div className="wr-feel" aria-hidden="true"><TierSlam count={streak} /></div>
              </>
            ) : null}
            {counting ? (
              <>
                <span className="wr-count" key={Math.max(1, Math.ceil(goIn / 1000))}>
                  {Math.max(1, Math.ceil(goIn / 1000))}
                </span>
                {/* less-is-more: the one pre-race statement of the match-win multiplier, only with a
                    human rival; keyed on the race seed so a rematch announces it again. */}
                {hasHumanRival(racers, myId) && <MatchWinBanner key={seed || 'race'} mode="word-race" />}
              </>
            ) : watchOnly ? (
              <span className="wr-hero-done" data-testid="watch-leader">{leaderLine(racers, target)}</span>
            ) : waitingGo ? (
              <span className="wr-hero-done wr-hero-wait" data-testid="race-waiting">WAITING FOR RACERS…</span>
            ) : finished ? (
              <span className="wr-hero-done">FINISHED — WAITING ON THE FIELD</span>
            ) : fragment && wordsMode ? (
              <>
                <span className="wr-sr">Type the word {fragment}</span>
                {/* The word, lit as you type it: typed-right letters in the accent, a wrong letter red. */}
                <span className="wr-typeword" aria-hidden="true" style={{ '--ch': Math.max(fragment.length, text.length) }}>
                  {fragment.split('').map((ch, i) => {
                    const t = text[i] ? text[i].toLowerCase() : null;
                    const cls = t == null ? '' : t === ch ? ' is-ok' : ' is-bad';
                    return <span key={i} className={`wr-tl${cls}`}>{ch.toUpperCase()}</span>;
                  })}
                  {text.length > fragment.length && <span className="wr-tl is-bad">{text.slice(fragment.length).toUpperCase()}</span>}
                </span>
                <span className="wr-upcoming" aria-label="Next words">
                  {upcoming.map((w, i) => <span key={`${myIndex}-${i}`} className="wr-up">{w.toUpperCase()}</span>)}
                </span>
                {/* CLUTTER PASS: no "WORD n OF N" — your lane's n/N count above says it. */}
              </>
            ) : fragment ? (
              <>
                <span className="wr-sr">Type a word containing {fragment}</span>
                <LayeredWord className="wr-hero-word" text={fragment.toUpperCase()} accent={ACCENT} />
                {/* CLUTTER PASS: the "WORD n OF N" half went — your lane's n/N count says it. */}
                {nextFragment && (
                  <span className="wr-hero-sub">
                    NEXT <b>{nextFragment.toUpperCase()}</b>
                  </span>
                )}
              </>
            ) : null}
          </div>

          {watchOnly ? (
            <WatchBar>YOU&apos;RE WATCHING · A SEAT OPENS IF THEY RACE AGAIN</WatchBar>
          ) : (<>
          <form className={`wr-form${shakeSeq ? ` wr-shake-${shakeSeq % 2}` : ''}`} onSubmit={submit}>
            <UnlistedSlot />
            <input
              ref={inputRef}
              className="wr-input"
              value={text}
              onChange={(e) => {
                noteTypedLetters(text, e.target.value, 'word-race'); // v11: LETTERS fill the bar (batched)
                onType(e.target.value);
              }}
              disabled={!live || finished}
              placeholder={counting || waitingGo ? 'GET READY…' : wordsMode ? 'TYPE THE WORD' : 'TYPE A WORD'}
              aria-label="Your word"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="send"
            />
            {/* Andy oct8: no SEND button — the exact word sends itself; ENTER / the keyboard's send key
                still submits the form. */}
          </form>
          <p className={`wr-toast${rejectCopy ? ' is-reject' : ''}`} role="status" data-reason={result && !result.accepted ? result.reason : ''}>
            {rejectCopy || (result && result.accepted ? `✓ ${result.word.toUpperCase()}` : ' ')}
          </p>
          <p className="wr-earn" aria-label="Earned this race">
            +{formatNum(earned?.wins || 0)} WINS
          </p>
          </>)}
        </section>
      )}

      {over && (
        <section className="wr-over" aria-live="polite" ref={overRef}>
          {/* H4: WINNER popup — a pointer-events:none layer inside this results panel. */}
          {iWon && winnerPay && (
            <Suspense fallback={null}>
              <WinnerPopup pay={winnerPay} />
            </Suspense>
          )}
          <div className="wr-over-hero">
            <Mascot pose={iWon ? 'celebrate' : 'panic'} emote={iWon ? 'celebrate' : 'slump'} size={96} heroSrc={watchOnly ? null : wornMascotSrc(iWon, heroOf(myId))} />
            <div>
              <h2 className="wr-over-title">
                {watchOnly
                  ? (over.winnerId ? `${String(standings.find((s) => s.id === over.winnerId)?.name || 'SOMEONE').toUpperCase()} WINS` : 'NO FINISHERS')
                  : iWon ? 'YOU WIN!' : over.winnerId ? `${ordinal(myPlace || standings.length)} PLACE` : 'NO FINISHERS'}
              </h2>
              {verdict ? (
                <p className={`wr-over-why wr-verdict${verdict.win ? ' is-win' : ''}`} data-testid="challenge-verdict">
                  {verdict.text}
                </p>
              ) : (
                <p className="wr-over-why">
                  {over.reason === 'finish' && 'FIRST TO ' + target + ' WORDS'}
                  {over.reason === 'cap' && 'TIME — MOST WORDS WINS'}
                  {over.reason === 'forfeit' && 'THE FIELD LEFT'}
                </p>
              )}
            </div>
          </div>
          {peak && peak.run >= 2 ? (
            <p className="wr-peak" data-heat={heatTier(peak.run)} data-testid="race-peak">
              <b>{formatNum(peak.run)}</b> PERFECT IN A ROW{peak.isNew ? <>{' '}<i>· NEW RECORD</i></> : peak.best > peak.run ? <>{' '}<i>{`· RECORD ${formatNum(peak.best)}`}</i></> : null}
            </p>
          ) : null}
          <ol className="wr-standings">
            {standings.map((s) => (
              <li key={s.id} className={s.id === myId ? 'is-me' : ''} data-standing-id={s.id}>
                <span className="wr-st-place">{ordinal(s.place)}</span>
                <FitText className="wr-st-name" translate="no">{`${s.name}${s.isBot ? ' (BOT)' : ''}`}</FitText>
                {/* the unit is its own span: a phone drops it (the card's FIRST TO N WORDS line says it) so a bot's full name prints at >= 13px */}
                <span className="wr-st-words">{formatNum(s.words)}<span className="wr-st-unit">{s.words === 1 ? ' WORD' : ' WORDS'}</span></span>
              </li>
            ))}
          </ol>
          {/* A zero run says what earns, not "+0" (fine-tune oct2: a literal +0 read as broken). */}
          <p className="wr-earn wr-earn-final">
            {(earned?.wins || 0) > 0
              ? <>YOU BANKED +{formatNum(earned?.wins || 0)} WINS</>
              : <>NO WINS THIS RACE — {minWordsFor()} WORDS START THE BANK</>}
          </p>
          {/* GAME XP this race (oct21) — under the wins, hidden when none */}
          <XpEarnedLine since={xpSince} />
          {/* GEMS earned this race — always its own line, never hidden (Andy oct5) */}
          <GemsEarnedLine since={gemsSince} />
          <ContractDoneLine since={gemsSince} />
          {/* THE PROGRESS PARADE: the quests / contract / league rows this race moved, in the panel's flow */}
          {watchOnly ? null : <Suspense fallback={null}><ResultsParade cardRef={overRef} inFlow narrow={overNarrow} gemsSince={gemsSince} /></Suspense>}
          <div className="wr-over-actions">
            {/* REBIRTH READY → ×5 FOREVER (Andy oct3): first, when the gate is reached — leaves through
                the race's EXISTING onLeave (the room leave path); the menu runs the rebirth + ceremony. */}
            {watchOnly ? null : <RebirthReadyButton onGo={onLeave} />}
            {watchOnly ? null : (
              <button type="button" className="wr-btn wr-btn-go" data-parade-again onClick={onRematch} disabled={rematchPending}>
                {isHost ? 'RACE AGAIN' : 'BACK TO LOBBY'}
              </button>
            )}
            <button type="button" className="wr-btn wr-btn-ghost" onClick={onLeave}>
              MENU
            </button>
            {canChallenge && (
              <button
                type="button"
                className="wr-btn wr-btn-go wr-btn-challenge"
                data-testid="challenge-send"
                onClick={() => shareChallenge(verdict ? 'send_back' : 'results')}
              >
                {shareLabel || (verdict ? 'SEND IT BACK' : 'CHALLENGE A FRIEND')}
              </button>
            )}
          </div>
          {/* NEAR-MISS (dormant, ?nearmiss=1): race has no claim prompt, so it takes the same slot
              under the exits; tapping it is RACE AGAIN. */}
          {watchOnly ? null : <NearMiss mode="word-race" onPlay={onRematch} disabled={rematchPending} />}
        </section>
      )}
    </div>
  );
}
