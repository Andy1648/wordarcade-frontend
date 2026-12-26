// GameScreen.jsx
import { usePlayAnnouncer } from '../a11y/usePlayAnnouncer.js';
import { flushSync } from 'react-dom';
import { preloadMode } from '../lib/modePreload';
import { Suspense, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, lazy } from 'react';
import { lazyWithReload, preloadersFor } from '../lib/chunkReload';
import { useSound } from '../contexts/SoundContext';
import Mascot from './Mascot';
import PlayerDot from './PlayerDot';
import ComboMeter from './ComboMeter';
import SprayReveal from './SprayReveal';
import { resolvePlayerColor } from '../playerColors';
import { castSrc, readMain, heroById } from '../cast/cast.js';
import CastArt, { rarityOf } from '../cast/CastArt.jsx';
import { headSrc, headFallback } from '../cast/headSrc.js';
import { headImgStyle } from '../cast/faceBox.js';
import { wornMascotSrc } from '../cast/wornMascot.js';
import { MORE_MODES } from '../gameData';
import { soloHeadlineScore } from '../soloScore';
import { exampleFor } from '../categoryExamples';
import { emojiFor } from '../data/categoryEmoji';
import { splitTyped } from './wbTyped/splitTyped';
import { wordEm, advancesFor, clearAdvances, BUNGEE_ADV } from './wbTyped/wordEm';
import { useCombo } from '../hooks/useCombo';
import { WinsHudPill, WinsEarnedTotal } from './WinsHud';
import useMediaQuery from '../lib/useMediaQuery';
// a PC's WINS pill rides in the header cluster (the fixed corner one straddled the frame's corner, dec20)
const HUD_INLINE_QUERY = '(min-width: 900px) and (min-height: 500px)';
import MissedWordHold from './MissedWordHold.jsx';
import ResultsCard, { loadResultsParade, resultsCardArt } from './results/ResultsCard.jsx';
import { preloadResults, wbEndNear } from './results/resultsPreload.js';
import { recordBestStreak } from '../solo/bestStreak.js';
import { placementOrder, xpBetween } from './results/resultsModel.js';
import { SEASON2, V3 } from '../progress/season';
import { progressOf, loadProgress, need as levelNeed, getRebirths } from '../progress/xp';
import { LearnCard } from './wb/BombHudV2.jsx'; // PAUSE TO LEARN (every season); the v2 HUD skin is off (NIGHT oct8 #6)
import { loadGlossary, glossFor } from '../progress/glossary.js';
import { questsMayTick } from '../progress/questsMayTick.js';
import { exampleContaining } from '../progress/teachExample.js';
import { WordPayout } from './PayoutBreakdown';
// THE STANDING STACK. The per-word receipt only exists after a word lands, so the rail was empty
// for the first words of every round and said nothing about the multipliers the player had built.
import MatchWinBanner, { hasHumanRival } from './MatchWinBanner';
import WordLanding, { hasLanding } from './WordLanding';
import { useUnlistedReveal } from '../unlisted/useUnlistedReveal.js';
// THE UNLISTED stamp: lazy — it loads when a find fires (the hook above is the only part in this chunk)
const UnlistedStamp = lazyWithReload(() => import('../unlisted/UnlistedStamp.jsx'), 'UnlistedStamp');
// the PROGRESS PARADE on Blitz's end card (nov14: every mode's end screen, results/ResultsParade.jsx) — its own lazy chunk
// optional: a chunk that cannot load (offline, a stale deploy) shows no parade — it never reloads the page or breaks the card
const ResultsParade = lazy(() => import('./results/ResultsParade.jsx').catch(() => ({ default: () => null })));
import {
  burst, flash, hitStop, ring, screenFlash, floater, validCue, JUICE, punch,
  tensionStart, tensionStop, tensionSetTier, tensionRefreshAudio,
  shake as juiceShake, setShakeRoot, stampThud, scoreTick, fanfare, defeatTone, sparkle,
} from '../juice';
import { useCachedCenter } from '../juice/useCachedCenter';
import { reduced as reducedMotion } from '../juice/settings';
import { heatTier, ladderFor, particleCount, PUNCH_MS } from '../juice/ladder';
import { pickEffect, tagLabel } from '../juice/effectSlot';
import { TierSlam, LuckyBurst, SlotTags, useLatched } from './FeelLadder';
import { LUCKY_WINS_MULT } from '../progress/luck';
import { useQueuedMoment } from '../lib/useQueuedMoment';
import { GAME_PRIORITY } from '../lib/moments';
import { applyRingSize } from './wbRingSize';
import { railFit, measureRailCard, measureStatusCard } from './wbRailFit';
import TryModeRow from '../share/TryModeRow.jsx';
import ClaimPrompt from '../leaderboard/ClaimPrompt.jsx';
import NearMiss from './NearMiss.jsx';
// REBIRTH READY → ×5 FOREVER (Andy oct3): first on every game-over card when the gate is reached. It
// arms the rebirth intent and leaves through the card's EXISTING onLeave (the room's leave path).
import RebirthReadyButton from './RebirthReadyButton.jsx';
import { inviteLink, dailyLink } from '../share/links.js';
import Spotlight from './Spotlight';
import { hasSeenGameSpotlight, markGameSpotlightSeen } from '../progress/onboarding';
import { difficultyLabel } from '../difficulty';
import { formatNum, formatMult } from '../format';
import packs from '../data/packs';
import { juiceOn, useRace, RaceStrip, useOvertake, OvertakeBanner, RevealBoard } from './BlitzRivalJuice';
import { showcaseOn, ShowcaseBoard, analyseGame, AwardsRow } from './BlitzShowcase';
import { comboMultiplier } from '../progress/combo';
import { useCountUp } from '../hooks/useCountUp';
import { createCountUp } from '../juice/countUp';
import { setDanger, stopDanger } from '../audio/gameSounds';
import './GameScreen.css';
import { noteTypedLetters } from '../progress/letterXp';
import { GemPop, GemsEarnedLine, useGemsRound } from './gems/Gems';
import ContractDoneLine from './contracts/ContractDoneLine.jsx';
import { XpEarnedLine, useGameXpRound } from './xp/XpEarned';
import { payGameResult } from '../progress/gems';
import { otherSeatIds } from '../progress/seats';
import { reduceMotion } from '../lib/reduceMotion';
import { usePlayClock } from '../progress/playClock.js';
import { WatchPill, WatchersChip } from './watch/WatchBits.jsx';
import FitText from './kit/FitText.jsx';

// H4: the WINNER popup (amount counting up) — its own lazy chunk, fetched only when a win happens.
const WinnerPopup = lazyWithReload(() => import('./WinnerPopup'), 'WinnerPopup');

// Haptic feedback on phones (no-op / absent on desktop). Always guarded so a
// missing Vibration API can never throw.
function vibrate(pattern) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    /* no-op */
  }
}

// Exact heart path supplied by the design - filled pink while the life is
// intact, dark gray once it's been lost. Stroke stays black to match the
// thick-outline cel style used everywhere else.
// LIVES: painted hearts (ART PIPELINE, Andy oct11) — public/fx/heart.webp (live, and while it shatters: it bursts, not
// yet lost) / heart-empty.webp (the cracked, lost one). The shatter motion is CSS on the element (.heart-shatter).
function Heart({ filled, shatter }) {
  return (
    <img
      className={shatter ? 'heart heart-shatter' : 'heart'}
      src={filled || shatter ? '/fx/heart.webp' : '/fx/heart-empty.webp'}
      width="16"
      height="16"
      alt=""
      draggable="false"
      aria-hidden="true"
    />
  );
}

// Human-readable copy for each server rejection reason. [combo] is filled
// in with the combo that was required at the moment of rejection. Word Bomb
// and Category Blitz share most reasons; the too-short floor differs (3 vs
// 2) and each mode has one reason the other never emits.
const REJECTION_MESSAGES = {
  too_short: 'TOO SHORT — 3+ LETTERS',
  too_short_category: 'TOO SHORT — 2+ LETTERS',
  missing_combo: 'MUST CONTAIN [combo]',
  already_used: 'ALREADY USED',
  already_said: 'ALREADY SAID',
  // used_by_other: an optimistic accept the SERVER overruled because another player took the word in
  // the round-trip window (a race). Distinct from local already_used ("you used it"). (JOB C Path B.)
  used_by_other: 'SOMEONE ELSE JUST USED THAT',
  // not_a_word is emitted ONLY by the server's dictionary check — i.e. the rollback of an optimistic
  // accept (the client can't know the dictionary). Phrased as the server overruling. (JOB C Path B.)
  not_a_word: 'NOT IN OUR WORD LIST',
  not_in_category: "DOESN'T FIT THE CATEGORY",
  // STEP 9 (list-only Blitz): the server's only reject for a well-formed answer. TOP-N rebrand (oct17): the list is
  // the category's top answers, so a miss isn't "wrong" — it just isn't one of them.
  not_on_list: 'NOT A TOP ANSWER',
  // NOT categories ("Things you shouldn't microwave"): the answer fits the POSITIVE prompt. The server sends the
  // list's own line ("YOU CAN MICROWAVE THAT 🙄") as result.message; this is only the fallback.
  safe_item: "THAT ONE'S TOTALLY FINE 🙄",
  // TOP ∞ lists are billed FAMILY-FRIENDLY ANSWERS (Andy oct17): a slur / swear riding on a real noun misses with this.
  family_friendly: 'FAMILY-FRIENDLY ANSWERS ONLY 😇',
};

// Category Blitz length: the host picks 3 / 5 / 10 (set_rounds) and round_start /
// round_end carry `totalRounds`. 3 is the fallback for an older server.
const TOTAL_CATEGORY_ROUNDS = 3;

// ---- Solo Category Blitz personal bests (localStorage) ----
// One record per category, so a player always has a concrete target to beat.
// Key: "typeaword-pb-" + the category lower-cased with spaces -> dashes.
// Value: JSON { score, date } where date is an ISO timestamp of when it was set.
function pbStorageKey(category) {
  return 'typeaword-pb-' + (category || '').toLowerCase().trim().replace(/\s+/g, '-');
}

// The best score on record for a category, or null if there's no record yet.
// Defensive against missing/corrupt storage (private mode, hand-edited values).
function loadPersonalBest(category) {
  try {
    const raw = localStorage.getItem(pbStorageKey(category));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed.score === 'number' ? parsed.score : null;
  } catch {
    return null;
  }
}

// Persist a new personal best for a category (only called when it's beaten).
function savePersonalBest(category, score) {
  try {
    localStorage.setItem(
      pbStorageKey(category),
      JSON.stringify({ score, date: new Date().toISOString() })
    );
  } catch {
    /* storage unavailable - skip silently, the PB just won't persist */
  }
}

// Solo Category Blitz tracks ONE overall personal best: the best TOTAL across a
// full 3-round game. (The three categories are random each game, so a per-
// category best no longer applies.) This is the pseudo-"category" it's stored
// under -> localStorage key "typeaword-pb-category-blitz-solo".
const SOLO_PB_KEY = 'category blitz solo';

function rejectionMessage(reason, { combo = '', isCategory = false, message = '' } = {}) {
  if (reason === 'safe_item' && message) return String(message).toUpperCase();
  // Category answers have a lower length floor, so reuse a mode-specific
  // string for the same reason code.
  const key = reason === 'too_short' && isCategory ? 'too_short_category' : reason;
  const template = REJECTION_MESSAGES[key];
  if (!template) return isCategory ? 'INVALID ANSWER' : 'INVALID WORD';
  return template.replace('[combo]', combo);
}

// Hype feedback - a punchy popup word + a screen shake on every accepted
// answer, shared by both game modes via the useHypeFeedback hook below.
const HYPE_WORDS = [
  // Original short slams.
  'SICK!', 'FIRE!', 'CLEAN!', 'NASTY!', 'EZ!', 'NICE!', 'DOPE!', 'LIT!', 'GOD!', 'BEAST!',
  // Curated hype batch (FNF/Newgrounds voice). The popup wraps now, so longer
  // phrases are fine. ('GG EZ' was intentionally excluded.)
  'NAH HE TYPING', 'THESAURUS REX', 'SPELL CHECK CANT SAVE YOU', 'COOKED',
  'YOU ATE THAT', 'DEVOURED', 'WORD MURDER', 'EAT THE DICTIONARY', 'BARS',
  'ABSOLUTELY DEMOLISHED', 'NO NOTES', 'CERTIFIED YAPPER', 'KEYBOARD WARRIOR',
  'TOO FAST TOO LITERATE', 'VOCAB GOD', 'FINGERS OF FURY', 'LETTERS FEAR YOU',
  'SHAKESPEARE WHO', 'BIG BRAIN ENERGY', 'GALAXY BRAIN', 'DICTIONARY DEMON',
  'MENACE TO SOCIETY', 'BUILT DIFFERENT', 'HES HEATING UP', 'ON FIRE',
  'COMBO KING', 'UNSTOPPABLE', 'FLAWLESS', 'SHEEEESH', 'TYPE NASTY',
  'MAXIMUM YAP', 'THE CROWD GOES WILD', 'RENT FREE', 'CLUTCH',
  'WORDSMITH UNLOCKED', 'BOMB DEFUSED', 'NO CAP JUST WORDS', 'FINGERS BLESSED',
  'SPEED DEMON',
  // Second hype batch.
  'CRACKED', 'GOATED', 'NO DIFF', 'TOO CLEAN', 'WORD WIZARD', 'TYPEMASTER',
  'ILLEGAL', 'BANNED FOR THIS', 'CALL THE COPS', 'EASY WORK', 'PROFESSOR MODE',
  'CERTIFIED HEATER', 'BARS ON BARS', 'PURE SKILL', 'KEYBOARD ON FIRE',
  'YAP CHAMPION', 'LITERACY CHECK PASSED', 'SPELLING BEE FINALIST', 'TYPE LORD',
  'DEMON TIME', 'ATE NO CRUMBS', 'WORD CRIME', 'SHEESH AGAIN', 'MASSIVE W',
  'HE DIFFERENT', 'BRAIN UNLOCKED', 'TYPED THAT BLINDFOLDED',
];
const HYPE_COLORS = ['#ff4fa3', '#2EFFE0', '#FFE94A', '#FF6B3D', '#9A1AFF'];

// End-of-game roast/hype blurbs shown on the Word Bomb game-over card (one
// picked at random per result). ('WORDS WERE SAID. PEOPLE WERE HURT.' excluded.)
// Split by outcome (fine-tune oct2: a won card read "YOU WIN!" over "NO WORDS? NO WIN."). Every
// line here only makes sense for ONE of the two results.
const END_GAME_BLURBS_WIN = [
  'GG. TOUCH GRASS.',
  'SCREENSHOT THIS AND HUMBLE THEM.',
  'NO SURVIVORS.',
  'SCREENSHOT IT BEFORE THEY DENY IT.',
  'THE GROUP CHAT WILL HEAR ABOUT THIS.',
  'CERTIFIED YAPPER OF THE LOBBY.',
  'ANOTHER ONE FOR THE HIGHLIGHT REEL.',
  'W IN THE CHAT.',
  'GG. NOW TOUCH SOME GRASS.',
  'BRAGGING RIGHTS: UNLOCKED.',
  'SAVE A FEW WORDS FOR THE REST OF US.',
  'CHAMPION OF TYPING THINGS.',
];
const END_GAME_BLURBS_LOSS = [
  'THE DICTIONARY WINS AGAIN.',
  'VOCABULARY: 1. YOU: 0.',
  'THE BOMB IS UNDEFEATED.',
  'RUN IT BACK?',
  'STATISTICALLY, SOMEONE HAD TO LOSE.',
  'WORDS: HARD. YOU: ALSO HARD.',
  'RESPECTFULLY, GET COOKED.',
  'YOU VS THE ALPHABET: ALPHABET WINS.',
  'TYPE FASTER NEXT TIME, CHAMP.',
  'THE BOMB SENDS ITS REGARDS.',
  'L + RAN OUT OF WORDS.',
  'HUMBLED BY A KEYBOARD.',
  'NO WORDS? NO WIN.',
  'CLUTCH OR CHOKE. YOU PICKED ONE.',
  'YOUR FINGERS DID NOT FINGER.',
  'BETTER LUCK NEXT ALPHABET.',
  'OUTSPELLED AND OUTCLASSED.',
];

/**
 * A single throwaway hype word that scales up, tilts, and fades out (see the
 * hype-pop keyframes in GameScreen.css). The parent gives it a unique `key`
 * (the trigger counter) so each accepted answer re-mounts a fresh one and
 * replays the animation. It picks its word/color/tilt once on mount and
 * removes itself when the animation ends. pointer-events:none (in CSS) keeps
 * the input clickable underneath.
 */
function HypePopup({ tier = 0 }) {
  const [done, setDone] = useState(false);
  // The ladder's hype SIZE is fixed at mount (the tier this word landed in) so a later combo step
  // never resizes a word that is already playing.
  const [sizeTier] = useState(tier);
  const [look] = useState(() => ({
    word: HYPE_WORDS[Math.floor(Math.random() * HYPE_WORDS.length)],
    color: HYPE_COLORS[Math.floor(Math.random() * HYPE_COLORS.length)],
    // +-5deg, not +-15. Rotation is what made the old banner enormous: tilting a wide line adds
    // bounding-box height in proportion to its width, and this used to be a 900px line.
    rotation: Math.floor(Math.random() * 11) - 5,
  }));

  if (done) return null;

  return (
    <div
      className={`hype-popup hype-t${sizeTier}`}
      style={{ color: look.color, '--hype-rot': `${look.rotation}deg` }}
      onAnimationEnd={() => setDone(true)}
      aria-hidden="true"
    >
      {look.word}
    </div>
  );
}


/**
 * THE LIGHT SLOT for the word that just landed (juice/effectSlot.js): CLUTCH > LUCKY > RARE (the
 * tier slam asks separately whether it is outranked). `landing` is App's per-word record of MY
 * accepted word ({ key, word, band, wins, secret, lucky }); `lucky` is the ×N factor the payout
 * actually applied (0 / absent = not lucky) — so the "LUCKY ×5" label can never claim more than
 * bankWordWins credited. Returns { main, tags, labels, luckyMult }.
 */
function wordSlot(landing, clutch) {
  const L = landing;
  // RARE slot = RARE / OBSCURE / a secret. An UNCOMMON landing is the quiet rung: it stands in for
  // the hype word (as it always has) but does not outrank a tier slam.
  const rare = !!(L && (L.secret || L.band === 'RARE' || L.band === 'OBSCURE'));
  const landingShown = !!(L && hasLanding(L.band, L.secret));
  const raw = L ? L.lucky : 0;
  const luckyMult = raw === true ? LUCKY_WINS_MULT : Number(raw) > 1 ? Number(raw) : 0;
  const slot = pickEffect({ clutch: !!clutch, lucky: luckyMult > 0, rare });
  const band = L ? (L.secret && L.secret.stamp) || L.band : '';
  return {
    ...slot,
    luckyMult,
    // the word's own landing chip: the RARE slot's effect, or the UNCOMMON stand-in for the hype
    showLanding: landingShown && (slot.main === 'rare' || slot.main === 'hype'),
    showHype: slot.main === 'hype' && !landingShown,
    labels: slot.tags.map((k) => tagLabel(k, { luckyMult, band, paysMult: true })), // WB + Blitz pay lucky ×N
  };
}

/**
 * A throwaway "+1" that floats up and fades near the input on each accepted
 * answer. Re-keyed by the same hype counter so it replays per accept, and
 * removes itself on animation end. pointer-events:none (in CSS).
 */
function FloatingScore() {
  const [done, setDone] = useState(false);
  if (done) return null;
  return (
    <div
      className="floating-score"
      onAnimationEnd={() => setDone(true)}
      aria-hidden="true"
    >
      +1
    </div>
  );
}

/**
 * The submitted word "thrown" at the bomb: a throwaway element that flies from
 * the input area up toward the bomb and fades out (see word-fly in the CSS).
 * Re-keyed per submission so it replays, and removes itself on animation end.
 * pointer-events:none (in CSS).
 */
function FlyingWord({ text }) {
  const [done, setDone] = useState(false);
  if (done) return null;
  const letters = (text || '').toUpperCase().split('');
  // The container still rides the word-fly throw up toward the bomb; each letter
  // also does a quick staggered pop on launch, so the throw reads per-letter.
  // onAnimationEnd is read from the container (the throw is the longest anim).
  return (
    <div className="flying-word" onAnimationEnd={() => setDone(true)} aria-hidden="true">
      {letters.map((ch, i) => (
        <span key={i} className="flying-letter" style={{ '--i': i }}>
          {ch === ' ' ? ' ' : ch}
        </span>
      ))}
    </div>
  );
}

/**
 * A rejected word bouncing back off the bomb and shattering: each letter flies
 * apart to a random offset/rotation and fades (see letter-shatter in the CSS).
 * Offsets are picked once on mount. Removes itself when the first letter's
 * animation ends. pointer-events:none.
 */
function ShatterWord({ text }) {
  const [done, setDone] = useState(false);
  const [letters] = useState(() =>
    (text || '').toUpperCase().split('').map((ch) => ({
      ch,
      tx: Math.round(Math.random() * 60 - 30), // ±30px sideways scatter
      // Bias the vertical scatter DOWNWARD so the rejected letters drop/fall as
      // they crumble (a small amount can still kick up).
      ty: Math.round(Math.random() * 44 + 6), // +6..+50px (down)
      rot: Math.round(Math.random() * 120 - 60),
    }))
  );
  if (done || letters.length === 0) return null;
  return (
    <div className="word-shatter" aria-hidden="true">
      {letters.map((l, i) => (
        <span
          key={i}
          className="shatter-letter"
          style={{ '--tx': `${l.tx}px`, '--ty': `${l.ty}px`, '--rot': `${l.rot}deg` }}
          onAnimationEnd={i === 0 ? () => setDone(true) : undefined}
        >
          {l.ch === ' ' ? ' ' : l.ch}
        </span>
      ))}
    </div>
  );
}

/**
 * Per-letter physics on a SUBMITTED answer (used by Category Blitz, which has no
 * bomb to throw the word at). The word is split into transient spans animated
 * individually + staggered, then the whole element self-removes:
 *   - mode 'accept' : a quick, light, crisp pop-hop left-to-right that settles
 *     then clears (fires constantly, so it stays subtle - not a celebration).
 *   - mode 'reject' : a sharper scatter - each letter jitters then flings out
 *     with a downward drop, in red. This IS the CB reject reaction (it replaces
 *     CB's input-shake) so there's ONE coherent miss, not a box-shake + letters.
 * Offsets picked once on mount; pointer-events:none (CSS); transform/opacity only.
 */
function SubmitLetters({ text, mode }) {
  const [done, setDone] = useState(false);
  const [letters] = useState(() =>
    (text || '').toUpperCase().split('').map((ch) => ({
      ch,
      tx: Math.round(Math.random() * 50 - 25), // ±25px sideways
      ty: Math.round(Math.random() * 34 + 8), // +8..+42px downward drop
      rot: Math.round(Math.random() * 70 - 35),
    }))
  );
  if (done || letters.length === 0) return null;
  return (
    <div className={`submit-letters submit-${mode}`} translate="no" aria-hidden="true">
      {letters.map((l, i) => (
        <span
          key={i}
          className="submit-letter"
          style={{
            '--i': i,
            '--tx': `${l.tx}px`,
            '--ty': `${l.ty}px`,
            '--rot': `${l.rot}deg`,
          }}
          onAnimationEnd={i === 0 ? () => setDone(true) : undefined}
        >
          {l.ch === ' ' ? ' ' : l.ch}
        </span>
      ))}
    </div>
  );
}

/**
 * Live opponent-typing readout, rendered per-glyph (KEYSTRIKE). Each NEWLY
 * appended letter punches in once, then settles permanently at full opacity;
 * letters accumulate and stay. Only the LAST glyph animates, and only when the
 * text GREW (so backspace/clear never re-pops the settled letters). The popping
 * glyph is re-keyed by length so the pop replays on every new char (mirrors
 * ComboMeter's keyed .combo-pop at ComboMeter.jsx:50); settled glyphs keep a
 * stable index key so React never remounts/re-animates them. The blinking caret
 * trails the text. This is a READOUT only - it is never the field the user types
 * into, so we never animate the user's own keystrokes mid-entry.
 */
function LiveTypeText({ text, caret = true }) {
  const up = (text || '').toUpperCase();
  const len = up.length;
  const prevLenRef = useRef(0);
  const grew = len > prevLenRef.current;
  const lastIndex = len - 1;
  useEffect(() => {
    prevLenRef.current = len;
  }, [len]);
  return (
    <span className="player-typing-text" translate="no">
      {up.split('').map((ch, i) => {
        const popping = i === lastIndex && grew;
        return (
          <span
            key={popping ? `k${len}` : i}
            className={popping ? 'g keystrike' : 'g'}
          >
            {ch === ' ' ? ' ' : ch}
          </span>
        );
      })}
      {caret && <span className="typing-cursor">|</span>}
    </span>
  );
}

/**
 * Opponent status line (feat/wb-bot-turn). While it was another player's turn their card sat
 * silent (a dimmed "..."), so the bot's 2.3-4.3s think read as a stall. Now the current
 * opponent's card always says what is happening:
 *   bot   -> "THINKING" + a 3-dot Bungee ellipsis that advances one dot per 400ms. The dots are
 *            an OPACITY SWAP on three spans driven by ONE setInterval (cleared on unmount, i.e.
 *            turn end) — no keyframes on the card, no infinite animation. Reduced motion: static.
 *   human -> "TYPING…" while a typing_update is live, else "THEIR TURN".
 * Never silent.
 */
const DOTS_STEP_MS = 400;
function ThinkingDots() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const reduce =
      reduceMotion();
    if (reduce) {
      setStep(2);
      return undefined;
    }
    const id = window.setInterval(() => setStep((v) => (v + 1) % 3), DOTS_STEP_MS);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="player-status-dots" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className={i <= step ? 'dot is-on' : 'dot'}>
          .
        </span>
      ))}
    </span>
  );
}
// THE RING'S TURN: a pair faces off at 3 / 9 o'clock; every other count starts at 12 o'clock
const wbStartDeg = (n) => (n === 2 ? 90 : 0);
// |sin| of a seat's angle: how far across the ring it sits (the width a name running inward from it may take)
const wbSeatDx = (i, n) => Math.abs(Math.sin(((wbStartDeg(n) + (i / n) * 360) * Math.PI) / 180)).toFixed(3);
// WHERE A NAME HANGS on a 2-4 seat ring (.wb-ring-few, GameScreen.css). Pure arithmetic on the seat's angle, no measurement.
//   a seat level with the bomb (3 / 9 o'clock: the pair, four seats' sides): the right seat's name rides above the bomb,
//   the left seat's below it, each running inward from its own outer edge
//   a seat on the vertical axis (12 / 6 o'clock): centred, as wide as the ring
//   two seats sharing a half (3 seats: the lower pair): each name runs inward from its seat's OUTER edge, the right
//   seat's one row further out when the two would not fit on one line
function wbFewSeatClass(i, n) {
  const a = ((wbStartDeg(n) + (i / n) * 360) * Math.PI) / 180;
  const dx = Math.sin(a);
  if (Math.abs(Math.cos(a)) < 0.01) return dx > 0 ? ' wb-seat--side-r' : ' wb-seat--side-l';
  if (Math.abs(dx) < 0.01) return ' wb-seat--axis';
  return dx > 0 ? ' wb-seat--run-r wb-seat--row2' : ' wb-seat--run-l';
}
// NAME HANGS OFF ITS OWN AVATAR (dec16, wb-names-floor): with the 12 o'clock seat on the clock the RIGHT side seat's name
// leaves the strip beside the bomb, with the 6 o'clock seat the LEFT one's. A class on that one seat (not a ring-wide :has(),
// which restyled the whole ring on every turn change - wb-accept-restyle). Pure arithmetic, no measurement.
function wbHangClass(players, i, currentId) {
  const n = players.length;
  const ci = players.findIndex((p) => p.id === currentId);
  const cp = players[ci];
  if (ci < 0 || cp.eliminated || cp.lives <= 0 || wbFewSeatClass(ci, n) !== ' wb-seat--axis') return '';
  const up = Math.cos(((wbStartDeg(n) + (ci / n) * 360) * Math.PI) / 180) >= 0;
  const side = wbFewSeatClass(i, n);
  return (up && side === ' wb-seat--side-r') || (!up && side === ' wb-seat--side-l') ? ' wb-seat--name-hang' : '';
}
// letters in this seat's name + its MIRROR seat's (the one sharing its half of the ring): the CSS stacks the two names on
// two rows only when they would not fit side by side on one
function wbPairChars(players, i) {
  const n = players.length;
  const m = (((Math.round((-2 * wbStartDeg(n) * n) / 360) - i) % n) + n) % n;
  return m === i ? 0 : String(players[i]?.name || '').length + String(players[m]?.name || '').length;
}
function OpponentStatus({ kind }) {
  if (kind === 'thinking') {
    return (
      <div className="player-status is-thinking" aria-label="Thinking">
        THINKING
        <ThinkingDots />
      </div>
    );
  }
  if (kind === 'typing') return <div className="player-status is-typing">TYPING…</div>;
  return <div className="player-status">THEIR TURN</div>;
}

// Bot word reveal pacing: letters land at REVEAL_MS_PER_CHAR, the whole word within
// REVEAL_MAX_MS, then the typed word holds REVEAL_HOLD_MS before the line clears.
const REVEAL_MS_PER_CHAR = 45;
const REVEAL_MAX_MS = 500;
const REVEAL_HOLD_MS = 450;

/**
 * The "CLUTCH!" slam shown instead of the normal hype word when a correct answer
 * lands with <=2s left. Big pink Bungee with a unique slam-in animation; removes
 * itself on animation end. pointer-events:none.
 */
function ClutchPopup({ onDone }) {
  const [done, setDone] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  // Releases the moments queue when the slam ends — or after 900ms regardless (an animation that
  // never ends, e.g. under reduced motion, must not hold the queue until its backstop).
  useEffect(() => {
    const t = setTimeout(() => {
      setDone(true);
      if (onDoneRef.current) onDoneRef.current();
    }, 900);
    return () => clearTimeout(t);
  }, []);
  if (done) return null;
  return (
    <div
      className="clutch-popup"
      onAnimationEnd={() => {
        setDone(true);
        if (onDoneRef.current) onDoneRef.current();
      }}
      aria-hidden="true"
    >
      CLUTCH!
    </div>
  );
}

// Near-miss tier from the remaining-time value at the moment of a successful
// submit. The shared game clock is WHOLE seconds (per-second timer_tick), so a
// reading of 1 means "under 1s actually remained", 2 means "under 2s", etc. -
// hence the "<Ns" copy. Returns null for anything that isn't a real close call.
function clutchTier(secondsLeft) {
  if (typeof secondsLeft !== 'number' || secondsLeft <= 0) return null;
  if (secondsLeft <= 1) return 'clutch'; // landed in the final displayed second
  if (secondsLeft <= 2) return 'close'; // landed with ~1-2s to spare
  return null;
}

/**
 * The near-miss / clutch callout: a quick emphasis pop near the input that
 * surfaces HOW CLOSE a successful submit was ("<1s CLUTCH!" / "<2s CLOSE!").
 * Tiered (close vs the hotter clutch); re-keyed per qualifying submit so it
 * replays, and removes itself on animation end. pointer-events:none.
 */
function ClutchCallout({ seconds, tier }) {
  const [done, setDone] = useState(false);
  if (done) return null;
  const label = tier === 'clutch' ? 'CLUTCH!' : 'CLOSE!';
  return (
    <div
      className={`clutch-callout clutch-${tier}`}
      onAnimationEnd={() => setDone(true)}
      aria-hidden="true"
    >
      <span className="clutch-callout-time">&lt;{seconds}s</span>
      <span className="clutch-callout-label">{label}</span>
    </div>
  );
}

/**
 * A single floating spectator reaction: a big emoji with the spectator's name
 * below it, popping in and drifting up before fading (see reaction-float). Picks
 * a random horizontal position (20-80%) and a slight vertical jitter around the
 * centre once on mount. pointer-events:none (in CSS); App removes it after 2s.
 */
function FloatingReaction({ emoji, name }) {
  const [pos] = useState(() => ({
    left: 20 + Math.random() * 60, // 20-80% of the game width
    top: 42 + Math.random() * 16, // ~centre, with a little jitter
  }));
  return (
    <div
      className="floating-reaction"
      style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
      aria-hidden="true"
    >
      <span className="floating-reaction-emoji">{emoji}</span>
      <span className="floating-reaction-name">{name}</span>
    </div>
  );
}

/**
 * Fighting-game K.O. slam, played when a player is eliminated. Mounts (re-keyed)
 * after the explosion; its CSS sequences itself: a 400ms freeze (nothing
 * visible, the stage is hitlag-frozen by the parent), then a white impact flash,
 * then "K.O." slams down with overshoot over a rising starburst, holds, and
 * fades. Self-removes after the full ~1.6s timeline. Fixed + pointer-events:none.
 */
function KOOverlay() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setDone(true), 1600);
    return () => clearTimeout(id);
  }, []);
  if (done) return null;
  return (
    <div className="ko-overlay" aria-hidden="true">
      <div className="ko-impact-flash" />
      {/* painted burst (public/fx/burst-ko.webp); its pop / twist / fade is CSS on the element */}
      <img className="ko-burst" src="/fx/burst-ko.webp" alt="" draggable="false" />
      <div className="ko-text">K.O.</div>
    </div>
  );
}

// Three teardrops for the panic "sweat" indicator.
// PERF (perf/wb-tension): one sweat drop (was 3). Sweat + the bomb-number pulse are
// capped at 2 concurrent animations total at critical.
const SWEAT_DROPS = [
  { left: 74, top: 6, delay: 0 },
];

/**
 * Anime-style panic sweat: a few small blue teardrops that fling off the active
 * player's card, repeating, while time is critical and it's your turn. Purely
 * decorative; absolutely positioned within the (relative) player card.
 */
function SweatDrops() {
  return (
    <div className="sweat-layer" aria-hidden="true">
      {SWEAT_DROPS.map((d, i) => (
        <svg
          key={i}
          className="sweat-drop"
          viewBox="0 0 10 14"
          style={{ left: `${d.left}%`, top: `${d.top}%`, animationDelay: `${d.delay}ms` }}
        >
          <path d="M5 0 C8 6 10 8 10 10 A5 5 0 1 1 0 10 C0 8 2 6 5 0 Z" fill="#2EFFE0" stroke="#1A9985" strokeWidth="1" />
        </svg>
      ))}
    </div>
  );
}

// 3-2-1-GO! intro sequence. Each entry shows for 700ms; null marks the end.
const COUNTDOWN_STEPS = [3, 2, 1, 'GO!', null];

/**
 * Fullscreen "3 2 1 GO!" countdown shown when gameplay (re)starts. Steps
 * through COUNTDOWN_STEPS on a 700ms interval; when it reaches the trailing
 * null it calls onComplete (once) so the parent can hide it and unblock the
 * input. Each step gets a random tilt for graffiti energy, and is re-keyed so
 * the countdown-pop animation replays per number.
 */
export function CountdownOverlay({ onComplete, onStep, banner = null }) {
  const [index, setIndex] = useState(0);
  const doneRef = useRef(false);
  // One random tilt (-5deg..5deg) per step, picked once on mount.
  const [rotations] = useState(() =>
    COUNTDOWN_STEPS.map(() => Math.floor(Math.random() * 11) - 5)
  );

  useEffect(() => {
    const intervalId = setInterval(() => {
      setIndex((i) => (i >= COUNTDOWN_STEPS.length - 1 ? i : i + 1));
    }, 700);
    return () => clearInterval(intervalId);
  }, []);

  // Fire the per-step callback (used for the countdown beep) as each visible
  // step appears - the "3","2","1" numbers and the distinct "GO!".
  useEffect(() => {
    const step = COUNTDOWN_STEPS[index];
    if (step !== null && step !== undefined && onStep) onStep(step);
    // onStep is stable enough at the call site; only react to step changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useEffect(() => {
    if (COUNTDOWN_STEPS[index] === null && !doneRef.current) {
      doneRef.current = true;
      onComplete();
    }
  }, [index, onComplete]);

  const step = COUNTDOWN_STEPS[index];
  if (step === null || step === undefined) return null;

  return (
    <div className="countdown-overlay">
      {/* less-is-more: the ONE pre-game statement of the match-win multiplier (MatchWinBanner) —
          an absolute child of this existing overlay, gone after 1.5 s. */}
      {banner}
      <div
        key={index}
        className={`countdown-text${step === 'GO!' ? ' go' : ''}`}
        style={{ '--cd-rot': `${rotations[index]}deg` }}
        aria-hidden="true"
      >
        {step}
      </div>
    </div>
  );
}

// Paint-splatter confetti colours (the same graffiti palette used everywhere).
const CONFETTI_COLORS = ['#ff4fa3', '#2EFFE0', '#FFE94A', '#FF6B3D', '#9A1AFF'];

/**
 * A burst of 25 throwaway confetti pieces that rain down the full viewport
 * when the local player wins. Each piece picks its position, colour, size,
 * shape, spin and timing once on mount (see confetti-fall in GameScreen.css).
 * Fixed + pointer-events:none so it never blocks the game-over buttons.
 * Only the parent decides whether to render it (winners only).
 */
export function ConfettiEffect() {
  const [pieces] = useState(() =>
    Array.from({ length: 25 }, () => ({
      left: Math.random() * 100, // 0-100% of screen width
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      size: 8 + Math.random() * 8, // 8-16px
      rotation: Math.random() * 360, // starting tilt
      duration: 2 + Math.random() * 2, // 2-4s fall
      delay: Math.random(), // 0-1s stagger
      circle: Math.random() < 0.5, // mix of circles and squares
    }))
  );

  return (
    <div className="confetti-layer" aria-hidden="true">
      {pieces.map((piece, i) => (
        <div
          key={i}
          className={`confetti-piece${piece.circle ? ' circle' : ''}`}
          style={{
            left: `${piece.left}%`,
            width: `${piece.size}px`,
            height: `${piece.size}px`,
            background: piece.color,
            animationDuration: `${piece.duration}s`,
            animationDelay: `${piece.delay}s`,
            '--confetti-rot': `${piece.rotation}deg`,
          }}
        />
      ))}
    </div>
  );
}

/**
 * A flat comic starburst that pops in behind the WIN card and slowly spins, so
 * the victory reads as earned and screenshot-worthy. Locked style only: flat
 * polygon fills, a HARD offset black duplicate as the shadow (no blur), thick
 * black outlines, palette colours. Decorative + click-through.
 */
function WinBurst() {
  return (
    <div className="go-win-burst" aria-hidden="true">
      {/* painted burst (public/fx/burst-win.webp); the pop-in lives on the wrapper, the one slow turn on this */}
      <img className="go-win-burst-svg" src="/fx/burst-win.webp" alt="" draggable="false" />
    </div>
  );
}

/**
 * LOSS impact, the counterpart to WinBurst: a flat red spike-burst that slams in
 * behind the ELIMINATED card, plus two hard-edged shockwave rings that punch out
 * from the centre once. Locked style only — flat polygon/ring fills, a HARD
 * offset black shadow, thick black outlines, no blur/glow. Decorative +
 * click-through; the parent only renders it for the eliminated player.
 */
function LossImpact() {
  return (
    <div className="go-loss-impact" aria-hidden="true">
      {/* painted burst (public/fx/burst-loss.webp); its slam-in is CSS on the element */}
      <img className="go-loss-burst-svg" src="/fx/burst-loss.webp" alt="" draggable="false" />
      {/* Hard flat shockwave rings (stroke only, no blur) — one red, one white. */}
      <div className="go-shockwave" />
      <div className="go-shockwave white" />
    </div>
  );
}

/**
 * Counts a number up from 0 to `to` over `duration` ms, used on the winner's
 * final score so it tallies up dramatically instead of just appearing.
 * Through THE one count-up (hooks/useCountUp → juice/countUp.js): same ease, a retarget instead of a
 * restart, instant under reduced motion. A SCORE (not a wins/XP gain) keeps its caller's fixed beat.
 */
export function CountUp({ to, duration = 1000 }) {
  const target = Number(to) || 0;
  const { shown } = useCountUp(target, { from: 0, fixedMs: duration });
  return <>{formatNum(Math.round(shown))}</>;
}

/**
 * Renders text with each letter wrapped in its own span carrying a staggered
 * animation-delay, so the letters wobble out of sync (see letter-wobble).
 * Used for the loser's "GAME OVER" title. Each WORD's letters sit in one no-wrap box: every letter is its own
 * inline-block, so the line could break between ANY two of them — a wider fallback font (Google Fonts failed) printed
 * "GAME OVE / R" (dec14 fallback sweep). Now it can only break between words.
 */
export function WobbleText({ text }) {
  let n = 0;
  return (
    <>
      {text.split(' ').map((word, w) => (
        <span key={w}>
          {w > 0 ? ' ' : null}
          <span className="wobble-word">
            {word.split('').map((ch) => {
              const i = n++;
              return (
                <span key={i} className="wobble-letter" style={{ animationDelay: `${(i + w) * 80}ms` }}>
                  {ch}
                </span>
              );
            })}
          </span>
        </span>
      ))}
    </>
  );
}

// ---- Bomb tension lookups (keyed by tier) ----
const BOMB_SCALE = { calm: 1.0, warning: 1.05, critical: 1.1 };
const FLAME_SCALE = { calm: 1.0, warning: 1.35, critical: 1.7 };

// Fixed fuse curve (cap top -> up and right). Geometry never changes - the
// burning is done purely with stroke-dashoffset, so it can transition smoothly.
const FUSE_PATH = 'M 80 40 Q 120 14 110 2';
// Quadratic control points, used to interpolate the flame onto the fuse.
const FUSE_P0 = [80, 40];
const FUSE_P1 = [120, 14];
const FUSE_P2 = [110, 2];

// Point on the fuse Bezier at parameter t (0 = cap, 1 = tip).
function fusePointAt(t) {
  const u = 1 - t;
  const x = u * u * FUSE_P0[0] + 2 * u * t * FUSE_P1[0] + t * t * FUSE_P2[0];
  const y = u * u * FUSE_P0[1] + 2 * u * t * FUSE_P1[1] + t * t * FUSE_P2[1];
  return [x, y];
}

// The mascot poses (dec13: the WebP copies - half the PNG's bytes, same 500px art) - the mascot IS the bomb now (idle until the timer gets
// dire, then panic; brief celebrate/taunt flashes are driven by the parent).
const SEAT_HERO_SIZES = '(min-height: 1000px) 200px, 120px';
const DUO_HERO_SIZES = '(max-width: 999px) 120px, (min-height: 1000px) 320px, 210px'; // two seats on a PC draw ~1.7x bigger (GameScreen.css A DUO ON A PC)
const BOMB_MASCOT_SRC = {
  idle: '/mascot-idle.webp',
  panic: '/mascot-panic.webp',
  celebrate: '/mascot-celebrate.webp',
  taunt: '/mascot-taunt.webp',
};

/**
 * Word Bomb's centerpiece: the MASCOT is the bomb. The mascot PNG (chosen by the
 * `pose` prop - idle, panic under 30%, or a brief celebrate/taunt flash) renders
 * inside the SVG where the cartoon bomb body used to be, while the fuse still
 * burns down over its head (the seconds live in the TIME plaque, not on the belly). The
 * calm/warning/critical tension tiers drive the same wobble / shake / scale /
 * vignette as before - they now move the mascot image instead of an SVG bomb.
 */
function BombVisual({ timerSeconds, maxTimer, showCountdown, pose }) {
  // Fraction of time remaining (full while the 3-2-1 intro is still up).
  const ratio = showCountdown
    ? 1
    : Math.max(0, Math.min(1, timerSeconds / (maxTimer || 1)));

  const tension = ratio > 0.6 ? 'calm' : ratio >= 0.3 ? 'warning' : 'critical';

  // Fuse uses pathLength="100", so the offset is just the burnt-away percent;
  // the flame sits at the matching point along the curve.
  const fuseDashoffset = 100 * (1 - ratio);
  const [flameX, flameY] = fusePointAt(ratio);
  const flameScale = FLAME_SCALE[tension];

  // FUSE COLOUR ESCALATION (feat/wb-ring): the rope itself carries the tension, so the
  // clock reads from across the room without looking at a number - yellow while there is
  // time, orange as it tightens, red when it is nearly out.
  const fuseColor = tension === 'calm' ? '#FFE94A' : tension === 'warning' ? '#FF6B3D' : '#FF4B4B';

  // NO NUMBER ON THE BOMB (Andy oct19: "the timer for word bomb is overlapping with the rules ... on the type word
  // icon in the center"). The last-5-seconds readout sat on the belly at y=116, exactly where the fragment plate
  // (.wb-belly) is printed, so the digit peeked out around STR. The TIME plaque above the ring carries the number
  // for the whole turn now; the fuse and the ring around the mascot still read the proportion.

  const src = BOMB_MASCOT_SRC[pose] || BOMB_MASCOT_SRC.idle;

  return (
    <div className={`bomb-vignette ${tension}`} translate="no">
      <div className="bomb-scale" style={{ transform: `scale(${BOMB_SCALE[tension]})` }}>
        <div className={`bomb-body-wrap ${tension}`}>
          <svg className="bomb-svg" viewBox="0 0 160 185" width="180" aria-hidden="true">
            {/* The mascot IS the bomb. The default preserveAspectRatio fits +
                centres it inside the box, so non-square art is never distorted.
                Re-keyed per pose so each swap reads as a quick fade. */}
            <image key={pose} className="bomb-mascot-image" href={src} x="10" y="35" width="140" height="140" />
            {/* ---- Fuse: fat black outline under a brown rope. Both burn down
                 together via the shared dashoffset (smoothed in CSS). ---- */}
            <path
              className="bomb-fuse"
              d={FUSE_PATH}
              fill="none"
              stroke="#000"
              strokeWidth="7"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={fuseDashoffset}
            />
            <path
              className="bomb-fuse"
              d={FUSE_PATH}
              fill="none"
              stroke={fuseColor}
              strokeWidth="3"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={fuseDashoffset}
              style={{ transition: 'stroke 400ms linear' }}
            />

            {/* ---- SECOND READ OF THE SAME VALUE: a ring around the mascot that
                 empties exactly like the fuse. Two independent encodings of one
                 number (arc length + fuse length) means the clock still reads if
                 the fuse tip is behind the flame or off the edge of a small card.
                 Same pathLength trick, same ratio, same escalating colour. ---- */}
            <circle
              className="bomb-ring-track"
              cx="80"
              cy="105"
              r="62"
              fill="none"
              stroke="#000"
              strokeWidth="7"
              opacity="0.35"
            />
            <circle
              className="bomb-ring-fill"
              cx="80"
              cy="105"
              r="62"
              fill="none"
              stroke={fuseColor}
              strokeWidth="5"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={fuseDashoffset}
              transform="rotate(-90 80 105)"
              style={{ transition: 'stroke 400ms linear' }}
            />

            {/* (The mascot <image> above is the bomb body now - no SVG body/face.) */}

            {/* ---- Flame + sparks, glued to the burning tip. The position group
                 eases its translate over 1s so it tracks the smooth fuse. ---- */}
            <g
              className="bomb-flame-pos"
              style={{ transform: `translate(${flameX.toFixed(1)}px, ${flameY.toFixed(1)}px)` }}
            >
              {/* Flame: three layered ellipses (orange / yellow / bright core),
                  sized by tension, with a snappy flicker. */}
              <g transform={`scale(${flameScale})`}>
                <g className="bomb-flame-core">
                  <ellipse cx="0" cy="-13" rx="9" ry="17" fill="#FF6B3D" stroke="#000" strokeWidth="2.5" />
                  <ellipse cx="0" cy="-15" rx="5.5" ry="12" fill="#FFE94A" />
                  <ellipse cx="0" cy="-16" rx="2.5" ry="7" fill="#FFF6C8" />
                </g>
              </g>

            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}

// Flat debris colours for the explosion (orange/yellow/red + bomb-body gray).
const EXPLOSION_DEBRIS_COLORS = ['#FF6B3D', '#FFE94A', '#FF5C5C', '#2a2a2a'];

/**
 * Full-screen bomb explosion, shown when a Word Bomb player times out or skips
 * (i.e. a life is lost). A white flash, an expanding orange blast ring with a
 * delayed yellow inner ring, and ~18 debris shards (outlined squares and
 * triangles) flung outward. Self-removes after ~850ms. The parent re-keys it
 * per detonation so it replays. Fixed + pointer-events:none, so it never blocks
 * input underneath.
 */
function ExplosionEffect() {
  const [done, setDone] = useState(false);
  const [debris] = useState(() =>
    Array.from({ length: 18 }, (_, i) => {
      // Spread shards roughly evenly around the circle, with some jitter.
      const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.5;
      const dist = 120 + Math.random() * 120; // 120-240px outward
      return {
        dx: Math.round(Math.cos(angle) * dist),
        dy: Math.round(Math.sin(angle) * dist),
        color: EXPLOSION_DEBRIS_COLORS[Math.floor(Math.random() * EXPLOSION_DEBRIS_COLORS.length)],
        size: 10 + Math.round(Math.random() * 10), // 10-20px
        triangle: Math.random() < 0.4,
        delay: Math.round(Math.random() * 80),
      };
    })
  );

  useEffect(() => {
    const id = setTimeout(() => setDone(true), 850);
    return () => clearTimeout(id);
  }, []);

  if (done) return null;

  return (
    <div className="explosion-layer" aria-hidden="true">
      {/* The white flash now lives in the single soft .impact-flash overlay (fired
          together with the blast), so the blast body carries no second flash. */}
      <div className="explosion-blast" />
      <div className="explosion-blast inner" />
      {debris.map((d, i) => (
        <svg
          key={i}
          className="explosion-debris"
          width={d.size}
          height={d.size}
          viewBox="0 0 10 10"
          style={{
            '--dx': `${d.dx}px`,
            '--dy': `${d.dy}px`,
            marginLeft: `${-d.size / 2}px`,
            marginTop: `${-d.size / 2}px`,
            animationDelay: `${d.delay}ms`,
          }}
        >
          {d.triangle ? (
            <polygon points="5,0 10,10 0,10" fill={d.color} stroke="#000" strokeWidth="2" />
          ) : (
            <rect x="1" y="1" width="8" height="8" fill={d.color} stroke="#000" strokeWidth="2" />
          )}
        </svg>
      ))}
    </div>
  );
}

// How many feed rows are visible at once; older events stay in the array (full
// history) but scroll out of the rendered window under a fade mask.
const FEED_MAX_VISIBLE = 8;
// The used-word list grows unbounded all game and is reconciled on every keystroke; this
// is the ceiling on how many chips we would ever build nodes for. How many are actually
// SHOWN is the rail fit's call (wbRailFit), and it is always a whole number of chips.
const USED_MAX_VISIBLE = 24;
// ...and the ceiling in the phone stack, where the strip is a wrapping ROW under the
// input rather than a column in a rail: enough to read as a list, few enough to stay
// within two lines of a 320px board.
const USED_STACK_VISIBLE = 6;

/**
 * Word Bomb's live kill feed: a scrolling log of game events shown to the side
 * of the stage. Fed an ordered (oldest-first) array of event objects from
 * App.jsx - { type: 'accepted'|'timeout'|'skip'|'rejected', playerName, word?,
 * timestamp }. We render the most recent FEED_MAX_VISIBLE newest-first; each
 * row carries a colour-coded dot, the actor's name, and a short description.
 *
 * Rows are keyed by their stable index in the full array (not their position in
 * the visible slice), so a persisting event keeps its DOM node when a new event
 * pushes it down - only the freshly-added row mounts and replays the slide-in,
 * and the one scrolling off the end unmounts.
 */
function KillFeed({ events, playerColors = {}, maxRows, style }) {
  const list = events || [];
  // The rail decides how many rows FIT (see wbRailFit); FEED_MAX_VISIBLE is only the
  // ceiling on how many we would ever want to draw. Whole rows either way - a feed that
  // ends in half an event reads as a rendering fault, not as a taper.
  const budget = Math.max(0, Math.min(FEED_MAX_VISIBLE, maxRows ?? FEED_MAX_VISIBLE));
  const visible = [];
  for (let i = list.length - 1; i >= 0 && visible.length < budget; i--) {
    visible.push({ ev: list[i], idx: i });
  }

  return (
    <div className="kill-feed" translate="no" aria-hidden="true" style={style}>
      <div className="kill-feed-title">LIVE FEED</div>
      <div className="kill-feed-list">
        {visible.length === 0 ? (
          <div className="kill-feed-empty">NO WORDS YET</div>
        ) : (
          visible.map(({ ev, idx }) => {
            // The row is identified by its actor's session colour (a left accent
            // bar + the player's name in colour); the event TYPE is still read
            // from the dot + the coloured action word (TIMED OUT, etc.).
            const pc = resolvePlayerColor(playerColors, ev.playerId);
            return (
            <div
              key={idx}
              className={`kill-feed-row ${ev.type}`}
              style={{ '--pc': pc.color, '--pc-dark': pc.dark }}
            >
              <span className="kill-feed-dot" />
              <span className="kill-feed-text">
                {ev.type === 'eliminated' ? (
                  // The flavor line already includes the player's name.
                  <span className="kill-feed-action kill-feed-elim">{ev.message}</span>
                ) : (
                  <>
                    <span className="kill-feed-name">{ev.playerName}</span>{' '}
                    {ev.type === 'accepted' && (
                      <>
                        typed{' '}
                        <span className="kill-feed-word">
                          {(ev.word || '').toUpperCase()}
                        </span>
                        {/* RARITY (word-value): a rarer word earns a coloured tier tag here
                            ("RARE ×2.5"). COMMON words carry no tag (ev.rarity is null). */}
                        {ev.rarity && (
                          <span className="kill-feed-rarity" style={{ color: ev.rarity.color }}>
                            {' '}
                            {ev.rarity.label}
                          </span>
                        )}
                      </>
                    )}
                    {ev.type === 'timeout' && (
                      <span className="kill-feed-action">TIMED OUT <span className="kill-feed-skull" aria-hidden="true" /></span>
                    )}
                    {ev.type === 'skip' && (
                      <span className="kill-feed-action">SKIPPED</span>
                    )}
                    {ev.type === 'rejected' && (
                      <span className="kill-feed-action">MISSED</span>
                    )}
                  </>
                )}
              </span>
            </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// Format a millisecond span as "Xm Ys" for the game-duration stat.
function formatDuration(ms) {
  if (!ms || ms < 0) return '—';
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${s}s`;
}

// Category Blitz between-rounds "ANSWERS YOU MISSED" list. Capped at MISSED_CAP
// chips with a "+N MORE" expander so a fat sample list doesn't blow out the card.
// Mounted with key={round} at the call site, so expansion resets each round.
const MISSED_CAP = 6;
// Where the strip is height-capped (the round-end showcase on a phone keeps it to two lines), the chips past the cap used to
// be clipped without a word (dec25d live, 360x640: MINECRAFT YOUTUBERS + ARCADES sat hidden under NEXT ROUND). Measured once
// per change (a layout effect, never per frame): the chips that fit stay, the rest fold into the +N MORE chip, and an
// opened strip scrolls inside its cap (BlitzShowcase.css).
function MissedAnswers({ answers }) {
  const [expanded, setExpanded] = useState(false);
  const [cap, setCap] = useState(MISSED_CAP);
  const box = useRef(null);
  const list = answers || [];
  const shown = expanded ? list : list.slice(0, cap);
  const extra = list.length - cap;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || expanded || cap <= 1 || el.scrollHeight <= el.clientHeight + 1) return;
    const bottom = el.getBoundingClientRect().bottom + 1;
    const kids = [...el.children];
    const first = kids.findIndex((c) => c.getBoundingClientRect().bottom > bottom);
    if (first < 0) return;
    // the chips before the first hidden one stay; if only the +N chip was hidden, one more chip makes room for it
    setCap(Math.max(1, Math.min(cap - 1, first)));
  }, [cap, expanded, list.length]);
  return (
    <div className="cb-missed">
      <div className="cb-missed-title">ANSWERS YOU MISSED</div>
      <div className={`cb-missed-answers${expanded ? ' is-open' : ''}`} translate="no" ref={box}>
        {shown.map((answer, i) => (
          <span key={`${answer}-${i}`} className="cb-missed-chip">
            {answer.toUpperCase()}
          </span>
        ))}
        {!expanded && extra > 0 && (
          <button
            type="button"
            className="cb-missed-chip cb-missed-more"
            onClick={() => setExpanded(true)}
          >
            +{extra} MORE
          </button>
        )}
      </div>
    </div>
  );
}

// (P9b: the old GameOverStats / GameOverBreakdown columns were replaced by results/ResultsCard.jsx.)

/**
 * Watches lastWordResult and reacts to each new result:
 *   - accepted -> bump hypeKey (re-keys the hype popup + floating "+1" so they
 *     replay) and fire a brief 200ms screen shake.
 *   - rejected -> fire a 400ms horizontal input shake.
 * Returns { hypeKey, shake, inputShake } for the caller to render.
 */
function useHypeFeedback(lastWordResult, inputRef, promptRef, opts = {}) {
  // Word Bomb opts into the prototype-tuned values (combo-scaled burst, teal
  // shockwave ring, screen flash, input squash, combo-pitched cue). Category
  // Blitz passes nothing -> wordBomb=false -> its existing feel is untouched.
  // optimisticWordRef (Word Bomb, JOB C Path B): the lowercased word painted
  // accepted OPTIMISTICALLY at submit; a later server accept for the same word is
  // a CONFIRM whose juice already fired, so we suppress the re-fire.
  // ladder: Category Blitz opts into the same escalation ladder as Word Bomb (punch/particles/ring
  // by combo tier) without Word Bomb's optimistic path. punchRef = the reaction slot to PUNCH.
  const {
    wordBomb = false, ladder = false, comboRef = null, optimisticWordRef = null, getCenter = null, punchRef = null,
  } = opts;
  const [hypeKey, setHypeKey] = useState(0);
  const [shake, setShake] = useState(false);
  const [inputShake, setInputShake] = useState(false);
  // Handle each distinct result object exactly once. The effect is keyed on
  // lastWordResult's reference, but React StrictMode (dev) double-invokes mount
  // effects - this ref makes a given accepted result bump hypeKey only ONCE so
  // dev never double-pops the hype/score. Identity-based (not value), so two
  // genuinely separate accepts of the same word still each fire. No prod change.
  const handledResultRef = useRef(null);
  const shakeTimerRef = useRef(null);
  const inputShakeTimerRef = useRef(null);

  // The ACCEPT juice, callable imperatively — fired OPTIMISTICALLY from submit() in Word Bomb, and by
  // the effect below for every non-optimistic accept (Category Blitz, and any broadcast). Pure
  // transform/opacity + pooled effects; burst/ring/flash self-gate on reduced-motion + mute.
  const fireAccept = useCallback(() => {
    setHypeKey((k) => k + 1);
    setShake(true); // the existing scoped .game-shake stays (one screen shake)
    // The input's centre comes from a cache measured on mount / resize (useCachedCenter) — this
    // path makes ZERO layout reads. The input itself is never animated (DESIGN.md): the old
    // squash + filter/box-shadow flash on it are gone; the burst + ring carry the hit.
    const r = getCenter ? getCenter() : null;
    if (wordBomb || ladder) {
      // THE ESCALATION LADDER (juice/ladder.js): this word makes the combo count+1, so it gets
      // that tier's particles (hard-capped at PARTICLE_CAP), ring and PUNCH. comboRef holds the
      // pre-hit count on both paths (WB's optimistic submit; Blitz's effect runs before the
      // re-render that carries the hit). NO per-word screen flash any more — the flash fires once
      // per TIER-UP (FeelLadder TierSlam). Reduced motion: no particles, no ring, no punch.
      const next = ((comboRef && comboRef.current) || 0) + 1;
      const rung = ladderFor(next);
      if (r && !reducedMotion()) {
        burst(r.x, r.y, {
          count: particleCount(next),
          speed: JUICE.VALID.particleSpeed,
          life: JUICE.VALID.particleLife,
          colors: JUICE.VALID.colors,
        });
        ring(r.x, r.y, {
          radius: rung.ring,
          color: JUICE.VALID.ringColor,
          width: JUICE.VALID.ringWidth,
          life: JUICE.VALID.ringLife,
        });
      }
      // The PUNCH lands on the reaction slot — the accepted word's place — never the input.
      if (punchRef && punchRef.current) punch(punchRef.current, rung.punch, PUNCH_MS);
    } else {
      // Category Blitz: EXACT existing behavior — light spark at the input + a confirm flash.
      if (r) {
        burst(r.x, r.y, {
          count: 10,
          speed: 200,
          life: 0.45,
          colors: ['#2EFFE0', '#FFE94A', '#ff4fa3'],
        });
      }
      if (promptRef && promptRef.current) flash(promptRef.current, '#2EFFE0');
    }
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = setTimeout(() => setShake(false), 200);
  }, [wordBomb, ladder, getCenter, promptRef, comboRef, punchRef]);

  // The REJECT feedback (input shake + WB red screen flash). This IS the visible rollback of an
  // optimistic accept when the server disagrees.
  const fireReject = useCallback(() => {
    setInputShake(true);
    if (wordBomb) screenFlash({ alpha: JUICE.INVALID.flash, color: JUICE.INVALID.flashColor });
    if (inputShakeTimerRef.current) clearTimeout(inputShakeTimerRef.current);
    inputShakeTimerRef.current = setTimeout(() => setInputShake(false), 400);
  }, [wordBomb]);

  useEffect(() => {
    if (!lastWordResult) return;
    if (lastWordResult === handledResultRef.current) return;
    handledResultRef.current = lastWordResult;
    if (lastWordResult.accepted) {
      // CONFIRM of an optimistic accept? The juice already fired at submit — suppress + clear.
      const w = (lastWordResult.word || '').toLowerCase();
      if (optimisticWordRef && optimisticWordRef.current && optimisticWordRef.current === w) {
        optimisticWordRef.current = null;
        return;
      }
      fireAccept();
      return;
    }
    // Rejected: clear any optimistic marker (this is a rollback) and fire the reject feedback.
    if (optimisticWordRef) optimisticWordRef.current = null;
    fireReject();
  }, [lastWordResult, fireAccept, fireReject, optimisticWordRef]);

  // Clear pending timers on unmount so a late setState never fires after teardown.
  useEffect(
    () => () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      if (inputShakeTimerRef.current) clearTimeout(inputShakeTimerRef.current);
    },
    []
  );

  return { hypeKey, shake, inputShake, fireAccept };
}

/**
 * The live Chain Reaction play screen. All of its data is driven by props
 * fed from App.jsx's WebSocket message handling:
 *
 *   gameState      - latest turn_update payload (players, whose turn, timer
 *                    max, and the mode-specific prompt/history fields)
 *   gameType       - 'word-bomb' | 'category-blitz'; selects which prompt
 *                    (combo vs category) and history (words vs answers) to show
 *   myId           - this client's connection id, to know if it's our turn
 *   timerSeconds   - live countdown for the current turn
 *   lastWordResult - transient accept/reject of the most recent submission
 *   gameOver       - final results once the game ends (null while playing)
 *
 * The only local state is the text the player is typing; everything else
 * is authoritative server state passed down.
 */

// WINS visibility (Economy v3). The in-game HUD pill shows the wins this round/game will pay
// so far, ticking up as answers are accepted (fixed, pointer-events:none so it never blocks
// play; hidden until the payout gate of 3 words is crossed). The earned block shows the run's
// total on the game-over card, large. Both are purely presentational.
// The height the word-landing reaction needs above the field on a STACKED board, plus a little
// air. On this layout the stamp does NOT perch above the chip — under 700px WordLanding.css puts
// it inline at `order: -1` — so the tallest tier here is the OBSCURE chip at --fs-h2, measured at
// ~42px; 54 is that plus the slot's own breathing room.
const REACT_H = 54;

// ---- INPUT LATENCY (Batch A, Andy oct2: keystroke → paint < 50 ms at 4x CPU) ----------------------
// The word being typed used to be GameScreen state, so EVERY keystroke re-rendered this whole screen
// (ring, seats, strips, HUD) — measured p95 64-72 ms at 4x CPU. It now lives in a tiny store; only the
// input and the player's own seat mirror subscribe, so a keystroke re-renders those two nodes.
function createDraftStore() {
  let value = '';
  const subs = new Set();
  return {
    get: () => value,
    set: (next) => {
      const v = typeof next === 'function' ? next(value) : next;
      if (v === value) return;
      value = v;
      subs.forEach((f) => f());
    },
    subscribe: (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}
function useDraft(store) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
/** The controlled input, subscribed to the draft store (it alone re-renders per keystroke). */
function DraftInput({ store, inputRef, onDraftChange, ...rest }) {
  const value = useDraft(store);
  return <input ref={inputRef} value={value} onChange={(event) => onDraftChange(event.target.value)} {...rest} />;
}
/**
 * THE LIVE PROMPT (Andy oct15, "JUST LIKE word bomb from roblox"): the letters the player on the clock is typing
 * gather around the fragment, big, instead of in a small line under their seat. Letters that start the fragment
 * light it up letter by letter; once the word contains it, the whole fragment lights and pops once; letters that
 * don't continue it slide in front (splitTyped). Ours comes from the draft store (one node re-renders per key);
 * an opponent's from their relayed typing_update.
 */
function ComboLive({ combo, store, mine, other }) {
  const draft = useDraft(store);
  const text = mine ? draft : other || '';
  const { pre, lit, post, hit } = splitTyped(text, combo);
  const len = text.length;
  const prevLenRef = useRef(0);
  const grew = len > prevLenRef.current;
  useEffect(() => {
    prevLenRef.current = len;
  }, [len]);
  // The prompt font's real letter widths, measured ONCE on mount and again when a webfont lands (wordEm.js) — never
  // per keystroke. They size the word to fit beside the clock.
  const wblRef = useRef(null);
  const [adv, setAdv] = useState(BUNGEE_ADV);
  useEffect(() => {
    const el = wblRef.current;
    if (!el) return undefined;
    const family = getComputedStyle(el).fontFamily;
    setAdv(advancesFor(family));
    const fonts = typeof document !== 'undefined' ? document.fonts : null;
    if (!fonts || !fonts.addEventListener) return undefined;
    const onLoaded = () => {
      clearAdvances();
      setAdv(advancesFor(family));
    };
    fonts.addEventListener('loadingdone', onLoaded);
    return () => fonts.removeEventListener('loadingdone', onLoaded);
  }, []);
  const last = len - 1;
  const cls = (base, i) => (i === last && grew ? `${base} keystrike` : base);
  const key = (i) => (i === last && grew ? `k${len}` : i);
  const c = combo.toUpperCase();
  return (
    <span
      ref={wblRef}
      className={`wbl${len ? ' is-typing' : ''}${hit ? ' is-hit' : ''}`}
      // --wbl-em: the word's real width in the prompt font, so CSS can fit it beside the clock (wordEm.js)
      style={{ '--wbl-n': pre.length + c.length + post.length, '--wbl-em': wordEm(pre + c + post, adv).toFixed(3) }}
    >
      <span className="wbl-side wbl-pre">
        {pre.split('').map((ch, i) => <span key={key(i)} className={cls('g', i)}>{ch}</span>)}
      </span>
      <span className="wbl-combo" key={hit ? 'hit' : 'open'}>
        {c.split('').map((ch, j) => {
          const i = pre.length + j;
          return j < lit
            ? <span key={key(i)} className={cls('g lit', i)}>{ch}</span>
            : <span key={`o${j}`} className="g">{ch}</span>;
        })}
      </span>
      <span className="wbl-side wbl-post">
        {post.split('').map((ch, k) => {
          const i = pre.length + c.length + k;
          return <span key={key(i)} className={cls('g', i)}>{ch}</span>;
        })}
      </span>
    </span>
  );
}


const NO_PROGRESS = {};
const NO_RACE = { rows: [], top: 0 };

// memo (dec12 churn pass): App re-renders ~2x a second in a game; with stable props from App (useStableEvent) a commit
// that changes nothing GameScreen shows (e.g. a WS frame landing in useWebSocket's queue) now skips the whole board.
export default memo(GameScreenPerGame);

// ONE MOUNT PER WORD BOMB GAME (dec16 second-game loop). A game that starts while the board is still up - a solo PLAY AGAIN
// against bots now sends rematch + start_game together (App handleRematch), so the view never leaves 'game' - must look
// exactly like one started from the lobby: a fresh board and its 3-2-1 (showCountdown only seeds on mount; the server
// holds the first turn's clock behind that countdown). game_started bumps gameNonce in the same commit that sets view
// 'game', so from the lobby this key changes nothing; only a game started in place remounts. Category Blitz keeps one
// key: it remounts its own screen per game (key cb-<nonce>, below) and runs its countdown per round.
function GameScreenPerGame(props) {
  return <GameScreen key={props.gameType === 'category-blitz' ? 'cb' : `wb-${props.gameNonce}`} {...props} />;
}

function GameScreen({
  // The app's sound control, handed down as an element so this screen can host it in its header
  // cluster without knowing anything about music or the SFX engine. See App.jsx.
  audioSlot = null,
  gameState,
  gameType,
  gameNonce,
  cgMode = false,
  joinedLive = false, // game_started.spectator: joined a round already in progress - no intro 3-2-1
  // True ONLY for a visitor who landed here from a /word-bomb/play or /category-blitz/play deep
  // link and has never seen the menu (App: VS_BOT_LAUNCH && !hasSeenMenu()). Adds the one-line
  // run-over offer below REMATCH/LEAVE — the same offer CHAIN, FUSE and SAT RUSH make, for the
  // same reason: this is the one moment a stranger is looking at a stopped screen, and they have
  // no idea the other modes exist. Everyone who arrived via the menu gets the card unchanged.
  offerMenu = false,
  myId,
  isHost,
  timerSeconds,
  lastWordResult,
  onLocalWordResult,
  checkingAnswer,
  gameOver,
  roomPlayers,
  playerColors = {},
  feedEvents = [],
  gameStats = { wordsPlayed: [], timeouts: [], skips: [], gameStartTime: null, gameEndTime: null },
  typingText = {},
  categoryRound,
  myAnswers,
  playerProgress,
  roundResults,
  categoryScores,
  categoryTotals,
  categoryRerolls,
  lastReroll,
  onSubmitWord,
  onSubmitAnswer,
  onSkipTurn,
  onTypingUpdate,
  onClientReady,
  onLeave,
  onRematch,
  onPlayAgain,
  onRerollCategory,
  rematchPending,
  rerollPending,
  musicSetVolume,
  reactions = [],
  onSpectatorReaction,
  onShake,
  roomCode = null,
  dailyResult = null,
  winsTally = 0,
  winsWords = 0,
  winsEarnedTotal = 0,
  winsBonusLines = [],
  lastPayout = null,
  payoutLedger = null,
  winnerPay = null,
  lastLanding = null,
  // SPECTATE (nov4): watching a public game from the room list - never a player; no input, no rematch
  watchOnly = false,
  watchers = 0, // SPECTATE (nov9): how many are watching this game (room_update.watchers) - every screen says so
}) {
  // YOUR seat shows YOUR equipped hero (oct18, Andy: cosmetics should show "in game as well so people get the full
  // addictive use"): read once per game; the other seats show theirs.
  const hudInline = useMediaQuery(HUD_INLINE_QUERY);
  const myHero = useMemo(() => readMain(), []);
  const myTier = useMemo(() => rarityOf(heroById(myHero)).tier, [myHero]); // gold / elite / legend → its painted seat ring
  // HEROES IN EVERY SEAT (oct21): each other player's equipped hero from the room roster (backend set_hero); an id this
  // client doesn't know (or none yet) wears BOMB, the default (dec10).
  const seatHeroes = useMemo(() => {
    const m = new Map();
    for (const p of roomPlayers || []) if (p && p.hero && heroById(p.hero)) m.set(p.id, p.hero);
    return m;
  }, [roomPlayers]);
  usePlayClock(); // TIME PLAYED on the profile (visible time on a game screen only)
  const draftStoreRef = useRef(null);
  if (!draftStoreRef.current) draftStoreRef.current = createDraftStore();
  const draftStore = draftStoreRef.current;
  const setDraft = draftStore.set; // every existing setDraft(...) call writes the store
  // SKIP is a one-shot, irreversible action (it costs a life), so a rapid
  // double-tap must not send two skip_turn frames. This locks the button from the
  // first click until the turn actually advances. Cleared by the turn-change effect
  // below (keyed on the live currentPlayerId), so it re-arms next time we're up.
  const [skipPending, setSkipPending] = useState(false);
  const inputRef = useRef(null);
  // The input's centre, measured on mount / resize and cached — the accept + keystroke FX read
  // this, never getBoundingClientRect (ANIMATION BUDGET: no layout reads on the accept path).
  const inputCenter = useCachedCenter(inputRef);
  // Intro countdown plays once when the screen mounts; the input stays
  // disabled until it finishes. On the CrazyGames path (cgMode) it's SKIPPED so
  // the server's ~3s pre-timer grace becomes free combo-reading time — the real
  // combo shows with the timer frozen at full instead of hidden behind 3-2-1.
  // A LIVE join (a spectator, or a code-joiner dealt in next turn) lands on a round that is already running:
  // no 3-2-1 / match banner / GO! burst - the countdown is the players' start, not the audience's. Being dealt
  // in later never replays it (this only seeds on mount; the YOUR TURN cue is the "you're in" beat).
  const [showCountdown, setShowCountdown] = useState(!cgMode && !joinedLive && !watchOnly);

  // (Removed) The per-keystroke input "pulse" tell — it toggled a class that
  // scaled the focused field on every key, re-rasterising its text and lagging
  // the caret on mobile (DESIGN.md:158 bans animating the focused field). Its
  // companion state (typingFast / someoneTyping) was set but never read, so it
  // only cost extra renders. Removed wholesale; the border stays static.

  // The result banner is hidden the moment you start editing again (so a stale
  // "TOO SHORT" can't sit over a now-valid word). We track the dismissed result
  // in a ref rather than clearing App's lastWordResult, so the first keystroke of
  // every word doesn't trigger a whole-App re-render (see the onChange handler).
  const dismissedResultRef = useRef(null);

  // Duck the background music while a game is live (from the moment this screen
  // mounts / the countdown begins) so the synthesized SFX cut through, and
  // restore it at game over and when leaving the screen. The SFX play on top of
  // the (quieter) music, not in place of it.
  useEffect(() => {
    if (!musicSetVolume) return undefined;
    musicSetVolume(gameOver ? 0.3 : 0.15);
    return () => musicSetVolume(0.3);
  }, [gameOver, musicSetVolume]);

  // App-wide synthesized sound effects + the global SFX mute (shared via
  // SoundContext, so the header mute toggle here persists on every other screen).
  // While muted every method is a no-op. The mute itself is flipped from the GAME SFX row of the
  // header's sound panel now (App owns the state via SoundContext); this screen only reads it.
  const { sound, muted } = useSound();

  // onShake is recreated each App render; hold it in a ref so the sound/feedback
  // effects below can call it without listing it as a dep (which would re-fire
  // them on every parent render).
  const onShakeRef = useRef(onShake);
  onShakeRef.current = onShake;

  const isMyTurn = !!gameState && gameState.currentPlayerId === myId;
  // SCREEN READER (dec12): accepted / rejected + why, whose turn (your letters), lives lost, the winner — one pooled polite
  // live node, written on game events only (a11y/usePlayAnnouncer.js). Word Bomb here; Category Blitz in its own screen.
  usePlayAnnouncer({
    gameType,
    myId,
    lastWordResult: gameType === 'word-bomb' ? lastWordResult : null,
    rejectText: (r) => rejectionMessage(r.reason, { combo: (gameState && gameState.combo) || '', message: r.message }),
    players: gameType === 'word-bomb' && gameState ? gameState.players : null,
    currentPlayerId: gameState ? gameState.currentPlayerId : null,
    combo: gameState ? gameState.combo : '',
    gameOver: gameType === 'word-bomb' ? gameOver : null,
  });
  // STEP 54: joined a round in progress by code → I'm WATCHING until the next turn deals me in
  // (the server lists me in turn_update.spectators; I am not in players yet).
  const isLateJoiner = !!gameState && Array.isArray(gameState.spectators) && gameState.spectators.some((p) => p.id === myId);
  const inputEnabled = isMyTurn && !gameOver && !showCountdown;
  // FIRST-TURN READY (dec16): tell the server this board is live (the 3-2-1 is over / skipped) once per game
  // (gameNonce), so turn 1's clock waits for a slow device instead of burning its turn behind LOADING... The
  // server caps the wait at 8 s; a spectator / live-join never holds anyone up, so it never sends.
  const readySentRef = useRef(null);
  useEffect(() => {
    if (gameType !== 'word-bomb' || watchOnly || joinedLive || showCountdown || !gameState) return;
    if (readySentRef.current === gameNonce) return;
    readySentRef.current = gameNonce;
    if (onClientReady) onClientReady();
  }, [gameType, watchOnly, joinedLive, showCountdown, gameState, gameNonce, onClientReady]);

  // Drop focus into the input the moment the turn swings to us, so the
  // player can just start typing without clicking first.
  useEffect(() => {
    if (inputEnabled && inputRef.current) {
      inputRef.current.focus();
    }
  }, [inputEnabled]);

  // YOUR TURN, FELT (Andy oct14 "better visual cues when players turn"): the moment the turn swings to us the board's
  // frame flashes once in yellow and the input row pops — two finite WAAPI one-shots (opacity / transform) on nodes that
  // are always there (one pooled frame), will-change only for the run, nothing under reduced motion.
  const turnFlashRef = useRef(null);
  const inputRowRef = useRef(null);
  const turnFxPrev = useRef(false);
  useEffect(() => {
    const was = turnFxPrev.current;
    turnFxPrev.current = inputEnabled;
    if (!inputEnabled || was || reducedMotion()) return;
    const play = (el, prop, kf, opts) => {
      if (!el || typeof el.animate !== 'function') return;
      el.style.willChange = prop;
      const a = el.animate(kf, opts);
      const off = () => { el.style.willChange = ''; };
      a.finished.then(off, off);
    };
    play(turnFlashRef.current, 'opacity', [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 560, easing: 'ease-out' });
    play(inputRowRef.current, 'transform', [{ transform: 'scale(1)' }, { transform: 'scale(1.045)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 300, easing: 'cubic-bezier(.2,1.4,.4,1)' });
  }, [inputEnabled]);

  // Whenever it stops being our turn (we submitted, timed out, or the turn moved
  // on), drop any leftover draft and broadcast an empty string so other players'
  // view of "what we're typing" resets. Also clears stale text at turn start.
  useEffect(() => {
    if (!isMyTurn) {
      setDraft('');
      if (onTypingUpdate) onTypingUpdate('');
    }
    // onTypingUpdate is intentionally omitted - it's a fresh closure each render
    // and we only want this to fire on the turn transition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMyTurn]);

  // Re-arm SKIP once the turn actually advances (the live currentPlayerId from
  // the next turn_update changes) or the game ends. Reading the prop directly (not
  // a stale copy) means the lock releases exactly when the server has moved play
  // on - so our SKIP works normally next time we're up, and can never stick true.
  useEffect(() => {
    setSkipPending(false);
  }, [gameState?.currentPlayerId, gameOver]);

  // The word-prompt box, flashed on accept (the "word" — NOT the text input, which
  // DESIGN.md says never to animate). Burst is anchored at the input via inputRef.
  const comboBoxRef = useRef(null);

  // ---- THE RING IS SIZED BY ITS CONTAINER, NOT BY THE VIEWPORT ----
  // See wbRingSize.js for why this is measured rather than guessed in a media query.
  // These four refs are the whole input: the stage box, the top stack (header +
  // prompt), and whichever element occupies the bottom row for the current layout.
  // The stage is held in STATE via a callback ref, not in a plain ref: GameScreen
  // mounts before the board does (it renders the pre-turn screen first), so a
  // `useLayoutEffect(..., [])` reading a plain ref found null and the ring was left
  // on its CSS fallback forever - which is precisely the viewport guess this exists
  // to replace. A callback ref re-runs the effect the moment the node attaches, and
  // again if it is ever remounted.
  const [wbStage, setWbStage] = useState(null);
  // KEYBOARD AUDIT (dec14): while the Word Bomb results card is up, the board under it is INERT — Tab walked onto
  // LEAVE and the sound button hidden under the card (a focus ring nobody could see). DOM property only, no state.
  useEffect(() => {
    if (!wbStage) return undefined;
    wbStage.inert = !!gameOver;
    return () => { wbStage.inert = false; };
  }, [wbStage, gameOver]);
  // The primitives wbRailFit needs: the chrome around each rail card's list and the
  // height of one of its rows. Measured on mount/resize ONLY (and once more the first
  // time a card actually has a row to sample), so the per-word fit below is arithmetic
  // on cached numbers - no layout read in an accept path. See ANIMATION BUDGET.
  const [railMetrics, setRailMetrics] = useState(null);
  // TRUE only on a board too narrow for the input's full placeholder — see the placeholder below.
  // Set from the ResizeObserver pass that already sizes the ring, so it costs no listener and no
  // layout read in a render or a keystroke path.
  const [tinyBoard, setTinyBoard] = useState(false);
  // ...and on one too narrow for "WAIT YOUR TURN…" (under ~376px phones: SKIP keeps its hidden slot while you wait)
  const [shortWait, setShortWait] = useState(false);
  // TRUE when the row between the prompt and the typing box is too short for a ring at all (wbRingSize.js seatPlan 'bare': a
  // landscape phone, an open keyboard, a very short laptop window). Every player count sits on seat plates then.
  const [bareBoard, setBareBoard] = useState(false);
  // Re-measure triggers for the rail metrics below. NOT data: `railSample` is a 0..3 flag
  // for "a used chip / a feed row now exists to measure", and `railPair` is which pair of
  // cards is mounted (2 players = used + MATCH, 3+ = feed + used). chrome/step cannot be
  // read off an empty card, so the measurement is retaken once when the first row of each
  // kind appears and once when the pair changes - never per word.
  // `gameState` is null until a game exists - this hook block runs on every render of
  // GameScreen, including the pre-game screens, so it cannot be dereferenced bare.
  const gs = gameState || {};
  // THE NEXT GAME LOADS WHILE THE RESULTS ARE READ (dec16 second-game film, 1366 at Fast 3G + 4x): a deep-link player's
  // PLAY AGAIN landed on the room screen with its code (RoomScreen, ~9 KB) still to fetch - a blank second (2+ on a phone)
  // before the lobby or the next round. The results card is up for seconds and nothing is typed on it, so the mode's
  // screens start loading the moment the game ends (modePreload: idempotent, once per page; a no-op if the title or a mode
  // dialog already did it).
  useEffect(() => { if (gameOver) preloadMode(gameType === 'category-blitz' ? 'category-blitz' : 'word-bomb'); }, [gameOver, gameType]);
  // THE END CARD LOADS DURING THE LAST TURNS (dec18 perf/results-preload): once Word Bomb's end is near (two left, one on a
  // last life), the card's lazy code (the parade, the winner popup) and its art (both outcomes) start loading, so game_over
  // paints a finished card. A read of the turn state only, once per game (components/results/resultsPreload.js).
  const wbPlayers = gameType === 'word-bomb' && !gameOver ? gs.players : null;
  useEffect(() => {
    if (!wbEndNear(wbPlayers)) return;
    preloadResults(`wb-${gameNonce}`, {
      // the parade's quest art (nudge banner, quest card, DONE stamp) lives in its own small chunk: the job hands back its URLs
      jobs: [loadResultsParade, ...preloadersFor(['WinnerPopup']), () => import('./results/questArt.js').then((m) => [m.QUEST_ART.nudgeBanner, m.QUEST_ART.card, m.QUEST_ART.doneStamp])],
      art: resultsCardArt(myId, wbPlayers.filter((p) => p && p.id !== myId).map((p) => p.id), seatHeroes),
    });
  }, [wbPlayers, gameNonce, myId, seatHeroes]);
  const railSample =
    (((gs.usedWords || []).length + (gs.usedAnswers || []).length) > 0 ? 1 : 0) +
    ((feedEvents || []).length > 0 ? 2 : 0);
  const railPair = (gs.players || []).length <= 2 ? 'duo' : 'many';

  // ===== THE RAIL FIT =====================================================
  // The two rail cards share ONE height: the taller of their NATURAL content heights,
  // capped at the ring's diameter (which is by construction no taller than the row has
  // room for). Whichever card still doesn't fit drops whole ROWS - never half of one.
  // This replaces `--wb-railh: clamp(104px, --wb-size * 0.44, 196px)`, a fraction of the
  // ring that knew nothing about either card: at five used words it sliced the fourth
  // chip through the middle and cut MODE off the MATCH readout, while the area-skew gate
  // read a perfect 0% - two equally-wrong boxes are still equal.
  // Pure arithmetic on the cached metrics, so an accepted word costs no layout read.
  const railUsedCount = Math.min(
    (gs.usedWords || []).length + (gs.usedAnswers || []).length,
    USED_MAX_VISIBLE
  );
  const railFeedCount = Math.min((feedEvents || []).length, FEED_MAX_VISIBLE);
  const railFitted = useMemo(() => {
    if (!railMetrics) return null;
    const lists = [];
    if (railMetrics.used) lists.push({ key: 'used', ...railMetrics.used, count: railUsedCount });
    if (railPair !== 'duo' && railMetrics.feed) {
      lists.push({ key: 'feed', ...railMetrics.feed, count: railFeedCount });
    }
    if (!lists.length) return null;
    return railFit({
      lists,
      fixed: railPair === 'duo' && railMetrics.status ? [railMetrics.status] : [],
      cap: railMetrics.cap,
    });
  }, [railMetrics, railUsedCount, railFeedCount, railPair]);

  // the fitted height rides on the three rail cards that read it (kill feed, MATCH status, used words), never the stage
  const railHStyle = useMemo(() => (railFitted ? { '--wb-railh': `${railFitted.height}px` } : undefined), [railFitted]);

  const wbHeadRef = useRef(null);
  const wbTopRef = useRef(null);
  const wbBottomRef = useRef(null);
  const wbBarRef = useRef(null);
  useLayoutEffect(() => {
    const stage = wbStage;
    if (!stage || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () =>
      {
        const d = applyRingSize(stage, {
          head: wbHeadRef.current,
          top: wbTopRef.current,
          bottomBar: wbBarRef.current,
          bottom: wbBottomRef.current,
        });
        // The rails only exist in the two-rail layout; in the phone stack the used-word
        // strip sizes to its own content and there is nothing to match it to.
        const rails =
          getComputedStyle(stage).getPropertyValue('--wb-layout').trim() === 'rails';
        setTinyBoard(!rails && stage.clientWidth < 316); // 360 phones too: "TYPE A WORD…" is 118px in a 109px field (dec19)
        setShortWait(!rails && stage.clientWidth < 330);
        setBareBoard(stage.dataset.seats === 'bare' || stage.dataset.seats === 'none'); // 'none': a phone with no room for even the plates
        // The stacked board's used-words strip sits between the field and the ring, and the
        // reaction slot has to clear it (see .wb-react in GameScreen.css). Its height is written
        // as a custom property from this same pass; the slot is absolutely positioned, so writing
        // it can never change what it measures.
        const usedEl = stage.querySelector('.game-used');
        const ringEl = stage.querySelector('.wb-ring');
        let lift = 0;
        if (!rails && usedEl && ringEl) {
          const u = usedEl.getBoundingClientRect();
          // ...but ONLY IF THE BAND ABOVE THE STRIP IS ACTUALLY EMPTY. Lifting is a choice between
          // two overlaps, not a free win: above the strip is the ring, and on a 320x640 board the
          // gap between the bottom seat and the strip is smaller than the chip — measured, the
          // lifted chip covered a PLAYER CARD by 16px. Covering a seat is worse than covering the
          // used-words list (which is the least urgent thing on the board and the list this very
          // word is about to join), so when the gap does not fit, the reaction stays put.
          // THE RING'S BOX IS NOT THE RING'S BOTTOM. Each seat's name label is
          // `position: absolute; top: calc(100% + 1px)` on its seat — out of flow, hanging BELOW
          // the ring's own rect by a line of text. Measuring the gap against the rect alone
          // therefore judges a band "clear" that a name is already sitting in, which is the exact
          // out-of-flow blind spot that let eight seat names draw through each other. Take the
          // lowest of the ring and every visible name.
          let ringBottom = ringEl.getBoundingClientRect().bottom;
          for (const nm of stage.querySelectorAll('.wb-seat .game-player-name-text')) {
            if (nm.offsetParent === null) continue; // display:none on a crowded tiny board
            ringBottom = Math.max(ringBottom, nm.getBoundingClientRect().bottom);
          }
          const gap = u.top - ringBottom;
          if (gap >= REACT_H) lift = Math.round(u.height);
          // SEAT PLATES (a phone's 6+ seat board, nov9): the plates fill the ring row's whole width down to the used
          // strip, so there is no band under them - the reaction lands just ABOVE the plates instead, in the bomb's
          // row (written as the same offset; measured on resize only, never per frame)
          const bar = wbBarRef.current;
          if (ringEl.classList.contains('wb-ring-6up') && bar) {
            let seatsTop = Infinity;
            for (const st of stage.querySelectorAll('.wb-seat')) seatsTop = Math.min(seatsTop, st.getBoundingClientRect().top);
            if (Number.isFinite(seatsTop)) lift = Math.max(0, Math.round(bar.getBoundingClientRect().top - seatsTop - 6));
          }
        }
        stage.style.setProperty('--wb-usedh', `${lift}px`);
        setRailMetrics(
          rails
            ? {
                cap: d || 0,
                used: measureRailCard(
                  stage.querySelector('.game-used'),
                  stage.querySelector('.game-used-list'),
                  stage.querySelector('.game-used-chip'),
                  stage.querySelector('.game-used-label')
                ),
                feed: measureRailCard(
                  stage.querySelector('.kill-feed'),
                  stage.querySelector('.kill-feed-list'),
                  stage.querySelector('.kill-feed-row'),
                  stage.querySelector('.kill-feed-title'),
                  30
                ),
                status: measureStatusCard(stage.querySelector('.wb-status')),
              }
            : null
        );
      }
    measure();
    // Observe ONLY boxes that cannot be moved by --wb-size (the stage is a pinned
    // dvh box; the stacks are full-width rows). Writing --wb-size therefore never
    // re-triggers this observer - no resize loop.
    // ONE PASS (dec16 phone first-30s film): the phone keyboard shrinking the page painted FOUR layouts in ~135 ms -
    // applyRingSize writes the ring at once, but bareBoard (the seat-plates switch) and railMetrics went through React
    // state, which rendered a frame later, and the seats then re-laid out again. flushSync commits them INSIDE this
    // callback, which runs after layout and before paint, so the re-render (and any observer round it causes) lands in
    // the same frame as the resize. Only here: the mount call above runs inside a layout effect (no flushSync there).
    const ro = new ResizeObserver(() => flushSync(measure));
    ro.observe(stage);
    if (wbHeadRef.current) ro.observe(wbHeadRef.current);
    if (wbTopRef.current) ro.observe(wbTopRef.current);
    if (wbBarRef.current) ro.observe(wbBarRef.current);
    if (wbBottomRef.current) ro.observe(wbBottomRef.current);
    window.addEventListener('orientationchange', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', measure);
    };
    // `railSample` is not data - it is a 0/1/2 flag for "a chip / a feed row now exists
    // to measure". The chrome+step numbers cannot be read off an empty card, so the
    // measurement is retaken exactly once when the first row of each kind appears, and
    // never again. Everything after that is arithmetic (see the fit below).
  }, [wbStage, railSample, railPair]);
  // Latest personal combo, read by useHypeFeedback at accept time to scale the
  // Word Bomb burst/ring/cue. Kept fresh from `streak` (defined below) each render.
  const comboRef = useRef(0);
  // Word Bomb optimistic accept (JOB C Path B): the lowercased word we painted accepted at submit,
  // awaiting the server's word_result. Lets useHypeFeedback suppress the confirm's re-fire, and marks
  // which server result is a rollback of our optimism.
  const optimisticWordRef = useRef(null);
  // Hype popup + screen shake (accepted) and input shake (rejected). Called
  // before the category early-return so the hooks always run in the same order.
  // Word Bomb opts into the prototype-tuned values; Category Blitz (gameType !==
  // 'word-bomb') passes wordBomb=false and keeps its exact existing feel.
  // The reaction slot (.wb-react): the PUNCH target, and the host of the tier slam.
  const reactRef = useRef(null);
  const { hypeKey, shake, inputShake, fireAccept } = useHypeFeedback(lastWordResult, inputRef, comboBoxRef, {
    getCenter: inputCenter,
    punchRef: reactRef,
    wordBomb: gameType === 'word-bomb',
    comboRef,
    optimisticWordRef,
  });

  // ---- Heart-shatter + elimination detection (Word Bomb only) ----
  // Each turn_update carries fresh lives/eliminated for every player. We diff
  // against the previous snapshot so we can fire one-shot animations exactly
  // on the transition: a heart that was just lost shatters, and a player who
  // just went out tilts away. Hooks live before the category early-return so
  // the hook order stays stable across renders.
  const prevPlayersRef = useRef({});
  const prevComboRef = useRef(''); // P9c: the fragment on screen before the latest turn_update
  // playerId -> true while the just-lost heart is mid-shatter (cleared after 500ms).
  const [shatteredHearts, setShatteredHearts] = useState({});
  // playerId -> true once eliminated; stays set so the card holds its final
  // tilted/dimmed state (the animation is forwards and never replays).
  const [eliminatingPlayers, setEliminatingPlayers] = useState({});
  // Bumped each time a life is lost (timeout/skip) to re-key + replay the
  // full-screen explosion.
  const [explosionKey, setExplosionKey] = useState(0);
  // The bomb-pass throw: direction ('left' | 'right') the bomb lunges when the
  // turn hands off, cleared when that 300ms animation ends.
  const [passDir, setPassDir] = useState(null);
  const prevCurrentRef = useRef(null);
  // ---- Bot word reveal (feat/wb-bot-turn) ----
  // { playerId, word, shown }: the bot's landed word being typed into its card, `shown` chars
  // visible so far. null when no reveal is in flight.
  const [botReveal, setBotReveal] = useState(null);
  const revealPrevRef = useRef({ currentPlayerId: null, used: [] });
  const revealIntervalRef = useRef(0);
  const revealHoldRef = useRef(0);
  // ---- Bomb hand-off FLIGHT (Word Bomb) ----
  // The centrepiece bomb stays put; on a turn change we whip a small bomb GHOST
  // from the PREVIOUS active player's card to the NEW one so the pass is
  // trackable ("it's now YOUR turn"). Card positions are read live from the DOM
  // via cardRefs (a Map keyed by player id) at hand-off time - no layout changes.
  const cardRefs = useRef(new Map());
  const [flight, setFlight] = useState(null); // { key, x, y, dx, dy } | null
  const flightKeyRef = useRef(0);
  const flightTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(flightTimerRef.current), []);

  // ---- Cinematic feel: hitlag / impact frame / K.O. ----
  // hitlag freezes every on-stage animation for a beat (impact weight); impactKey
  // re-keys the one-frame white flash before an explosion; koKey re-keys the K.O.
  // slam overlay when someone is eliminated.
  const [hitlag, setHitlag] = useState(false);
  const [impactKey, setImpactKey] = useState(0);
  const [koKey, setKoKey] = useState(0);
  const hitlagTimerRef = useRef(null);
  // Freeze the stage for `ms` (a new freeze supersedes any in-flight one).
  function freeze(ms) {
    if (hitlagTimerRef.current) clearTimeout(hitlagTimerRef.current);
    setHitlag(true);
    hitlagTimerRef.current = setTimeout(() => {
      setHitlag(false);
      hitlagTimerRef.current = null;
    }, ms);
  }

  // THE FREEZE, ON THE NODES THAT MOVE (dec12 perf): `.game-stage.hitlag *` paused every descendant's CSS animations and
  // killed their transitions — but a `*` rule restyles the WHOLE stage (~180 elements) on the class going on AND off, so
  // each accept cost ~360+ restyled elements for a 50 ms beat. The stage keeps its own pause + scale pop in CSS (one
  // element); the descendants get the same freeze through their animation objects: running CSS animations pause,
  // CSS transitions jump to their end (what `transition: none` did). Same set `*` reached: element targets only (a `*`
  // never matched a pseudo-element) and only CSS animations/transitions (animation-play-state never touched WAAPI ones).
  // Runs in the commit that sets the class, before paint; per accept, never per keystroke; no layout read.
  // Every commit while frozen re-checks (a K.O. freeze lasts 400 ms and renders inside it — `*` caught those too).
  const hitlagPausedRef = useRef(new Set());
  useLayoutEffect(() => {
    const stage = wbStage;
    const held = hitlagPausedRef.current;
    if (!stage || !hitlag) {
      if (held.size) {
        for (const a of held) {
          const t = a.effect && a.effect.target;
          if (a.playState === 'paused' && t && t.isConnected) a.play();
        }
        held.clear();
      }
      return;
    }
    const { CSSAnimation: CssAnim, CSSTransition: CssTrans } = globalThis;
    if (typeof stage.getAnimations !== 'function' || !CssAnim) return;
    for (const a of stage.getAnimations({ subtree: true })) {
      const fx = a.effect;
      if (!fx || fx.pseudoElement || fx.target === stage) continue;
      if (a instanceof CssAnim) {
        if (a.playState === 'running') { a.pause(); held.add(a); }
      } else if (CssTrans && a instanceof CssTrans) {
        a.finish();
      }
    }
  });

  // LIGHT bomb-fail shake on the game-stage WRAPPER (not the whole app): toggles
  // the .boom-shake class (the decaying asymmetric translate keyframe) for the
  // animation's length so it replays on each detonation. Purely a CSS transform -
  // no app-wide shake, no layout, no effect on input/WS/state.
  const [boomShake, setBoomShake] = useState(false);
  const boomShakeTimerRef = useRef(null);
  function triggerBoomShake() {
    if (boomShakeTimerRef.current) clearTimeout(boomShakeTimerRef.current);
    setBoomShake(true);
    boomShakeTimerRef.current = setTimeout(() => {
      setBoomShake(false);
      boomShakeTimerRef.current = null;
    }, 470); // a touch past the 450ms animation so it fully settles
  }
  // The bomb wrapper, measured for the dust-puff origin on detonation.
  const bombReactorRef = useRef(null);

  // JUICE 03-parity celebration for the Word Bomb game-over card: a stamp-slam on
  // the outcome title + a stat-stagger on the summary, mirroring the solo results
  // hook's stage timing. Drives the title/stats entrance below; the shake scopes
  // to this card ref (never the whole app).
  const goCardRef = useRef(null);
  const [goStamped, setGoStamped] = useState(false);
  const [goStaggered, setGoStaggered] = useState(false);

  // Transient bomb mascot pose flash: 'celebrate' (a correct word, 300ms) or
  // 'taunt' (an opponent times out, 1s), auto-cleared back to the tension-driven
  // base pose (idle, or panic when time is dire).
  const [bombFlash, setBombFlash] = useState(null);
  const bombFlashTimerRef = useRef(null);
  function flashBombPose(name, ms) {
    if (bombFlashTimerRef.current) clearTimeout(bombFlashTimerRef.current);
    setBombFlash(name);
    bombFlashTimerRef.current = setTimeout(() => {
      setBombFlash(null);
      bombFlashTimerRef.current = null;
    }, ms);
  }

  // ---- Submit interaction (word flies at the bomb; bomb reacts) ----
  // flyKey/flyText drive the word thrown toward the bomb on each submit;
  // shatterKey/shatterText drive the rejected word bouncing back and shattering;
  // bombReaction is the one-shot 'recoil' (accepted) / 'reject' class on the bomb;
  // The clutch flag is still SET by the result effect (unchanged), but the hype/CLUTCH! choice now
  // reads the latched light slot (wbSlot) and the queued clutch moment instead of this value.
  const [flyKey, setFlyKey] = useState(0);
  const [flyText, setFlyText] = useState('');
  const [shatterKey, setShatterKey] = useState(0);
  const [shatterText, setShatterText] = useState('');
  const [bombReaction, setBombReaction] = useState(null);
  const [, setClutchFlag] = useState(false);
  // A buzzer-beater accept also fires a triumphant slow-mo beat + colour-pop
  // (clutchSlow drives both, auto-cleared after the ~700ms beat), and every
  // accepted word gives the prompt box a quick scale-punch (comboPunch re-keys
  // it so the pop replays).
  const [clutchSlow, setClutchSlow] = useState(false);
  // The centre CLUTCH! slam, played through the moments queue (payload while it holds the queue).
  const [clutchMoment, playClutchMoment, endClutchMoment] = useQueuedMoment();
  const clutchMomentSeqRef = useRef(0);
  const clutchSlowTimerRef = useRef(null);
  const [comboPunch, setComboPunch] = useState(0);
  // INSTANT-ACK CHIP (Word Bomb's answer to Category Blitz's cb-checking): on
  // submit the word locks into an "in flight" chip near the input so the ~120-400ms
  // of Render-socket silence isn't dead air; the server verdict then resolves ON
  // the chip. { word, phase: 'flight'|'accept'|'reject', reason?, combo? }.
  const [pending, setPending] = useState(null);
  const pendingClearRef = useRef(null);
  // Live draft mirror so the async result handler can tell whether the field is
  // still empty (safe to restore a rejected word) without a stale closure.
  // The live draft for the async result handler: read straight from the store.
  const draftRef = { get current() { return draftStore.get(); } };
  function schedulePendingClear(ms) {
    if (pendingClearRef.current) clearTimeout(pendingClearRef.current);
    pendingClearRef.current = setTimeout(() => {
      setPending(null);
      pendingClearRef.current = null;
    }, ms);
  }
  // COLD-WAKE ESCALATION (fix/qa-sweep §5). The chip is tuned for the normal ~120-400ms
  // round-trip; on a COLD Render wake the socket can be silent ~20s. If a submission is still
  // UNCONFIRMED 400ms after it was sent, escalate the SAME chip to a visible "WAKING SERVER…"
  // state so any un-answered submit is unmistakably pending. "Unconfirmed" covers both a plain
  // in-flight chip AND a Word Bomb OPTIMISTIC accept (JOB C Path B) that painted ✓ same-frame but
  // has had no word_result yet — without this, an optimistic accept never escalated and a cold
  // submit read as silently accepted forever. It resolves the instant the verdict lands (the
  // result effect flips phase to accept/reject and clears `optimistic`, tearing this timer down).
  useEffect(() => {
    const unconfirmed =
      !!pending && (pending.phase === 'flight' || (pending.phase === 'accept' && pending.optimistic));
    if (!unconfirmed) return undefined;
    const t = setTimeout(() => {
      setPending((p) =>
        p && (p.phase === 'flight' || (p.phase === 'accept' && p.optimistic))
          ? { ...p, phase: 'waiting' }
          : p
      );
    }, 400);
    return () => clearTimeout(t);
  }, [pending]);
  // The timer reading + word captured at the moment of submit, so the result
  // handler can judge "clutch" (final second left) and shatter the exact word
  // even after the input has cleared / the turn has moved on.
  const submitTimerRef = useRef(0);
  const lastSubmitWordRef = useRef('');
  const interactionResultRef = useRef(null);

  // ---- Personal combo/streak (Word Bomb) - CLIENT-SIDE HYPE ONLY ----
  // Counts the local player's consecutive accepted words. comboAwaitRef gates it
  // to OUR OWN result: it's set when WE submit (only possible on our turn), so a
  // broadcast accept from another player never bumps our streak. Word Bomb is
  // turn-based, so at most one of our results is in flight at a time. Reads only
  // existing accept/reject + life-loss events; no scoring/server/WS involvement.
  const streak = useCombo();
  comboRef.current = streak.count; // keep the accept-time combo read fresh
  const peakStreakRef = useRef(0);
  if (streak.count > peakStreakRef.current) peakStreakRef.current = streak.count;
  useEffect(() => { peakStreakRef.current = 0; }, [gameNonce]);
  // The light-slot decision for the word that just landed (clutch / lucky / rare). The landing is
  // App's per-word record of MY accepted word; it arrives in the same render as its word_result.
  // The decision is LATCHED per landing (useLatched) so a later state change (a reject clearing the
  // clutch flag) can never mount a word's effect late. Clutch is read the same way the result effect
  // reads it (the clock snapshot taken at OUR submit), because that effect runs after this render.
  const wbLanding = lastLanding && !gameOver ? lastLanding : null;
  // THE UNLISTED reveal (a found gear): it takes the reaction slot for its ~3.4 s life — the landing and the hype wait.
  const ulReveal = useUnlistedReveal();
  const wbSlot = useLatched(wbLanding ? wbLanding.key : null, () =>
    wordSlot(
      wbLanding,
      !!(lastWordResult && lastWordResult.accepted) && submitTimerRef.current > 0 && submitTimerRef.current <= 1
    )
  );
  const comboAwaitRef = useRef(false);
  // Near-miss / clutch callout (presentational): set from the EXISTING remaining
  // time captured at submit when our own accept lands late. { key, seconds, tier }.
  const [clutchCall, setClutchCall] = useState(null);
  const clutchCallKeyRef = useRef(0);
  // Reset the streak on a fresh game (gameNonce bumps per game_started) and when
  // the game ends, so it never carries across games.
  useEffect(() => {
    streak.reset();
    comboAwaitRef.current = false;
    // streak.reset is stable; only re-run on a new-game / game-over transition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameNonce, gameOver]);

  // React to each accept/reject with the physical bomb interaction. Keyed off
  // the result object identity (a fresh object per submission) so it fires once.
  useEffect(() => {
    if (gameType !== 'word-bomb') return;
    if (!lastWordResult || lastWordResult === interactionResultRef.current) return;
    interactionResultRef.current = lastWordResult;
    if (lastWordResult.accepted) {
      setBombReaction('recoil');
      freeze(50); // hitlag: 50ms freeze so the success lands with weight
      flashBombPose('celebrate', 300); // the bomb mascot celebrates the word
      setComboPunch((k) => k + 1); // scale-punch the prompt on every correct word
      // Was this OUR submission? (gates both the streak and the near-miss callout
      // so a broadcast accept from another player never fires our feedback.)
      const mine = comboAwaitRef.current;
      if (mine) {
        comboAwaitRef.current = false;
        streak.hit();
        // Resolve the in-flight chip to an accepted readout (combo = the new count;
        // comboRef holds the pre-hit value). It clears shortly, or when the turn
        // passes to the next player. Does NOT gate any of the feedback above/below.
        const combo = (comboRef.current || 0) + 1;
        // Server confirmed: settle the chip as an accepted readout and drop the optimistic flag so
        // the cold-wake escalation can't flip a CONFIRMED accept to WAKING (also resolves a chip
        // that already escalated to 'waiting' during a slow/cold wake).
        setPending((p) => (p ? { ...p, phase: 'accept', combo, optimistic: false } : p));
        schedulePendingClear(900);
      }
      const t = submitTimerRef.current; // the EXISTING clock value, snapshot at submit
      const isClutch = t > 0 && t <= 1; // beat the buzzer in the final second
      setClutchFlag(isClutch);
      if (isClutch) {
        // Triumphant slow-mo beat + colour-pop, snapping back after ~700ms.
        if (clutchSlowTimerRef.current) clearTimeout(clutchSlowTimerRef.current);
        setClutchSlow(true);
        clutchSlowTimerRef.current = setTimeout(() => {
          setClutchSlow(false);
          clutchSlowTimerRef.current = null;
        }, 700);
        // The centre CLUTCH! slam is a HEAVY moment: it asks the ONE moments queue for its turn
        // (lib/moments.js) so it never paints over a FRENZY/BOOST OVER moment. Stale after 1.5s.
        clutchMomentSeqRef.current += 1;
        playClutchMoment(
          { key: clutchMomentSeqRef.current },
          { id: `wb-clutch-${clutchMomentSeqRef.current}`, priority: GAME_PRIORITY.CLUTCH, maxMs: 1200, expireMs: 1500 }
        );
      }
      // Near-miss callout: surface how close it was (our own late accepts only).
      if (mine) {
        const tier = clutchTier(t);
        if (tier) {
          clutchCallKeyRef.current += 1;
          setClutchCall({ key: clutchCallKeyRef.current, seconds: t, tier });
          if (tier === 'clutch') sound.clutchPing(); // light accent, top tier only
        }
      }
    } else {
      setBombReaction('reject');
      setClutchFlag(false);
      setShatterText(lastSubmitWordRef.current);
      setShatterKey((k) => k + 1);
      // Our own rejected word breaks the streak (rejections are sent only to the
      // submitter, so this is always ours). comboAwaitRef is true only for a word
      // we actually SENT (the instant local rejects return before setting it), so
      // this branch handles the server not_a_word reject.
      if (comboAwaitRef.current) {
        comboAwaitRef.current = false;
        streak.miss();
        // ROLLBACK of an optimistic accept (JOB C Path B): the chip was showing ✓; flip it red with
        // the server's reason. A server `already_used` here can only be a RACE — the client already
        // caught its own used-words at submit — so name it as another player taking the word.
        const rollbackReason = lastWordResult.reason === 'already_used' ? 'used_by_other' : lastWordResult.reason;
        setPending((p) => (p ? { ...p, phase: 'reject', reason: rollbackReason } : p));
        schedulePendingClear(2400);
        // RESTORE the word so it can be fixed — a server not_a_word cleared it at
        // submit, whereas the local-reject path deliberately keeps it. Only restore
        // when the field is still empty, so we never clobber a word the player has
        // already started retyping during the round-trip.
        if (draftRef.current === '') {
          setDraft(lastSubmitWordRef.current);
          if (onTypingUpdate) onTypingUpdate(lastSubmitWordRef.current);
        }
      }
    }
  }, [lastWordResult, gameType]);

  // Clear the in-flight chip when it's no longer our turn or the game ends: an
  // accepted word passes the bomb (turn moves on) and a rejected chip must never
  // outlive the turn. A reject keeps the turn, so its chip lingers until it times
  // out (schedulePendingClear) or the next submit replaces it.
  useEffect(() => {
    if (!isMyTurn || gameOver) {
      setPending(null);
      if (pendingClearRef.current) {
        clearTimeout(pendingClearRef.current);
        pendingClearRef.current = null;
      }
    }
  }, [isMyTurn, gameOver]);

  // DANGER-ZONE audio (Job 11): a quiet low pulse whose tempo/pitch rise as MY turn's clock runs
  // out; silent otherwise and stopped instantly when danger passes / turn ends / unmount.
  useEffect(() => {
    const maxTimer = (gameState && gameState.timerSeconds) || 1;
    if (!isMyTurn || gameOver || showCountdown || typeof timerSeconds !== 'number') {
      stopDanger();
      return undefined;
    }
    const frac = timerSeconds / maxTimer; // 1 full → 0 empty
    if (frac > 0.4) {
      stopDanger();
    } else {
      setDanger(Math.max(0, Math.min(1, (0.4 - frac) / 0.4)));
    }
    return undefined;
  }, [isMyTurn, timerSeconds, gameOver, showCountdown]);
  useEffect(() => () => stopDanger(), []); // belt-and-braces: stop the pulse on unmount

  // Never let the chip's clear-timer fire onto an unmounted component.
  useEffect(() => () => {
    if (pendingClearRef.current) clearTimeout(pendingClearRef.current);
  }, []);

  useEffect(() => {
    if (!gameState || gameType !== 'word-bomb') return;
    const players = gameState.players || [];
    const prev = prevPlayersRef.current;

    const shatterIds = [];
    const eliminateIds = [];
    players.forEach((p) => {
      const before = prev[p.id];
      if (!before) return; // first sighting - nothing to transition from
      if (typeof p.lives === 'number' && p.lives < before.lives) {
        shatterIds.push(p.id);
      }
      const nowEliminated = p.eliminated || p.lives <= 0;
      if (!before.eliminated && nowEliminated) {
        eliminateIds.push(p.id);
      }
    });

    // Snapshot the current state for the next diff.
    prevPlayersRef.current = Object.fromEntries(
      players.map((p) => [
        p.id,
        { lives: p.lives, eliminated: p.eliminated || p.lives <= 0 },
      ])
    );

    // Our own life lost (a timeout or a skip - rejections don't cost a life)
    // breaks our personal streak.
    if (shatterIds.includes(myId)) streak.miss();
    // PAUSE TO LEARN: the fragment I just failed is the combo from BEFORE this update (a dead-combo rescue may have swapped it)
    const failedCombo = prevComboRef.current;
    prevComboRef.current = gameState.combo || '';
    if (shatterIds.includes(myId) && !gameOver && learnRef.current) learnRef.current(failedCombo);

    if (eliminateIds.length) {
      setEliminatingPlayers((cur) => {
        const next = { ...cur };
        eliminateIds.forEach((id) => {
          next[id] = true;
        });
        return next;
      });
    }

    if (!shatterIds.length && !eliminateIds.length) return;

    const timers = [];

    if (shatterIds.length) {
      // LIGHT detonation sequence (presentation only — derived from the lives diff,
      // never touches WS/state/turn logic):
      //   t=0   ~60ms hit-stop: freeze the bomb + stage (animation-play-state paused)
      //         for the beat before detonation.
      //   t=60  detonate: a SOFT full-screen white flash + the blast/debris body + a
      //         LIGHT decaying shake on the game-stage wrapper + a small dust puff at
      //         the bomb. (Replaces the old app-wide 'heavy' shake.)
      freeze(60);
      // If an OPPONENT just lost a life, the bomb mascot taunts them for a beat.
      if (shatterIds.some((id) => id !== myId)) flashBombPose('taunt', 1000);
      timers.push(
        setTimeout(() => {
          setImpactKey((k) => k + 1); // soft white flash
          setExplosionKey((k) => k + 1); // blast + debris body
          triggerBoomShake(); // light shake on the game-stage wrapper
          // Dust puff: a small, subtle radial burst at the bomb. Cosmetic particle
          // pool only - it rides the canvas rAF loop and never gates input/WS/state.
          const bel = bombReactorRef.current;
          if (bel) {
            const r = bel.getBoundingClientRect();
            burst(r.left + r.width / 2, r.top + r.height / 2, {
              count: 12,
              speed: 150,
              spread: Math.PI * 2,
              life: 0.55,
              sizeMin: 2,
              sizeMax: 6,
              colors: ['#cabfae', '#9a8f7e', '#6b6356'],
            });
          }
        }, 60)
      );

      setShatteredHearts((cur) => {
        const next = { ...cur };
        shatterIds.forEach((id) => {
          next[id] = true;
        });
        return next;
      });
      // Heart shatter plays once the freeze releases over ~500ms.
      timers.push(
        setTimeout(() => {
          setShatteredHearts((cur) => {
            const next = { ...cur };
            shatterIds.forEach((id) => {
              delete next[id];
            });
            return next;
          });
        }, 60 + 500)
      );
    }

    if (eliminateIds.length) {
      // Juice audit: your OWN K.O. is your dramatic moment — full intensity. But a
      // Word Bomb K.O. fires for ANY player, so an opponent dying while you passively
      // wait used to blast your screen (0.85 white flash + 400ms freeze-frame + 90
      // particles) every time — intrusive on repeat. When none of the eliminated is
      // you, soften to a clear-but-quiet signal: lighter flash, no freeze-frame hitch,
      // fewer particles. Presentation only — the ids/state are untouched.
      const isMyElimination = eliminateIds.includes(myId);
      // K.O. slam comes AFTER the explosion, with its own 400ms freeze leading
      // the slam (timed from the elimination diff, independent of the blast).
      timers.push(
        setTimeout(() => {
          setKoKey((k) => k + 1);
          freeze(isMyElimination ? 400 : 160);
          // Big-moment juice (toolkit, additive): a heavy boom-debris burst at the
          // KO'd card + a brief hitStop so the debris hangs for the freeze-frame.
          // PURELY COSMETIC — the shared particle pool + hitStop only affect the
          // canvas rAF loop; they never gate WS messages, the type loop, or game
          // state, so a KO on one client can't stall/desync the room. Complements
          // the existing freeze + onShake('heavy') + explosion (no extra shake/sfx).
          eliminateIds.forEach((id) => {
            const el = cardRefs.current.get(id);
            const r = el && el.getBoundingClientRect();
            const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
            const y = r ? r.top + r.height / 2 : window.innerHeight / 2;
            // Bigger blast (prototype values): ~90 particles incl. white + two
            // shockwave rings (yellow then orange). VISUALS ONLY — sound.explosion/
            // ko + vibrate + the screen shake already fire elsewhere (no doubles).
            burst(x, y, {
              count: isMyElimination
                ? JUICE.EXPLOSION.particles
                : Math.round(JUICE.EXPLOSION.particles * 0.5),
              speed: JUICE.EXPLOSION.particleSpeed,
              spread: Math.PI * 2,
              life: JUICE.EXPLOSION.particleLife,
              sizeMin: 4,
              sizeMax: 11,
              colors: JUICE.EXPLOSION.colors,
            });
            ring(x, y, JUICE.EXPLOSION.ringYellow);
            ring(x, y, JUICE.EXPLOSION.ringOrange);
          });
          // One white flash for the detonation (fires once, not per card). Full for
          // your own K.O.; a much lighter flash when it's an opponent's (you're
          // waiting — no full-screen strobe just because someone else died).
          screenFlash({
            alpha: isMyElimination ? JUICE.EXPLOSION.flash : JUICE.EXPLOSION.flash * 0.35,
            color: JUICE.EXPLOSION.flashColor,
          });
          if (isMyElimination) hitStop(120); // freeze-frame only for your own K.O.; never input/WS
        }, 380)
      );
    }

    return () => timers.forEach(clearTimeout);
  }, [gameState, gameType]);

  // ---- Bomb-pass throw (Word Bomb only) ----
  // When the turn hands off to a new player, throw the bomb toward their side
  // of the player bar: left if they sit in the left half, right otherwise.
  useEffect(() => {
    if (!gameState || gameType !== 'word-bomb') return;
    const cur = gameState.currentPlayerId;
    const prev = prevCurrentRef.current;
    if (prev != null && cur != null && cur !== prev) {
      const list = gameState.players || [];
      const idx = list.findIndex((p) => p.id === cur);
      if (idx >= 0 && list.length > 1) {
        const mid = (list.length - 1) / 2;
        setPassDir(idx <= mid ? 'left' : 'right');
      }
      // Whip a bomb ghost from the previous player's card to the new one. Skipped
      // under reduced motion (the turn just changes instantly) and if either card
      // can't be measured (e.g. the previous player was eliminated + removed).
      const reduce =
        reduceMotion();
      const fromEl = cardRefs.current.get(prev);
      const toEl = cardRefs.current.get(cur);
      if (!reduce && fromEl && toEl) {
        const a = fromEl.getBoundingClientRect();
        const b = toEl.getBoundingClientRect();
        const x = a.left + a.width / 2;
        const y = a.top + a.height / 2;
        const dx = b.left + b.width / 2 - x;
        const dy = b.top + b.height / 2 - y;
        setFlight({ key: ++flightKeyRef.current, x, y, dx, dy });
        sound.whoosh(); // reuse the existing throw swoosh
        if (flightTimerRef.current) clearTimeout(flightTimerRef.current);
        flightTimerRef.current = setTimeout(() => setFlight(null), 560);
      }
    }
    prevCurrentRef.current = cur;
    // sound is stable (apiRef); react to turn changes only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, gameType]);

  // ---- Bot word reveal (feat/wb-bot-turn) ----
  // The bot's accepted word_result and the following turn_update arrive in the SAME drain
  // (App processes the whole queue in one effect run), so lastWordResult is null again by the
  // time this screen renders — the bot's word is never seen through that path. It IS in the
  // turn_update: the one new entry in usedWords. When the turn moves OFF a bot and exactly one
  // word appeared, type that word into the bot's card at REVEAL_MS_PER_CHAR (whole word within
  // REVEAL_MAX_MS) and keep its used-words chip hidden (.is-pending, opacity only) until the last
  // letter lands, so the 3s reads as "it was typing" and the reveal is the word appearing, not a
  // chip materialising. Game state is never delayed: the turn, timer and chip node are all live;
  // only the chip's opacity and the card's readout are cosmetic.
  useEffect(() => {
    if (!gameState || gameType !== 'word-bomb') return;
    const prev = revealPrevRef.current;
    const used = gameState.usedWords || [];
    const cur = gameState.currentPlayerId;
    revealPrevRef.current = { currentPlayerId: cur, used };
    if (gameOver || prev.currentPlayerId == null || prev.currentPlayerId === cur) return;
    const prevPlayer = (roomPlayers || []).find((p) => p.id === prev.currentPlayerId);
    if (!prevPlayer || !prevPlayer.isBot) return;
    const before = new Set(prev.used.map((w) => String(w).toLowerCase()));
    const fresh = used.filter((w) => !before.has(String(w).toLowerCase()));
    if (fresh.length !== 1) return;
    const word = String(fresh[0]).toUpperCase();
    const len = word.length;
    if (revealIntervalRef.current) window.clearInterval(revealIntervalRef.current);
    if (revealHoldRef.current) window.clearTimeout(revealHoldRef.current);
    revealIntervalRef.current = 0;
    const finish = () => {
      revealHoldRef.current = window.setTimeout(() => {
        revealHoldRef.current = 0;
        setBotReveal(null);
      }, REVEAL_HOLD_MS);
    };
    const reduce =
      reduceMotion();
    if (reduce || len === 0) {
      setBotReveal({ playerId: prevPlayer.id, word, shown: len });
      finish();
      return;
    }
    const stepMs = Math.min(REVEAL_MS_PER_CHAR, Math.floor(REVEAL_MAX_MS / len));
    let shown = 0;
    setBotReveal({ playerId: prevPlayer.id, word, shown });
    revealIntervalRef.current = window.setInterval(() => {
      shown += 1;
      setBotReveal({ playerId: prevPlayer.id, word, shown });
      if (shown >= len) {
        window.clearInterval(revealIntervalRef.current);
        revealIntervalRef.current = 0;
        finish();
      }
    }, stepMs);
  }, [gameState, gameType, gameOver, roomPlayers]);
  // No reveal may outlive the screen (timer context — never set state on a gone component).
  useEffect(
    () => () => {
      if (revealIntervalRef.current) window.clearInterval(revealIntervalRef.current);
      if (revealHoldRef.current) window.clearTimeout(revealHoldRef.current);
    },
    []
  );

  // ---- Sound effects (Word Bomb only) ----

  // Per-second tick. Fire only on a real countdown decrement (so the turn-start
  // reset back up to max, and the pre-game 3-2-1, stay silent), with urgency
  // scaled by how little time is left so the tick rises in pitch as it gets
  // tense. The bomb/timer is shared, so this plays for every player's view.
  const prevTimerRef = useRef(null);
  useEffect(() => {
    if (gameType !== 'word-bomb') return;
    const prev = prevTimerRef.current;
    prevTimerRef.current = timerSeconds;
    if (showCountdown || gameOver) return;
    if (prev == null || typeof timerSeconds !== 'number') return;
    if (timerSeconds <= 0 || timerSeconds >= prev) return; // only on a tick-down
    const maxTimer = (gameState && gameState.timerSeconds) || 1;
    sound.tick(1 - timerSeconds / maxTimer);
  }, [timerSeconds, showCountdown, gameOver, gameType, gameState, sound]);

  // Accelerating heartbeat thud through the final 5 seconds of the SHARED bomb
  // timer (everyone feels the clutch, like the tick). A self-scheduling loop
  // whose period shrinks - and whose hits get louder - as the seconds drop, so
  // the pulse pounds faster the closer the fuse gets to zero. The effect re-runs
  // each second (timerSeconds changes), restarting the loop at the tighter
  // cadence; it tears down the instant the clutch ends (turn reset / 0 / over).
  useEffect(() => {
    if (gameType !== 'word-bomb') return undefined;
    if (showCountdown || gameOver) return undefined;
    if (typeof timerSeconds !== 'number' || timerSeconds < 1 || timerSeconds > 5) {
      return undefined;
    }
    // Period (ms) between thuds at each remaining second: ~1.5/s -> ~4/s.
    const HEARTBEAT_MS = { 5: 650, 4: 520, 3: 410, 2: 320, 1: 250 };
    const period = HEARTBEAT_MS[timerSeconds] ?? 600;
    const intensity = (6 - timerSeconds) / 5; // 5s -> 0.2, 1s -> 1.0
    let timeoutId;
    const beat = () => {
      sound.heartbeat(intensity);
      timeoutId = setTimeout(beat, period);
    };
    beat(); // thud immediately on entering each second, aligned to the tick
    return () => clearTimeout(timeoutId);
  }, [timerSeconds, showCountdown, gameOver, gameType, sound]);

  // JUICE 02 tension skin: AUDIO lifecycle for a live Word Bomb round (the visuals
  // are now pure composited CSS — see the tension-tier effect + data-tension layers
  // below). Fully stop it (every audio node disconnected) on game over, leaving the
  // screen, or unmount. It never drives the timer/WS/turn/scoring.
  useEffect(() => {
    if (gameType !== 'word-bomb' || gameOver) return undefined;
    tensionStart();
    return () => tensionStop();
  }, [gameType, gameOver]);

  // DISCRETE tension tier for the CSS tension skin (edge vignette / speed lines /
  // HURRY! prompt / final throb). Thresholds mirror the old canvas skin on
  // t = 1 - remainingFraction (speed lines at t≥0.45, HURRY at t≥0.6, GET OUT!/
  // throb/siren at t≥0.9). Computed HERE (before the CB / no-gameState early
  // returns) so the audio hooks below keep a stable order; the .game-wrap JSX reads
  // it as `tensionTier`. A tier CLASS (not a per-frame value) keeps every CSS layer
  // composited — transform/opacity only, no var() in keyframes.
  const wbMaxTimer = (gameState && gameState.timerSeconds) || 1;
  const wbRatio = Math.max(0, Math.min(1, timerSeconds / wbMaxTimer));
  const wbTensionTier =
    gameType !== 'word-bomb' || showCountdown || gameOver ? 'calm'
    : wbRatio > 0.55 ? 'calm'
    : wbRatio > 0.4 ? 'build'
    : wbRatio > 0.1 ? 'warn'
    : 'crit';

  // Schedule the tension AUDIO when the tier changes (tension.js no-ops on an
  // unchanged tier, so this only reschedules on a real change) — never per frame.
  useEffect(() => {
    if (gameType !== 'word-bomb') return;
    tensionSetTier(wbTensionTier);
  }, [wbTensionTier, gameType]);

  // A mute toggle isn't a tier change, so re-evaluate the tension audio when the
  // sound-muted flag flips (tears the voices down when muted, restores on unmute).
  useEffect(() => {
    if (gameType !== 'word-bomb') return;
    tensionRefreshAudio();
  }, [muted, gameType]);

  // Accepted -> rising chime; rejected -> low buzz. Keyed off the result object
  // identity (a fresh object per submission, cleared to null between) so it
  // plays once per result and never on the clear.
  const prevResultRef = useRef(null);
  useEffect(() => {
    if (gameType !== 'word-bomb') return;
    if (!lastWordResult || lastWordResult === prevResultRef.current) return;
    prevResultRef.current = lastWordResult;
    if (lastWordResult.accepted) {
      // Combo-pitched rising cue REPLACES the flat correctDing for Word Bomb so
      // longer streaks sound higher-stakes — still exactly ONE accept sound.
      validCue(comboRef.current || 0);
      vibrate(50); // short buzz on a good word
    } else {
      sound.wrongBuzz();
      vibrate([50, 30, 50]); // double buzz on a miss
    }
  }, [lastWordResult, gameType, sound]);

  // Life lost -> explosion, in lockstep with the visual detonation (explosionKey
  // is bumped by the heart-shatter diff above). The screen shake now lives on the
  // game-stage wrapper (triggerBoomShake, fired with the blast) instead of the old
  // app-wide 'heavy' shake, so the jolt is LIGHT and contained to the play area.
  useEffect(() => {
    if (gameType !== 'word-bomb') return;
    if (explosionKey > 0) {
      sound.explosion();
      vibrate(200);
    }
  }, [explosionKey, gameType, sound]);

  // KO slam -> a heavy, final elimination sound, in lockstep with the K.O.
  // overlay (koKey is bumped when a player is knocked out). A heavy screen shake
  // is timed to the slam's downward impact (the overlay leads with a ~400ms freeze
  // before "K.O." drops) so the knockout lands as an event, not a state change.
  useEffect(() => {
    if (gameType !== 'word-bomb') return;
    if (koKey > 0) {
      sound.ko();
      const id = setTimeout(() => onShakeRef.current?.('heavy'), 600);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [koKey, gameType, sound]);

  // Game over -> a win fanfare or a defeat sting, once, when the result lands.
  // Gated to Word Bomb (Category Blitz renders its own screen and stays silent).
  useEffect(() => {
    if (gameType !== 'word-bomb' || !gameOver) return;
    const won = gameOver.winnerId === myId;
    if (won) {
      sound.victory();
      // Big-moment juice (toolkit, additive): the payoff beat. Celebratory confetti
      // from three points across the top. The whole-screen flash + whole-app shake
      // were REMOVED here — the stamp beat (useWbGameOverCelebration below) now owns
      // a single SCOPED flash + card shake, matching the JUICE 03 solo results.
      const w = window.innerWidth;
      const y = window.innerHeight * 0.32;
      [0.25, 0.5, 0.75].forEach((fx) =>
        burst(w * fx, y, { count: 26, speed: 520, spread: Math.PI * 2, life: 1.4, sizeMin: 4, sizeMax: 9 })
      );
    } else {
      sound.defeat();
    }
  }, [gameOver, gameType, myId, sound]);

  // WB game-over STAMP + STAGGER beats (JUICE 03 parity). Runs once on the result
  // landing, reusing JUICE.CELEBRATION delays so the two end screens are in
  // lockstep. No count-up beat (Word Bomb has no score); the outcome takes the
  // place of JUICE 03's record/non-record branch. Presentational only.
  useEffect(() => {
    if (gameType !== 'word-bomb') return undefined;
    if (!gameOver) {
      // New game / cleared result — re-arm so the next game-over replays cleanly.
      setGoStamped(false);
      setGoStaggered(false);
      return undefined;
    }
    const reduce =
      reduceMotion();
    const won = gameOver.winnerId === myId;
    const C = JUICE.CELEBRATION;
    if (reduce) {
      // Skip the slam/stagger — show the title + stats immediately. The audio
      // payoff (sound.victory/defeat) already played in the land effect above.
      setGoStamped(true);
      setGoStaggered(true);
      return () => setShakeRoot(null);
    }
    const timers = [];
    // STAMP beat: slam the outcome title + a single SCOPED card shake + a flash.
    timers.push(
      setTimeout(() => {
        setGoStamped(true);
        stampThud();
        if (goCardRef.current) setShakeRoot(goCardRef.current);
        juiceShake(won ? C.stamp.shakeWin : C.stamp.shakeLoss);
        // Win owns the single flash here; a LOSS already has its existing
        // go-slam-flash, so we don't add a redundant second flash on loss.
        if (won) screenFlash({ alpha: C.stamp.flashWin, color: C.stamp.flashWinColor });
      }, C.stampDelay)
    );
    // STAGGER beat: cascade the six summary lines in, one pitched tick each.
    timers.push(
      setTimeout(() => {
        setGoStaggered(true);
        const LINES = 6; // go-summary-item count
        for (let i = 0; i < LINES; i++) {
          timers.push(setTimeout(() => scoreTick(0.5 + i * 0.08), i * C.statStagger));
        }
      }, C.scoreDelay)
    );
    return () => {
      timers.forEach(clearTimeout);
      setShakeRoot(null);
    };
    // Run once per result landing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver, gameType, myId]);

  // Ambient fuse crackle while it's our turn; silence between turns / at game
  // over / during the countdown. Cleanup also stops it on unmount.
  useEffect(() => {
    if (gameType !== 'word-bomb') return undefined;
    if (inputEnabled) sound.startSizzle();
    else sound.stopSizzle();
    return () => sound.stopSizzle();
  }, [inputEnabled, gameType, sound]);

  // One random end-game roast blurb, fixed for the duration of this result
  // (re-picked only when a new game_over lands). MUST live here, above every
  // early return below, so the hook runs on every render regardless of game
  // type or whether gameState has arrived yet - otherwise the null-gameState
  // placeholder render skips it and the next render (with gameState) runs an
  // extra hook, tripping React's "rendered more hooks than last time" (#310)
  // and white-screening the whole app the instant a Word Bomb game starts.
  const endBlurb = useMemo(
    () => {
      const pool = gameOver && gameOver.winnerId === myId ? END_GAME_BLURBS_WIN : END_GAME_BLURBS_LOSS;
      return pool[Math.floor(Math.random() * pool.length)];
    },
    [gameOver, myId]
  );

  // PAUSE TO LEARN — the word that WOULD have worked.
  // Word Bomb and Blitz end on a PROMPT the player could not satisfy, not on an answer they got
  // wrong, so there is no word to show until we derive one. Word Bomb has no client-side
  // dictionary (the server judges words), so the SOLO acceptance list is pulled LAZILY and only
  // once a game is OVER: it never touches the play path, the first paint, or a player who never
  // reaches a game-over. Blitz does not need it — the server already sends real missed answers.
  //
  // These hooks sit up here with the others, ABOVE the early returns, for the same reason the
  // endBlurb note above gives: a hook after a conditional return trips React #310 and
  // white-screens the mode the instant gameState flips from null.
  // NOTE: `isCategory` and `combo` are declared BELOW, after the early returns — reading them
  // here would hit their temporal dead zone and throw the moment a game ends (a runtime-only
  // fault: the bundler cannot see it and every test that never reaches a game-over passes). They
  // are derived from `gameType`/`gameState` directly instead, which is where they come from.
  const missIsCategory = gameType === 'category-blitz';
  const missCombo = (gameState && gameState.combo ? String(gameState.combo) : '').toUpperCase();
  const [missWords, setMissWords] = useState(null);
  const [, setGlossTick] = useState(0);
  // P9c: the list is pulled once the GAME is up (not only at game over) — PAUSE TO LEARN needs it mid-game, the moment
  // you blow up. Still lazy (the shared solo word chunk, usually already prefetched), never on the play path.
  // GAME-START COLD PATH (dec13): not during the 3-2-1. The list was ~280 KB of word data plus a 50k-word Set build
  // (~0.6 s of main thread at 4x CPU; dec14: now only the recall split); loaded the moment the game came up, it ran under the countdown, whose 700 ms
  // steps are timers that wait behind it, so the first typeable frame waited too. It now starts once the countdown
  // is over, in an idle slot — still seconds before the first blow-up can use it (and if a blow-up beats it, the card
  // simply stays away, as it always has without the list).
  const missLoadKey = !!gameState && !missIsCategory && (!showCountdown || !!gameOver); // a game over mid-3-2-1 still loads it
  useEffect(() => {
    if (!missLoadKey || missIsCategory || missWords) return;
    let live = true;
    const go = () => {
      if (!live) return;
      Promise.all([
        // TYPING FEEL (dec14): only the RECALL list (rank order) — the one thing exampleContaining reads. It is the rarity
        // index's own chunk (usually already here) and a split; loadSoloWords() also fetched the ~280 KB accept data and
        // built a ~50k-word Set, ONE ~0.7 s task at 4x CPU that landed mid-typing (every key behind it waited).
        import('../solo/words.recall.txt?raw').then((m) => ({ recall: (m.default || '').split(' ') })),
        loadGlossary(),
      ])
        .then(([d]) => { if (live) { setMissWords(d); setGlossTick((n) => n + 1); } })
        .catch(() => { /* no list, no hold — never block a game-over */ });
    };
    const ric = typeof window !== 'undefined' && window.requestIdleCallback;
    const h = ric ? ric(go, { timeout: 1500 }) : setTimeout(go, 300);
    return () => {
      live = false;
      if (ric && window.cancelIdleCallback) window.cancelIdleCallback(h);
      else clearTimeout(h);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missLoadKey, missIsCategory]);

  // Word Bomb: a real word containing the last fragment, skipping everything already played.
  // Blitz: the server's own sample of answers nobody got — real answers, no derivation needed.
  const missedWord = (() => {
    if (!gameOver) return null;
    if (missIsCategory) {
      const sample = (roundResults && roundResults.sampleAnswers) || [];
      return sample.length ? sample[0] : null;
    }
    if (!missWords || !missCombo) return null;
    const used = new Set(((gameState && gameState.usedWords) || []).map((w) => String(w).toLowerCase()));
    return exampleContaining(missWords.recall, missCombo, (w) => used.has(w));
  })();

  // PAUSE TO LEARN (P9c): when MY turn blows up mid-game, the bomb holds (server: learnPauseMs, else ~2 s) and an edge card
  // shows ONE valid word containing the fragment I missed ("NEXT TIME: SING"), from the same list the game-over hold uses.
  // Set by the lives diff below; display-only, never touches the socket or the turn.
  const [learn, setLearn] = useState(null);
  const learnRef = useRef(null);
  // A blow-up that beats the list (dec14): since the list loads after the 3-2-1 (#873, cold path), a slow device that
  // blew up in the first second or two of play got no card at all. That blow-up now waits for the list and the card
  // shows for what is left of the hold - never past it, and not at all if under 0.6 s would be left.
  const learnPendingRef = useRef(null);
  learnRef.current = (combo, at = Date.now()) => {
    if (!combo) return;
    const hold = gameState && Number.isFinite(gameState.learnPauseMs) && gameState.learnPauseMs > 0 ? gameState.learnPauseMs : 2000;
    if (!missWords) { learnPendingRef.current = { combo, at }; return; }
    const ms = hold - (Date.now() - at);
    if (ms < 600) return;
    const used = new Set(((gameState && gameState.usedWords) || []).map((w) => String(w).toLowerCase()));
    const word = exampleContaining(missWords.recall, combo, (w) => used.has(w));
    if (!word) return;
    setLearn((cur) => ({ word, combo: String(combo).toUpperCase(), ms, key: ((cur && cur.key) || 0) + 1 }));
  };
  useEffect(() => {
    const p = learnPendingRef.current;
    if (!missWords || !p) return;
    learnPendingRef.current = null;
    learnRef.current(p.combo, p.at);
  }, [missWords]);

  // ONE-TIME first-game input spotlight (fix/logic-and-onboarding). MUST live with the other
  // hooks ABOVE the early returns below (the category-blitz branch + the null-gameState
  // "STARTING GAME" placeholder) — a hook declared AFTER a conditional return trips React #310
  // ("rendered more hooks than last time") the instant the first turn_update lands and gameState
  // flips from null to set, white-screening Word Bomb in-game (same trap the endBlurb note above
  // guards against). Shared across ALL game surfaces via the onboarding flag; rendered ONLY inside
  // the live input row below, dismissed by the first key/tap (the pointer-events:none overlay lets
  // it through so the keystroke still lands in the field).
  const [gameSpot, setGameSpot] = useState(false);
  useEffect(() => {
    if (!hasSeenGameSpotlight()) setGameSpot(true);
  }, []);
  const dismissGameSpot = () => {
    markGameSpotlightSeen();
    setGameSpot(false);
  };

  // GEMS (Andy oct5) — Word Bomb's half (Blitz pays in CategoryBlitzScreen). READ-ONLY on the game state: the
  // ledger mark for "gems earned this game" (reset per gameNonce), the elimination ORDER (who went out before me =
  // who I beat), and ONE payout when the game is over (gems.payGameResult dedupes by game key). Nothing here feeds
  // back into the game, the view or the socket. Hooks above the early returns (the React #310 trap noted above).
  const gemsSince = useGemsRound(gameNonce);
  const gemElimRef = useRef([]);
  useEffect(() => { gemElimRef.current = []; }, [gameNonce]);
  // RESULTS (P9b): the level bar where this game STARTED (per gameNonce), so the results card can say the XP the game
  // added and the levels it crossed. Read-only (progressOf/loadProgress) — nothing here writes progress.
  const xpStartRef = useRef(null);
  useEffect(() => {
    try { xpStartRef.current = progressOf(loadProgress()); } catch { xpStartRef.current = null; }
  }, [gameNonce]);
  const resultsXp = useMemo(() => {
    if (!gameOver) return null;
    try {
      const to = progressOf(loadProgress());
      const from = xpStartRef.current || to;
      return { from, to, gained: xpBetween(from, to, levelNeed) };
    } catch {
      return null;
    }
  }, [gameOver]);
  useLayoutEffect(() => { // a layout effect so it still runs BEFORE the (layout-effect) pay below, as it did when both were passive
    for (const p of (gameState && gameState.players) || []) {
      if ((p.eliminated || p.lives <= 0) && !gemElimRef.current.includes(p.id)) gemElimRef.current.push(p.id);
    }
  }, [gameState]);
  // paid in a LAYOUT effect (dec14 fix/layout-shift): the results card mounts in this same commit, and its GEMS box is
  // hidden at +0 — paid after paint, it popped in a frame late and pushed the card down 44px.
  useLayoutEffect(() => {
    if (!gameOver || gameType === 'category-blitz' || !gameState) return;
    const order = gemElimRef.current;
    const mine = order.indexOf(myId);
    const bots = new Map((roomPlayers || []).filter((p) => p.isBot).map((p) => [p.id, p.botDifficulty]));
    const rivals = (gameState.players || []).filter((p) => p.id !== myId).map((p) => {
      const at = order.indexOf(p.id);
      return { id: p.id, isBot: bots.has(p.id) || !!p.isBot, botDifficulty: bots.get(p.id) || p.botDifficulty, beaten: at >= 0 && (mine < 0 || at < mine) };
    });
    payGameResult({ key: `wb-${gameNonce}-${gameOver.winnerId || ''}`, iWon: gameOver.winnerId === myId, rivals, selfIds: otherSeatIds(), mode: 'word-bomb' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver]);

  // THE K.O. CARD MAKES ROOM FOR WHAT THE DICE BRING (fix/ko-card-scroll). Part of the card is chance:
  // a SECRET FIND (the 1-in-750 golden pop) or an achievement adds a named WINS line, and the wins block
  // itself only exists once a word has banked. None of that can be reserved, and none of it may be hidden,
  // so when the card would scroll it drops its FLAVOUR instead: the roast blurb and the no-definition
  // filler (data-ko-tight), the same two things the short-phone card already drops. Measured when the card
  // mounts, again once the fonts land, and when the earned lines change, never per frame; once tight it
  // stays tight. Runs after GameOverBreakdown's own check (child layout effects first), so a laptop card
  // folds its breakdown before it gives up its blurb. Hooks above the early returns (the #310 trap above).
  useLayoutEffect(() => {
    const card = goCardRef.current;
    if (!gameOver || !card) return undefined;
    let live = true;
    const check = () => {
      if (!live || !card.isConnected || card.dataset.koTight) return;
      if (card.scrollHeight - card.clientHeight > 0) card.dataset.koTight = '1';
    };
    check();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(check);
    // late rows (the TRY row arrives after mount) can tip a card that fit at first: re-check when any part of it resizes
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    if (ro) for (const part of card.children) ro.observe(part);
    return () => { live = false; if (ro) ro.disconnect(); };
  }, [gameOver, missedWord, winsEarnedTotal, winsBonusLines, payoutLedger]);

  // Category Blitz is a completely different (simultaneous, round-based)
  // experience, so it renders as its own component with its own state rather
  // than threading conditionals through the turn-based Word Bomb layout.
  if (gameType === 'category-blitz') {
    return (
      <CategoryBlitzScreen
        // Remount per game so the solo PLAY AGAIN loop starts clean and replays
        // its countdown (the round number stays 1 across solo games).
        key={`cb-${gameNonce}`}
        onClientReady={onClientReady}
        audioSlot={audioSlot}
        offerMenu={offerMenu}
        myId={myId}
        isHost={isHost}
        timerSeconds={timerSeconds}
        lastWordResult={lastWordResult}
        checkingAnswer={checkingAnswer}
        gameOver={gameOver}
        roomPlayers={roomPlayers || []}
        playerColors={playerColors}
        categoryRound={categoryRound}
        myAnswers={myAnswers || []}
        playerProgress={playerProgress || {}}
        roundResults={roundResults}
        categoryScores={categoryScores}
        categoryTotals={categoryTotals || {}}
        categoryRerolls={categoryRerolls}
        lastReroll={lastReroll}
        onSubmitAnswer={onSubmitAnswer}
        onLeave={onLeave}
        onRematch={onRematch}
        onPlayAgain={onPlayAgain}
        onRerollCategory={onRerollCategory}
        rematchPending={rematchPending}
        rerollPending={rerollPending}
        roomCode={roomCode}
        dailyResult={dailyResult}
        winsTally={winsTally}
        winsWords={winsWords}
        winsEarnedTotal={winsEarnedTotal}
        winsBonusLines={winsBonusLines}
        lastPayout={lastPayout}
        payoutLedger={payoutLedger}
        winnerPay={winnerPay}
        lastLanding={lastLanding}
        watchOnly={watchOnly}
        watchers={watchers}
      />
    );
  }

  // Until the first turn_update lands there's nothing to render.
  if (!gameState) {
    return (
      <div className="game-wrap">
        {/* This screen has no header to put it in, and the app-wide fixed control is suppressed
            for the whole game view — without this dock the player waiting here has no way to
            reach the sound settings at all. Anchored to the board wrapper, not the viewport. */}
        {audioSlot ? <div className="game-audio-dock">{audioSlot}</div> : null}
        <div className="game-loading">STARTING GAME...</div>
      </div>
    );
  }

  const isCategory = gameType === 'category-blitz';

  const players = gameState.players || [];

  // Mode-specific prompt + history. Word Bomb prompts with a letter combo
  // and tracks used words; Category Blitz prompts with a category and
  // tracks used answers. Everything downstream reads these shared locals.
  const combo = (gameState.combo || '').toUpperCase();
  // WHICH SEAT THE POINTER FACES. A pure read of the same players[] order the ring seats
  // from, so the wedge's angle is computed from the identical (i / n) the seat uses. -1 when
  // nobody is up (between rounds, game over) and the pointer simply is not rendered.
  const turnSeatIndex = players.findIndex((p) => p.id === gameState.currentPlayerId);
  const categoryRaw = gameState.category || '';
  const usedItems = (isCategory ? gameState.usedAnswers : gameState.usedWords) || [];

  const title = isCategory ? 'CATEGORY BLITZ' : 'WORD BOMB';
  const promptLabel = isCategory
    ? 'NAME SOMETHING IN THIS CATEGORY'
    : watchOnly
      ? 'A WORD CONTAINING' // dec14: a WATCHER is told what the seat on the clock needs, never told to type
      : 'TYPE A WORD CONTAINING';
  const promptValue = isCategory
    ? categoryRaw.toUpperCase() || '—'
    : combo || '—';
  const usedLabel = isCategory ? 'USED ANSWERS' : 'USED WORDS';

  // ONE mapping shared with the lobby (src/difficulty.js) so the in-game chip never
  // contradicts the tier the host picked — raw-key uppercasing turned CRAZY into MEDIUM.
  const diffLabel = difficultyLabel(gameState.difficultyKey || gameState.difficulty || '');

  // Total hearts to draw per player = the most lives anyone is known to
  // have started with. Pulled defensively from whichever field the server
  // provides so lost hearts still render gray for eliminated players.
  const maxLives = Math.max(
    gameState.maxLives || 0,
    ...players.map((p) => p.maxLives || p.lives || 0),
    1
  );

  // The per-turn starting seconds, used by the bomb to compute its fuse ratio.
  // (Word Bomb has no timer bar - the bomb's fuse is the timer.)
  const maxTimer = gameState.timerSeconds || 1;

  // Whose turn it is, as a player record - read by the <=2p right-rail readout.
  const turnPlayer = players.find((p) => p.id === gameState.currentPlayerId) || null;

  // No rail fit = the phone stack (or the frame before the first measure). There the
  // strip WRAPS rather than sharing a height with anything, so the only cap it needs is
  // one that keeps it to a line or two of a 320px board.
  const usedVisible = railFitted ? railFitted.visible.used : USED_STACK_VISIBLE;
  const feedVisible = railFitted ? railFitted.visible.feed : undefined;

  const winner = gameOver ? players.find((p) => p.id === gameOver.winnerId) : null;
  const iWon = !!gameOver && gameOver.winnerId === myId;
  // Reduced-motion gate for the game-over stamp/stagger entrance (mirrors the
  // JUICE 03 reduce branch): animations off, content shown immediately.
  const goReduce =
    reduceMotion();
  // Inline stamp-slam style for the outcome title, reusing JUICE 03's existing
  // global @keyframes (celeb-stamp-slam) so no CSS file changes are needed.
  const goTitleStyle = goReduce
    ? undefined
    : goStamped
    ? { animation: 'celeb-stamp-slam 280ms cubic-bezier(.34,1.7,.5,1) both' }
    : { opacity: 0 };
  // (endBlurb is computed above, before the early returns, so the hook order
  // stays stable whether or not gameState has arrived yet.)

  // ---- Spectator mode ----
  // A player who's lost all their lives keeps watching (read-only) until the
  // game ends. They get no input, just quick-react buttons.
  const myPlayer = players.find((p) => p.id === myId);
  const isSpectating =
    !!myPlayer && (myPlayer.eliminated || myPlayer.lives <= 0) && !gameOver;
  // How many players are out but still in the room - the live audience.
  const spectatorCount = players.filter((p) => p.eliminated || p.lives <= 0).length;
  // First-person last-life: true only when WE personally are on our final life.
  // Mirrors the roster chip's `lastLife` flag (lives === 1, not out, multi-life
  // mode) but for myPlayer, and drives the screen-edge vignette below. Reads off
  // the live players/gameState props (fed by turn_update), so it clears the moment
  // we die (eliminated / lives <= 0) or claw back a life (lives !== 1).
  const myLastLife =
    !!myPlayer &&
    !myPlayer.eliminated &&
    myPlayer.lives === 1 &&
    maxLives > 1 &&
    !gameOver;

  // ---- Subliminal intensity cues ----
  // Color temperature: a faint red wash that deepens as players are eliminated,
  // and noticeably warms when only the final two remain. Players FEEL the stakes
  // rise without consciously clocking it.
  const aliveCount = players.filter((p) => !(p.eliminated || p.lives <= 0)).length;
  const warmth = gameOver
    ? 0
    : Math.min(0.12, spectatorCount * 0.02 + (aliveCount > 0 && aliveCount <= 2 ? 0.04 : 0));
  // Heartbeat: when the fuse is in its final third, the whole stage gets a fast,
  // subtle scale pulse (physiological tension on top of the tick speed-up).
  const timeRatio = Math.max(0, Math.min(1, timerSeconds / maxTimer));
  const critical = !showCountdown && !gameOver && timeRatio < 0.3;
  // CONTINUOUS dread (0 calm -> 1 panic), derived purely from the EXISTING
  // timeRatio (no new timer/state). Eased (^1.8) so it stays calm early and ramps
  // hard in the final seconds; published as --danger to drive the screen vignette
  // and the bomb rattle with opacity/transform only. Snaps to 0 the instant a word
  // resets the clock (timeRatio jumps back to ~1) - that's the relief release.
  const danger = showCountdown || gameOver ? 0 : Math.pow(1 - timeRatio, 1.8);

  // ---- THE READABLE COUNTDOWN (fix/wb-readability-and-timer) ----
  // Derived from the SAME timerSeconds / timeRatio the classes above ride, so the
  // number, the bar and the colour of the screen are one fact stated three ways and
  // can never drift apart. No timer of its own: App owns the clock (timer_tick).
  //   timerShown - null while the 3-2-1-GO! splash is up or the game is over (there
  //                is no live turn to count), so the readout shows "--" instead of a
  //                stale second from the previous turn.
  //   timerFill  - the bar's scaleX, clamped, and pinned to empty once time is up.
  //   wbTimerTier- '' | 'warning' | 'critical', on the SAME 0.6 / 0.3 thresholds the
  //                wall tint and `critical` use.
  const timerLive =
    !showCountdown && !gameOver && typeof timerSeconds === 'number' && timerSeconds >= 0;
  const timerShown = timerLive ? Math.max(0, Math.round(timerSeconds)) : null;
  const timerFill = timerLive ? timeRatio : 1;
  const wbTimerTier = !timerLive ? '' : timeRatio < 0.3 ? 'critical' : timeRatio < 0.6 ? 'warning' : '';

  // DISCRETE tension tier for the CSS tension skin (edge vignette / speed lines /
  // HURRY! prompt / final throb). Thresholds mirror the old canvas skin's on
  // t = 1 - timeRatio (speed lines at t≥0.45, HURRY at t≥0.6, GET OUT!/throb/siren
  // at t≥0.9). Driving the visuals by a TIER CLASS instead of a per-frame value
  // keeps every layer composited (transform/opacity only, no var() in keyframes).
  const tensionTier = wbTensionTier;

  // The final-5s CLUTCH (shared bomb timer): the absolute last 5 seconds, felt by
  // everyone regardless of whose turn it is. Drives the mascot's panic pose and
  // the accelerating heartbeat; the colour drain layers on top for the active
  // player only.
  const lowTime =
    !showCountdown &&
    !gameOver &&
    typeof timerSeconds === 'number' &&
    timerSeconds >= 1 &&
    timerSeconds <= 5;

  // The bomb mascot's pose: a brief celebrate/taunt flash wins; otherwise it
  // PANICS through the entire final-5s clutch (or any time the fuse is otherwise
  // dire) and is idle the rest of the time. (The bomb is shared, so this is
  // driven by the shared timer tension, not whose turn it is.)
  const bombPose = showCountdown
    ? 'idle'
    : bombFlash || (critical || lowTime ? 'panic' : 'idle');

  // Color drain: in the last 5s of YOUR turn the stage desaturates HARD toward
  // grayscale (tunnel vision) while the bomb + input stay colored (.drain-exempt
  // counters it). Pushed deeper than a gentle wash - by 1s the room is nearly
  // monochrome - so the clutch reads as the colour being sucked out of the world.
  // Snaps back to full colour the instant the turn ends / resets.
  const DRAIN_BY_SEC = { 5: 0.45, 4: 0.28, 3: 0.14, 2: 0.06, 1: 0.02 };
  const draining = lowTime && isMyTurn;
  const drainSat = draining ? DRAIN_BY_SEC[timerSeconds] ?? 1 : 1;
  // Panic sweat on your own card while time is critical and it's your turn.
  const panicking = isMyTurn && !showCountdown && !gameOver && timeRatio < 0.3;

  function submit() {
    const word = draftStore.get().trim();
    if (!word || !inputEnabled) return;

    // INSTANT LOCAL REJECT (feel/gameplay-smoothness, proposal a): the three Word
    // Bomb checks the client can run deterministically from its OWN state — same
    // trim/lowercase, same fragment, same used-words set the server uses — so there
    // is zero client/server disagreement. Show the reject SAME-FRAME (via the normal
    // lastWordResult path, so it gets the identical buzz/shake/toast) and skip the
    // round-trip: a rejected word never consumes the turn server-side either, so not
    // sending is equivalent. We CLEAR the box on reject so the player can type the
    // next word immediately (no backspacing the dead word). The dictionary check
    // (not_a_word) goes to the server below and already clears the box on send.
    // Category Blitz is server-judged (no local accept-list), so this fast path is
    // Word Bomb only. (CHAIN/FUSE keep their text — that is specced, and they are
    // separate components in src/solo/, not this one.)
    if (!isCategory && onLocalWordResult) {
      const w = word.toLowerCase();
      const comboLc = (gameState.combo || '').toLowerCase();
      let localReason = null;
      if (w.length < 3) localReason = 'too_short';
      else if (comboLc && !w.includes(comboLc)) localReason = 'missing_combo';
      else if (usedItems.some((u) => String(u).toLowerCase() === w)) localReason = 'already_used';
      if (localReason) {
        onLocalWordResult({ accepted: false, reason: localReason });
        setDraft('');
        if (onTypingUpdate) onTypingUpdate('');
        return;
      }
    }

    // Mark that the next result is OURS (we can only submit on our turn), so the
    // combo only counts our own accepts/rejects.
    comboAwaitRef.current = true;
    // Snapshot what we need to react to the (async) result, then throw the word
    // at the bomb so the toss reads before the accept/reject lands.
    submitTimerRef.current = timerSeconds;
    lastSubmitWordRef.current = word;
    setFlyText(word);
    setFlyKey((k) => k + 1);
    // OPTIMISTIC ACCEPT (JOB C Path B): the word passed the three checks the client can run
    // (contains the fragment, >=3 letters, not already used this run), so paint it ACCEPTED
    // SAME-FRAME — the chip flips to accept (no combo yet) and the accept juice fires now, not
    // after the round trip. This is PRESENTATION ONLY: score, turn order, lives and the combo
    // count all stay server-driven and do NOT advance here — they land when word_result /
    // turn_update arrive. optimisticWordRef marks this word so the confirming server accept
    // suppresses a double-juice, and a server REJECT rolls the paint back (see the effects below).
    if (pendingClearRef.current) {
      clearTimeout(pendingClearRef.current);
      pendingClearRef.current = null;
    }
    optimisticWordRef.current = word.toLowerCase();
    // optimistic:true = painted accept but NOT yet server-confirmed. The cold-wake escalation
    // below flips it to WAKING if no word_result lands within 400ms; the server accept clears
    // the flag (see the result effect). No `combo` yet — the ×N lands on server confirm.
    setPending({ word, phase: 'accept', optimistic: true });
    fireAccept(); // the accept juice, immediately (server stays authoritative for everything else)
    onSubmitWord(word);
    setDraft('');
    // Reset other players' view of our typing now that we've fired the word.
    if (onTypingUpdate) onTypingUpdate('');
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  }

  return (
    // The first pointer/key interaction here unlocks the AudioContext (browsers
    // block audio until a user gesture). Capture phase so it fires no matter
    // what inner control is touched.
    <div
      className="game-wrap game-wrap--wb"
      data-tension={tensionTier}
      style={{ '--danger': danger.toFixed(3) }}
      onPointerDownCapture={sound.unlock}
      onKeyDownCapture={sound.unlock}
    >
      {/* WINS: live running tally, hidden once the game is over (the total shows there). No WPM
          pill — Word Bomb is turn-based, so typing speed there is meaningless (§2). */}
      {!gameOver && !hudInline && <WinsHudPill amount={winsTally} words={winsWords} showWpm={false} />}
      {/* THE TENSION SKIN IS GONE (Andy's cut). It was FOUR simultaneous full-viewport layers —
          an edge vignette, three speed lines, a HURRY!/GET OUT! prompt and a red throb — stacked
          on top of the continuous DREAD vignette below, the bomb's own fuse, the rattle, the seat
          pulse and the timer. Five ways to say "hurry" is four too many; the vignette below says
          it continuously and the bomb says it in the object the player is already looking at.
          `data-tension` stays on .game-wrap: it still drives the per-tier CSS on elements that
          remain (the bomb, the seats), and tensionSetTier() still runs. Only this overlay left. */}
      {/* Continuous DREAD vignette: a static red edge-gradient whose OPACITY rides
          --danger (the eased timer) - calm/clear early, panicking red in the final
          seconds, then snapping back to nothing the instant a word resets the clock
          (the relief release). Opacity + a transform-scale "breathe" only; the
          gradient is painted once, never recomputed per frame. Outside .game-stage
          so its position:fixed isn't trapped by the stage's drain filter. */}
      <div className="wb-danger-vignette" aria-hidden="true" />
      {/* First-person LAST-LIFE vignette: a faint red edge-pulse shown only while
          WE are on our final life, so the personal stakes are felt at the screen
          edges (the roster chip already covers seeing OTHERS at last life). Its own
          fixed layer (not the --danger vignette, not the beat shadow-slam), pulsing
          at the SAME 760ms as the roster ring so the two read as one system. */}
      {myLastLife && <div className="wb-lastlife-vignette" aria-hidden="true" />}
      {/* Bomb hand-off ghost: whips from the previous active player's card to the
          new one along an arc (transform-only), with a trailing after-image and a
          landing impact ring. Fixed at viewport coords measured from the cards. */}
      {flight && (
        <div
          key={flight.key}
          className="bomb-flight"
          style={{
            left: `${flight.x}px`,
            top: `${flight.y}px`,
            '--dx': `${flight.dx}px`,
            '--dy': `${flight.dy}px`,
          }}
          aria-hidden="true"
        >
          <span className="bomb-flight-icon" />
        </div>
      )}
      {/* Color-temperature wash: deepens with eliminations (subliminal). */}
      {warmth > 0 && (
        <div className="game-warmth" style={{ opacity: warmth }} aria-hidden="true" />
      )}
      {/* Anime impact frame: one white frame right before the explosion.
          Keys on these one-shot overlays MUST be namespaced: impactKey, koKey and
          explosionKey are INDEPENDENT counters that all step 0->1 on the first
          life-loss, so bare numeric keys make these sibling overlays collide
          (three children keyed `1`). Duplicate sibling keys are undefined React
          behaviour ("duplicate and/or omit") and can leave a full-screen K.O./
          explosion overlay STUCK = a frozen dark screen. Prefixes prevent it. */}
      {impactKey > 0 && <div key={`impact-${impactKey}`} className="impact-flash" aria-hidden="true" />}
      {/* K.O. slam when a player is eliminated (self-removes). !gameOver: the server sends game_over right behind the LAST
          knockout, and the slam (fixed, z 60) outlived the board it belongs to — ~1 s of K.O. over the results card's middle
          column (dec25). The card IS that knockout's payoff, so the board's slam ends where the card begins
          (e2e/wb-ko-under-results.spec.js). */}
      {koKey > 0 && !gameOver && <KOOverlay key={`ko-${koKey}`} />}
      {/* !gameOver: a game_over landing mid-countdown must dismiss the 3-2-1-GO! splash at
          once. Without this the countdown kept ticking OVER the win panel (a frozen "2"/"GO!"
          on the results, worst under reduced-motion where nothing else moves). */}
      {showCountdown && !gameOver && (
        <CountdownOverlay
          banner={hasHumanRival(roomPlayers, myId) ? <MatchWinBanner mode={gameType} /> : null}
          onComplete={() => setShowCountdown(false)}
          onStep={(step) => {
            sound.countdown(step === 'GO!');
            // FIGHT beat: a punchy toolkit spark-pop on the GO frame — i.e. exactly
            // when input becomes live (the countdown already owns the input-gated
            // window; this is overlay/cosmetic and adds no delay to input going live).
            if (step === 'GO!') {
              burst(window.innerWidth / 2, window.innerHeight / 2, {
                count: 26, speed: 400, spread: Math.PI * 2, life: 0.7,
              });
            }
          }}
        />
      )}
      {/* !gameOver, as the K.O. slam: the last bomb's blast is the board's, never over the results card */}
      {explosionKey > 0 && !gameOver && <ExplosionEffect key={`explosion-${explosionKey}`} />}

      {/* Persistent banner while you're out but the game's still running. */}
      {isSpectating && (
        <div className="game-spectator-banner">YOU'RE OUT — SPECTATING</div>
      )}

      {/* Floating spectator reactions, visible to everyone in the room. */}
      {reactions.length > 0 && (
        <div className="reaction-layer" aria-hidden="true">
          {reactions.slice(-5).map((r) => (
            <FloatingReaction key={r.id} emoji={r.emoji} name={r.playerName} />
          ))}
        </div>
      )}

      {/* Board + live-feed as ONE centered panel, so the board no longer anchors
          left with the feed detached in the top-right. The feed is hidden at <=2
          players (its events just duplicate the center-stage action). */}
      <div className="game-panel">
      <div
        ref={setWbStage}
        className={`game-stage game-stage--wb${players.length <= 2 ? ' wb-duo' : ''}${
          shake && !hitlag ? ' game-shake' : ''
        }${
          boomShake && !hitlag ? ' boom-shake' : ''
        }${isSpectating ? ' spectating' : ''}${critical ? ' heartbeat' : ''}${
          hitlag ? ' hitlag' : ''
        }${draining ? ' draining' : ''}${clutchSlow ? ' clutch-slowmo' : ''}`}
        /* EDGE FRAME (escalation ladder): the board edge takes the combo tier's colour — a static
           attribute toggle (FeelLadder.css), never animated, kept under reduced motion. */
        data-heat={heatTier(streak.count)}
        /* the PAUSE TO LEARN list has landed (loads after the 3-2-1): a hook for tests, no style reads it */
        data-learn={missWords ? 'ready' : undefined}
        /* NIGHT oct8 #6 (Andy: "they don't even look remotely similar to before"): season 2 plays on the ORIGINAL
           board again — the v2 skin (data-hud="v2", the fuse ring, upright seat cards) is off in every season. */
        /* --wb-railh (the fitted rail-card height) is NOT written here: it changes on every accepted word as the
           used list grows, and an inline custom property on the stage is inherited by all ~165 stage elements, so
           each accept restyled the whole board. It goes on the three cards that read it (railHStyle, dec12 perf). */
        style={{ '--drain-sat': drainSat }}
      >
        {/* YOUR TURN frame flash (one pooled node, opacity 0 at rest — see the turnFlashRef effect) */}
        <div className="wb-turn-flash" ref={turnFlashRef} aria-hidden="true" />
        {/* POSTERISED VALUE BAND — the solo vocabulary carried over: an off-axis band across
            the board, a violet facet above it, an accent rule and the pink brand rule. Four
            inert divs, no animation, no pointer events, behind everything. */}
        <div className="wb-structure" aria-hidden="true">
          <div className="wb-band" />
          <div className="wb-facet" />
          <div className="wb-heat" />
          <div className="wb-bandrule" />
          <div className="wb-bandedge" />
        </div>
        {/* Buzzer-beater colour-pop: a success-cyan wash under the CLUTCH! slam. */}
        {clutchSlow && <div className="clutch-flash" aria-hidden="true" />}
        {/* CLUTCH! replaces the normal hype word when the accept beat the buzzer.
            Held back until the hitlag freeze releases so the reaction lands after
            the impact, not during it.
            The popup is keyed by hypeKey (bumped once per accept) so it replays
            per accepted word. It MUST live in this always-present wrapper: as a
            bare keyed child directly among .game-stage's many conditional unkeyed
            siblings, React re-mounted it on nearly every re-render (the stage
            re-renders ~12x/s), re-rolling a fresh random hype word each time -
            that was the "AWESOME! spam while typing". The stable wrapper
            (display:contents, zero layout effect) gives it a fixed reconciliation
            slot so it mounts exactly once per accept. */}
        {/* The CLUTCH slam still owns the centre of the board — it is a rare, whole-round event
            (you beat the buzzer), not a per-word one. The per-word HYPE moved to the field; see
            the input row below. This wrapper stays for the same reconciliation reason it was
            added: a bare keyed child among the stage's conditional siblings re-mounted on nearly
            every render and re-rolled its random word ("AWESOME! spam while typing"). */}
        <div style={{ display: 'contents' }}>
          {clutchMoment && !hitlag && <ClutchPopup key={clutchMoment.key} onDone={endClutchMoment} />}
        </div>
        {/* ===== THE HEADER IS ITS OWN GRID ROW, above the prompt. =====
            It used to be `position:absolute; inset:0` over the prompt bar at >=900px
            ("the header RIDES the bar"), which measured on the preview as the title,
            LEAVE and the sound button all rendering INSIDE the 1166x135 prompt box -
            three controls sharing a band with the hero fragment. A header is chrome;
            it gets a row. Cost is real (every pixel between the prompt and the ring
            is reserved twice to keep the ring centred), which is why the row is as
            short as it can be: one line, no meta badges at <=2 players. ===== */}
        <div className="game-header" ref={wbHeadRef}>
          <div className="game-title">
            <SprayReveal>{title}</SprayReveal>
          </div>
          {/* NIGHT oct8 #6: no 26-letter tracker in Word Bomb (it is FUSE's — Andy: "no question"). */}
          <div className="game-header-right">
            {/* Always rendered. At <=2 players ON A RAILS BOARD the CSS hides it,
                because the MATCH readout in the right rail carries ROUND and MODE
                there (and is the weight that stops that rail being empty). The
                phone board has no rails, so it keeps the badges here. */}
            <div className="game-meta">
              {typeof gameState.round !== 'undefined' && (
                <span className="game-meta-round">ROUND {gameState.round}</span>
              )}
              {diffLabel && (
                <span className="game-meta-diff">{diffLabel}</span>
              )}
            </div>
            <div className="game-header-actions">
              {/* The app's ONE sound control, inline in this cluster (App hands it down as
                  `audioSlot`). It replaces a second speaker button that lived here and muted only
                  the SFX engine -- that toggle is now a row inside this panel, so one control owns
                  music, keystrokes, events, game SFX and volume. It is inline rather than fixed
                  because the fixed corner version sat on top of SKIP at phone widths. */}
              {/* STEP 54: the room code stays on screen during the game, so a friend can join
                  mid-round (they watch, then get dealt in at the next turn). */}
              {/* SPECTATE: a watcher's badge joins this cluster (never a fixed orphan, never over the prompt) */}
              {watchOnly && (
                <span className="game-watch-pill" role="status" data-testid="watch-chip">SPECTATING</span>
              )}
              <WatchersChip n={watchers} />
              {!gameOver && hudInline && !watchOnly && <WinsHudPill amount={winsTally} words={winsWords} showWpm={false} inline />}
              {roomCode && (
                <span className="game-room-code" title="Friends can join with this code — they're dealt in next turn">
                  ROOM <b>{roomCode}</b>
                </span>
              )}
              {/* the results card covers this header and carries the sound control in its own corner cluster (ResultsCard
                  cornerSlot) - one control on screen, never a second one hidden under the card */}
              {gameOver ? null : audioSlot}
              <button className="game-leave-btn" onClick={onLeave}>
                LEAVE
              </button>
            </div>
          </div>
        </div>

        {/* ===== TOP STACK: the fragment prompt. Its own grid area, with an EQUAL
            1fr track above and below the ring row, which is what centres the ring
            in the board below the header. ===== */}
        <div className="wb-top" ref={wbTopRef}>
          {/* STEP 54, PHONES: the header has no room for the code chip, so it rides under the
              prompt here instead (hidden at desktop widths, where the header carries it). */}
          {roomCode && <div className="game-room-code-line">ROOM <b>{roomCode}</b></div>}
        {/* THE FRAGMENT sits directly ABOVE the ring, horizontally centred on the
            bomb at the ring's centre. It is NOT overlaid on the bomb: the ring's free
            centre is only as wide as the circle leaves after the seats, and a 96px
            Bungee fragment does not fit there without colliding with the seats or
            shrinking the bomb below its share of the cell. Above-and-centred keeps the
            fragment at the full hero step AND keeps every block collision-free.

            Outer box = STABLE structural frame (border/bg/shadow/tilt). It no longer
            carries the changing key, so the prompt box never unmounts/remounts
            mid-game - the readable letters underneath stay put. Only the inner punch
            layer re-keys to replay the pop (mirrors ComboMeter's stable badge +
            keyed .combo-pop at ComboMeter.jsx:50). */}
        <div className="game-combo-box" ref={comboBoxRef}>
          {/* Punch layer: re-keyed per accepted word so the 520ms scale-pop replays.
              Scoped to this inner node, so the surrounding box stays mounted. */}
          <div
            key={comboPunch}
            className={`game-combo-punch${comboPunch > 0 ? ' punch' : ''}`}
          >
            <div className="game-combo-label">{promptLabel}</div>
            <div className={`game-combo${isCategory ? ' category' : ''}`} translate="no">
              {isCategory || !combo ? promptValue : (
                <ComboLive
                  combo={combo}
                  store={draftStore}
                  mine={isMyTurn}
                  other={typingText[gameState.currentPlayerId] || ''}
                />
              )}
            </div>
          </div>
          {/* The streak rides the prompt, where the eye already is, and grows with the tier (nov6). Nothing at a quiet 0-1. */}
          {!isCategory ? <ComboMeter count={streak.count} brk={streak.brk} className="combo-meter--wb" /> : null}
        </div>
        {/* ===== THE COUNTDOWN (fix/wb-readability-and-timer) =====
            Measured on a live round: the remaining time drove CSS CLASSES ONLY - the
            wall's warning/critical tint, the stage's draining/heartbeat, the danger
            vignette, the bomb's rattle - and the only NUMBER on the board was the one
            on the bomb's belly, which BombVisual shows at timerSeconds <= 5. For the
            first ~17 of a 22s turn there was nothing to read: the player could feel the
            panic and could not tell how long was left.

            It rides EXACTLY the state those classes ride (timerSeconds / maxTimer -> the
            same timeRatio `critical`, `danger` and `draining` are derived from), so the
            number can never disagree with the colour of the screen around it.

            BESIDE the prompt, not under it. .wb-top is a shrink-to-fit flex row and the
            ring's diameter reserves max(topH, botH) on BOTH sides of its row
            (wbRingSize.js) - a readout stacked UNDER the prompt would cost the ring
            twice its height. Sat alongside, it is shorter than the plaque it joins and
            costs the ring nothing. */}
        <div
          className={`wb-timer${wbTimerTier ? ` is-${wbTimerTier}` : ''}`}
          role="timer"
          aria-label={
            timerShown == null ? 'Turn timer' : `${timerShown} seconds left this turn`
          }
        >
          <div className="wb-timer-label">TIME</div>
          <div className="wb-timer-value" translate="no">
            {timerShown == null ? '--' : timerShown}
          </div>
          {/* The depleting bar. scaleX off the SAME ratio - a transform, never a width
              (CLAUDE.md animation budget: width is layout, scaleX is the compositor).
              transform-origin is left so it drains toward the empty end. */}
          <div className="wb-timer-bar" aria-hidden="true">
            <div
              className="wb-timer-fill"
              style={{ transform: `scaleX(${timerFill.toFixed(4)})` }}
            />
          </div>
        </div>
        </div>
        {/* ===== /TOP STACK ===== */}

        {/* ==================== THE RING (feat/wb-ring) ====================
            Players sit on a CIRCLE around the bomb (the jklm/BombParty layout)
            instead of in a horizontal row of cards. A row cannot space 2 players
            and 16 players both well - at 2 it stretched each card to half the
            stage (the empty-bar failure), at 8 it wrapped to three rows and
            overflowed. A ring divides 360deg by the player count, so every count
            from 2 to 16 is evenly spaced and the bomb stays dead centre.
            Seat geometry is pure CSS from --i (seat index) and --n (seat count);
            see .wb-seat in GameScreen.css. */}
        {/* SEAT 0'S ANGLE. Seats are placed at start + (i/n)*360deg with 0deg = straight
            up. At TWO players that puts them at 12 and 6 o'clock — stacked vertically, which
            is the one arrangement a ring must not produce: it is the tall-and-empty shape the
            row layout already failed at, and it forces the ring box to reserve its full height
            for two seats. A quarter turn puts the pair at 3 and 9 o'clock — horizontally
            opposed, facing each other across the bomb — and lets the box shrink (.wb-ring--pair).
            Every other count keeps 0deg, so seat 0 stays at the top as before. */}
        <div
          className={[
            'wb-ring',
            players.length >= 5 ? 'wb-ring-crowd' : '',
            players.length >= 5 || bareBoard ? 'wb-ring-6up' : '', // the ring becomes the bomb over a grid of SEAT PLATES (GameScreen.css); 5 seats too since dec16 - a 5-seat ring drew names at 7-12px
            players.length === 2 && !bareBoard ? 'wb-ring--pair' : '',
            players.length <= 4 && !bareBoard ? 'wb-ring-few' : '', // dec14: 2-4 seats print every name at 13px (wbFewSeatClass)
          ].filter(Boolean).join(' ')}
          style={{ '--n': players.length, '--wb-cols': Math.min(4, Math.max(2, players.length)), '--wb-start': `${wbStartDeg(players.length)}deg` }}
        >
          {/* TURN POINTER — the third signal of turn ownership, and the only one that says
              WHICH seat rather than merely "someone". A hard-edged wedge pinned at the bomb's
              centre, rotated to the active seat's own angle by the SAME expression the seat
              uses, so the two can never disagree. Rotation only (one transform, no layout),
              decorative, and it simply does not render when nobody is up. */}
          {turnSeatIndex >= 0 && (
            <div
              className="wb-pointer"
              style={{ '--i': turnSeatIndex, '--n': players.length }}
              aria-hidden="true"
            >
              <span className="wb-pointer-arrow" />
            </div>
          )}
          <div className="wb-ring-seats">
          {players.map((player, seatIndex) => {
            const eliminated = player.eliminated || player.lives <= 0;
            const isCurrent = player.id === gameState.currentPlayerId;
            const isMe = player.id === myId;
            const isEliminating = !!eliminatingPlayers[player.id];
            const justShattered = !!shatteredHearts[player.id];
            // On their FINAL life (and not already out): drives a red pulse border +
            // a LAST LIFE badge so the whole table feels the elimination tension.
            // Guarded by maxLives > 1 so a 1-life mode doesn't flag everyone.
            const lastLife = !eliminated && player.lives === 1 && maxLives > 1;
            // The player's session colour, applied as card accent + name + the
            // typing line + the elimination flash (all via the --pc vars below).
            const pc = resolvePlayerColor(playerColors, player.id);
            const cardClass = [
              'game-player-card',
              isCurrent && !eliminated ? 'current' : '',
              eliminated ? 'eliminated' : '',
              isEliminating ? 'eliminating' : '',
              lastLife ? 'last-life' : '',
              'has-char',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <div
                key={player.id}
                className={`wb-seat game-player-slot${
                  // WHICH SIDE THE NAME HANGS ON. The label used to be unconditionally BELOW its
                  // avatar, and for every seat in the TOP half "below" means "between the avatar
                  // and the bomb" — the one band the turn pointer also has to cross. At 8 players
                  // that drew the arrow straight through the name of the player it was naming.
                  // Radially OUTWARD instead: cos(angle) >= 0 means the seat is in the top half,
                  // so its name goes above it. Pure arithmetic on the same angle the seat and the
                  // pointer use — no measurement, no layout read.
                  Math.cos(
                    (wbStartDeg(players.length) + (seatIndex / players.length) * 360) * (Math.PI / 180)
                  ) >= 0
                    ? ' wb-seat--name-out-up'
                    : ''
                }${players.length <= 4 && !bareBoard ? wbFewSeatClass(seatIndex, players.length) + wbHangClass(players, seatIndex, gameState.currentPlayerId) : ''}`}
                style={{ '--i': seatIndex, '--n': players.length, '--wb-dx': wbSeatDx(seatIndex, players.length), '--pair-ch': wbPairChars(players, seatIndex) }}
              >
                {isCurrent && isMe && !gameOver && (
                  <div className="game-your-turn">YOUR TURN</div>
                )}
                <div
                  ref={(el) => {
                    const m = cardRefs.current;
                    if (el) m.set(player.id, el);
                    else m.delete(player.id);
                  }}
                  className={cardClass}
                  style={{ '--pc': pc.color, '--pc-dark': pc.dark }}
                >
                  {isEliminating && <div className="game-player-flash" />}
                  {/* Final-life warning: a red badge pinned to the card (the red
                      pulse border lives in CSS via .last-life). Hidden once out. */}
                  {lastLife && (
                    <div className="game-player-lastlife" aria-label="On their last life">
                      LAST LIFE
                    </div>
                  )}
                  {/* Panic sweat flinging off your own card when time is dire. */}
                  {isCurrent && isMe && !eliminated && panicking && <SweatDrops />}
                  {/* THE PLAYER ICON (Andy oct14 art run): the bomb buddy in this player's colour IS the avatar */}
                  {/* oct16 art run: the painted hero; no hero known = BOMB, the default (the seat's ring / name keep its colour) */}
                  {/* oct18: YOUR seat is your equipped hero, its prop streams + rarity aura playing live on your turn */}
                  {(() => {
                    // oct21: every seat is its player's real hero (+ its rarity ring); yours is read locally
                    const sh = isMe ? myHero : seatHeroes.get(player.id);
                    const tier = isMe ? myTier : sh ? rarityOf(heroById(sh)).tier : null;
                    return (
                      <>
                        {tier ? <img className="wb-seat-char wb-seat-ring" src={`/cast/rings/seat-ring-${tier}.webp`} srcSet={`/cast/rings/seat-ring-${tier}-160.webp 160w, /cast/rings/seat-ring-${tier}.webp 384w`} sizes={players.length === 2 ? DUO_HERO_SIZES : SEAT_HERO_SIZES} alt="" aria-hidden="true" draggable="false" /> : null}
                        {/* dec13 image weight: a seat hero draws ~47-94px (more on a tall 2-seat ring): `sizes` lets a 1x
                            screen take the 160px /cast/sm copy; a 2x screen / a 1000px+ tall one keeps the 512 */}
                        {sh
                          ? <CastArt className="wb-seat-char" id={sh} live={isCurrent && !eliminated} sizes={players.length === 2 ? DUO_HERO_SIZES : SEAT_HERO_SIZES} />
                          : <img className="wb-seat-char" src={castSrc('bomb', 'hero')} srcSet={`/cast/sm/bomb-hero.webp 160w, ${castSrc('bomb', 'hero')} 512w`} sizes={players.length === 2 ? DUO_HERO_SIZES : SEAT_HERO_SIZES} alt="" aria-hidden="true" draggable="false" />}
                        {/* dec13 WORN IN-GAME: a 6+ seat board is PLATES (no room for the standing hero) - on a PC plate the
                            hero still shows as a FACE (the leaderboard rows' head crop); hidden on the phone (CSS), lazy so a
                            hidden one never loads */}
                        <span className="wb-plate-face" aria-hidden="true" data-hero={sh || 'bomb'}>
                          <img src={headSrc(sh || 'bomb')} onError={headFallback} style={headImgStyle(sh || 'bomb')} alt="" draggable="false" decoding="async" loading="lazy" />
                        </span>
                      </>
                    );
                  })()}
                  <div className="game-player-name">
                    <PlayerDot color={pc.color} dark={pc.dark} tier={pc.tier} />
                    <FitText
                      // 4 seats: a side seat's name is narrowed while the 12 / 6 o'clock seat is on the clock (GameScreen.css,
                      // small rings only). FitText never grows a shrunk content-sized box back, so it re-measures from scratch
                      key={players.length === 4 && [0, 2].includes(players.findIndex((p) => p.id === gameState.currentPlayerId)) ? 'axis-turn' : 'name'}
                      className="game-player-name-text"
                      translate="no"
                    >
                      {player.name}
                    </FitText>
                    {isMe && <span className="game-player-you">YOU</span>}
                    {/* Hearts live INSIDE the card, on the name row (right side). */}
                    <div className="game-player-hearts">
                      {Array.from({ length: maxLives }).map((_, i) => (
                        <Heart
                          key={i}
                          filled={i < player.lives}
                          shatter={justShattered && i === player.lives}
                        />
                      ))}
                    </div>
                  </div>
                  {/* Live typing (BombParty style): only under the active
                      player's card. For us it mirrors our own draft (the server
                      doesn't echo our keystrokes back); for others it's the
                      relayed typing_update text. Empty -> a dimmed "..." so the
                      card keeps a stable height instead of jumping.
                      feat/wb-bot-turn: an OPPONENT's card also carries a status
                      line (THINKING… / TYPING… / THEIR TURN) and, once the bot's
                      word lands, keeps its line for the letter-by-letter reveal
                      even though the turn has already moved on. */}
                  {(() => {
                    const live = isCurrent && !eliminated && !gameOver;
                    const revealing =
                      !!botReveal && botReveal.playerId === player.id && !eliminated && !gameOver;
                    if (!live && !revealing) return null;
                    // oct15: the live letters moved INTO the prompt (ComboLive) — only the bot's word reveal
                    // and the opponent status line stay under the seat.
                    if (isMe) return null;
                    // a LOBBY bot reads like a person here ('turn', then its word reveals as typed) - only the solo bot 'thinks'
                    const isBot = !!(roomPlayers || []).find((p) => p.id === player.id && p.isBot && !p.lobbyBot);
                    const typed = typingText[player.id] || '';
                    const status = revealing ? 'typing' : isBot ? 'thinking' : typed ? 'typing' : 'turn';
                    return (
                      <>
                        <OpponentStatus kind={status} />
                        {revealing && (
                          <div className="player-typing">
                            <LiveTypeText text={botReveal.word.slice(0, botReveal.shown)} caret={false} />
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            );
          })}
          </div>

          {/* NO TURN POINTER. A beam from the bomb to the live seat cannot exist on
              this ring: the seats sit flush with the ring box, the bomb owns 0.42d,
              and the band between them is ~6% of the diameter - which the floated
              name and the live-typing line already occupy. The arm therefore ran
              UNDER the 12-o'clock seat's name and painted as a stray vertical mark
              struck through it (reported on the preview as "a stray glyph through
              ANDY"). The active seat is already the ONLY full-accent object on the
              board at 1.3x, with YOUR TURN flagged above it - that is the read. */}

          {/* THE CORE: the bomb, dead centre of the ring. The fragment sits above the
              ring (see the note there); this cell is the bomb's alone so it can own a
              majority of the circle's free middle. */}
          <div className="wb-core">
        {/* THE FRAGMENT, ON THE BOMB'S BELLY. It used to be a plaque ABOVE the ring, and the
            note there was right that a 76px hero step cannot fit the circle's free middle — so
            this is not that glyph moved, it is a chip SIZED TO THE BELLY (--wb-frag, a share of
            the bomb's own width) sitting on the thing it is about. The four layers are Bungee's
            real chromatic family stacked in register — Shade, fill, Inline, Outline — not a
            text-shadow, so the depth comes from the font exactly as the menu wordmark law and
            the solo hero do. aria-hidden: the prompt bar above still carries the readable text
            for a screen reader, so this is decoration of a value already announced. */}
        {!isCategory && promptValue ? (
          <div className="wb-belly" aria-hidden="true">
            <span className="wb-belly-l wb-belly-shade">{promptValue}</span>
            <span className="wb-belly-l wb-belly-fill">{promptValue}</span>
            <span className="wb-belly-l wb-belly-inline">{promptValue}</span>
            <span className="wb-belly-l wb-belly-outline">{promptValue}</span>
          </div>
        ) : null}
        <div className="bomb-area drain-exempt">
          {/* Continuous danger rattle: the bomb physically vibrates harder as
              --danger climbs (amplitude scales from 0 at calm), on its OWN wrapper
              so it composes with the pass-throw / reactor / tension animations
              instead of fighting them. Transform-only; zero movement at rest. */}
          <div className="bomb-rattle">
          <div
            className={`bomb-passer${passDir ? ` pass-${passDir}` : ''}`}
            onAnimationEnd={(e) => {
              // Only clear on the pass animation itself, not bubbled child
              // (tension/flame) animations.
              if (e.target === e.currentTarget) setPassDir(null);
            }}
          >
            {/* The reactor adds the one-shot recoil (accepted) / reject shake +
                red flash when a word hits the bomb, on top of the pass throw. */}
            <div
              ref={bombReactorRef}
              className={`bomb-reactor${bombReaction ? ` ${bombReaction}` : ''}`}
              onAnimationEnd={(e) => {
                if (e.target === e.currentTarget) setBombReaction(null);
              }}
            >
              <BombVisual
                timerSeconds={timerSeconds}
                maxTimer={maxTimer}
                showCountdown={showCountdown}
                pose={bombPose}
              />
              {bombReaction === 'reject' && <div className="bomb-reject-flash" />}
              {bombReaction === 'recoil' && (
                <div className="bomb-spark-burst">
                  {[0, 1, 2, 3].map((i) => (
                    <span key={i} className={`burst-spark s${i}`} />
                  ))}
                </div>
              )}
            </div>
          </div>
          </div>

          {/* Word thrown at the bomb on submit, and the rejected word shattering
              back. Both are absolutely positioned over the bomb area. */}
          {/* Namespaced keys: flyKey/shatterKey are independent counters and these
              are siblings, so bare numeric keys would collide (both reach 1). */}
          {flyKey > 0 && <FlyingWord key={`fly-${flyKey}`} text={flyText} />}
          {shatterKey > 0 && <ShatterWord key={`shatter-${shatterKey}`} text={shatterText} />}
        </div>

          </div>
        </div>

        {/* LEFT RAIL. The kill feed used to be a SIBLING of the stage (a second
            card floated beside or under it), which is what left the stage's own
            side space dead and pushed the page past the viewport whenever the
            panel stacked. It is a rail of the board now: the stage owns its whole
            composition and nothing outside it can grow the page. */}
        {players.length > 2 && (
          <div className="wb-rail wb-rail--left">
            <KillFeed events={feedEvents} playerColors={playerColors} maxRows={feedVisible} style={railHStyle} />
          </div>
        )}

        {/* RIGHT RAIL AT <=2 PLAYERS. A head-to-head has no kill feed (its events
            just narrate the two seats you are already looking at), which left the
            LEFT rail empty and the board lopsided - the same dead-space failure in
            a new shape. The answer is BALANCE, not filler: the used-word list moves
            to the LEFT rail (CSS, .wb-duo below) and this readout - ROUND, whose
            turn it is, the live streak, the mode - takes the RIGHT. Both rails then
            carry a card of the same size. At 3+ the feed takes the left as before
            and this panel is not rendered. */}
        {players.length <= 2 && (
          <div className="wb-rail wb-rail--right">
            <div className="wb-status" style={railHStyle}>
              <div className="wb-status-title">MATCH</div>
              <div className="wb-status-rows">
                <div className="wb-status-row">
                  <span className="wb-status-k">ROUND</span>
                  <span className="wb-status-v">
                    {typeof gameState.round === 'undefined' ? '1' : gameState.round}
                  </span>
                </div>
                <div className="wb-status-row wb-status-row--turn">
                  <span className="wb-status-k">TURN</span>
                  {/* dec12: a 15-letter bot name ("MAINFRAME-MABEL") ellipsised to "MAINFRAME-MA…" here. dec14: scaled into the
                      70-110px beside its key, a 20-letter name drew at 8-9px on a laptop rail: it takes the row's whole width now */}
                  <FitText className="wb-status-v wb-status-turn fit-end" min={0.6} translate="no">{turnPlayer ? turnPlayer.name : '--'}</FitText>
                </div>
                <div className="wb-status-row">
                  {/* C2: a COUNT, named like the ComboMeter beside it ("5 HITS") — "STREAK ×5" dressed it as a
                      multiplier (H6/H12) and gave the one number a third name. */}
                  <span className="wb-status-k">HITS</span>
                  <span className={`wb-status-v${streak.count >= 2 ? ' is-hot' : ''}`}>
                    {streak.count}
                  </span>
                </div>
                <div className="wb-status-row">
                  <span className="wb-status-k">MODE</span>
                  <span className="wb-status-v">{diffLabel || 'CHILL'}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===== BOTTOM STACK. `display:contents` on the rails layout, so USED
            lands in the right rail and the bar lands in the full-width bottom row;
            a real flex column on phones, where both stack under the ring. ===== */}
        <div className="wb-bottom" ref={wbBottomRef}>
        <div className="game-used" style={railHStyle}>
          <div className="game-used-label">
            {usedLabel} ({usedItems.length})
          </div>
          <div className="game-used-list" translate="no">
            {usedItems.length === 0 ? (
              <span className="game-used-empty">NONE YET — BE THE FIRST</span>
            ) : (
              // NEWEST-FIRST, AND ONLY AS MANY AS FIT. `usedVisible` comes from the
              // rail fit above: whole chips only, so the column can never end in one
              // sliced through the middle. The label above still shows the TRUE total,
              // which is what makes a trimmed column honest rather than lossy.
              usedItems.slice(-usedVisible).map((item) => {
                // feat/wb-bot-turn: the bot's word being revealed on its card stays hidden
                // (opacity only) until the last letter lands, then slides in as normal.
                const pending =
                  !!botReveal &&
                  botReveal.shown < botReveal.word.length &&
                  String(item).toUpperCase() === botReveal.word;
                return (
                  <span
                    key={item}
                    className={pending ? 'game-used-chip is-pending' : 'game-used-chip'}
                    style={{ '--ch': String(item).length }}
                    data-long={String(item).length >= 10 ? '' : undefined}
                  >
                    {item.toUpperCase()}
                  </span>
                );
              })
            )}
          </div>
        </div>

        <div className="wb-bottombar" ref={wbBarRef}>
        {/* A LATE JOINER's line sits just above the field it will type into (dec12 waiting-states pass): it was centred in the
            top band, on the TYPE A WORD CONTAINING label and the combo. */}
        {isLateJoiner && (
          <div className="game-spectating" role="status">
            WATCHING — YOU&apos;RE DEALT IN NEXT TURN
          </div>
        )}
        {/* PAUSE TO LEARN (P9c): an edge card in the bottom cluster (absolute, pointer-events:none), never centre. */}
        {learn ? <div className="wb-learn-anchor"><LearnCard key={learn.key} word={learn.word} combo={learn.combo} ms={learn.ms} onDone={() => setLearn(null)} /></div> : null}
        {watchOnly ? (
          /* SPECTATE: a watcher has no seat - one static line where the input would be */
          <div className="game-watch-bar" data-testid="watch-bar">YOU&apos;RE WATCHING · A SEAT OPENS IF THEY PLAY AGAIN</div>
        ) : isSpectating ? (
          /* Spectators get quick-react buttons where the input used to be. */
          <div className="spectator-reactions">
            {['💀', '🔥', '😂', '👏'].map((emoji) => (
              <button
                key={emoji}
                className="spectator-react-btn"
                onClick={() => onSpectatorReaction && onSpectatorReaction(emoji)}
                aria-label={`React with ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        ) : (
          /* THE TYPING ROW + its reject line (dec12): the wrapper is the reject line's anchor on a PC (just above the field),
             so the bar itself stays unpositioned and the receipt rail keeps docking to the STAGE. display:contents on a phone. */
          <div className="wb-typing">
          <div className="game-input-row drain-exempt" ref={inputRowRef}>
            {/* THE RECEIPT for the word just accepted: base × every live multiplier = what you
                were paid. It JOINS this cluster (CLAUDE.md: no orphan fixed UI) and is absolutely
                positioned + pointer-events:none, exactly like the ComboMeter above it, so it never
                takes layout height or blocks the field. Keyed by the word index so a new word
                replays the one-shot. */}
            {/* THE WORD ITSELF REACTS. Rarity used to be a silent multiplier folded into a total;
                it lands here now, on the field the player just typed into, coloured and stamped by
                band — and a SECRET rides the same surface instead of a centre-screen modal. Keyed
                per word so each one is a fresh one-shot; COMMON words render nothing (the normal
                accept pop is already their event). */}
            {/* ONE REACTION SLOT, above the field. The hype word and the word landing are the same
                event told in two registers, so they share one anchored column rather than each
                picking their own coordinates — which is how the hype ended up a 904x371 banner
                across the title. Fixed geometry, one box to gate, pointer-events:none. */}
            <div className="wb-react" ref={reactRef} aria-hidden="true">
              {/* ONE reaction per word. The hype word and the landing say the same thing — "that
                  was good" — and the landing says it better, with the band and the payout on the
                  word itself. So the hype is the COMMON-word reaction and the landing takes over
                  from UNCOMMON up. Side by side they needed more room above the field than a
                  1280x720 board has, and the hype ended up painted through the used-word strip.
                  THE LIGHT SLOT (juice/effectSlot.js): CLUTCH > LUCKY > RARE > TIER-UP > HYPE —
                  the winner plays, every loser is said as a small tag under the word. */}
              {ulReveal && <Suspense fallback={null}><UnlistedStamp rv={ulReveal} reduced={goReduce} /></Suspense>}
              {hypeKey > 0 && !hitlag && !gameOver && wbSlot.showHype && !ulReveal
                && <HypePopup key={hypeKey} tier={heatTier(streak.count + 1)} />}
              {wbLanding && wbSlot.main === 'lucky' && (
                <LuckyBurst key={`lucky-${wbLanding.key}`} mult={wbSlot.luckyMult} />
              )}
              {wbLanding && wbSlot.showLanding && !ulReveal && (
                <WordLanding
                  key={wbLanding.key}
                  word={wbLanding.word}
                  band={wbLanding.band}
                  wins={wbLanding.wins}
                  secret={wbLanding.secret}
                  reduced={goReduce}
                />
              )}
              {wbLanding && wbSlot.labels.length > 0 && (
                <SlotTags key={`tags-${wbLanding.key}`} labels={wbSlot.labels} />
              )}
              {/* The tier slam: ONE pooled node, replayed on each 2/4/7/10 crossing. */}
              <TierSlam count={streak.count} outranked={wbSlot.main !== 'hype'} />
              {/* GEMS: the drop pop — ONE pooled node, replayed when an accepted word drops gems. */}
              <GemPop reduced={goReduce} />
            </div>
            {/* Near-miss callout for a late accept (also pointer-events:none). */}
            {clutchCall && (
              <ClutchCallout
                key={clutchCall.key}
                seconds={clutchCall.seconds}
                tier={clutchCall.tier}
              />
            )}
            {/* Instant-ACK chip: the submitted word locks in here same-frame and the
                server verdict resolves ON it (flight → accept / reject). */}
            {pending && (
              <div className={`wb-pending wb-pending-${pending.phase}`} aria-live="polite">
                <span className="wb-pending-word">{pending.word.toUpperCase()}</span>
                {(pending.phase === 'flight' || pending.phase === 'waiting') && (
                  <span className="wb-pending-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
                {pending.phase === 'waiting' && (
                  <span className="wb-pending-tag wb-pending-waking">WAKING SERVER…</span>
                )}
                {pending.phase === 'accept' && (
                  <span className="wb-pending-tag">
                    ✓{pending.combo > 1 ? ` ×${formatMult(comboMultiplier(pending.combo))}` : ''}
                  </span>
                )}
                {pending.phase === 'reject' && (
                  <span className="wb-pending-tag">
                    {rejectionMessage(pending.reason, { combo, isCategory })}
                  </span>
                )}
              </div>
            )}
            <DraftInput
              store={draftStore}
              inputRef={inputRef}
              className={`game-input${inputShake ? ' input-shake' : ''}`}
              type="text"
              onDraftChange={(value) => {
                noteTypedLetters(draftStore.get(), value, 'word-bomb'); // v11: LETTERS fill the bar (batched)
                // Soft key tick on actual character entry (a char was added, not
                // a deletion/select). onChange already ignores modifiers/arrows.
                if (value.length > draftStore.get().length) {
                  sound.keystroke();
                  // Optional floating-letter flourish (Word Bomb only, default
                  // OFF via JUICE.FLOATERS — noisy at speed). Purely cosmetic.
                  const r = JUICE.FLOATERS && gameType === 'word-bomb' ? inputCenter() : null; // cached: no layout read per key
                  if (r) {
                    floater(
                      r.x,
                      r.y,
                      value[value.length - 1],
                      {
                        vy: JUICE.KEY.floaterRise,
                        life: JUICE.KEY.floaterLife,
                        size: JUICE.KEY.floaterSize,
                        color: JUICE.KEY.floaterColor,
                      }
                    );
                  }
                }
                setDraft(value);
                // Editing the input invalidates the previous submission's verdict:
                // drop the accept/reject banner so a stale "TOO SHORT" (or any
                // rejection) can't linger over a now-valid word. We hide it LOCALLY
                // (a ref the banner render checks) instead of clearing App's
                // lastWordResult — the old onClearResult() re-rendered the whole App
                // (incl. the unmemoized WallScene, ~250 SVG nodes) on the FIRST key
                // of every word. A new word_result is a fresh object, so it won't
                // match this ref and the banner shows again; turn_update still clears
                // the App state as before.
                if (lastWordResult) dismissedResultRef.current = lastWordResult;
                // Broadcast every keystroke so others see us type in real time.
                // No debounce - the frantic typing/deleting is the fun part.
                if (onTypingUpdate) onTypingUpdate(value);
              }}
              onKeyDown={handleKeyDown}
              disabled={!inputEnabled}
              aria-label={combo ? `Type a word containing ${combo}` : 'Type a word'}
              placeholder={
                inputEnabled
                  ? isCategory
                    ? `NAME SOMETHING IN "${categoryRaw}"…`
                    /* Not `TYPE A WORD WITH "${combo}"…`: the fragment is already the hero
                       text directly above the bomb, so repeating it here duplicated the one
                       thing the screen shouts AND overflowed the field at the input's 28px
                       (354px of placeholder in a 326px box at 1280x720). The aria-label above
                       still names the fragment, so nothing is lost for a screen reader. */
                    /* ON A 320px BOARD, ONE WORD. The field shares its row with SEND and SKIP and
                       is left 69px of inner box there; "TYPE A WORD…" is 106px of 16px Space Mono,
                       so the screenshot read "TYPE A WORI" with the D sliced in half. Nothing is
                       lost by the trim — the prompt box directly above says TYPE A WORD CONTAINING
                       in full, and the aria-label still carries the whole sentence. The
                       waiting line has its own short form (shortWait): SKIP's hidden slot
                       leaves it the same narrow field. */
                    : tinyBoard ? 'WORD…' : 'TYPE A WORD…'
                  : gameOver
                  ? 'GAME OVER'
                  : shortWait && !isCategory ? 'WAIT…' : 'WAIT YOUR TURN…'
              }
              maxLength={32}
              autoComplete="off"
              spellCheck="false"
            />
            <button
              className="game-send-btn"
              onClick={submit}
              disabled={!inputEnabled}
            >
              SEND
            </button>
            {/* SKIP keeps its slot when it is not your turn (dec14 fix/layout-shift): it used to unmount, and on a phone
                SEND slid 68px every time the turn (or the 3-2-1) changed hands. Off = hidden, disabled, out of the tab order. */}
            <button
              className={`game-skip-btn${inputEnabled ? '' : ' is-off'}`}
              onClick={() => {
                if (!inputEnabled || skipPending) return; // swallow the rapid second tap only
                setSkipPending(true);
                sound.click();
                sound.skip(); // descending "whomp" before the turn deflates
                onSkipTurn();
              }}
              disabled={!inputEnabled || skipPending}
              aria-hidden={inputEnabled ? undefined : true}
              tabIndex={inputEnabled ? undefined : -1}
            >
              SKIP
              <span className="game-skip-cost">-1 LIFE</span>
            </button>
            {/* Stable wrapper so the keyed "+1" mounts once per accept instead of
                re-mounting on every re-render amid the conditional siblings here
                (same fix as the hype popup above). */}
            <div style={{ display: 'contents' }}>
              {hypeKey > 0 && !hitlag && <FloatingScore key={hypeKey} />}
            </div>
            {/* ONE-TIME first-game spotlight — only while the field is actually typeable. */}
            {gameSpot && inputEnabled && (
              <Spotlight
                targetSelector=".game-input"
                caption={isCategory ? 'NAME SOMETHING IN THE CATEGORY' : 'TYPE A WORD WITH THESE LETTERS'}
                // The board is dense: never print over its own text (LIVE FEED, seat names, the
                // used-words strip) or across its rail CARDS. fix/wb-prompt-overlap — see
                // Spotlight.jsx `avoidTextIn` / `avoidSelector`.
                avoidTextIn=".game-stage--wb"
                avoidSelector=".game-stage--wb .kill-feed, .game-stage--wb .wb-status, .game-stage--wb .game-used"
                onDismiss={dismissGameSpot}
                // A live board is now a deep link's FIRST FRAME (/word-bomb/play), and the wash
                // took the whole thing to a quarter brightness. Ring + caption teach; the wash
                // only made the game look broken. See Spotlight.jsx's `dim` prop.
                dim={false}
              />
            )}
          </div>
          {/* REJECTS ONLY — the note below (THE RECEIPT RAIL's neighbour) says why only rejects. */}
          {lastWordResult && !lastWordResult.accepted && lastWordResult !== dismissedResultRef.current && (
            <div className="game-toast rejected">
              {rejectionMessage(lastWordResult.reason, { combo, isCategory, message: lastWordResult.message })}
            </div>
          )}
          </div>
        )}

        {/* REJECTS ONLY. The accept branch used to print NICE! "MINSTREL" ACCEPTED down in the
            bottom-left — a second copy of the word, far from the word, at the same moment the
            landing is showing it AT the field with its band and its payout. Two renderings of one
            event in two places is worse than either alone: the eye has to find the second one to
            learn it says nothing new. A REJECT still needs this, because a reject carries a REASON
            ("already used", "doesn't contain STR") that nothing else on screen says. */}
        {/* THE RECEIPT RAIL — a DOCKED slot of the board, not an overlay.
            It used to be absolutely positioned above the input row, which put a 142x157 panel
            straight through the prompt box at 1280x720. A transient panel that floats over the
            board will always eventually land on something; the fix is not to nudge it but to give
            it somewhere it cannot be. The slot is ALWAYS rendered, even when empty, so a word
            arriving never reflows the board — and at >=900px it is its own grid column, beside the
            prompt/used/input stack rather than on top of it. */}
        <div className="wb-receipt-rail" aria-hidden="true">
          {/* NIGHT oct8 R4 (Andy: the per-word BASE chip "hangs over the board and covers part of the Word Bomb
              screen" — off the in-game HUD; STATS and the results receipt keep the per-word base). The standing
              LiveStack quote that filled this slot before the first word is gone; the slot itself stays (docked,
              always rendered) so the first receipt never reflows the board. */}
          {!gameOver && lastPayout ? (
            <div className="wb-receipt" key={lastPayout.key}>
              <WordPayout payout={lastPayout.payout} compact />
            </div>
          ) : null}
        </div>

        </div>
        </div>
        {/* ===== /BOTTOM STACK ===== */}
      </div>
      </div>

      {gameOver && (
        <div className="game-over-overlay">
          {/* WIN: confetti rain + a flat starburst behind the card.
              LOSS: a white screen-flash + a flat spike-burst & shockwave rings,
              all framing the slammed-in ELIMINATED card. */}
          {iWon && <ConfettiEffect />}
          {iWon && <WinBurst />}
          {!iWon && <div className="go-slam-flash" />}
          {!iWon && <LossImpact />}
          {/* H4: the WINNER popup — a pointer-events:none layer this overlay owns (no new fixed UI). */}
          {iWon && winnerPay && (
            <Suspense fallback={null}>
              <WinnerPopup key={gameNonce} pay={winnerPay} />
            </Suspense>
          )}
          {/* ===== THE RESULTS CARD (P9b, claude/mockups/v2/Results.dc.html) =====================================
              One big placement, the tally counting up line by line (WORDS · LETTERS → XP → WINS = BASE × the
              multiplier chain, shown once → one line per bonus → GEMS → TOTAL), the players by placement, and a big
              PLAY AGAIN. Replaces the K.O. sign + YOU WIN! + "WHERE YOUR WINS CAME FROM" + the stats columns. Every
              credited win is its own line (resultsModel.tallyLines); the card only DISPLAYS what was already paid.
              PLAY AGAIN / MENU are the old REMATCH / LEAVE: same handlers, same pending state. ===================== */}
          {(() => {
            const mine = (gameStats.wordsPlayed || []).filter((w) => w.playerId === myId).map((w) => String(w.word || ''));
            const wordsBy = {};
            for (const w of gameStats.wordsPlayed || []) wordsBy[w.playerId] = (wordsBy[w.playerId] || 0) + 1;
            const table = placementOrder({ players, winnerId: gameOver.winnerId, elimOrder: gemElimRef.current, wordsBy }).map((r) => ({ ...r, me: r.id === myId }));
            const meRow = table.find((r) => r.me);
            // SEASON 2 (FINAL): the REBIRTH factor is 2^R × (1 + ★) — shown as its two FINAL chips
            let resultsSplit = null;
            try {
              if (SEASON2 && V3.econ && V3.store) resultsSplit = { rebirth: V3.econ.rebirthMult(getRebirths()), star: V3.econ.starMult(V3.store.getStarsV3()) };
            } catch { resultsSplit = null; }
            const place = meRow ? meRow.place : iWon ? 1 : table.length;
            const best = mine.reduce((a, w) => (w.length > a.length ? w : a), '');
            return (
              <ResultsCard
                key={`rs-${gameNonce}`}
                cardRef={goCardRef}
                split={resultsSplit}
                iWon={iWon}
                place={place}
                of={Math.max(1, table.length)}
                winnerName={winner ? winner.name : ''}
                modeLabel="WORD BOMB"
                peakStreak={peakStreakRef.current}
                me={{ words: mine.length, letters: mine.reduce((a, w) => a + w.length, 0), best }}
                xp={resultsXp}
                ledger={payoutLedger}
                wordsWins={winsEarnedTotal}
                bonusLines={winsBonusLines}
                gemsSince={gemsSince}
                table={table}
                seatHeroes={seatHeroes}
                cornerSlot={audioSlot}
                learn={!iWon && missedWord ? (
                  // PAUSE TO LEARN (loss only): a word that WOULD have worked for the fragment you could not fill.
                  <MissedWordHold key={`wb-miss-${missedWord}`} word={missedWord} gloss={glossFor(missedWord)} prompt={missCombo} promptLabel="A WORD CONTAINING" />
                ) : null}
                lead={<RebirthReadyButton onGo={onLeave} className="is-compact" />}
                extras={(
                  <>
                    <ClaimPrompt />
                    {watchOnly ? null : <NearMiss mode="word-bomb" onPlay={onRematch} disabled={rematchPending} />}
                    <TryModeRow current="word-bomb" />
                  </>
                )}
                actions={(
                  <div className="game-over-actions">
                    {offerMenu ? (
                      <div className="game-over-offer">
                        <p className="game-over-offer-line">{`${MORE_MODES} MORE MODES WHERE THIS CAME FROM.`}</p>
                        <button type="button" className="game-over-offer-btn game-over-leave" onClick={onLeave}>
                          SEE ALL MODES
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="game-over-leave secondary" onClick={onLeave}>
                        MENU
                      </button>
                    )}
                    {/* any remaining player can restart (mp-audit MEDIUM #3); a second press is a server no-op.
                        A WATCHER has no seat to restart from: if they play again, it is seated in the lobby. */}
                    {watchOnly ? (
                      <p className="game-watch-note">WATCHING · IF THEY PLAY AGAIN YOU GET A SEAT</p>
                    ) : (
                      <button type="button" className="game-over-rematch" onClick={onRematch} disabled={rematchPending}>
                        {rematchPending ? 'STARTING...' : 'PLAY AGAIN'}
                      </button>
                    )}
                  </div>
                )}
              />
            );
          })()}
        </div>
      )}
    </div>
  );
}

/**
 * Solo Category Blitz results, shown at game over after the 3 rounds. Mounts
 * once, and on that single mount it reads the old overall personal best (best
 * TOTAL across a full 3-round game), decides whether this run beat it, and - if
 * so - writes the new record. Doing that in a useState initializer guarantees it
 * happens exactly once, so a re-render can't see the freshly-saved value and
 * wrongly conclude the record wasn't beaten.
 *
 *   - YOUR SCORE (the 3-round total) counts up dramatically.
 *   - A NEW RECORD! celebration (yellow pop + confetti + celebrating mascot)
 *     fires when the old best is beaten; otherwise a "X away" nudge shows how
 *     close they came.
 *   - A per-round breakdown lists each round's category + score.
 *   - PLAY AGAIN starts a fresh 3-round game (no room detour); NEW GAME MODE
 *     drops back to the room to pick a different mode/difficulty; LEAVE exits.
 */
// JUICE 03 — staged, SKIPPABLE celebration for the solo results screen. Purely
// presentational: it animates the DISPLAY of the already-decided score/record
// (it reads them, never computes/persists anything). Returns the bits the render
// needs. A tap fast-forwards; the action buttons are never gated by it. Reduced
// motion shows the score directly with a gentle fade and no shake/confetti/slam.
function useScoreCelebration(score, isRecord, cardRef, statLineCount) {
  const C = JUICE.CELEBRATION;
  const reduce =
    reduceMotion();
  const [stage, setStage] = useState(reduce ? 3 : 0); // 0 entrance,1 stamp,2 score,3 stats
  const [displayScore, setDisplayScore] = useState(reduce ? Number(score) || 0 : 0);
  const [popping, setPopping] = useState(false);
  const timersRef = useRef([]);
  const rafRef = useRef(null); // the count-up controller (juice/countUp.js)
  const firedRef = useRef({ stamp: false, reveal: false });
  const doneRef = useRef(false);

  const fireStamp = () => {
    if (firedRef.current.stamp) return;
    firedRef.current.stamp = true;
    stampThud();
    if (reduce) return;
    const card = cardRef.current;
    if (card) setShakeRoot(card); // SCOPED shake (results card only, never whole-app)
    juiceShake(isRecord ? C.stamp.shakeWin : C.stamp.shakeLoss);
    screenFlash({
      alpha: isRecord ? C.stamp.flashWin : C.stamp.flashLoss,
      color: isRecord ? C.stamp.flashWinColor : C.stamp.flashLossColor,
    });
    if (!isRecord && card) {
      const r = card.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height * 0.3, {
        count: C.stamp.ashCount, speed: 200, life: 1.0, colors: C.stamp.ashColors,
      });
    }
  };

  const fireReveal = () => {
    if (firedRef.current.reveal) return;
    firedRef.current.reveal = true;
    setPopping(true);
    timersRef.current.push(setTimeout(() => setPopping(false), 360));
    if (isRecord) {
      fanfare();
      if (!reduce) {
        const card = cardRef.current;
        const r = card && card.getBoundingClientRect();
        const cx = r ? r.left + r.width / 2 : window.innerWidth / 2;
        burst(cx, window.innerHeight * 0.4, {
          count: C.score.confettiCount, speed: C.score.confettiSpeed, spread: Math.PI * 2,
          life: C.score.confettiLife, sizeMin: 4, sizeMax: 10, colors: C.score.confettiColors,
        });
      }
      timersRef.current.push(setTimeout(() => sparkle(), 320)); // new-best badge ding
    } else {
      defeatTone();
    }
    // Pitched ticks as the stat lines stagger in.
    for (let i = 0; i < (statLineCount || 0); i++) {
      timersRef.current.push(setTimeout(() => scoreTick(0.5 + i * 0.08), 120 + i * C.statStagger));
    }
  };

  const runCount = () => {
    const target = Number(score) || 0;
    if (target <= 0) { setDisplayScore(target); fireReveal(); setStage(3); return; }
    // THE one count-up (juice/countUp.js) on this screen's own fixed beat (C.countMs) — a SCORE,
    // not a wins/XP gain, so it keeps the staged sequence's timing; same ease, finite, no stacking.
    let lastTick = 0;
    rafRef.current = createCountUp({
      initial: 0,
      fixedMs: C.countMs,
      onFrame: (raw) => {
        const v = Math.round(raw);
        setDisplayScore(v);
        if (v - lastTick >= C.score.tickEvery) { lastTick = v; scoreTick(Math.min(1, v / target)); }
      },
      onDone: () => {
        setDisplayScore(target);
        fireReveal();
        setStage(3);
      },
    });
    rafRef.current.to(target);
  };

  const fastForward = () => {
    if (doneRef.current || reduce) return;
    doneRef.current = true;
    timersRef.current.forEach(clearTimeout);
    if (rafRef.current) rafRef.current.cancel();
    fireStamp();
    setDisplayScore(Number(score) || 0);
    fireReveal();
    setStage(3);
  };

  useEffect(() => {
    if (reduce) {
      // Gentle fade, score shown directly; audio payoff still plays (mute-gated).
      if (isRecord) { fanfare(); sparkle(); } else { defeatTone(); }
      return () => setShakeRoot(null);
    }
    const timers = timersRef.current;
    timers.push(setTimeout(() => { setStage(1); fireStamp(); }, C.stampDelay));
    timers.push(setTimeout(() => { setStage(2); runCount(); }, C.scoreDelay));
    return () => {
      timers.forEach(clearTimeout);
      if (rafRef.current) rafRef.current.cancel();
      setShakeRoot(null); // restore the default shake target on unmount
    };
    // Run the sequence exactly once on mount (score/isRecord are frozen by then).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { stage, displayScore, popping, fastForward };
}

function SoloResultsScreen({ score, rounds, daily = null, onPlayAgain, onNewGameMode, onLeave, actionPending, audioSlot = null, offerMenu = false, gemsSince = 0, xpSince = 0 }) {
  // For a Daily run, the authoritative headline is the score App already derived
  // and persisted (daily.score = the round-sum, breakdown-matching). It equals
  // the `score` prop in the normal case; preferring it makes the Daily headline
  // immune to any read-side divergence that used to show "YOUR SCORE 0". (Pure,
  // unit-tested in soloScore.test.js — headline === breakdown sum.)
  const effectiveScore = soloHeadlineScore(score, daily);
  // Resolve the personal best exactly once, on mount, and bank the new record
  // if it was beaten. Everything the render needs is frozen here.
  const [pb] = useState(() => {
    if (daily) {
      // A Daily references the DAILY's own best (threaded in as daily.prevBest),
      // NOT the solo-CB personal best — and never writes the solo-CB PB, so daily
      // scores can't pollute it (or vice-versa). This is why the screen used to
      // show "AWAY FROM 9" (solo best) next to a daily score of 5.
      const prevBest = Number.isFinite(daily.prevBest) ? daily.prevBest : 0;
      const hadRecord = prevBest > 0;
      const isNewRecord = effectiveScore > prevBest;
      return {
        hadRecord,
        best: Math.max(prevBest, effectiveScore),
        isNewRecord,
        away: prevBest - effectiveScore,
      };
    }
    const previousBest = loadPersonalBest(SOLO_PB_KEY); // number | null
    const hadRecord = previousBest != null;
    const baseline = hadRecord ? previousBest : 0;
    const isNewRecord = effectiveScore > baseline;
    if (isNewRecord) savePersonalBest(SOLO_PB_KEY, effectiveScore);
    return {
      hadRecord,
      // The headline best to show: the new score if it's a record, else the old.
      best: isNewRecord ? effectiveScore : baseline,
      isNewRecord,
      // How far short we fell (only meaningful when we didn't beat it).
      away: baseline - effectiveScore,
    };
  });

  // JUICE 03 celebration: animates the DISPLAY of the score/record above. Reads
  // pb.isNewRecord (no PB write here — that already happened in the initializer).
  const cardRef = useRef(null);
  const celeb = useScoreCelebration(effectiveScore, pb.isNewRecord, cardRef, rounds.length);
  const stageClass = ` celeb-stage-${celeb.stage}`;

  return (
    // Tapping anywhere fast-forwards the celebration; the action buttons below
    // keep their own onClick and stay interactive throughout (never gated).
    <div className="game-wrap" onClick={celeb.fastForward}>
      {/* Same dock as the other two header-less game screens. Outside the card so a tap on it is
          not swallowed by the card's fast-forward handler. */}
      {audioSlot ? <div className="game-audio-dock">{audioSlot}</div> : null}
      {pb.isNewRecord && <ConfettiEffect />}
      <div className="game-over-overlay">
        <div ref={cardRef} className={`game-over-card solo-results-card${stageClass}`}>
          <Mascot
            pose={pb.isNewRecord ? 'celebrate' : 'idle'}
            emote={pb.isNewRecord ? 'celebrate' : null}
            size={130}
            className="game-over-mascot"
          />

          {pb.isNewRecord && (
            <div className={`solo-new-record celeb-stamp${celeb.stage >= 1 ? ' slam' : ''}`}>
              NEW RECORD!
            </div>
          )}

          <div className="solo-score-label">YOUR SCORE</div>
          {/* The DIGITS render straight from the prop-derived score every render —
              NOT from the celebration's animated/mount-closured state, which could
              freeze at a stale 0 while this same number was 4 elsewhere. The
              celebration is kept purely for the pop/confetti/stage visuals. */}
          <div className={`solo-score-value${celeb.popping ? ' celeb-pop' : ''}`}>
            {formatNum(effectiveScore)}
          </div>

          <div className="solo-category">
            {daily ? `⚡ DAILY CHALLENGE #${daily.dayNumber}` : 'CATEGORY BLITZ · 3 ROUNDS'}
          </div>
          {/* GAME XP this run (oct21) — hidden when none */}
          <XpEarnedLine since={xpSince} />
          {/* GEMS earned this run — always its own line (Andy oct5) */}
          <GemsEarnedLine since={gemsSince} />
          <ContractDoneLine since={gemsSince} />

          {/* (Daily STREAK line removed — the daily-streak feature is gone; the day #
              above is enough. This reclaims the vertical space it used.) */}

          {/* Personal-best line + how-close nudge. (Staggered in at stage 3.) CLUTTER PASS: on a new
              record the NEW RECORD! stamp says it — no "YOU BEAT YOUR PERSONAL BEST!" echo under it. */}
          {!pb.isNewRecord && (
            <div className="solo-pb-line celeb-statline" style={{ '--celeb-i': 0 }}>
              {`PERSONAL BEST: ${formatNum(pb.best)}`}
            </div>
          )}
          {!pb.isNewRecord && pb.hadRecord && (
            <div className="solo-away celeb-statline" style={{ '--celeb-i': 1 }}>
              {pb.away <= 0
                ? 'YOU TIED YOUR BEST!'
                : `${pb.away} AWAY FROM YOUR BEST!`}
            </div>
          )}
          {/* Daily replays keep your best-of-day (streak counts a day once), so a
              replay that didn't beat your best isn't re-recorded — say so plainly
              rather than letting the shown score read as "recorded". */}
          {daily && daily.isReplay && !pb.isNewRecord && (
            <div className="solo-away celeb-statline" style={{ '--celeb-i': 2 }}>
              PRACTICE REPLAY — YOUR BEST ({formatNum(pb.best)}) STILL COUNTS
            </div>
          )}

          {/* Per-round breakdown: category + that round's score. */}
          <div className="cb-section-label solo-answers-label">ROUND BREAKDOWN</div>
          <div className="solo-rounds-list">
            {rounds.length === 0 ? (
              <span className="game-used-empty">NO ROUNDS PLAYED</span>
            ) : (
              rounds.map((r, i) => (
                <div
                  key={r.round}
                  className="solo-round-row celeb-statline"
                  style={{ '--celeb-i': i + 2 }}
                >
                  <span className="solo-round-cat">{(r.category || '').toUpperCase()}</span>
                  <span className="solo-round-score">+{formatNum(r.roundScore)}</span>
                </div>
              ))
            )}
          </div>

          <div className="game-over-actions">
            <RebirthReadyButton onGo={onLeave} />
            <button className="solo-play-again-btn" onClick={onPlayAgain} disabled={actionPending}>
              {daily ? "REPLAY TODAY'S" : 'PLAY AGAIN'}
            </button>
            <button className="solo-change-cat-btn" onClick={onNewGameMode} disabled={actionPending}>
              NEW GAME MODE
            </button>
            {offerMenu ? null : (
              <button className="game-over-leave secondary" onClick={onLeave}>
                LEAVE
              </button>
            )}
            {offerMenu ? (
              <div className="game-over-offer">
                <p className="game-over-offer-line">{`${MORE_MODES} MORE MODES WHERE THIS CAME FROM.`}</p>
                <button type="button" className="game-over-offer-btn" onClick={onLeave}>
                  SEE ALL MODES
                </button>
              </div>
            ) : null}
          </div>
          {/* SECOND ROW (feat/solo-endgame): one ghost button pointing at a DIFFERENT unlocked
              mode — the one played least — so game-over is a fork, not a loop back into the same
              mode. Renders nothing when everything else is still locked. */}
          <ClaimPrompt />
          <NearMiss mode="category-blitz" onPlay={onPlayAgain} disabled={actionPending} />
          <TryModeRow current="category-blitz" />
        </div>
      </div>
    </div>
  );
}

/**
 * The Category Blitz play screen - a simultaneous, round-based mode with a
 * layout entirely separate from Word Bomb. It has three faces, chosen by the
 * incoming server state:
 *
 *   - GAME OVER (gameOver set): final scoreboard, winner highlighted.
 *   - DURING A ROUND (categoryRound set): the category, a draining timer, an
 *     always-on input, your own growing answer list, and a privacy-safe count
 *     of how many answers each opponent has.
 *   - BETWEEN ROUNDS (roundResults set, no active round): everyone's answers
 *     revealed with per-round and cumulative scores, plus a 5s countdown note.
 */
function CategoryBlitzScreen({
  audioSlot = null, // the header's sound control — see GameScreen's own prop note
  myId,
  isHost,
  offerMenu = false, // see GameScreen's offerMenu — the deep-link run-over offer, forwarded
  timerSeconds,
  lastWordResult,
  checkingAnswer,
  gameOver,
  roomPlayers,
  playerColors = {},
  categoryRound,
  myAnswers,
  playerProgress,
  roundResults,
  categoryScores,
  categoryTotals,
  categoryRerolls,
  lastReroll,
  onSubmitAnswer,
  onClientReady,
  onLeave,
  onRematch,
  onPlayAgain,
  onRerollCategory,
  rematchPending,
  rerollPending,
  roomCode = null,
  dailyResult = null,
  winsTally = 0,
  winsWords = 0,
  winsEarnedTotal = 0,
  winsBonusLines = [],
  lastPayout = null,
  payoutLedger = null,
  winnerPay = null,
  lastLanding = null,
  watchOnly = false, // SPECTATE: see GameScreen's prop
  watchers = 0,
}) {
  // PAUSE TO LEARN (Blitz). This screen is its OWN component — the main GameScreen's missed-word
  // state is not in scope here, and referencing it compiled fine while being undefined at runtime.
  // Blitz needs no derivation anyway: the server already sends a sample of answers nobody got,
  // which IS "a word you could have played", and is real rather than inferred.
  const cbMissedWord = (() => {
    const sample = (roundResults && roundResults.sampleAnswers) || [];
    return sample.length ? sample[0] : null;
  })();
  const [, setCbGlossTick] = useState(0);
  useEffect(() => {
    if (!cbMissedWord) return;
    loadGlossary().then(() => setCbGlossTick((n) => n + 1));
  }, [cbMissedWord]);

  // GEMS (Andy oct5), Blitz's half: this screen remounts per game (key cb-<gameNonce>), so the ledger mark taken on
  // mount is "this game". At game over the final scores rank everyone: a rival scoring below me is beaten. READ-ONLY;
  // paid once (gems.payGameResult dedupes by key). A solo / daily run has no rivals and pays nothing here.
  const hudInline = useMediaQuery(HUD_INLINE_QUERY);
  const gemsSince = useGemsRound();
  const xpSince = useGameXpRound(); // GAME XP (oct21): this screen remounts per game, so the mount mark is "this game"
  const [gemGameKey] = useState(() => `cb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`); // one per mount = one per game
  useLayoutEffect(() => { // a layout effect for the same reason as Word Bomb's pay above (no GEMS box popping in late)
    if (!gameOver) return;
    const scores = categoryScores || gameOver.finalScores || [];
    const me = scores.find((s) => s.id === myId);
    const myScore = me ? me.score || 0 : 0;
    const bots = new Map((roomPlayers || []).filter((p) => p.isBot).map((p) => [p.id, p.botDifficulty]));
    const rivals = scores.filter((s) => s.id !== myId).map((s) => ({ id: s.id, isBot: bots.has(s.id), botDifficulty: bots.get(s.id), beaten: (s.score || 0) < myScore }));
    payGameResult({ key: gemGameKey, iWon: gameOver.winnerId === myId, rivals, selfIds: otherSeatIds(), mode: 'category-blitz' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver]);

  const { sound } = useSound();
  // Reduced motion for the word landing below — read once, same test the Word Bomb screen uses.
  const goReduce =
    reduceMotion();
  // dec16 (Chromebook feel): the draft lives in the same tiny store Word Bomb uses (createDraftStore), not this
  // screen's state — a keystroke re-rendered all ~1000 lines of it (p95 552 ms at 6x CPU); now only the input does.
  const cbDraftRef = useRef(null);
  if (!cbDraftRef.current) cbDraftRef.current = createDraftStore();
  const cbDraft = cbDraftRef.current;
  const setDraft = cbDraft.set;
  const inputRef = useRef(null);
  // Countdown replays at the start of every NEW round (and the first one).
  const [showCountdown, setShowCountdown] = useState(false);
  const prevRoundRef = useRef(null);

  // ONE-TIME first-game input spotlight (fix/logic-and-onboarding) — Category Blitz copy.
  // Shared across all game surfaces via the onboarding flag; rendered only inside the live
  // input row below, dismissed by the first key/tap (the overlay never blocks it).
  const [gameSpot, setGameSpot] = useState(false);
  useEffect(() => {
    if (!hasSeenGameSpotlight()) setGameSpot(true);
  }, []);
  const dismissGameSpot = () => {
    markGameSpotlightSeen();
    setGameSpot(false);
  };

  // Personal combo/streak (Category Blitz) - CLIENT-SIDE HYPE ONLY. CB answer
  // results are sent only to the submitter (opponents see counts, not words), so
  // lastWordResult here is always OURS - no turn gating needed. Resets each round.
  // YOUR ANSWERS NEVER SCROLLS (Andy oct19 "I DONT WANT SCROLL BARS … the answers can just shrink"): the list takes the
  // rail's leftover height, and when the chips outgrow it they step down a size (data-fit 0→3) instead of scrolling.
  // Runs only when an answer lands, the rival count changes or the list's box resizes, never per keystroke.
  const cbAnswersRef = useRef(null);
  const cbAnswerCount = myAnswers.length;
  const cbRivalCount = (roomPlayers || []).length;
  useLayoutEffect(() => {
    const el = cbAnswersRef.current;
    if (!el) return undefined;
    const fit = () => {
      let d = 0;
      el.dataset.fit = '0';
      // PC has two finer steps between body size and the 13px floor (dec16: 0..5); phones keep 0..3
      const last = window.innerWidth >= 900 ? 5 : 3;
      while (d < last && el.scrollHeight > el.clientHeight + 1) el.dataset.fit = String(++d);
    };
    fit();
    // re-fit when the LIST's own box changes (a window resize, the race strip above it filling in, the header's web
    // font swapping in late — CI measured before its fonts loaded and kept an overflowing tier) and once fonts are ready.
    // The chips' size never changes the list's box (it is a flex slot), so this cannot loop.
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(fit); ro.observe(el); }
    else window.addEventListener('resize', fit);
    let live = true;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (live) fit(); });
    return () => { live = false; if (ro) ro.disconnect(); else window.removeEventListener('resize', fit); };
  }, [cbAnswerCount, cbRivalCount, categoryRound?.round]);
  // dec25d: a long category can't push THE RACE off a short phone. CI's Linux fonts set "THINGS YOUR PARENTS SAY WILL ROT
  // YOUR BRAIN" in 4 lines (3 here) and the rail lost a row. On a short phone a category past 3 lines steps down to
  // --fs-panel (the Bungee floor). Measured once per category (+ once when fonts land), never per keystroke.
  const cbCatRef = useRef(null);
  const [cbCatFit, setCbCatFit] = useState('');
  const cbCat = categoryRound?.category || '';
  useLayoutEffect(() => {
    if (!cbCat || typeof window.matchMedia !== 'function') return undefined;
    const fit = () => {
      const box = cbCatRef.current;
      const text = box && box.querySelector('.spray-reveal');
      if (!text || !window.matchMedia('(max-width: 480px) and (max-height: 720px)').matches) return;
      // the text is one inline-block (SprayReveal), so lines = its untransformed height / line height
      if (text.offsetHeight / (parseFloat(getComputedStyle(text).lineHeight) || 1) > 3.5) setCbCatFit(cbCat);
    };
    fit();
    let live = true;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (live) fit(); });
    return () => { live = false; };
  }, [cbCat]);
  // THE BREAK BETWEEN ROUNDS counts down what the SERVER waits (Andy oct19: it now scales with the room, 4 s + 1 s per
  // player, max 10 s): round_end carries nextInMs; an older server sends none, which is the old flat 5 s. A 4 Hz clock only
  // while the results are up.
  // The FIRST frame of the results reads the server's number too (a live 3-player test caught a one-frame "5 SECONDS"
  // before the clock's first tick replaced it with 7): breakShown falls back to nextInMs, not to a flat 5.
  // SCREEN READER (dec12): the round's category, accepted / rejected answers + why, the round's results, the winner
  usePlayAnnouncer({
    gameType: 'category-blitz',
    myId,
    lastWordResult,
    rejectText: (r) => rejectionMessage(r.reason, { isCategory: true, message: r.message }),
    categoryRound,
    roundResults,
    gameOver,
    players: roomPlayers,
  });
  const breakTotalMs = roundResults && Number.isFinite(roundResults.nextInMs) && roundResults.nextInMs > 0 ? roundResults.nextInMs : 5000;
  const [breakLeft, setBreakLeft] = useState(null);
  const breakShown = breakLeft ?? Math.ceil(breakTotalMs / 1000);
  useEffect(() => {
    if (!roundResults) { setBreakLeft(null); return undefined; }
    const ms = breakTotalMs;
    const end = Date.now() + ms;
    const tick = () => setBreakLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [roundResults, breakTotalMs]);

  // A LIVE ROUND holds the contract toasts (dec12, contracts/live.js): on a PC they slid in over YOUR ANSWERS. The flag is a
  // DOM attribute (the lazy toast module reads it); leaving the round — its break, the game's end, an unmount — releases them.
  const blitzLive = !!categoryRound && !roundResults && !gameOver && !watchOnly;
  useEffect(() => {
    if (!blitzLive) return undefined;
    const html = document.documentElement;
    html.dataset.blitzLive = '1';
    return () => {
      delete html.dataset.blitzLive;
      window.dispatchEvent(new Event('taw:blitz-break'));
    };
  }, [blitzLive]);

  const streak = useCombo();
  // BEST STREAK (nov12, the Word Bomb pass): this screen remounts per game, so the peak is this game's; the game-over names it
  // and whether it beat the Blitz record.
  const cbCardRef = useRef(null); // the end card: the parade's tap-to-skip surface + its fit box
  const [cbNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 700);
  // SIZE ONCE (dec16): whether a quest could tick in this game is read when the screen mounts (it remounts per game, so it is
  // the board BEFORE this game moved it) — the end card takes its PC size from it on its first frame and never resizes when
  // the parade's rows land ~1 s later (GameScreen.css .cb-quest-room).
  const [cbQuestRoom] = useState(() => questsMayTick('blitz'));
  const cbPeakRef = useRef(0);
  if (!gameOver && streak.count > cbPeakRef.current) cbPeakRef.current = streak.count;
  const [cbPeak, setCbPeak] = useState(null);
  useEffect(() => { setCbPeak(gameOver ? recordBestStreak('blitz', cbPeakRef.current) : null); }, [!!gameOver]); // eslint-disable-line react-hooks/exhaustive-deps
  // RIVAL JUICE (Andy oct21 "more visual stimulation - that addictive feel … playing with others"; preview behind
  // ?cbjuice=1): the live race, the overtake banner and the round-end reveal. Cosmetic: reads the roster, the broadcast
  // per-rival counts, my answers and round_end only.
  const juice = juiceOn();
  // THE BREAK AS A SHOWCASE (Andy oct21/22, on by default; ?cbshow=0 = off): every round_end this game, for the awards.
  const showcase = showcaseOn();
  const roundHistoryRef = useRef([]);
  useEffect(() => {
    if (!roundResults) return;
    const h = roundHistoryRef.current;
    if (roundResults.round === 1) roundHistoryRef.current = [roundResults];
    else if (!h.some((r) => r.round === roundResults.round)) h.push(roundResults);
  }, [roundResults]);
  const cbStageRef = useRef(null);
  // (dec12 churn pass: stable fallbacks + colorOf, so an App commit that changes none of the race's inputs no longer
  // rebuilds the race or re-renders the memo'd RaceStrip / its rows)
  const race = useRace({ roomPlayers, myId, myCount: myAnswers.length, playerProgress: playerProgress || NO_PROGRESS });
  const overtake = useOvertake(juice ? race : NO_RACE, myId, categoryRound?.round, sound, cbStageRef);
  const raceColorOf = useCallback((id) => resolvePlayerColor(playerColors, id).color, [playerColors]);
  // Near-miss / clutch callout: snapshot the EXISTING round-timer value at submit
  // (cbSubmitTimerRef) and surface how close a late accepted answer was.
  const cbSubmitTimerRef = useRef(0);
  const [clutchCall, setClutchCall] = useState(null);
  const clutchCallKeyRef = useRef(0);
  // Per-letter submit feedback (CB has no bomb to throw the word at): the last
  // submitted answer text + whether it was accepted, re-keyed so SubmitLetters
  // replays. The text prefers the result's own answer, falling back to what we
  // captured at submit.
  const cbSubmitWordRef = useRef('');
  const [cbSubmitLetters, setCbSubmitLetters] = useState(null);
  const cbSubmitLettersKeyRef = useRef(0);

  // Solo mode: a lone player racing the clock. Auto-detected from the roster
  // size (the backend gates the same way). It plays the same 3 rounds as
  // multiplayer, but ends on a personal-best results screen.
  const isSolo = (roomPlayers || []).length === 1;

  const roundActive = !!categoryRound && !gameOver;
  const roundNumber = categoryRound && categoryRound.round;

  // Per-round run log: each completed round's category + MY score. The solo
  // results screen shows it as a breakdown, and the share text (solo AND
  // multiplayer) renders it as the emoji grid rows. The component stays mounted
  // for the whole 3-round game (it's remounted per game via gameNonce), so a ref
  // persists cleanly; key off the round number to log each round exactly once.
  const soloLogRef = useRef([]);
  const soloLoggedRoundRef = useRef(0);
  useEffect(() => {
    if (!roundResults) return;
    if (roundResults.round === soloLoggedRoundRef.current) return; // already logged
    soloLoggedRoundRef.current = roundResults.round;
    const mine = (roundResults.playerResults || []).find((r) => r.id === myId);
    soloLogRef.current = [
      ...soloLogRef.current,
      {
        round: roundResults.round,
        category: roundResults.category,
        roundScore: mine ? mine.roundScore : 0,
      },
    ];
  }, [roundResults, myId]);

  // Reroll notice (multiplayer): when the HOST rerolls the category, non-host
  // players get a brief banner. The player who rerolled (host / solo) gets none.
  const [rerollNotice, setRerollNotice] = useState(null);
  const rerollNoticeTimerRef = useRef(null);
  useEffect(() => {
    if (!lastReroll || lastReroll.byId === myId) return;
    setRerollNotice(lastReroll.by || 'HOST');
    if (rerollNoticeTimerRef.current) clearTimeout(rerollNoticeTimerRef.current);
    rerollNoticeTimerRef.current = setTimeout(() => setRerollNotice(null), 2600);
  }, [lastReroll, myId]);
  useEffect(() => () => clearTimeout(rerollNoticeTimerRef.current), []);

  // Trigger the countdown whenever the round number changes (covers the first
  // round on mount and every subsequent round). A new round also resets the
  // personal streak (combos don't carry across rounds).
  useEffect(() => {
    if (roundNumber != null && roundNumber !== prevRoundRef.current) {
      prevRoundRef.current = roundNumber;
      // SPECTATE: a watcher's snapshot lands MID-round (round_start { spectate }) - no 3-2-1 over a live round. And a
      // WATCHER never gets one at all (dec12): the next round's start used to play the full 3-2-1-GO + burst over the
      // board for someone who can't type (Word Bomb already skips it for watchOnly).
      if (!watchOnly && !(categoryRound && categoryRound.spectate)) setShowCountdown(true);
      streak.reset();
    }
    // streak.reset is stable; we only react to the round number changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundNumber]);

  // FIRST-ROUND READY (dec16): this screen remounts per game (key cb-<gameNonce>), so the FIRST 3-2-1 it finishes is
  // round 1's - tell the server the board is live so round 1's clock waits for a slow device (capped at 8 s server-side).
  // A watcher / mid-round snapshot never plays the countdown, so it never sends.
  const readySentRef = useRef(false);
  const onCountdownDone = useCallback(() => {
    setShowCountdown(false);
    if (readySentRef.current || watchOnly) return;
    readySentRef.current = true;
    if (onClientReady) onClientReady();
  }, [watchOnly, onClientReady]);

  // Auto-focus the input once a round is active AND its countdown has
  // finished - no turn-taking here, so the player can fire answers freely.
  useEffect(() => {
    if (roundActive && !showCountdown && inputRef.current) {
      inputRef.current.focus();
    }
  }, [roundActive, showCountdown, roundNumber]);

  // Hype popup + screen shake on an accepted answer. (The rejected-answer
  // input-shake from this hook is intentionally unused in CB now - the per-letter
  // SubmitLetters 'reject' scatter IS the miss reaction, so there's only one.)
  // THE ESCALATION LADDER for Blitz (same as Word Bomb): the accept's particles/ring/punch scale
  // with the personal combo tier. The input centre is cached (no layout read on accept); the
  // reaction slot is the PUNCH target. cbComboRef holds the pre-hit count when the accept fires.
  const cbInputCenter = useCachedCenter(inputRef);
  const cbReactRef = useRef(null);
  const cbComboRef = useRef(0);
  cbComboRef.current = streak.count;
  const { hypeKey, shake } = useHypeFeedback(lastWordResult, inputRef, null, {
    ladder: true,
    comboRef: cbComboRef,
    getCenter: cbInputCenter,
    punchRef: cbReactRef,
  });
  // The light slot for the answer that just landed (no clutch slot in Blitz: its near-miss stays
  // the ClutchCallout by the field).
  const cbLanding = lastLanding && !gameOver ? lastLanding : null;
  const ulReveal = useUnlistedReveal(); // THE UNLISTED reveal — see the Word Bomb note
  const cbSlot = useLatched(cbLanding ? cbLanding.key : null, () => wordSlot(cbLanding, false));
  // The HITS badge yields to a rare word's landing for its 1.5s (wl-land), then comes back.
  const cbComboHostRef = useRef(null);
  const cbShowsLanding = !!(cbLanding && cbSlot.showLanding);
  useEffect(() => {
    const el = cbComboHostRef.current;
    if (!el || !cbShowsLanding || goReduce) return undefined;
    el.style.willChange = 'opacity';
    const a = el.animate(
      [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.85 }, { opacity: 1, offset: 1 }],
      { duration: 1500, easing: 'linear' }
    );
    const clear = () => { el.style.willChange = ''; };
    a.onfinish = clear;
    a.oncancel = clear;
    return () => a.cancel();
  }, [cbLanding && cbLanding.key, cbShowsLanding, goReduce]); // eslint-disable-line react-hooks/exhaustive-deps

  function submit() {
    const answer = cbDraft.get().trim();
    if (!answer || !roundActive || showCountdown) return;
    cbSubmitTimerRef.current = timerSeconds; // snapshot the round clock at submit
    cbSubmitWordRef.current = answer; // capture for the per-letter feedback
    onSubmitAnswer(answer);
    setDraft('');
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  }

  // ---- Reactive mascot (Category Blitz) ----
  // Accepted answer -> celebrate 1s, rejected -> panic 1s; between rounds / at
  // game over it celebrates if you're leading/won, panics otherwise; else idle.
  const [cbTransient, setCbTransient] = useState(null);
  const cbTimerRef = useRef(null);
  const cbPrevResultRef = useRef(null);
  useEffect(() => {
    if (!lastWordResult || lastWordResult === cbPrevResultRef.current) return;
    cbPrevResultRef.current = lastWordResult;
    if (cbTimerRef.current) clearTimeout(cbTimerRef.current);
    setCbTransient(lastWordResult.accepted ? 'celebrate' : 'panic');
    cbTimerRef.current = setTimeout(() => setCbTransient(null), 1000);
    // Audio parity with Word Bomb: per-answer accept ding / reject buzz.
    if (lastWordResult.accepted) sound.correctDing();
    else sound.wrongBuzz();
    // Personal streak: a correct answer extends it, a rejected one breaks it.
    if (lastWordResult.accepted) {
      streak.hit();
      // Near-miss callout from the round-timer value snapshot at submit.
      const tier = clutchTier(cbSubmitTimerRef.current);
      if (tier) {
        clutchCallKeyRef.current += 1;
        setClutchCall({ key: clutchCallKeyRef.current, seconds: cbSubmitTimerRef.current, tier });
        if (tier === 'clutch') sound.clutchPing(); // light accent, top tier only
      }
    } else {
      streak.miss();
    }
    // Per-letter physics on the submitted answer (accept pop / reject scatter).
    // This reject scatter REPLACES CB's input-shake (see the input below).
    cbSubmitLettersKeyRef.current += 1;
    setCbSubmitLetters({
      key: cbSubmitLettersKeyRef.current,
      text: lastWordResult.answer || cbSubmitWordRef.current,
      mode: lastWordResult.accepted ? 'accept' : 'reject',
    });
  }, [lastWordResult, sound]);
  useEffect(() => () => clearTimeout(cbTimerRef.current), []);

  // ---- Category Blitz audio parity (timer + outcome) ----
  // Per-second round-timer tick, urgency-pitched, on a real decrement only (so
  // the per-round reset back to full and the 3-2-1 countdown stay silent).
  const cbPrevTimerRef = useRef(null);
  useEffect(() => {
    const prev = cbPrevTimerRef.current;
    cbPrevTimerRef.current = timerSeconds;
    if (!roundActive || showCountdown) return;
    if (prev == null || typeof timerSeconds !== 'number') return;
    if (timerSeconds <= 0 || timerSeconds >= prev) return; // only on a tick-down
    const maxTimer = (categoryRound && categoryRound.timerSeconds) || 1;
    sound.tick(1 - timerSeconds / maxTimer);
  }, [timerSeconds, roundActive, showCountdown, categoryRound, sound]);

  // Final-5s accelerating heartbeat thud, mirroring Word Bomb's clutch pulse.
  useEffect(() => {
    if (!roundActive || showCountdown) return undefined;
    if (typeof timerSeconds !== 'number' || timerSeconds < 1 || timerSeconds > 5) {
      return undefined;
    }
    const HEARTBEAT_MS = { 5: 650, 4: 520, 3: 410, 2: 320, 1: 250 };
    const period = HEARTBEAT_MS[timerSeconds] ?? 600;
    const intensity = (6 - timerSeconds) / 5; // 5s -> 0.2, 1s -> 1.0
    let timeoutId;
    const beat = () => {
      sound.heartbeat(intensity);
      timeoutId = setTimeout(beat, period);
    };
    beat();
    return () => clearTimeout(timeoutId);
  }, [timerSeconds, roundActive, showCountdown, sound]);

  // Game over -> win fanfare / defeat sting, once. Solo completing the run is a
  // win; multiplayer keys off the winner id (matches the Word Bomb end screen).
  const cbOutcomePlayedRef = useRef(false);
  useEffect(() => {
    if (!gameOver || cbOutcomePlayedRef.current) return;
    cbOutcomePlayedRef.current = true;
    if (isSolo || gameOver.winnerId === myId) sound.victory();
    else sound.defeat();
  }, [gameOver, isSolo, myId, sound]);

  const cbLeading = (() => {
    const totals = categoryTotals || {};
    const myScore = totals[myId] || 0;
    const values = Object.values(totals);
    const max = values.length ? Math.max(...values) : 0;
    return myScore > 0 && myScore >= max;
  })();

  let cbMascotPose;
  if (gameOver) cbMascotPose = gameOver.winnerId === myId ? 'celebrate' : 'panic';
  else if (cbTransient) cbMascotPose = cbTransient;
  else if (roundResults) cbMascotPose = cbLeading ? 'celebrate' : 'panic';
  else cbMascotPose = 'idle';

  // Transient reaction emote for the in-round mascot: a happy bob on an accepted
  // answer, a flinch on a rejected one. cbTransient is set per answer result and
  // already cycles back to null after 1s, so the one-shot replays each time.
  const cbEmote =
    cbTransient === 'celebrate' ? 'bob' : cbTransient === 'panic' ? 'flinch' : null;

  // ---- SOLO: personal-best results (at game over, after all 3 rounds) ----
  // Between-rounds in solo falls through to the normal round-results view below;
  // only the final game_over shows the solo PB screen.
  if (isSolo && gameOver) {
    const myFinal =
      (categoryScores || (gameOver && gameOver.finalScores) || []).find(
        (s) => s.id === myId
      );
    const rounds = soloLogRef.current;
    // Headline == the sum of the per-round scores shown in the breakdown, so the
    // two can never disagree. (A stale/blank finalScores entry used to zero the
    // headline while the breakdown still summed to 3.) The server total is only a
    // fallback for the edge case where no rounds were logged locally.
    const roundSum = rounds.reduce((sum, r) => sum + r.roundScore, 0);
    const total = rounds.length ? roundSum : myFinal ? myFinal.score : 0;

    return (
      <SoloResultsScreen
        audioSlot={audioSlot}
        offerMenu={offerMenu}
        score={total}
        rounds={rounds}
        daily={dailyResult}
        onPlayAgain={onPlayAgain}
        onNewGameMode={onRematch}
        onLeave={onLeave}
        actionPending={rematchPending}
        gemsSince={gemsSince}
        xpSince={xpSince}
      />
    );
  }

  // ---- GAME OVER: final scoreboard ----
  if (gameOver) {
    const scores = [...(categoryScores || gameOver.finalScores || [])].sort(
      (a, b) => b.score - a.score
    );
    const iWon = gameOver.winnerId === myId;
    const winnerName = (scores.find((s) => s.id === gameOver.winnerId) || {}).name;
    // Screenshot-friendly headline stats derived from the final scores.
    const myScore = (scores.find((s) => s.id === myId) || {}).score ?? 0;
    const topScore = scores.length ? scores[0].score : 0;

    return (
      <div className="game-wrap">
        {/* No header on this card either — see the note on the placeholder above. */}
        {audioSlot ? <div className="game-audio-dock">{audioSlot}</div> : null}
        <div className="game-over-overlay">
          {iWon && <ConfettiEffect />}
          {iWon && winnerPay && (
            <Suspense fallback={null}>
              <WinnerPopup pay={winnerPay} />
            </Suspense>
          )}
          <div className={`game-over-card has-parade cb-over-card${cbQuestRoom ? ' cb-quest-room' : ''}`} ref={cbCardRef}>
            {/* PC COLUMNS (dec12): the verdict, the money + awards and the scoreboard sit side by side with the exits
                across the bottom. Each .go-col is display:contents below 900px, so the phone card is the same stack. */}
            <div className="go-col cb-go-main">
            {/* The mascot's emotional reaction, large and centred above the title. */}
            <Mascot
              pose={iWon ? 'celebrate' : 'panic'}
              emote={iWon ? 'celebrate' : 'slump'}
              size={150}
              className="game-over-mascot"
              heroSrc={wornMascotSrc(iWon)}
            />
            <div className={`game-over-title${iWon ? ' win winner-bounce' : ''}`}>
              {iWon ? 'YOU WIN!' : <WobbleText text="GAME OVER" />}
            </div>
            {!iWon && (
              <div className="game-over-winner">
                {winnerName ? `${winnerName.toUpperCase()} WINS` : 'NO WINNER'}
              </div>
            )}
            {/* PAUSE TO LEARN. Blitz needs no derivation — the server already sends a sample of
                answers NOBODY got, which is exactly "a word you could have played" and is real
                rather than inferred. No definition is invented when we don't have one. */}
            <MissedWordHold
              key={`cb-miss-${cbMissedWord || ''}`}
              word={cbMissedWord}
              gloss={glossFor(cbMissedWord)}
              prompt={(roundResults && roundResults.category) || ''}
              promptLabel="IN"
            />
            </div>
            <div className="go-col cb-go-mid">
            {/* GEMS earned this game — never hidden (Andy oct5); on the SAME row as the wins line so the card still fits */}
            <div className="go-earned-row">
              <WinsEarnedTotal amount={winsEarnedTotal} lines={winsBonusLines} />
              {/* GAME XP (oct21) stacks over GEMS in one column beside the wins, so the row never gets taller */}
              <div className="go-earned-side">
                <XpEarnedLine since={xpSince} />
                <GemsEarnedLine since={gemsSince} />
              </div>
              <ContractDoneLine since={gemsSince} />
            </div>
            {cbPeak && cbPeak.run >= 2 ? (
              <div className="cb-peak" data-heat={heatTier(cbPeak.run)} data-testid="cb-peak">
                <b>{formatNum(cbPeak.run)}</b> BEST STREAK{cbPeak.isNew ? <i> · NEW RECORD</i> : cbPeak.best > cbPeak.run ? <i>{` · RECORD ${formatNum(cbPeak.best)}`}</i> : null}
              </div>
            ) : null}
            {/* THE PROGRESS PARADE (nov14): the quests / contract / league rows this game moved, in the card's own column */}
            <div className="cb-parade-slot"><Suspense fallback={null}><ResultsParade cardRef={cbCardRef} inFlow narrow={cbNarrow} gemsSince={gemsSince} /></Suspense></div>
            {/* Aggregate row (your/top/players) only earns its space at 3+; in a
                1v1 the scoreboard below already shows both scores. */}
            {scores.length > 2 && (
            <div className="go-stats-summary cb-stats-summary">
              <div className="go-summary-item go-summary-item--hero">
                <div className="go-summary-value">
                  <CountUp to={myScore} duration={500} />
                </div>
                <div className="go-summary-label">YOUR SCORE</div>
              </div>
              <div className="go-summary-item">
                <div className="go-summary-value">
                  <CountUp to={topScore} duration={500} />
                </div>
                <div className="go-summary-label">TOP SCORE</div>
              </div>
              <div className="go-summary-item">
                <div className="go-summary-value">
                  <CountUp to={scores.length} duration={500} />
                </div>
                <div className="go-summary-label">PLAYERS</div>
              </div>
            </div>
            )}
            {showcase && <AwardsRow awards={analyseGame(roundHistoryRef.current, scores)} />}
            </div>
            <div className="go-col cb-go-side">
            <div className="cb-scoreboard">
              {scores.map((s, i) => {
                const pc = resolvePlayerColor(playerColors, s.id);
                return (
                <div
                  key={s.id}
                  className={`cb-score-row${s.id === gameOver.winnerId ? ' winner' : ''}`}
                  style={{ '--pc': pc.color, '--pc-dark': pc.dark }}
                >
                  <span className="cb-score-rank">{i + 1}</span>
                  <span className="cb-score-name">
                    <PlayerDot color={pc.color} dark={pc.dark} tier={pc.tier} />
                    <FitText className="cb-score-name-text" translate="no">{s.name}</FitText>
                    {s.id === myId && <span className="game-player-you">YOU</span>}
                  </span>
                  <span className="cb-score-pts">
                    {iWon && s.id === gameOver.winnerId ? (
                      <CountUp to={s.score} />
                    ) : (
                      s.score
                    )}
                  </span>
                </div>
                );
              })}
            </div>
            </div>
            <div className="go-col cb-go-foot">
            <div className="game-over-actions">
              <RebirthReadyButton onGo={onLeave} className="is-compact" />
              {/* mp-audit MEDIUM #3: rematch is no longer host-only. Once the game is
                  over ANY remaining player can restart it (the server accepts a post-game
                  rematch from any seat), so a non-host is never stranded at game-over with
                  no way to play again — the dead "WAITING FOR HOST" cue is gone. Both
                  players hitting REMATCH is safe (the second reset is a no-op). */}
              {watchOnly ? (
                <p className="game-watch-note">WATCHING · IF THEY REMATCH YOU GET A SEAT</p>
              ) : (
                <button className="game-over-rematch" data-parade-again onClick={onRematch} disabled={rematchPending}>
                  {rematchPending ? 'STARTING...' : 'PLAY AGAIN'}
                </button>
              )}
              {offerMenu ? null : (
                <button
                  className="game-over-leave secondary"
                  onClick={onLeave}
                >
                  MENU
                </button>
              )}
              {offerMenu ? (
                <div className="game-over-offer">
                  <p className="game-over-offer-line">{`${MORE_MODES} MORE MODES WHERE THIS CAME FROM.`}</p>
                  <button type="button" className="game-over-offer-btn" onClick={onLeave}>
                    SEE ALL MODES
                  </button>
                </div>
              ) : null}
            </div>
            {/* SECOND ROW (feat/solo-endgame): one ghost button pointing at a DIFFERENT unlocked
                mode — the one played least — so game-over is a fork, not a loop back into the same
                mode. Renders nothing when everything else is still locked. */}
            <ClaimPrompt />
            {watchOnly ? null : <NearMiss mode="category-blitz" onPlay={onRematch} disabled={rematchPending} />}
            <TryModeRow current="category-blitz" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---- DURING A ROUND ----
  if (categoryRound) {
    const maxTimer = categoryRound.timerSeconds || 1;
    const ratio = Math.max(0, Math.min(1, timerSeconds / maxTimer));
    // Full bar while the countdown is up (timer hasn't started ticking yet).
    const displayRatio = showCountdown ? 1 : ratio;
    const timerColor =
      displayRatio > 0.6 ? '#2EFFE0' : displayRatio >= 0.3 ? '#FFE94A' : '#FF5C5C';
    const lowTime = !showCountdown && timerSeconds <= 5;
    const veryLowTime = !showCountdown && timerSeconds < 3;
    const others = roomPlayers.filter((p) => p.id !== myId);
    // TOP-N (Andy oct17 "switch 'name as many as you can' to TOP blank answers"): a category's list IS its top
    // answers, so the header reads "TOP 115" over PIZZA TOPPINGS. round_start carries `topN` (the list's size) and
    // `openList` (a NOT list, where any real noun scores = "TOP ∞ FAMILY-FRIENDLY ANSWERS" — Andy's label, so a blocked
    // word's miss reads as fair); an older server sends neither → "TOP ANSWERS".
    // (The solo YOUR BEST banner that sat above this is gone — Andy: "no need for 'your best' in category blitz".)
    const topN = categoryRound?.openList
      ? '∞'
      : Number.isFinite(categoryRound?.topN) && categoryRound.topN > 0 ? formatNum(categoryRound.topN) : 'ANSWERS';
    // Andy oct17 "label category too": round_start's `pack` id names the category's pack ("🎬 MOVIES") in front of TOP N.
    // A pack the picker doesn't offer (mythology, history ...) shows its id; no pack (older server) shows no label.
    const packId = typeof categoryRound?.pack === 'string' ? categoryRound.pack : '';
    const packMeta = packId ? packs.find((p) => p.id === packId) : null;
    // Label only, no pack emoji: the category's own emoji sticker sits right under it, two emojis read as clutter.
    const roundPack = packId ? (packMeta ? packMeta.label : packId.toUpperCase()) : '';
    // Who can reroll the category: the solo player, or the host in multiplayer.
    const canReroll = isSolo || isHost;
    const rerollsLeft = categoryRerolls ?? 0;
    // Reroll is only allowed in the round's opening window (server-enforced too);
    // after the first ~5s the button locks for the rest of the round. The server
    // is authoritative - this just mirrors it so the button looks right.
    const withinRerollWindow = !showCountdown && timerSeconds > maxTimer - 5;
    // Package A (Andy oct19): "TOP 115 ANSWERS"; YOUR ANSWERS counts once as 8/115 and lists the newest answer first.
    const hasTopN = !categoryRound?.openList && topN !== 'ANSWERS';

    return (
      <div className="game-wrap">
        {/* WINS: live running tally for this round (Blitz pays per round). No WPM pill — Category
            Blitz is turn-based, so typing speed there is meaningless (§2). */}
        {!hudInline && <WinsHudPill amount={winsTally} words={winsWords} showWpm={false} />}
        {/* !gameOver: dismiss the round-start countdown the instant the game ends, so it never
            co-renders over the Category Blitz results (see the Word Bomb site above). A watcher never sees it. */}
        {showCountdown && !gameOver && !watchOnly && (
          <CountdownOverlay
            /* the match-win banner once per GAME (round 1's countdown), only with a human rival */
            banner={(!categoryRound || (categoryRound.round || 1) <= 1) && hasHumanRival(roomPlayers, myId)
              ? <MatchWinBanner mode="category-blitz" />
              : null}
            onComplete={onCountdownDone}
            onStep={(step) => {
              // FIGHT beat on each Category Blitz round-start GO (cosmetic; fires at
              // input-live, no delay). CB stays silent by design, so no sfx here.
              if (step === 'GO!') {
                burst(window.innerWidth / 2, window.innerHeight / 2, {
                  count: 26, speed: 400, spread: Math.PI * 2, life: 0.7,
                });
              }
            }}
          />
        )}
        <div className={`game-stage game-stage--blitz${shake ? ' game-shake' : ''}`} data-heat={heatTier(streak.count)} ref={cbStageRef}>
          {juice && !isSolo && <OvertakeBanner banner={overtake} />}
          {/* Stable wrapper so the keyed hype popup mounts once per accept, not
              on every re-render amid the conditional siblings (see the Word Bomb
              note above). */}
          {/* The per-word HYPE moved to the FIELD (see the input row below) — as a stage-centred
              banner it was measured lying across the title, the prompt and a player card at once.
              The rarity tier pop that used to sit under it is gone too: the word landing shows the
              band ON the answer now, and a second announcement in the middle of the screen is the
              same event told twice, further from the thing it is about. */}
          <div className="game-header">
            {/* The sound control sits beside the title, not beside LEAVE (Andy oct19 "putting music right next to it is
                not a good idea"): on a phone it opens the controls row on the left, clear of LEAVE, the TOP N line and the
                fixed WINS pill. Still the header cluster, never a fixed orphan. */}
            <div className="cb-title-row">
              <div className="game-title">
                <SprayReveal>CATEGORY BLITZ</SprayReveal>
              </div>
              {audioSlot}
            </div>
            <div className="game-header-right">
              {hudInline && !watchOnly && <WinsHudPill amount={winsTally} words={winsWords} showWpm={false} inline />}
              <div className="game-meta">
                {isSolo ? (
                  <span className="game-meta-round">SOLO</span>
                ) : (
                  <span className="game-meta-round">
                    ROUND {categoryRound.round}/{categoryRound.totalRounds || TOTAL_CATEGORY_ROUNDS}
                  </span>
                )}
              </div>
              {watchOnly ? <WatchPill /> : null}
              <WatchersChip n={watchers} />
              <button className="game-leave-btn" onClick={onLeave}>
                LEAVE
              </button>
            </div>
          </div>

          {/* Non-host notice when the host rerolls the category on everyone. */}
          {rerollNotice && (
            <div className="cb-reroll-notice">HOST REROLLED — NEW CATEGORY</div>
          )}

          {/* Two-zone responsive layout: hero + action (main) | live state (rail).
              Collapses to a single stack on phones/tablets via the .cb-round grid.
              CB-only wrapper, so Word Bomb layouts are untouched. */}
          <div className="cb-round">
            <div className="cb-round-main">

          <div className="cb-category-label">
            {roundPack && <><span className="cb-pack-tag">{roundPack} ·</span>{' '}</>}
            <span className="cb-topline">
              TOP <span className="cb-topn">{topN}</span>{hasTopN && <> <span className="cb-topword">ANSWERS</span></>}
            </span>
            {categoryRound?.openList && <>{' '}<span className="cb-topline">FAMILY-FRIENDLY ANSWERS</span></>}
          </div>
          <div className={`cb-category-display${cbCat && cbCatFit === cbCat ? ' cb-cat-fit' : ''}`} ref={cbCatRef}>
            {/* Sprays the category name on each new round/reroll (re-keyed by the
                category text so the reveal replays). The box itself appears
                normally - only the paint sweeps on. */}
            {/* The category's emoji sticker (display-only, data/categoryEmoji.js) slapped on the
                box's top-left corner — re-keyed so it pops in again on each new category. */}
            {emojiFor(categoryRound.category) && (
              <span key={`e-${categoryRound.category}`} className="cb-cat-emoji" aria-hidden="true">
                {emojiFor(categoryRound.category)}
              </span>
            )}
            <SprayReveal key={categoryRound.category} duration={780}>
              {(categoryRound.category || '').toUpperCase()}
            </SprayReveal>
            {/* Mascot sitting on the box's edge, legs dangling over the border. */}
            <div className="cb-cat-mascot">
              <Mascot pose={cbMascotPose} emote={cbEmote} size={50} />
            </div>
          </div>

          {/* Format hint: one sample answer so players see the EXPECTED SHAPE
              (word / phrase / fragment) of a valid answer. DISPLAY-ONLY - it is
              never submitted, validated, scored, or pre-filled into the input. */}
          {exampleFor(categoryRound.category) && (
            <div className="cb-category-example">
              e.g. {exampleFor(categoryRound.category)}
            </div>
          )}

          {/* Reroll: swap this category for another of the same tier. Host-only
              in multiplayer; free (within the per-game limit) in solo. Disabled
              when none remain (dashed-outline disabled style) or mid-countdown. */}
          {canReroll && (
            <div className="cb-reroll-row">
              <button
                className="cb-reroll-btn"
                onClick={() => { sound.whoosh(); onRerollCategory(); }}
                disabled={rerollsLeft <= 0 || !withinRerollWindow || rerollPending}
                title={
                  rerollsLeft <= 0
                    ? 'No rerolls left this game'
                    : !withinRerollWindow
                    ? 'Rerolls are only allowed at the start of a round'
                    : undefined /* clutter pass: the enabled button's own NEW CATEGORY text says it */
                }
              >
                NEW CATEGORY ({rerollsLeft})
              </button>
            </div>
          )}

          <div className="game-timer-row">
            <div className={`game-timer-track${lowTime ? ' urgent' : ''}`}>
              <div
                className="game-timer-fill"
                style={{ transform: `scaleX(${displayRatio})`, background: timerColor }}
              />
            </div>
            <div className={`game-timer-num${veryLowTime ? ' shake' : ''}`} translate="no">
              {timerSeconds}s
            </div>
          </div>

          <div className="game-input-row">
            {/* Personal hype streak, floats above the input (pointer-events:none). */}
            {/* The HITS badge steps aside while a rare word's landing is up (they share the strip
                above the field) — one finite WAAPI fade, see cbComboHostRef. */}
            <div className="cb-combo-host" ref={cbComboHostRef}>
              <ComboMeter count={streak.count} brk={streak.brk} />
            </div>
            {/* THE ANSWER ITSELF REACTS — the same landing Word Bomb uses, in the same place
                relative to the field. Rarity is an event wherever a word lands, not a Word Bomb
                feature. */}
            {/* ONE REACTION SLOT — see the Word Bomb note. */}
            <div className="wb-react" ref={cbReactRef} aria-hidden="true">
              {/* ONE reaction per word — see the Word Bomb note (and its LIGHT SLOT). */}
              {ulReveal && <Suspense fallback={null}><UnlistedStamp rv={ulReveal} reduced={goReduce} /></Suspense>}
              {hypeKey > 0 && !gameOver && cbSlot.showHype && !ulReveal
                && <HypePopup key={hypeKey} tier={heatTier(streak.count)} />}
              {cbLanding && cbSlot.main === 'lucky' && (
                <LuckyBurst key={`lucky-${cbLanding.key}`} mult={cbSlot.luckyMult} />
              )}
              {cbLanding && cbSlot.showLanding && !ulReveal && (
                <WordLanding
                  key={cbLanding.key}
                  word={cbLanding.word}
                  band={cbLanding.band}
                  wins={cbLanding.wins}
                  secret={cbLanding.secret}
                  reduced={goReduce}
                />
              )}
              {/* No SlotTags line in Blitz: one reaction per answer, nothing stacked under it. */}
              <TierSlam count={streak.count} outranked={cbSlot.main !== 'hype'} />
              <GemPop reduced={goReduce} />
            </div>
            {/* Near-miss callout for a late accepted answer (pointer-events:none). */}
            {clutchCall && (
              <ClutchCallout
                key={clutchCall.key}
                seconds={clutchCall.seconds}
                tier={clutchCall.tier}
              />
            )}
            {/* Per-letter submit physics (accept pop / reject scatter). The reject
                scatter REPLACES the input-shake, so the input below no longer
                applies it - one coherent miss reaction. pointer-events:none. */}
            {cbSubmitLetters && (
              <SubmitLetters
                key={cbSubmitLetters.key}
                text={cbSubmitLetters.text}
                mode={cbSubmitLetters.mode}
              />
            )}
            {watchOnly ? (
              /* SPECTATE: a watcher has no seat - one static line where the answer field would be */
              <div className="game-watch-bar" data-testid="watch-bar">YOU&apos;RE WATCHING · A SEAT OPENS IF THEY REMATCH</div>
            ) : (
              <>
                <DraftInput
                  store={cbDraft}
                  inputRef={inputRef}
                  className={`game-input${checkingAnswer ? ' cb-checking' : ''}`}
                  type="text"
                  onDraftChange={(value) => {
                    const prev = cbDraft.get();
                    noteTypedLetters(prev, value, 'category-blitz'); // v11: LETTERS fill the bar (batched)
                    // Soft key tick on actual character entry (parity with Word Bomb).
                    if (value.length > prev.length) sound.keystroke();
                    setDraft(value);
                  }}
                  onKeyDown={handleKeyDown}
                  disabled={showCountdown}
                  aria-label="Type an answer for the category"
                  placeholder="NAME ONE…"
                  maxLength={32}
                  autoComplete="off"
                  spellCheck="false"
                />
                <button className="game-send-btn" onClick={submit}>
                  SEND
                </button>
              </>
            )}
            {/* Stable wrapper: mount the keyed "+1" once per accept (see above). */}
            <div style={{ display: 'contents' }}>
              {hypeKey > 0 && <FloatingScore key={hypeKey} />}
            </div>
            {/* ONE-TIME first-game spotlight — only once the countdown is done and you can type. */}
            {gameSpot && !showCountdown && !watchOnly && (
              <Spotlight
                targetSelector=".game-input"
                caption="NAME SOMETHING IN THE CATEGORY"
                // Same text-aware placement as Word Bomb (fine-tune oct2): the caption printed over
                // the CATEGORY card — the one thing the player must read.
                avoidTextIn=".game-wrap"
                onDismiss={dismissGameSpot}
                dim={false} // as above — /category-blitz/play lands straight on this board
              />
            )}
          </div>

          {/* (Pre-STEP 9: shown while the AI judge ran. Blitz is list-only now, so the server never sends ai_check;
              kept for an old server.) A subtle "checking…"
              chip instead of the previous result toast; it clears the instant the
              answer_result lands and the normal accept/reject toast plays. */}
          {checkingAnswer ? (
            <div className="game-toast cb-checking-toast" aria-live="polite">
              checking
              <span className="cb-checking-dots" aria-hidden="true">
                <i>.</i>
                <i>.</i>
                <i>.</i>
              </span>
            </div>
          ) : (
            // Rejects only (Andy oct15 "dont overcrowd it"): an accepted answer already lands on the
            // field and joins YOUR ANSWERS, so a third "NICE!" telling of it was clutter.
            lastWordResult && !lastWordResult.accepted && (
              <div className="game-toast rejected">
                {rejectionMessage(lastWordResult.reason, { isCategory: true, message: lastWordResult.message })}
              </div>
            )
          )}

            </div>
            {/* ---- Side rail: live state (your answers + opponents) ---- */}
            {/* A WATCHER (dec12) has no answers to list: the rail is THE RACE alone, every player in it. */}
            <div className={`cb-round-side${watchOnly ? ' is-watch' : ''}`}>

          {watchOnly ? null : (
          <div className="cb-my-answers">
            <div className="cb-answers-head">
              <span className="cb-section-label">YOUR ANSWERS</span>
              {/* the round's running total, ONCE (it used to read "(8)" and a big 8): found / the list's size */}
              <span className="cb-answers-count" key={`n${myAnswers.length}`}>
                {myAnswers.length}{hasTopN && <span className="cb-answers-of">/{topN}</span>}
              </span>
            </div>
            {/* Newest FIRST, so the answer you just typed is always on screen. Keys stay with each answer, so only the
                new chip animates in. */}
            <div className="cb-answers-list" translate="no" ref={cbAnswersRef}>
              {myAnswers.length === 0 ? (
                <span className="game-used-empty">GO! TYPE ANYTHING THAT FITS</span>
              ) : (
                myAnswers.map((answer, i) => (
                  <span key={`${answer}-${i}`} className="cb-answer-chip" style={{ order: myAnswers.length - i }}>
                    {answer.toUpperCase()}
                  </span>
                ))
              )}
            </div>
          </div>
          )}

          {juice && !isSolo && (
            <RaceStrip race={race} myId={myId} all={!!watchOnly} roundKey={categoryRound?.round} colorOf={raceColorOf} />
          )}
          {/* Opponents' live progress - hidden in solo (there are none). */}
          {!isSolo && !juice && (
            <div className="cb-progress">
              <div className="cb-section-label">OTHER PLAYERS</div>
              {others.length === 0 ? (
                <span className="game-used-empty">NO OTHER PLAYERS</span>
              ) : (
                others.map((p) => {
                  const pc = resolvePlayerColor(playerColors, p.id);
                  return (
                  <div
                    key={p.id}
                    className="cb-progress-row"
                    style={{ '--pc': pc.color, '--pc-dark': pc.dark }}
                  >
                    <span className="cb-progress-name">
                      <PlayerDot color={pc.color} dark={pc.dark} tier={pc.tier} />
                      <FitText className="cb-progress-name-text" translate="no">{p.name}</FitText>
                    </span>
                    <span className="cb-progress-count">
                      {playerProgress[p.id] || 0}
                      <span className="cb-progress-unit">
                        {' '}{(playerProgress[p.id] || 0) === 1 ? 'answer' : 'answers'}
                      </span>
                    </span>
                  </div>
                  );
                })
              )}
            </div>
          )}

            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---- BETWEEN ROUNDS: results + countdown ----
  if (roundResults) {
    return (
      <div className="game-wrap">
        {!showcase && <Mascot pose={cbMascotPose} size={110} className="game-mascot" />}
        <div className="game-stage">
          <div className="game-header">
            <div className="game-title">
              <SprayReveal>CATEGORY BLITZ</SprayReveal>
            </div>
            <div className="game-header-actions">
              {watchOnly ? <WatchPill /> : null}
              <WatchersChip n={watchers} />
              {audioSlot}
              <button className="game-leave-btn" onClick={onLeave}>
                LEAVE
              </button>
            </div>
          </div>

          <div className="cb-round-results">
            <div className="cb-results-title">
              <SprayReveal key={roundResults.round}>
                ROUND {roundResults.round} RESULTS
              </SprayReveal>
            </div>
            <div className="cb-results-category">
              <SprayReveal key={roundResults.round} delay={140}>
                {(roundResults.category || '').toUpperCase()}
              </SprayReveal>
            </div>

            {showcase && (
              <ShowcaseBoard results={roundResults} totals={categoryTotals} myId={myId} sound={sound} PlayerDot={PlayerDot}
                colorOf={(id) => resolvePlayerColor(playerColors, id)} breakMs={breakTotalMs} MissedAnswers={MissedAnswers}
                breakMascot={<Mascot pose={cbMascotPose} size={72} className="sc-break-mascot" />} />
            )}
            {juice && !showcase && (
              <RevealBoard results={roundResults} myId={myId} colorOf={(id) => resolvePlayerColor(playerColors, id)}
                totals={categoryTotals} sound={sound} PlayerDot={PlayerDot} formatNum={formatNum} />
            )}
            {!juice && !showcase && (roundResults.playerResults || []).map((pr) => {
              const pc = resolvePlayerColor(playerColors, pr.id);
              return (
              <div
                key={pr.id}
                className="cb-result-player"
                style={{ '--pc': pc.color, '--pc-dark': pc.dark }}
              >
                <div className="cb-result-head">
                  <span className="cb-result-name">
                    <PlayerDot color={pc.color} dark={pc.dark} tier={pc.tier} />
                    <FitText className="cb-result-name-text" translate="no">{pr.name}</FitText>
                    {pr.id === myId && <span className="game-player-you">YOU</span>}
                  </span>
                  <span className="cb-result-scores">
                    <span className="cb-result-round">+{formatNum(pr.roundScore)}</span>
                    <span className="cb-result-total">
                      {formatNum(categoryTotals[pr.id] != null ? categoryTotals[pr.id] : pr.roundScore)} TOTAL
                    </span>
                  </span>
                </div>
                <div className="cb-result-answers" translate="no">
                  {pr.answers.length === 0 ? (
                    <span className="game-used-empty">NO ANSWERS</span>
                  ) : (
                    pr.answers.map((answer, i) => (
                      <span key={`${answer}-${i}`} className="cb-answer-chip">
                        {answer.toUpperCase()}
                      </span>
                    ))
                  )}
                </div>
              </div>
              );
            })}

            {!showcase && (roundResults.sampleAnswers || []).length > 0 && (
              <MissedAnswers key={roundResults.round} answers={roundResults.sampleAnswers} />
            )}
          </div>

          <div className="cb-next-round">
            {roundResults.round >= (roundResults.totalRounds || TOTAL_CATEGORY_ROUNDS) ? 'FINAL SCORES' : 'NEXT ROUND'}
            {' IN '}<span translate="no">{breakShown}</span>{breakShown === 1 ? ' SECOND...' : ' SECONDS...'}
          </div>
        </div>
      </div>
    );
  }

  // Brief gap between game_started and the first round_start.
  return (
    <div className="game-wrap">
      <div className="game-loading">STARTING ROUND...</div>
    </div>
  );
}
