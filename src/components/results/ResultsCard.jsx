// results/ResultsCard.jsx — the v2 RESULTS / K.O. card (claude/mockups/v2/Results.dc.html; SEASON2-QUEUE 9b):
// "one big placement, tally counts up line by line, the multiplier chain shown once, PLAY AGAIN big. Every win credited
// must appear as its own line (no unexplained wins). Replaces the old 'where your wins came from' breakdown."
//
//   HERO      the placement, huge (#1 / #3/6), a WIN stamp on #1 (none on a loss), the trophy / medal / skull (SVG art), the best
//             word; on a loss the PAUSE-TO-LEARN hold (a word that would have worked) sits under it.
//   TALLY     WORDS · LETTERS → +XP (LV bar, "LV +N") → WINS: BASE × ×M = +N with the chain chips → one line per bonus
//             (WINNER BONUS ×1.5, SECRET FIND, …) → +GEMS → TOTAL WINS. Lines reveal in turn and count up.
//   PLAYERS   the table by placement, YOU marked.
//   EXITS     MENU + a big PLAY AGAIN (the old REMATCH / LEAVE: same handlers, same pending state).
//
// DISPLAY ONLY: every number is one the game already paid (resultsModel.js). The count-up is ONE rAF loop writing
// textContent (no React render per frame); reveals are finite WAAPI one-shots (kit/motion.js — transform/opacity,
// will-change only while playing). REDUCE MOTION lands every line at its final value at once. A tap on the card
// fast-forwards. Nothing loops (the mockup's spinning rays, glowing own row and pulsing button are one-shots here).
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatNum, formatMultExact, formatShort, formatStatRate } from '../../format';
import { rollDigits, ROLL_MS } from '../../juice/rollDigits.js';
import { heatTier } from '../../juice/ladder';
import KitIcon from '../kit/KitIcon.jsx';
import GainLayer from '../gains/GainLayer.jsx';
import { countMs, BUMP_MS, BUMP_SCALE } from '../gains/gainPlan.js';
import { getWins, minWordsFor } from '../../progress/wins';
import { kitPlay } from '../kit/motion.js';
import { reduceMotion } from '../../lib/reduceMotion';
import { GemIcon, GemsEarnedLine, useGems } from '../gems/Gems';
import ContractDoneLine from '../contracts/ContractDoneLine.jsx';
import { tallyLines, chainOf, stampFor } from './resultsModel.js';
import '../kit/tokens.css';
import './ResultsCard.css';
import { castFor, heroById, castSrc, hasPose, castFrames } from '../../cast/cast.js';
import AvatarFrame from '../../cast/AvatarFrame.jsx';
import CastArt from '../../cast/CastArt.jsx';
import FitText from '../kit/FitText.jsx';
import { END_SLAM } from './endSlam.js';

// THE PROGRESS PARADE (progression phase 1): XP · quests · contract · league, then the nudge — its own lazy chunk
export const loadResultsParade = () => import('./ResultsParade.jsx');
const ResultsParade = lazy(loadResultsParade);

const mx = (m) => `×${formatMultExact(m)}`;
// END SLAM (?endslam=1): the arithmetic the slam card keeps behind SEE BREAKDOWN — landed at its final values, never rolled
const RECEIPT = '.rs2-stats, .rs2-xp, .rs2-wins, .rs2-bonus, .rs2-contract';
const inReceipt = (n) => END_SLAM && !!n.closest(RECEIPT);
const CHIP_TONES = ['#D88BFF', '#FFC23D', '#2EFFE0', '#FF3D7F', '#FFE94A', '#B04BFF'];

// timeline (ms) — the mockup's beats, compressed a little
const T = { stats: 350, xp: 900, wins: 1900, step: 520, count: 520 };
// reveals come in from ABOVE / the LEFT: a transform below the card's bottom edge would count as scrollable overflow
// for the length of the animation (the card must never scroll, even mid-tally)
const RISE = [{ transform: 'translateY(-22px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }];
const SLAM = [{ transform: 'scale(1.8) rotate(-8deg)', opacity: 0 }, { transform: 'scale(.88) rotate(-2deg)', opacity: 1, offset: 0.55 }, { transform: 'scale(1.06) rotate(-3deg)', offset: 0.75 }, { transform: 'scale(1) rotate(-3deg)', opacity: 1 }];
const STAMP = [{ transform: 'scale(2) rotate(4deg)', opacity: 0 }, { transform: 'scale(.9) rotate(-14deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(-12deg)', opacity: 1 }];
const DROP = [{ transform: 'translateY(-90px) rotate(-14deg)', opacity: 0 }, { transform: 'translateY(8px) rotate(4deg)', opacity: 1, offset: 0.6 }, { transform: 'translateY(-4px) rotate(-2deg)', offset: 0.8 }, { transform: 'translateY(0) rotate(0)', opacity: 1 }];
const CHIP = [{ transform: 'scale(0) rotate(-10deg)', opacity: 0 }, { transform: 'scale(1.3) rotate(4deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(0)', opacity: 1 }];
const POP = [{ transform: 'translateY(-20px) scale(.3) rotate(-12deg)', opacity: 0 }, { transform: 'translateY(-8px) scale(1.35) rotate(4deg)', opacity: 1, offset: 0.3 }, { transform: 'translateY(-4px) scale(1) rotate(-6deg)', opacity: 1 }];
// LAND / PULSE never push DOWN past where the node rests (the card must not scroll even mid-animation: a transform
// below the bottom edge is scroll overflow) — up and in only; the PLAY AGAIN pulse grows from its bottom edge.
const LAND = [{ transform: 'translate(0,0)' }, { transform: 'translate(-4px,-6px) scale(1.02)', offset: 0.35 }, { transform: 'translate(0,0) scale(1)' }];
const PULSE = [{ transform: 'scale(1)' }, { transform: 'scale(1.05)', offset: 0.5 }, { transform: 'scale(1)' }];
const SLIDE = [{ transform: 'translateX(-40px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }];
const BUMP = [{ transform: 'scale(1)' }, { transform: `scale(${BUMP_SCALE})`, offset: 0.4 }, { transform: 'scale(1)' }];
// THE END (art run oct16, Andy: "END on the best-word slam (I love that)"): once the tally has landed, the best word
// slams down last — the final beat of the card.
const BEST_SLAM = [{ transform: 'scale(2.6) rotate(-9deg)', opacity: 0 }, { transform: 'scale(.86) rotate(1deg)', opacity: 1, offset: 0.55 }, { transform: 'scale(1.07) rotate(-1deg)', offset: 0.78 }, { transform: 'scale(1) rotate(0)', opacity: 1 }];
// YOUR CHARACTER's moment: painted confetti thrown from a win, dizzy stars popping round a K.O. (finite one-shots;
// the confetti rests invisible, the stars rest where they land)
const CHAR_CONFETTI = Array.from({ length: 12 }, (_, i) => {
  const a = (-90 + ((i * 53) % 170) - 85) * (Math.PI / 180);
  const r = 70 + ((i * 41) % 60);
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r, fall: 70 + ((i * 31) % 60), spin: (i % 2 ? 1 : -1) * (200 + ((i * 47) % 260)), art: (i * 5) % 16 };
});
const confettiThrow = (c) => [
  { transform: 'translate(0, 0) rotate(0deg) scale(.5)', opacity: 1 },
  { transform: `translate(${c.dx}px, ${c.dy}px) rotate(${c.spin * 0.5}deg) scale(1)`, opacity: 1, offset: 0.45 },
  { transform: `translate(${c.dx * 1.2}px, ${c.dy + c.fall}px) rotate(${c.spin}deg) scale(.9)`, opacity: 0 },
];
// THE IMPACT FRAME (Andy oct16 "the KO and win can maybe have an impact frame (like a flash)"): the frame the character
// lands, the hero box hard-flashes (on → hold → fade), the painted burst pops behind it, the box jolts once
const IMPACT_AT = 480; // the DROP reveal (data-at 150, 550 ms) touches down at its 60% key
const FLASH = [{ opacity: 0 }, { opacity: 1, offset: 0.03 }, { opacity: 1, offset: 0.34 }, { opacity: 0.45, offset: 0.4 }, { opacity: 0.3, offset: 0.55 }, { opacity: 0 }];
const BURST = [{ transform: 'scale(.3) rotate(-25deg)', opacity: 1 }, { transform: 'scale(1.2) rotate(6deg)', opacity: 1, offset: 0.3 }, { transform: 'scale(1.25) rotate(9deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1.5) rotate(14deg)', opacity: 0 }];
const JOLT = [{ transform: 'translate(0, 0)' }, { transform: 'translate(-6px, 4px)', offset: 0.2 }, { transform: 'translate(5px, -3px)', offset: 0.45 }, { transform: 'translate(-2px, 1px)', offset: 0.7 }, { transform: 'translate(0, 0)' }];
const DIZZY = [{ transform: 'scale(0) rotate(-120deg)', opacity: 0 }, { transform: 'scale(1.25) rotate(20deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(0deg)', opacity: 1 }];

// ART PIPELINE (Andy oct13): the trophy + XP hex are ChatGPT art cut by scripts/cutout-art.py (public/results/).
function Trophy() {
  return <img src="/results/trophy.webp" alt="" aria-hidden="true" draggable="false" />;
}
function Skull() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <path d="M60 10 C30 10 15 32 17 56 C18 68 25 75 30 79 V93 C30 99 34 103 40 103 H80 C86 103 90 99 90 93 V79 C95 75 102 68 103 56 C105 32 90 10 60 10 Z" fill="#F4EAFF" stroke="#000" strokeWidth="5" strokeLinejoin="round" />
      <path d="M80 18 C94 28 100 42 98 56 C97 66 92 72 86 76 V93 C86 97 84 99 80 99 H74 C80 90 82 74 84 60 C86 42 84 28 80 18 Z" fill="#c9b8e8" />
      <path d="M60 10 L56 22 L64 29 L58 39" fill="none" stroke="#000" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
      <ellipse cx="43" cy="55" rx="12" ry="13" fill="#0d0618" stroke="#000" strokeWidth="3" />
      <ellipse cx="77" cy="55" rx="12" ry="13" fill="#0d0618" stroke="#000" strokeWidth="3" />
      <path d="M38 50 L48 60 M48 50 L38 60 M72 50 L82 60 M82 50 L72 60" stroke="#FF3D7F" strokeWidth="4" strokeLinecap="round" />
      <path d="M60 66 L54 79 H66 Z" fill="#0d0618" stroke="#000" strokeWidth="3" strokeLinejoin="round" />
      <path d="M30 86 H90" stroke="#000" strokeWidth="4" />
      <path d="M46 86 V103 M60 86 V103 M74 86 V103" stroke="#000" strokeWidth="4" />
      <path d="M30 36 C33 26 40 19 49 16" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}
/**
 * THE CARD'S ART, for the near-the-end preload (dec18 perf/results-preload, Andy "load what's necessary first"): every image
 * the card paints in its first second, for BOTH outcomes (the end is near, not decided), biggest-on-screen first — your
 * character's WIN + K.O. poses and HERO, the impact bursts (+ the game screen's loss burst), the WINS icon, then the
 * confetti / dizzy stars, the trophy and the XP hex, then every other seat's head. Same rules as the render below (castFor / seatHeroes / castSrc), so the
 * preload asks for exactly the URLs the card will.
 */
export function resultsCardArt(myId, otherIds = [], seatHeroes = null) {
  const mine = castFor(myId, true);
  const urls = [castSrc(mine.id, 'win'), castSrc(mine.id, 'ko'), castSrc(mine.id, 'hero'), '/fx/burst-win.webp', '/fx/burst-ko.webp', '/icons/wins.webp', '/fx/burst-loss.webp'];
  for (const c of CHAR_CONFETTI) urls.push(`/stage/fx/confetti-${c.art}.webp`);
  for (let i = 0; i < 3; i++) urls.push(`/stage/fx/dizzy-${i}.webp`);
  urls.push('/results/trophy.webp', '/results/xp-hex.webp');
  for (const id of otherIds) urls.push(castSrc(((seatHeroes && heroById(seatHeroes.get(id))) || castFor(id)).id, 'hero'));
  return [...new Set(urls)];
}

function XpHex() {
  return <img src="/results/xp-hex.webp" className="rs2-xphex" alt="" aria-hidden="true" draggable="false" />;
}

/** A number the tally counts up to: data-to / data-at / data-ms drive the loop; the text starts at the final value
 *  (so a no-JS / reduce-motion render is already right) and the loop rewinds it to 0 on mount. */
function N({ to, at, ms = T.count, prefix = '', className = '' }) {
  return (
    <span className={`rs2-n ${className}`} data-to={to} data-at={at} data-ms={ms} data-pre={prefix}>
      {prefix}{formatNum(to)}
    </span>
  );
}

/**
 * @param {object} p
 * @param {React.Ref} p.cardRef     the card root (GameScreen's fit check + tap-to-skip)
 * @param {boolean} p.iWon
 * @param {number}  p.place / p.of   my placement / seats
 * @param {string}  p.winnerName
 * @param {string}  p.modeLabel      'WORD BOMB'
 * @param {{words:number, letters:number, best:string}} p.me
 * @param {{gained:number|null, from:{level,frac}, to:{level,frac}}} p.xp
 * @param {object}  p.ledger         readPayoutLedger()
 * @param {number}  p.wordsWins      the run's per-word wins
 * @param {Array}   p.bonusLines     the run's named bonus credits
 * @param {number}  p.gemsSince      the gems ledger mark for this game
 * @param {Array}   p.table          placementOrder() rows (+ me flag)
 * @param {React.ReactNode} p.learn  the PAUSE-TO-LEARN hold (loss)
 * @param {React.ReactNode} p.actions the exits row (PLAY AGAIN / MENU / offer)
 * @param {React.ReactNode} p.lead    rebirth-ready: its own line over MENU + the extras on a PC (dec24: inside the extras box it got
 *                                     ~176px at 1093 and wrapped to four lines)
 * @param {React.ReactNode} p.extras  claim prompt, near miss, try-a-mode
 * @param {boolean} p.parade        the PROGRESS PARADE after the tally (quests / contract / league + the nudge)
 */
export default function ResultsCard({ cardRef, split = null, peakStreak = 0, iWon, place, of, winnerName = '', modeLabel = 'WORD BOMB', me, xp, ledger, wordsWins = 0, bonusLines = [], gemsSince = 0, table = [], learn = null, actions = null, lead = null, extras = null, seatHeroes = null, parade = true, cornerSlot = null }) {
  const local = useRef(null);
  const root = cardRef || local;
  const [receipt, setReceipt] = useState(!END_SLAM); // END SLAM: the breakdown waits for a tap
  // ONE drawing (the mockup's 1366×657 sheet) scaled by --rs-k to the window; a phone gets its own stack.
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 700);
  useLayoutEffect(() => {
    const fit = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setNarrow(w <= 700);
      // a portrait tablet (dec12) draws the TALL 940u sheet (ResultsCard.css PORTRAIT TABLET); everything else the 1366×657 one
      const tall = w > 700 && h > w;
      const k = tall ? Math.max(0.5, Math.min((w - 24) / 940, (h - 24) / 1120)) : Math.max(0.5, Math.min((w - 24) / 1366, (h - 24) / 657));
      if (root.current) root.current.style.setProperty('--rs-k', k.toFixed(4));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const gemsBal = useGems();
  // NIGHT oct8 #3: the WINS wallet — the balance BEFORE this round (the round's wins are already paid), counted up to
  // the real balance when the WINS EARNED particles land on it (GainLayer). Read once per card.
  const winsNow = useRef(null);
  if (winsNow.current == null) winsNow.current = Math.max(0, Number(getWins()) || 0);
  const gainRef = useRef(null);
  const winsWalletRef = useRef(null);
  const winsNumRef = useRef(null);
  const { lines, total } = tallyLines({ wordsWins, bonusLines, ledger });
  // a credit that lands just AFTER the card mounts (the game's QUEST DONE line — questsLive settles on the game's end event)
  // is a new tally line: the wallet's end moves with it, its start does not (both read from the totals, never storage)
  const totalAtMount = useRef(null);
  if (totalAtMount.current == null) totalAtMount.current = Math.max(0, total);
  const winsEnd = winsNow.current + Math.max(0, total - totalAtMount.current);
  const winsStart = Math.max(0, winsNow.current - totalAtMount.current);
  const live = useRef({ winsEnd, total });
  live.current = { winsEnd, total };
  const lateRef = useRef(null); // schedules a tally line that arrived after mount into the running tally
  const chain = chainOf(ledger, wordsWins, split);
  const stamp = stampFor(place, iWon);
  const bestWord = `${me.best || ''}`.toUpperCase();
  const lvGain = xp && xp.to && xp.from ? Math.max(0, Math.floor(xp.to.level) - Math.floor(xp.from.level)) : 0;
  const xpGained = xp && Number.isFinite(xp.gained) ? Math.max(0, xp.gained) : null;
  const perLetter = xpGained != null && me.letters > 0 ? xpGained / me.letters : 0;
  // R2 oct8 #2: SEASON 2 pays 0 XP for game letters (XP comes from menu keys) — a "+0" XP block with an idle bar is
  // noise, and its height is what pushed a two-bonus WIN tally into the PLAY AGAIN footer at 1366×657. Shown only
  // when it has something to say (XP gained, a level gained, or an unknown total).
  const showXp = !(xpGained === 0 && lvGain === 0);
  // the beats after WINS: one per bonus line, then gems, then the total
  const tWords = T.wins + 220 + chain.chips.length * 220;
  const tBonus = (i) => tWords + T.step * (i + 1);
  const bonusCount = lines.length - 1;
  // END SLAM: the total lands right after the WIN stamp (the receipt it sums is behind the tap), then flies to the wallet
  const tGems = END_SLAM ? 650 : tBonus(bonusCount) + 80;
  const tTotal = END_SLAM ? 800 : tGems + T.step;
  const tEnd = tTotal + T.count;

  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const nums = [...el.querySelectorAll('.rs2-n')].filter((n) => !inReceipt(n));
    const reveals = [...el.querySelectorAll('[data-rv]')].filter((n) => !inReceipt(n));
    // END SLAM: PLAY AGAIN is the first focus (Enter / Space plays again)
    if (END_SLAM) { const again = el.querySelector('.game-over-rematch'); if (again) again.focus({ preventScroll: true }); }
    const winsN = winsNumRef.current;
    const winsFinal = () => { if (winsN) winsN.textContent = formatShort(live.current.winsEnd); };
    if (reduceMotion()) {
      winsFinal();
      el.dataset.tally = 'done';
      return undefined;
    }
    el.dataset.tally = 'run';
    for (const r of reveals) r.classList.add('rs2-pending');
    const timers = [];
    const done = new Set();
    const fire = (node) => {
      if (done.has(node)) return;
      done.add(node);
      node.classList.remove('rs2-pending');
      const k = node.dataset.rv;
      const frames = k === 'best' ? BEST_SLAM : k === 'slam' ? SLAM : k === 'stamp' ? STAMP : k === 'drop' ? DROP : k === 'chip' ? CHIP : k === 'pop' ? POP : k === 'slide' ? SLIDE : RISE;
      const dur = k === 'best' ? 520 : k === 'slam' || k === 'drop' ? 550 : k === 'chip' ? 300 : k === 'pop' ? 500 : k === 'stamp' ? 400 : 350;
      kitPlay(node, frames, { duration: dur, easing: 'cubic-bezier(.2,1.2,.4,1)', fill: 'backwards' });
    };
    for (const r of reveals) timers.push(setTimeout(() => fire(r), Number(r.dataset.at) || 0));
    // the character lands (~150 + 550 ms): throw the confetti / pop the dizzy stars
    el.querySelectorAll('.rs2-char-cf').forEach((n, i) => kitPlay(n, confettiThrow(CHAR_CONFETTI[i]), { duration: 900 + (i % 4) * 70, delay: 640 + (i % 5) * 25, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'backwards' }));
    kitPlay(el.querySelector('.rs2-impact'), FLASH, { duration: 360, delay: IMPACT_AT, easing: 'linear', fill: 'backwards' });
    const burst = el.querySelector('.rs2-impact-burst');
    kitPlay(burst, BURST, { duration: 700, delay: IMPACT_AT - 20, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' });
    kitPlay(el.querySelector('.rs2-hero-in'), JOLT, { duration: 200, delay: IMPACT_AT, easing: 'linear' });
    el.querySelectorAll('.rs2-dizzy-s').forEach((n, i) => kitPlay(n, DIZZY, { duration: 420, delay: 720 + i * 110, easing: 'cubic-bezier(.2,1.3,.4,1)', fill: 'backwards' }));
    const land = (sel, at) => timers.push(setTimeout(() => { const n = el.querySelector(sel); if (n) kitPlay(n, LAND, { duration: 320, easing: 'cubic-bezier(.2,1.5,.4,1)' }); }, at));
    land('.rs2-xp', T.xp + 200 + T.count * 2);
    land('.rs2-wins', tWords + T.count);
    land('.rs2-gems', tGems + T.count);
    timers.push(setTimeout(() => { const b = el.querySelector('.game-over-rematch'); if (b) kitPlay(b, PULSE, { duration: 500, easing: 'ease-in-out' }); }, tEnd + 200));
    // THE GAIN (NIGHT oct8 #3): once WINS EARNED has counted, its wins fly from the total into the WINS wallet; the
    // wallet rolls from the FIRST landing and bumps on every landing
    let rolled = false;
    {
      timers.push(setTimeout(() => {
        const src = el.querySelector('.rs2-total-num');
        if (!(live.current.total > 0) || !src || !gainRef.current) { winsFinal(); return; }
        const r = src.getBoundingClientRect(); // once, when the flight starts (never per frame)
        gainRef.current.measure();
        gainRef.current.gain({
          from: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
          amount: live.current.total,
          // ROLLING DIGITS (design research move 11): the wallet rolls to its new balance on the first landing
          onFirstLand: () => { rolled = true; rollDigits(winsN, formatShort(live.current.winsEnd), { ms: Math.min(ROLL_MS, countMs(live.current.total)) }); },
          onLand: () => kitPlay(winsWalletRef.current, BUMP, { duration: BUMP_MS, easing: 'cubic-bezier(.2,1.4,.4,1)' }),
          onDone: () => { if (!rolled) winsFinal(); }, // a roll lands on its own; never snap it
        });
      }, tEnd + 120));
    }
    // ROLLING DIGITS (design research move 11, Balatro-style): every tally number starts at 0 and, at its beat, ROLLS to
    // its figure — digit strips on translateY, staggered from the right, an overshoot stop, landed inside ROLL_MS
    // (juice/rollDigits.js). No per-frame text writes; the card's own clock only marks the tally done.
    for (const n of nums) n.textContent = `${n.dataset.pre}${formatNum(0)}`;
    for (const n of nums) {
      const at = Number(n.dataset.at) || 0;
      const ms = Math.min(ROLL_MS, Number(n.dataset.ms) || T.count);
      timers.push(setTimeout(() => rollDigits(n, `${n.dataset.pre}${formatNum(Number(n.dataset.to) || 0)}`, { ms }), at));
    }
    const lastLand = nums.reduce((m, n) => Math.max(m, (Number(n.dataset.at) || 0) + Math.min(ROLL_MS, Number(n.dataset.ms) || T.count)), 0);
    let finished = false;
    // A LATE LINE (a credit that lands just after mount — the game's QUEST DONE): it joins the running tally at its own beat
    // (its data-at is computed like every line's), pending + rolled like the rest, instead of appearing out of order
    const t0 = Date.now();
    const seen = new Set([...reveals, ...nums]);
    lateRef.current = () => {
      if (finished) return;
      const left = (n) => Math.max(0, (Number(n.dataset.at) || 0) - (Date.now() - t0));
      for (const r of el.querySelectorAll('[data-rv]')) {
        if (seen.has(r) || inReceipt(r)) continue;
        seen.add(r);
        reveals.push(r);
        r.classList.add('rs2-pending');
        timers.push(setTimeout(() => fire(r), left(r)));
      }
      for (const n of el.querySelectorAll('.rs2-n')) {
        if (seen.has(n) || inReceipt(n)) continue;
        seen.add(n);
        nums.push(n);
        n.textContent = `${n.dataset.pre}${formatNum(0)}`;
        timers.push(setTimeout(() => rollDigits(n, `${n.dataset.pre}${formatNum(Number(n.dataset.to) || 0)}`, { ms: Math.min(ROLL_MS, Number(n.dataset.ms) || T.count) }), left(n)));
      }
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      lateRef.current = null;
      for (const n of nums) n.textContent = `${n.dataset.pre}${formatNum(Number(n.dataset.to) || 0)}`;
      for (const r of reveals) { r.classList.remove('rs2-pending'); done.add(r); }
      el.dataset.tally = 'done';
    };
    timers.push(setTimeout(finish, Math.max(tEnd, lastLand) + 40));
    // TAP TO SKIP: any press on the card (not a button) lands everything now
    const skip = (e) => {
      if (e.target && e.target.closest && e.target.closest('button, a')) return;
      for (const id of timers) clearTimeout(id);
      for (const r of [...reveals, ...el.querySelectorAll('.rs2-char-cf, .rs2-dizzy-s, .rs2-impact, .rs2-impact-burst, .rs2-hero-in')]) { if (r.__kitAnim) { try { r.__kitAnim.finish(); } catch { /* gone */ } } }
      finish();
      winsFinal();
    };
    el.addEventListener('pointerdown', skip);
    return () => {
      lateRef.current = null;
      for (const id of timers) clearTimeout(id);
      el.removeEventListener('pointerdown', skip);
    };
    // mount-only: the card is re-keyed per game
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // a new tally line rendered while the tally runs (before paint, so it never flashes in early)
  useLayoutEffect(() => { if (lateRef.current) lateRef.current(); }, [lines.length]);
  // HERO TIGHT (dec13 end-strip): on a short laptop (1366x625) the FOOT's extras wrap to two lines (REBIRTH READY over a TRY
  // row), the foot row grows and the hero row shrinks under its content — the BEST WORD chip sat ON the REBIRTH READY button.
  // When the hero's content is taller than its row, the flavour goes in two steps: 1 = the BEST WORD chip, 2 = the BEST STREAK
  // chip too (at 1366x625 the streak chip then sat on the button). Measured on mount and when a part resizes (the extras arrive
  // late), never per frame; a step is never undone (no show/hide flapping).
  useLayoutEffect(() => {
    const el = root.current;
    const inner = el && el.querySelector('.rs2-hero-in');
    if (!inner) return undefined;
    const check = () => {
      if (!el.isConnected) return;
      for (let step = Number(el.dataset.heroTight || 0); step < 2; step += 1) {
        if (!(inner.scrollHeight - inner.clientHeight > 1)) return;
        el.dataset.heroTight = String(step + 1); // one more layout read below, after the drop — mount / resize only
      }
    };
    check();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    if (ro) { ro.observe(inner); const foot = el.querySelector('.rs2-foot'); if (foot) ro.observe(foot); }
    return () => { if (ro) ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const heroLabel = iWon
    ? `You win. Placed #${place} of ${of}.`
    : `Knocked out. ${winnerName ? `${String(winnerName).toUpperCase()} WINS` : 'NO WINNER'}. You placed #${place} of ${of}.`;
  const rows = table;
  const meRowId = (table.find((r) => r.me) || {}).id;
  // you play as your MAIN (menu picker); everyone else shows the hero they wear (room_update), else BOMB
  const myCast = meRowId != null ? castFor(meRowId, true) : null;
  const pose = iWon ? 'win' : 'ko';
  const rowCast = (p) => (p.me ? myCast || castFor(p.id, true) : (seatHeroes && heroById(seatHeroes.get(p.id))) || castFor(p.id));
  return (
    <div ref={root} className={`game-over-card rs2${narrow ? ' rs2--narrow' : ''}${learn ? ' has-learn' : ''}${parade ? ' has-parade' : ''} ${iWon ? 'go-card-win' : 'go-card-loss'}`} data-place={place} data-outcome={iWon ? 'win' : 'loss'} data-stamp={stamp.tone} data-endslam={END_SLAM ? (receipt ? 'open' : 'closed') : undefined}>
      <div className="rs2-top">
        <div className="rs2-mode">{modeLabel}<span className="rs2-mode-n">· {formatNum(of)}P</span></div>
        <div className="rs2-wallets">
          <div className="rs2-wallet rs2-wallet--wins" ref={winsWalletRef} aria-label={`Wins ${formatNum(winsEnd)}`} data-wins-wallet={winsEnd}>
            <KitIcon name="wins" size={44} shadow={2} extras={false} className="rs2-wallet-gem" />
            <span className="rs2-wallet-n" ref={winsNumRef}>{formatShort(winsStart)}</span>
          </div>
          <div className="rs2-wallet" aria-label={`Gems ${formatNum(gemsBal)}`}>
            <GemIcon size={44} className="rs2-wallet-gem" />
            <span className="rs2-wallet-n">{formatShort(gemsBal)}</span>
          </div>
          {/* THE CORNER CLUSTER (dec14): the card covers the whole board, so the board header's sound cog sat UNDER the gems
              wallet - unreachable, a cog-shaped edge peeking out. The game hands it here: it is the cluster's last item. */}
          {cornerSlot ? <div className="rs2-corner">{cornerSlot}</div> : null}
        </div>
      </div>
      <GainLayer ref={gainRef} icon="wins" className="rs2-gains" target={() => winsWalletRef.current && winsWalletRef.current.querySelector('.rs2-wallet-gem')} />

      {/* ===== HERO: the placement ===== */}
      <section className={`rs2-hero rs2-hero--${stamp.tone}`} role="heading" aria-level={2} aria-label={heroLabel}>
        <div className="rs2-hero-plate" aria-hidden="true" />
        {myCast ? <div className={`rs2-impact is-${pose}`} aria-hidden="true" /> : null}
        <div className="rs2-hero-in" aria-hidden="true">
          {myCast ? (
            // YOUR CHARACTER is the placement art (art run oct16, Andy: WIN pose + confetti · K.O. pose + dizzy stars; the
            // top-3 HERO-on-a-medal tier went with the TOP 3 stamp, oct19). Until a WIN / KO pose is painted the HERO stands
            // in (tipped over on a K.O.).
            <div className={`rs2-icon rs2-char rs2-char--${pose}`} data-rv="drop" data-at="150" data-cast={myCast.id}>
              {/* the one burst behind your WIN / K.O. (WIN FX retired nov2) */}
              <img className="rs2-impact-burst" src={pose === 'win' ? '/fx/burst-win.webp' : '/fx/burst-ko.webp'} width="256" height="256" alt="" draggable="false" />
              {castFrames(myCast.id, pose)
                // a painted victory FLIPBOOK where one exists (oct19) — the still otherwise
                ? <CastArt className="rs2-char-img" id={myCast.id} pose={pose} />
                : <img className={`rs2-char-img${!hasPose(myCast.id, pose) ? ` is-stand-in is-${pose}` : ''}`} src={castSrc(myCast.id, pose)} width="512" height="512" alt="" draggable="false" />}
              {pose === 'win' ? (
                <span className="rs2-char-fx">{CHAR_CONFETTI.map((c, i) => <img key={i} className="rs2-char-cf" src={`/stage/fx/confetti-${c.art}.webp`} width="96" height="96" alt="" draggable="false" />)}</span>
              ) : null}
              {/* a K.O. flipbook paints its own dizzy stars — the overlay only dresses a still */}
              {pose === 'ko' && !castFrames(myCast.id, 'ko') ? (
                <span className="rs2-dizzy">{[0, 1, 2].map((i) => <img key={i} className={`rs2-dizzy-s is-${i}`} src={`/stage/fx/dizzy-${i}.webp`} width="96" height="96" alt="" draggable="false" />)}</span>
              ) : null}
            </div>
          ) : (
            <div className="rs2-icon" data-rv="drop" data-at="150">{iWon ? <Trophy /> : <Skull />}</div>
          )}
          <div className="rs2-place" data-rv="slam" data-at="0">
            <span className="rs2-place-n">#{formatNum(place)}</span>
            {place > 1 ? <span className="rs2-place-of">/{formatNum(of)}</span> : null}
          </div>
          {stamp.text ? (
            <div className={`rs2-stamp rs2-stamp--${stamp.tone}${iWon ? ' game-over-title win' : ''}`} data-rv="stamp" data-at="500">
              <span>{stamp.text}</span>
            </div>
          ) : null}
          {peakStreak >= 2 ? (
            <div className="rs2-peak" data-heat={heatTier(peakStreak)} data-rv="best" data-at={tEnd + 60}>
              <span className="rs2-peak-n">{formatNum(peakStreak)}</span>
              <span className="rs2-peak-k">BEST<br />STREAK</span>
            </div>
          ) : null}
          {me.best ? (
            <div className="rs2-best" data-rv="best" data-at={tEnd + 160}>
              <span className="rs2-best-k">BEST<br />WORD</span>
              <span className="rs2-best-w" translate="no">{bestWord}</span>
              <span className="rs2-best-n">{formatNum(bestWord.length)}</span>
            </div>
          ) : null}
        </div>
        {!iWon && winnerName ? <div className="rs2-winner" aria-hidden="true"><span translate="no">{String(winnerName).toUpperCase()}</span> WINS</div> : null}
      </section>
      {learn ? <div className="rs2-learn">{learn}</div> : null}

      {/* ===== TALLY: line by line ===== */}
      <section className="rs2-tally" aria-label="This game">
        <div className="rs2-stats" data-rv="rise" data-at={T.stats}>
          <div className="rs2-stat rs2-stat--w"><N to={me.words} at={T.stats + 100} /><span className="rs2-stat-k">WORDS</span></div>
          <div className="rs2-stat rs2-stat--l"><N to={me.letters} at={T.stats + 100} /><span className="rs2-stat-k">LETTERS</span></div>
        </div>
        {showXp ? <div className="rs2-xp" data-rv="rise" data-at={T.xp}>
          <div className="rs2-xp-top">
            <XpHex />
            {xpGained != null ? <N to={xpGained} at={T.xp + 200} ms={T.count * 2} prefix="+" className="rs2-xp-n" /> : <span className="rs2-xp-n">LEVELS</span>}
            {/* the XP per letter is a RATE: season 2's game words pay a fraction of a key (0.2 share), and formatNum printed
                "18 × 0" beside +3 — a sum that reads broken to a new player on their very first results card (dec13) */}
            {perLetter > 0 ? <span className="rs2-xp-why" data-testid="rs2-xp-why">{formatNum(me.letters)} × {formatStatRate(perLetter)}</span> : null}
          </div>
          <div className="rs2-xp-bar-row">
            <span className="rs2-xp-lv">LV {formatNum(xp && xp.to ? xp.to.level : 1)}</span>
            <span className="rs2-xp-bar"><span className="rs2-xp-fill" style={{ transform: `scaleX(${xp && xp.to ? Math.min(1, Math.max(0, xp.to.frac)) : 0})` }} /></span>
          </div>
          {lvGain > 0 ? <span className="rs2-xp-pop" data-rv="pop" data-at={T.xp + 200 + T.count * 2}>LV +{formatNum(lvGain)}</span> : null}
        </div> : null}
        <div className="rs2-wins" data-rv="rise" data-at={T.wins} data-wins-line="WORDS" data-wins-amount={lines[0].amount}>
          <div className="rs2-wins-eq">
            <span className="rs2-base"><b>{formatNum(chain.base)}</b><small>BASE</small></span>
            <span className="rs2-op">×</span>
            <span className="rs2-mult">{chain.base > 0 ? formatMultExact(chain.mult) : '0'}</span>
            <span className="rs2-op">=</span>
            <N to={lines[0].amount} at={tWords} prefix="+" className="rs2-wins-n" />
          </div>
          <div className="rs2-chain" aria-label="Multipliers">
            {chain.chips.length < 3 ? <span className="rs2-chain-k">WINS</span> : null}
            {chain.chips.length ? chain.chips.map((c, i) => (
              <span key={c.key} className="rs2-chip" style={{ '--c': CHIP_TONES[i % CHIP_TONES.length] }} data-rv="chip" data-at={T.wins + 220 + i * 220}>
                <b>{mx(c.mult)}</b>{c.label}
              </span>
            )) : <span className="rs2-chip rs2-chip--none">{lines[0].amount > 0 ? 'NO MULTIPLIERS' : `${minWordsFor()} WORDS TO START EARNING`}</span>}
          </div>
        </div>
        {lines.slice(1).map((l, i) => (
          <div key={l.key} className="rs2-line rs2-bonus" data-rv="rise" data-at={tBonus(i)} data-wins-line={l.label} data-wins-amount={l.amount}>
            <span className="rs2-line-k">{l.label}</span>
            {l.mult ? <span className="rs2-line-x">{mx(l.mult)}</span> : null}
            <N to={l.amount} at={tBonus(i) + 120} prefix="+" className="rs2-line-n" />
            {l.note ? <span className="rs2-line-note">{l.note}</span> : null}
          </div>
        ))}
        {/* DAILY CONTRACTS: "CONTRACT DONE +N" under the WINS lines — only when one finished this round (its gems are in GEMS) */}
        <ContractDoneLine since={gemsSince} className="rs2-contract" />
        <div className="rs2-sum">
          <div className="rs2-gems" data-rv="rise" data-at={tGems}>
            <GemsEarnedLine since={gemsSince} className="rs2-gems-line" />
            <span className="rs2-gems-k">GEMS</span>
          </div>
          <div className="rs2-total" data-rv="rise" data-at={tTotal}>
            {/* Andy oct10: the WINS icon is the label (as the gem is on the gems box) — the room goes to the gem sources */}
            <KitIcon name="wins" size={40} shadow={2} extras={false} className="rs2-total-ico" />
            <span className="rs2-sr">WINS EARNED</span>
            <span className="rs2-total-num" data-wins-total={total} style={{ '--len': `+${formatNum(total)}`.length }}><N to={total} at={tTotal + 80} prefix="+" /></span>
          </div>
        </div>
        {/* a phone's card already keeps only GEMS + the TOTAL under the parade (ResultsParade.css data-parade-collapsed) */}
        {END_SLAM && !receipt && !narrow ? (
          <button type="button" className="rs2-receipt-btn" data-rv="rise" data-at={tTotal + 200} onClick={() => { setReceipt(true); requestAnimationFrame(() => { const a = root.current && root.current.querySelector('.game-over-rematch'); if (a) a.focus({ preventScroll: true }); }); }}>SEE BREAKDOWN</button>
        ) : null}
        {parade && narrow ? <Suspense fallback={null}><ResultsParade cardRef={root} narrow gemsSince={gemsSince} /></Suspense> : null}
      </section>

      {/* ===== PLAYERS ===== */}
      <section className="rs2-players" aria-label="Players">
        <div className="rs2-players-h" aria-hidden="true"><span>RANK</span><span>WORDS</span></div>
        <ol className="rs2-plist">
          {rows.map((p, i) => (
            <li key={p.id} className={`rs2-prow${p.me ? ' is-me' : ''}`} data-place={p.place} data-rv="slide" data-at={300 + i * 70}>
              <span className={`rs2-prk rs2-prk--${p.place <= 3 ? p.place : 'n'}`}>{formatNum(p.place)}</span>
              {p.me
                ? <AvatarFrame src={castSrc(rowCast(p).id, 'hero')} className="rs2-pav"><img className="rs2-pav" src={castSrc(rowCast(p).id, 'hero')} width="64" height="64" alt="" aria-hidden="true" draggable="false" /></AvatarFrame>
                : <img className="rs2-pav" src={castSrc(rowCast(p).id, 'hero')} width="64" height="64" alt="" aria-hidden="true" draggable="false" />}
              <FitText className="rs2-pname" translate="no">{p.name}</FitText>
              {p.me ? <span className="rs2-you">YOU</span> : null}
              <span className="rs2-pw">{formatNum(p.words)}</span>
            </li>
          ))}
        </ol>
      </section>
      {parade && !narrow ? <Suspense fallback={null}><ResultsParade cardRef={root} gemsSince={gemsSince} /></Suspense> : null}

      <div className={lead ? 'rs2-foot has-lead' : 'rs2-foot'}>
        {lead ? <div className="rs2-lead">{lead}</div> : null}
        <div className="rs2-extras">{extras}</div>
        {actions}
      </div>
    </div>
  );
}
