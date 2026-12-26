// LeaderboardV2.jsx — THE v2 LEADERBOARD (claude/mockups/v2/Leaderboard.dc.html; SEASON2 only, P8).
//
// LAZY, its own chunk: LeaderboardScreen renders it in place of the live board only while the SEASON2 flag is on and a
// name is claimed (claiming / renaming stays on the live screen's form). Live players see no change until the flip.
//   * ALL TIME reads the season-2 board (client.fetchBoard → public.leaderboard_s2, 022: ★ → rebirths → level).
//   * THIS WEEK reads public.leaderboard_s2_weekly (024: ★ / rebirths / levels GAINED this ET week); until 024 runs it
//     falls back to the live weekly view filtered to season-2 rows (words this week).
//   * a WHITE PODIUM for the top 3 (vector blocks, the crown on #1), then ranks 4 … 10 in rows.
//   * the podium wears each name's RANK LEAGUE (leagues.js — nov2: titles out, the board band is the rank).
//   * ▲▼ = the place each player held the last time this browser looked at the same tab (a snapshot under taw.s2.).
//   * YOUR row is lifted and pulses (a FINITE pulse when the board lands / the tab changes) — wherever you are: on the
//     podium (top 3), in the list, or pinned under it with your real rank when you are past #10.
//   * CHASE (what passes the player above, in the board's order) and CLIMB (what reaches your next rank).
// Motion: kit one-shots (transform / opacity; will-change only while playing); NOTHING loops at rest (the mockup's
// crown wobble / ▲ bob / ▼ sink / own-row pulse play once on arrival); REDUCE MOTION plays none of it.
import { Fragment, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { KitBackButton } from './kit/KitButton.jsx';
import './kit/tokens.css';
import './kit/tokens.css';
import './LeaderboardV2.css';
import { kitPlay } from './kit/motion.js';
import LeagueBadge from '../leaderboard/LeagueBadge.jsx';
import { leagueOf, leagueMove, nextLeague, LEAGUE_ART } from '../leaderboard/leagues.js';
import { rangeLabel } from '../leaderboard/leagueRange.js';
import LeagueLadder from '../leaderboard/LeagueLadder.jsx';
import { leagueBand, leagueRows, LEAGUE_SPAN } from '../leaderboard/leagueView.js';
import {
  boardCaps,
  fetchBoard,
  fetchView,
  fetchBoardCount,
  fetchAround,
  fetchNeighbours,
  topPercent,
  getMyProfile,
  submitStats,
  takeBoardOpen,
  setLastRank,
  setRankNews,
  clearRankFrom,
  markBoardSeen,
  weekResetInMs,
  formatResetIn,
  claimName,
  nameStatus,
  BOARD_SIZE,
  rankBand,
} from '../leaderboard/client.js';
import { nameVerdict } from '../leaderboard/nameFilter.js';
import { boardMoves, boardSnapshot, hasEarned } from '../leaderboard/s2Board.js';
import { useMomentHold } from '../lib/useMomentSlot';
import { formatNum } from '../format';
import CastArt from '../cast/CastArt.jsx';
import { castFor, castSrc, heroById, readMain } from '../cast/cast.js';
import { headImgStyle } from '../cast/faceBox.js';
import { headSrc, headFallback } from '../cast/headSrc.js';
import KitIcon from './kit/KitIcon.jsx';
import FitText from './kit/FitText.jsx';
import { weekPrize } from '../leaderboard/weekPrizes.js';
import RankSeal from '../leaderboard/RankSeal.jsx';
import { gapTo } from '../leaderboard/gap.js';
import { lazyWithReload } from '../lib/chunkReload';
import SignInPrompt from './account/SignInPrompt.jsx';
import KitState from './kit/KitState.jsx';

const fmt = (n) => formatNum(Number(n) || 0);
// the SAVE YOUR RANK line (SignInPrompt): what a wiped Chromebook would take — your place, else your name
const signWhy = (meRow, profile) => (meRow && meRow.rank ? `KEEP #${fmt(meRow.rank)} AS ${profile.username} ON ANY DEVICE` : `KEEP ${profile.username} ON ANY DEVICE`);
// 031 LEADERBOARD PROFILES (Andy oct10): tap a row / a podium spot → that player's card (gear, BASE, POWER …). Lazy.
const ProfileCard = lazyWithReload(() => import('./ProfileCard.jsx'), 'ProfileCard');
const loadShowcase = () => import('../leaderboard/showcase.js');
/** The gear art of the profile under the pointer (or focus / finger), fetched before the tap lands. Once a player. */
const warmed = new Set();
const warmGear = (id) => {
  if (warmed.has(id)) return;
  Promise.all([loadShowcase(), import('./MarkBadge.jsx')]).then(([s, m]) => {
    const w = s.knownShowcase(id);
    if (!w) return; // not read yet: a later hover tries again
    warmed.add(id);
    m.warmGearArt([w.gear1, w.gear2]).catch(() => {});
  }).catch(() => {});
};
/** Row / podium props that open a profile: a button by role, Enter / Space too. */
const peekProps = (row, open) => (row ? {
  role: 'button',
  tabIndex: 0,
  'aria-label': `${row.username}, rank ${row.rank}. Open profile`,
  onClick: () => open(row),
  onPointerEnter: () => warmGear(row.id),
  onFocus: () => warmGear(row.id),
  onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(row); } },
} : {});
const SEEN_KEY = 'taw.s2.lbseen'; // { all: { id: rank }, week: { id: rank } } — the last look, per tab
const WEEK_COLS = 'rank,id,username,level,rebirths,stars,week_stars,week_rebirths,week_levels,week_words';

function readSeen() {
  try {
    const o = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null');
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}
function writeSeen(tab, snap) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ ...readSeen(), [tab]: snap }));
  } catch {
    /* storage blocked */
  }
}

/** THIS WEEK: the season-2 weekly view (024), else the live weekly view filtered to season-2 rows (words). */
async function loadWeek() {
  try {
    const w = await fetchView('leaderboard_s2_weekly', WEEK_COLS);
    return { ...w, gains: true };
  } catch (e) {
    if (!(e && e.status === 404)) throw e;
    const w = await fetchView('leaderboard_weekly', 'rank,id,username,level,rebirths,week_words', 10, '&econ=eq.13');
    // the live view numbers every row (season 1 too): renumber the season-2 rows we got
    return { rows: w.rows.map((r, i) => ({ ...r, rank: i + 1 })), me: w.me, gains: false };
  }
}

// ---- THE PODIUM AS LAYERS (art run oct16 — Andy: the old podium "DEFINITELY does not work"; names go WITH the
// characters on a ribbon, not on the blocks). Back to front: #1's sunburst → the medal EMBLEM → the player's CAST
// member (HERO pose) → their name RIBBON → the painted BLOCK (the rank numeral sits on its laurel) → fx. All painted
// assets in public/stage/ (Gemini / ChatGPT, cut by scripts/split-sheet.py + cutout-art.py); CSS only moves them.

// WEEKLY TOP 10 (Andy oct12, migration 034): THIS WEEK's top-10 places show the gems the place pays when the week ends
function Prize({ rank, pod = false }) {
  const g = weekPrize(rank);
  if (!g) return null;
  return (
    <span className={`lb2-prize${pod ? ' is-pod' : ''}`} title={`Finish the week #${fmt(rank)}: +${fmt(g)} gems`} aria-label={`Wins ${fmt(g)} gems`}>
      <KitIcon name="gems" size={pod ? 22 : 18} shadow={1} extras={false} />
      +{fmt(g)}
    </span>
  );
}

function Move({ n }) {
  if (n > 0) {
    return (
      <span className="lb2-mv is-up" aria-label={`up ${n}`}>
        <img className="lb2-mv-ico" src="/lb/arrow-up.webp" width="18" height="18" alt="" aria-hidden="true" draggable="false" />
        <span>{fmt(n)}</span>
      </span>
    );
  }
  if (n < 0) {
    return (
      <span className="lb2-mv is-down" aria-label={`down ${-n}`}>
        <img className="lb2-mv-ico" src="/lb/arrow-down.webp" width="18" height="18" alt="" aria-hidden="true" draggable="false" />
        <span>{fmt(-n)}</span>
      </span>
    );
  }
  // no change → nothing drawn (Andy oct8 "the leaderboard looks shit": a grey dash on every row read as filler)
  return <span className="lb2-mv is-flat" aria-label="no change" />;
}

/** The two numbers a row shows, for the tab it is on. */
function nums(row, tab, gains) {
  if (tab === 'week' && gains) {
    const st = Number(row.week_stars) || 0;
    return { r: `${st > 0 ? `+★${fmt(st)} ` : ''}+R${fmt(row.week_rebirths)}`, lv: `+${fmt(row.week_levels)}` };
  }
  if (tab === 'week') return { r: `R${fmt(row.rebirths)}`, lv: fmt(row.week_words) };
  // 028: a row that has earned nothing in season 2 keeps its old place and shows "—" for every stat
  if (!hasEarned(row)) return { r: '—', lv: '—' };
  const st = Number(row.stars) || 0;
  return { r: `${st > 0 ? `★${fmt(st)} ` : ''}R${fmt(row.rebirths)}`, lv: fmt(row.level) };
}
/** The 1366×657 mockup fit to the window, plus the room left over (measured on mount / resize only). */
function useStageScale(ref) {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1000); // Andy oct14: tablets + narrow laptops take the stacked layout (was < 700 — a 1280/1366 stage squeezed or shrunk to 0.6)
  useLayoutEffect(() => {
    const set = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const k = w >= 1000 ? Math.max(0.6, Math.min(1.7, Math.min((w - 8) / 1366, h / 657))) : 1;
      // dec12 PC FILL (Andy: every PC screen as full as the menu): the room the 1366×657 stage leaves in the window, in
      // stage px — LeaderboardV2.css widens the left column and the list by it, and lengthens the list (no empty margins)
      const x = w >= 1000 ? Math.max(0, Math.floor((w - 8) / k - 1366)) : 0;
      const y = w >= 1000 ? Math.max(0, Math.floor((h - 4) / k - 657)) : 0;
      if (ref.current) {
        ref.current.style.setProperty('--lb2-k', k.toFixed(4));
        ref.current.style.setProperty('--lb2-x', `${x}px`);
        ref.current.style.setProperty('--lb2-y', `${y}px`);
        ref.current.style.setProperty('--lb2-yf', (y / 657).toFixed(4));
      }
      setNarrow(w < 1000);
    };
    set();
    window.addEventListener('resize', set);
    return () => window.removeEventListener('resize', set);
  }, [ref]);
  return narrow;
}

const SLIDE = [{ transform: 'translateX(40px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }];
const FILL = [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }];
const BOB = [{ transform: 'translateY(0)' }, { transform: 'translateY(-4px)', offset: 0.5 }, { transform: 'translateY(0)' }];
// TOP 3 CELEBRATION (Andy oct12 "make the people feel good for being top 3"): one-shots on arrival, motion only on
// existing art — a medal-tinted burst ring behind each place, the painted win burst behind #1, the name slams in, the
// place number pops. Nothing loops. (oct18 Andy: the confetti throw "looks horrendous" — removed.)
const POPN = [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.22)', opacity: 1, offset: 0.55 }, { transform: 'scale(1)', opacity: 1 }];
// TOP 3 IDLE (Andy oct12 "at least give some idle animation for the top 3"): ONE setTimeout chain for the podium — every
// IDLE_EVERY_MS the next place (#1 → #2 → #3) plays one finite beat: its character moves (BEATS), a sparkle glints.
// Hidden tab skipped; reduced motion never starts it (kitPlay is a no-op then too). No CSS loop, nothing infinite.
// PER-CHARACTER IDLE: each cast member's squash-and-stretch breath (cast.js CAST_BEATS — shared with the menu showcase);
// (oct17: #1's crown removed — Andy: it "doesn't match well at all" with the painted cast.)
// THE ENTRANCE (art run oct16), one sequenced one-shot per column: the blocks rise 2 → 1 → 3, each emblem spins in
// on its block, the character drops and squash-lands, the ribbon unrolls. Every
// effect is transform / opacity and ends before 2.5 s (the e2e asserts nothing but the idle beat runs at 2.6 s); the
// drops start only a short way up (-18%) so no frame ever leaves the screen — #1 stands near the top on a short
// window, and CI's slower runner measured it mid-drop at -38% above the viewport (the e2e measures mid-entrance too).
const BLOCK_AT = { 2: 0, 1: 140, 3: 280 }; // ms: rise order 2-1-3
const BLOCK_RISE = [{ transform: 'translateY(70%) scaleY(.7)', opacity: 0 }, { transform: 'translateY(-4%) scaleY(1.04)', opacity: 1, offset: 0.7 }, { transform: 'translateY(0) scaleY(1)', opacity: 1 }];
const DROP = [
  { transform: 'translateY(-18%) scale(.9, 1.1)', opacity: 0 },
  { transform: 'translateY(-16%) scale(.94, 1.08)', opacity: 1, offset: 0.12 },
  { transform: 'translateY(0) scale(.94, 1.08)', opacity: 1, offset: 0.55, easing: 'ease-out' },
  { transform: 'translateY(0) scale(1.2, .78)', opacity: 1, offset: 0.68 },
  { transform: 'translateY(-4%) scale(.95, 1.06)', opacity: 1, offset: 0.84 },
  { transform: 'translateY(0) scale(1, 1)', opacity: 1 },
];
// NAME PRESTIGE (Andy oct21 "make people feel even better for being top"): every top-50 name wears a painted NUMBERED
// league badge (RankSeal, leagues.js). On arrival each seal STAMPS down once (rows stagger top-down); the climb INTO a better tier since
// your last look gets the big slam + a NEW · TOP 10 tag on your own row. One-shots on existing nodes; nothing loops.
// every board seal sits at the board's left edge (a phone's screen edge): a gentle 1.4x stamp keeps every frame on screen
// (a 1.9x stamp put a phone row's seal off-screen mid-flight - CI's slower runner caught it: v2-leaderboard @390, nov3)
const STAMP_EDGE = [
  { transform: 'scale(1.4) rotate(-10deg)', opacity: 0 },
  { transform: 'scale(.9) rotate(3deg)', opacity: 1, offset: 0.6 },
  { transform: 'scale(1) rotate(0)', opacity: 1 },
];
const SLAM = [
  { transform: 'scale(1)', opacity: 1 },
  { transform: 'scale(3.2) rotate(-18deg)', opacity: 0, offset: 0.01 },
  { transform: 'scale(.78) rotate(6deg)', opacity: 1, offset: 0.45 },
  { transform: 'scale(1.18) rotate(-3deg)', opacity: 1, offset: 0.7 },
  { transform: 'scale(1) rotate(0)', opacity: 1 },
];
// YOUR league badge POWERS UP once on arrival (Andy nov12 "anime, addiction": a rank-up beat, not a loop) - YOUR CLIMB's
// badge and MY LEAGUE's: it drops in small, swells past full size with a twist, snaps back. Transform/opacity, finite.
const POWER_UP = [
  { transform: 'scale(.35) rotate(-14deg)', opacity: 0 },
  { transform: 'scale(1.22) rotate(5deg)', opacity: 1, offset: 0.48 },
  { transform: 'scale(.94) rotate(-2deg)', opacity: 1, offset: 0.74 },
  { transform: 'scale(1) rotate(0)', opacity: 1 },
];
const TAG_IN = [{ transform: 'translateX(-14px) scale(.4)', opacity: 0 }, { transform: 'translateX(0) scale(1.15)', opacity: 1, offset: 0.6 }, { transform: 'translateX(0) scale(1)', opacity: 1 }];
const SINK = [{ transform: 'translateY(0)' }, { transform: 'translateY(3px)', offset: 0.5 }, { transform: 'translateY(0)' }];
const pulse = (base) => [{ transform: `${base} scale(1)` }, { transform: `${base} scale(1.018)`, offset: 0.5 }, { transform: `${base} scale(1)` }];

// A name's printed width in em of Bungee caps (wide W/M ~1, CJK ~1.1, the rest ~0.8) — lets a long name SHRINK to
// fit its cell (Andy oct8: "show full usernames") instead of being cut to "GREWUPALILPO…". Pure, per render.
export function nameEms(name) {
  let em = 0;
  for (const ch of String(name || '')) em += /[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1.1 : /[WM]/i.test(ch) ? 1.0 : 0.8;
  return Math.max(4, em);
}

const RENAME_VERDICT = {
  shape: '3–16 LETTERS, NUMBERS OR _',
  blocked: 'NOT THAT ONE. PICK ANOTHER NAME.',
  mash: 'LOOKS LIKE A KEY SMASH. TRY ANOTHER NAME!',
  taken: 'TAKEN. TRY ANOTHER.',
  ok: 'NICE. THAT ONE’S FREE.',
  checking: 'CHECKING…',
};
const RENAME_ERROR = {
  username_taken: 'SOMEONE JUST TOOK THAT ONE.',
  username_blocked: 'NOT THAT ONE. PICK ANOTHER NAME.',
  username_shape: '3–16 LETTERS, NUMBERS OR _',
  unavailable: 'THE BOARD IS OFFLINE RIGHT NOW.',
  rate_limited: 'TOO MANY NEW NAMES FROM HERE. TRY LATER.',
  rename_cooldown: 'ONE NAME CHANGE PER DAY. TRY TOMORROW.',
};
/** The inline CHANGE NAME box: the same client verdict + server "taken" check + lb_claim the live screen used.
 *  `claim` (no name yet — Andy oct9: a fresh player sees THIS board too): the same box, worded as the first claim,
 *  and it does not grab focus (it is open on arrival, and a phone keyboard would cover the board). */
function RenameBox({ current, cjk, onDone, claim = false }) {
  const [draft, setDraft] = useState('');
  const [verdict, setVerdict] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const inputRef = useRef(null);
  useEffect(() => { if (!claim) inputRef.current?.focus(); }, [claim]);
  useEffect(() => {
    if (!draft) { setVerdict(null); return undefined; }
    const local = nameVerdict(draft, { cjk, fresh: true });
    if (local !== 'ok') { setVerdict(local); return undefined; }
    if (draft.toLowerCase() === String(current).toLowerCase()) { setVerdict(null); return undefined; }
    setVerdict('checking');
    let live = true;
    const t = setTimeout(() => {
      nameStatus(draft).then((v) => { if (live) setVerdict(v); }).catch(() => { if (live) setVerdict('ok'); });
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [draft, current, cjk]);
  async function save(e) {
    e.preventDefault();
    if (busy || verdict !== 'ok') return;
    setBusy(true);
    setErr(null);
    try {
      onDone(await claimName(draft));
    } catch (x) {
      setErr(RENAME_ERROR[x && x.code] || 'COULDN’T SAVE THAT. TRY AGAIN.');
      setBusy(false);
    }
  }
  const msg = err || (verdict ? RENAME_VERDICT[verdict] : claim ? 'NO SIGN-IN. JUST A NAME.' : 'ONE NAME CHANGE PER DAY');
  return (
    <form className={`lb2-rename${claim ? ' is-claim' : ''}`} onSubmit={save} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(null); } }}>
      <label className="lb2-rename-l" htmlFor="lb2-rename-input">{claim ? 'CLAIM YOUR NAME' : 'NEW NAME'}</label>
      <div className="lb2-rename-row">
        <input
          id="lb2-rename-input"
          ref={inputRef}
          className="lb2-rename-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, 16))}
          placeholder={claim ? 'YOUR_NAME' : current}
          autoComplete="off"
          spellCheck="false"
          maxLength={16}
        />
        <button type="submit" className="lb2-rename-save" disabled={busy || verdict !== 'ok'}>{busy ? '…' : claim ? 'CLAIM' : 'SAVE'}</button>
        <button type="button" className="lb2-rename-x" onClick={() => onDone(null)} aria-label="Cancel">✕</button>
      </div>
      <p className={`lb2-rename-msg${err || verdict === 'blocked' || verdict === 'mash' || verdict === 'taken' || verdict === 'shape' ? ' is-bad' : verdict === 'ok' ? ' is-ok' : ''}`} aria-live="polite">{msg}</p>
    </form>
  );
}

/** A name's break points (audit 2): a zero-width space after _ and -, and in the middle of any run longer than 8 letters, so a
 *  name that must wrap splits as YIPINGJT_ / 唐一平 or POCKET / PUHHH - never between two arbitrary letters, never a 1-2 letter
 *  orphan. CSS keeps every piece whole (keep-all) and only wraps when the name overflows its column. */
const ZW = String.fromCharCode(0x200b); // a zero-width space: a wrap opportunity that draws nothing
const splitRun = (run) => {
  if (run.length <= 8) return run;
  const parts = Math.ceil(run.length / 8);
  const size = Math.ceil(run.length / parts);
  const out = [];
  for (let i = 0; i < run.length; i += size) out.push(run.slice(i, i + size));
  return out.join(ZW);
};
const softBreak = (name) => String(name == null ? '' : name).split(/(?<=[_-])/).map(splitRun).join(ZW);

/** The closest board band above a rank: past #100 → TOP 100, #51–100 → TOP 50, #26–50 → TOP 25, #11–25 → TOP 10. */
const nearestBand = (rank) => (rank > 100 ? 100 : rank > 50 ? 50 : rank > 25 ? 25 : 10);
// the NEXT GOAL a chase line names: on ALL TIME the next RANK LEAGUE up ("11 TO TITAN" - nov2, the dividers are leagues
// now, so the chase speaks the same language); THIS WEEK keeps its TOP-N band (the week board has no leagues)
const climbGoal = (rank, wk) => {
  if (!wk) {
    const nl = nextLeague(rank);
    if (nl) return { n: nl.places, to: nl.league.name };
  }
  const b = nearestBand(rank);
  return { n: rank - b, to: `TOP ${b}` };
};

// the last ALL TIME board this page read: a reopen draws it at once and swaps the fresh one in when it lands
let lastAll = null;
let lastCaps = null; // the board's server caps, once known (boardCaps() caches its promise; this skips even its one async render)
let lastTotal = null; // how many players the board holds (the "TOP n%") — one count a page load, it moves by a few a day

export default function LeaderboardV2({ onBack }) {
  useMomentHold(true); // no queued moment starts under the board
  const rootRef = useRef(null);
  const scrollRef = useRef(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const narrow = useStageScale(rootRef);
  const [profile, setProfile] = useState(() => getMyProfile());
  // CHANGE NAME lives ON this board (Andy oct8: "why does changing name show the old leaderboard? there shouldn't be
  // 2 separate leaderboards") — an inline name box under YOU, not a hop to the season-1 screen.
  // no name yet → the YOU · NO NAME · CLAIM chip is the prompt; the box opens only when tapped (Andy oct18: the box
  // opening on arrival dropped over the podium heroes — "don't auto-open the CLAIM box; the chip is enough")
  const [renaming, setRenaming] = useState(false);
  const [caps, setCaps] = useState(() => lastCaps || { weekly: false });
  // THE TABS LAND ONCE (dec14 fix/layout-shift): THIS WEEK needs the caps and MY LEAGUE needs your row, and the row is
  // right-aligned, so each late tab shoved ALL TIME 160px+ left about a second after the board opened. The row now waits,
  // invisible (opacity only, its box is already laid out), until both are known, then fades in where it will stay.
  const [capsKnown, setCapsKnown] = useState(() => !!lastCaps);
  const [tab, setTab] = useState('all');
  const [peek, setPeek] = useState(null); // the row whose profile card is open
  const [heroes, setHeroes] = useState({}); // 053: { profile_id: equipped hero id } for the podium
  // a face is drawn once we know WHO it is: the rows used to draw (and download) a stand-in hero, then swap it
  const [facesIn, setFacesIn] = useState(false);
  // your own hero's idle frames (12 paintings, ~450 KB) wait until the rows have their heads
  const [climbLive, setClimbLive] = useState(false);
  useEffect(() => {
    if (!facesIn) return undefined;
    const t = setTimeout(() => setClimbLive(true), 1200);
    return () => clearTimeout(t);
  }, [facesIn]);
  const peekRef = useRef(null);
  peekRef.current = peek;
  const [all, setAll] = useState(() => lastAll || { rows: [], me: null, loaded: false, error: false, moves: {} });
  const [week, setWeek] = useState({ rows: [], me: null, loaded: false, error: false, moves: {}, gains: true });
  const [ladder, setLadder] = useState(false); // the ALL LEAGUES sheet (LeagueLadder)
  const ladderRef = useRef(false);
  ladderRef.current = ladder;
  const [lg, setLg] = useState({ rows: [], loaded: false }); // MY LEAGUE (leagueView.js): your stretch of your league

  const loadAll = useCallback(async () => {
    try {
      // a menu press already started this exact submit-then-read (client.prefetchBoardOpen): take it, never read twice
      const pre = takeBoardOpen();
      const b = pre ? await pre : await submitStats().then(() => fetchBoard());
      const moves = boardMoves([...b.rows, ...(b.me ? [b.me] : [])], readSeen().all);
      writeSeen('all', boardSnapshot(b.rows, b.me));
      // THE ROWS FIRST (dec10): the player count and (when your rank has moved far) your neighbours used to hold the whole
      // board back 2–4 s. Each is a slow read of its own, so they follow one at a time and fill in their own places.
      setAll({ ...b, total: lastTotal, loaded: true, error: false, moves });
      lastAll = { ...b, total: lastTotal, loaded: true, error: false, moves: {} };
      // reading the board is reading the news (as the live board): clear the badge, keep this rank as the baseline
      const mine = getMyProfile();
      const meNow = mine && (b.rows.find((r) => r.id === mine.id) || b.me);
      setRankNews(false);
      clearRankFrom();
      if (meNow) setLastRank(Number(meNow.rank));
      const fill = (more) => { lastAll = { ...lastAll, ...more }; setAll((s) => ({ ...s, ...more })); };
      // THE GHOST (Andy nov2 climb pick 3): past the board, the player ranked right above you rides in over your row,
      // so even #2,000 has someone to PASS (they usually come with the board's own read)
      const meR = b.me ? Number(b.me.rank) : 0;
      if (meR > BOARD_SIZE + 1 && !b.near) fill({ near: await fetchNeighbours(meR, 2) });
      if (meNow && lastTotal == null) { lastTotal = await fetchBoardCount(); fill({ total: lastTotal }); }
    } catch {
      setAll((s) => ({ ...s, loaded: true, error: !s.rows.length })); // a failed refresh keeps the board it had
    }
  }, []);
  const loadWeekTab = useCallback(async () => {
    try {
      const w = await loadWeek();
      const moves = boardMoves([...w.rows, ...(w.me ? [w.me] : [])], readSeen().week);
      writeSeen('week', boardSnapshot(w.rows, w.me));
      setWeek({ ...w, loaded: true, error: false, moves });
    } catch {
      setWeek((s) => ({ ...s, loaded: true, error: true }));
    }
  }, []);

  // the board is an opaque full-screen layer: mark <html> so the menu, wall art and particles it covers skip rendering
  // (LeaderboardV2.css, content-visibility - the ROLL screen's pattern). Board review dec12: under the board the wall's
  // parallax, the graffiti, the cursor dot and the menu kept restyling + repainting every frame for nothing (idle main
  // thread 1.7-2.4 s per 3 s -> 0.3-0.9 s). Beats are NOT held: the LEGEND seal on the board pops with the music.
  useEffect(() => {
    const de = document.documentElement;
    de.setAttribute('data-lb-cover', '');
    return () => de.removeAttribute('data-lb-cover');
  }, []);

  useEffect(() => {
    markBoardSeen();
    let live = true;
    // what a tap on a player needs, fetched while the rows load: the card, its data module, the gear drawings
    ProfileCard.preload();
    loadShowcase().catch(() => {});
    import('./MarkBadge.jsx').then((m) => m.warmGearArt()).catch(() => {});
    boardCaps().then((c) => { lastCaps = c; if (live) { setCaps(c); setCapsKnown(true); } });
    const capsGiveUp = setTimeout(() => { if (live) setCapsKnown(true); }, 3000); // a hung read never hides the tabs for good
    loadAll();
    rootRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { if (ladderRef.current) setLadder(false); else if (peekRef.current) setPeek(null); else onBackRef.current(); } // a sheet closes first
    };
    window.addEventListener('keydown', onKey);
    return () => {
      live = false;
      clearTimeout(capsGiveUp);
      window.removeEventListener('keydown', onKey);
    };
  }, [loadAll]);

  const pick = (t) => {
    if (t === tab) return;
    setTab(t);
    if (t === 'week' && !week.loaded) loadWeekTab();
    if (t === 'league' && !lg.loaded && allMe) {
      fetchAround(allMe.rank, LEAGUE_SPAN).then((around) => setLg({ rows: leagueRows(around, allMe), loaded: true }));
    }
  };

  const allMe = profile ? all.rows.find((r) => r.id === profile.id) || all.me : null;
  const isLeague = tab === 'league';
  const data = tab === 'week' ? week : isLeague ? { ...all, rows: lg.rows, me: allMe, loaded: lg.loaded, near: null } : all;
  const gains = tab === 'week' ? week.gains : true;
  const myId = profile && profile.id;
  const rows = data.rows;
  const meRow = myId ? rows.find((r) => r.id === myId) || data.me : null;
  const meOnBoard = !!(meRow && rows.some((r) => r.id === myId));
  const podium = [rows[0], rows[1], rows[2]];
  // the heroes of the whole board (podium + every row's head) ride one showcase read (bios live in the profile card only -
  // Andy nov2: "no need for paragraph descriptions" on the board)
  // (dec10) the same read brings what each profile card shows, for every player you can tap here: your own row and your
  // neighbours past the board too
  const around = data.near ? [...data.near.above, ...data.near.below] : [];
  const podIds = [...rows.slice(0, BOARD_SIZE), data.me, ...around].map((p) => (p ? p.id : '')).join(',');
  const asked = useRef(new Set());
  // HEROES (053, Andy oct17 "make sure the heros shown on the leaderboard correspond to what the user actually equips"):
  // a podium player who has sent their equipped hero shows THAT hero (duplicates allowed — it's their pick). A player
  // with no hero on file wears BOMB, the default (dec10: no more borrowed heroes).
  const podCast = podium.map((p) => (p && ((myId && p.id === myId && castFor(myId, true)) || heroById(heroes[p.id]))) || castFor());
  useEffect(() => {
    const ids = [...new Set(podIds.split(','))].filter((id) => id && !asked.current.has(id)); // a tab change asks only for new faces
    if (!ids.length) return;
    ids.forEach((id) => asked.current.add(id));
    loadShowcase().then((m) => m.fetchPodium(ids)).then((h) => { if (h) setHeroes((was) => ({ ...was, ...h.heroes })); }).catch(() => {}).then(() => setFacesIn(true));
  }, [podIds]);
  // ranks 4 … 100 (Andy oct28 "extend to top 100"; 50 oct14, 20 oct13); past #100 your own row takes the last place, with your
  // real rank. The list SCROLLS inside its panel (7 rows show, the stage is a fixed 1280×720) and opens on your row.
  let list = rows.slice(3, BOARD_SIZE);
  // YOUR NEIGHBOURHOOD (Andy nov2): past the board the list ends on the 2 players above you, you, and the 2 below - plain
  // rows in the same list (no new view, no new chrome); the board's own last rows make room for them
  const near = meRow && !meOnBoard && data.near ? data.near : null;
  const nearRows = near ? [...near.above, ...near.below] : [];
  const isNear = (r) => nearRows.some((x) => x.id === r.id);
  const rightAbove = near && near.above.length ? near.above[near.above.length - 1] : null; // the player right above you
  if (meRow && !meOnBoard) {
    const tail = near ? [...near.above, meRow, ...near.below] : [meRow];
    const head = rows.slice(3, BOARD_SIZE).filter((r) => !tail.some((x) => x.id === r.id) && Number(r.rank) < Number((tail[0] || meRow).rank));
    list = [...head.slice(0, Math.max(0, BOARD_SIZE - 3 - tail.length)), ...tail];
  }
  if (isLeague) list = rows; // your league's own stretch: every row is a plain row, no medal rows
  const band = isLeague && meRow ? leagueBand(meRow.rank, all.total) : null;
  const wk = tab === 'week';
  // a phone's header columns are 70px / 52px: the '+' ran REBIRTHS into LEVELS ("+REBIRTHS+LEVELS", audit 2); the row numbers
  // already read +R / +12
  const plus = gains && !narrow ? '+' : '';
  // dec15 prod audit: the phone's number columns went to 62px / 48px (the name's width), and "REBIRTHS" alone fills 62px
  // of mono — the two heads ran together again ("REBIRTHSLEVELS" at 390). A phone uses the board's own shorthand, the
  // R / LV the ALL TIME chip already spells (★ → R → LV).
  const hR = narrow ? 'R' : wk ? `${plus}REBIRTHS` : 'REBIRTHS';
  const hL = wk ? (gains ? (narrow ? 'LV' : `${plus}LEVELS`) : 'WORDS') : narrow ? 'LV' : 'LEVELS';
  // TOP n% (Andy oct17) rides the PLAYER column head, not YOUR row (Andy oct19: in the row it sat on your REBIRTHS — the
  // name line has no width to spare at any size, and on a phone the chase line is already cut)
  const myPct = !wk && meRow ? topPercent(meRow.rank, data.total) : null;
  // THE CLIMB INTO A TIER since your last look on this tab (a first look is not a climb)
  const myMove = meRow ? Number(data.moves[meRow.id] || 0) : 0;
  // ALL TIME only: a climb INTO a better league (the week board's places are not league places)
  const promo = !wk && meRow && myMove > 0 ? leagueMove(Number(meRow.rank) + myMove, meRow.rank) : null;
  const newTier = promo && promo.dir === 'up' ? { label: promo.league.name } : null;
  // YOUR CLIMB: the player ranked right above you (on the board, or your neighbourhood past it) and the gap to pass them
  const climbTo = meRow && Number(meRow.rank) > 1 ? rows.find((r) => Number(r.rank) === Number(meRow.rank) - 1) || rightAbove : null;
  const climbGap = climbTo ? gapTo(meRow, climbTo, tab, gains) : null;


  // ARRIVAL: the podium rises, the list + panels slide in, the bars fill, the crown wobbles once, ▲ / ▼ bob once and
  // YOUR row pulses (twice — finite). Re-played when the tab's data lands. No layout reads; nodes are the pool.
  const shown = `${tab}:${data.loaded ? 1 : 0}:${rows.length}:${myMove > 0 ? 1 : 0}`; // (myMove: a climb found by the refresh under a reopened board still plays)
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !data.loaded) return;
    root.querySelectorAll('.lb2-slide').forEach((el, i) => kitPlay(el, SLIDE, { duration: 350, delay: i * 100, easing: 'ease-out', fill: 'backwards' }));
    root.querySelectorAll('.lb2-fill').forEach((el) => kitPlay(el, FILL, { duration: 800, delay: 200, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }));
    // THE PODIUM ENTRANCE: per column, keyed off its block's landing
    root.querySelectorAll('.lb2-col').forEach((col) => {
      const place = Number(col.dataset.place) || 0;
      const rise = BLOCK_AT[place] || 0;
      const land = rise + 420;
      const q = (s) => col.querySelector(s);
      const bf = { fill: 'backwards' };
      kitPlay(q('.lb2-blockwrap'), BLOCK_RISE, { ...bf, duration: 420, delay: rise, easing: 'cubic-bezier(.2,1.1,.4,1)' });
      kitPlay(q('.lb2-place'), POPN, { ...bf, duration: 340, delay: land - 40, easing: 'cubic-bezier(.2,1.4,.4,1)' });
      kitPlay(q('.lb2-buddy'), DROP, { ...bf, duration: 620, delay: land + 160, easing: 'ease-in' });
      kitPlay(q('.lb2-pod-name'), POPN, { ...bf, duration: 300, delay: land + 640, easing: 'cubic-bezier(.2,1.4,.4,1)' });
    });
    root.querySelectorAll('.lb2-mv.is-up .lb2-mv-ico').forEach((el) => kitPlay(el, BOB, { duration: 900, delay: 400, easing: 'ease-in-out' }));
    root.querySelectorAll('.lb2-mv.is-down .lb2-mv-ico').forEach((el) => kitPlay(el, SINK, { duration: 1300, delay: 400, easing: 'ease-in-out' }));
    // YOUR row's pop scales its CELLS, never the tilted row itself: a scaled row pushed its corners 1-2px past the scroll
    // box (which clips sideways) for the beat (dec12). The plate keeps its tilt; the content inside it pops.
    root.querySelectorAll('.lb2-row.is-me > *').forEach((el) => kitPlay(el, pulse(''), { duration: 750, iterations: 2, delay: 500, easing: 'ease-in-out' }));
    root.querySelectorAll('.lb2-col.is-me .lb2-who').forEach((el) => kitPlay(el, pulse(''), { duration: 750, iterations: 2, delay: 600, easing: 'ease-in-out' }));
    root.querySelectorAll('.lb2-row .lb2-seal').forEach((el, i) => kitPlay(el, STAMP_EDGE, { duration: 300, delay: 380 + Math.min(i, 9) * 55, easing: 'cubic-bezier(.3,1.3,.5,1)', fill: 'backwards' }));
    root.querySelectorAll('.lb2-col').forEach((col) => {
      const land = (BLOCK_AT[Number(col.dataset.place) || 0] || 0) + 420;
      kitPlay(col.querySelector('.lb2-pod-seal'), STAMP_EDGE, { duration: 340, delay: land + 760, easing: 'cubic-bezier(.3,1.3,.5,1)', fill: 'backwards' });
    });
    kitPlay(root.querySelector('.lb2-climb-seal'), POWER_UP, { duration: 560, delay: 900, easing: 'cubic-bezier(.25,1.2,.4,1)', fill: 'backwards' });
    kitPlay(root.querySelector('.lb2-lg-art'), POWER_UP, { duration: 600, delay: 450, easing: 'cubic-bezier(.25,1.2,.4,1)', fill: 'backwards' });
    if (newTier) {
      const mySeal = root.querySelector('.lb2-row.is-me .lb2-seal, .lb2-col.is-me .lb2-pod-seal');
      const at = 1700 + 120 * Math.min(myMove, 8);
      kitPlay(mySeal, SLAM, { duration: 620, delay: at, easing: 'cubic-bezier(.25,1.2,.4,1)', fill: 'backwards' });
      kitPlay(root.querySelector('.lb2-new-tier'), TAG_IN, { duration: 320, delay: at + 300, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'backwards' });
    }
    // (the list opens on YOUR row in its own effect below — placeOnMe)
    const sc = scrollRef.current;
    const meEl = sc && sc.querySelector('.lb2-row.is-me');
    // THE CLIMB (Andy oct14 "climb animation when passing someone"): you moved up N since your last look → your row
    // starts where you WERE (N rows lower) and slides up past the players you overtook, who each drop one slot. One
    // finite transform one-shot after the list lands; rows measured once here (not per frame). Podium climbs keep
    // the podium's own celebration.
    const myRow = meEl && meEl.dataset.id;
    const up = myRow ? Number(data.moves[myRow] || 0) : 0;
    if (meEl && up > 0) {
      const rowsEls = [...sc.querySelectorAll('.lb2-row')];
      const at = rowsEls.indexOf(meEl);
      const passed = rowsEls.slice(at + 1, at + 1 + up); // they were above you; now just below
      const step = passed.length ? passed[0].offsetHeight : meEl.offsetHeight;
      if (passed.length) {
        const dy = step * passed.length;
        const climb = { duration: 900 + 120 * passed.length, delay: 650, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards' };
        // the row only MOVES; its cells take the lift (a scaled row poked past the scroll box's sides)
        kitPlay(meEl, [
          { transform: `translateY(${dy}px) rotate(-1deg)` },
          { transform: `translateY(${dy}px) rotate(-1deg)`, offset: 0.15 },
          { transform: 'translateY(-6px) rotate(-1deg)', offset: 0.75 },
          { transform: 'translateY(0) rotate(-1deg)' },
        ], climb);
        meEl.querySelectorAll(':scope > *').forEach((el) => kitPlay(el, [
          { transform: 'scale(1)' }, { transform: 'scale(1.06)', offset: 0.15 }, { transform: 'scale(1.06)', offset: 0.75 }, { transform: 'scale(1)' },
        ], climb));
        passed.forEach((el, i) => kitPlay(el, [
          { transform: `translateY(${-meEl.offsetHeight}px)`, opacity: 1 },
          { transform: `translateY(${-meEl.offsetHeight}px)`, opacity: 1, offset: 0.2 + (0.5 * (passed.length - 1 - i)) / Math.max(1, passed.length) },
          { transform: 'translateY(0)', opacity: 0.55, offset: 0.8 },
          { transform: 'translateY(0)', opacity: 1 },
        ], { duration: 900 + 120 * passed.length, delay: 650, easing: 'ease-in-out', fill: 'backwards' }));
      }
    }
    // shown is the trigger; data.loaded guards it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  // OPEN THE LIST ON YOUR ROW. Placed when the data lands, then placed AGAIN once the fonts are in (+ one frame) and
  // whenever the list box or a row's height changes — until the player scrolls it themselves (dec14: on a slow CI box the
  // one-time placement ran before the rows settled, the list ended ~330px past you, and your pinned row sat over #151).
  // Each placement is one measurement on an event (data / fonts / resize), never per frame.
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc || !data.loaded) return undefined;
    let done = false;
    let raf = 0;
    let placed = -1;
    const place = () => {
      const meEl = sc.querySelector('.lb2-row.is-me');
      if (!meEl) return;
      // (YOUR row is sticky, so its own offsetTop is where it is STUCK: its place in the list is where the row before it ends)
      const before = meEl.previousElementSibling;
      const meTop = before ? before.offsetTop + before.offsetHeight : 0;
      // ...then back up to the start of the row (or cut line) there, so the list's top edge never shows a sliver of a row
      const want = Math.max(0, meTop - (sc.clientHeight - meEl.offsetHeight) / 2);
      let top = 0;
      for (const el of sc.children) { if (el === meEl || el.offsetTop > want) break; top = el.offsetTop; }
      sc.scrollTop = top;
      placed = sc.scrollTop; // (clamped by the browser)
    };
    const again = () => { if (done) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (!done) place(); }); };
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(again) : null;
    const stop = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      clearTimeout(quit);
      USER.forEach((t) => sc.removeEventListener(t, stop));
      sc.removeEventListener('scroll', onScroll);
    };
    // a scroll that isn't ours (a scrollbar drag) hands the list to the player
    const onScroll = () => { if (placed >= 0 && Math.abs(sc.scrollTop - placed) > 1) stop(); };
    const USER = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    place();
    if (ro) {
      ro.observe(sc);
      const meEl = sc.querySelector('.lb2-row.is-me');
      if (meEl) { ro.observe(meEl); if (meEl.previousElementSibling) ro.observe(meEl.previousElementSibling); }
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(again, () => {});
    USER.forEach((t) => sc.addEventListener(t, stop, { passive: true }));
    sc.addEventListener('scroll', onScroll, { passive: true });
    const quit = setTimeout(stop, 6000); // settled long before this; nothing keeps watching an idle board
    return stop;
    // shown is the trigger; data.loaded guards it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  // (TOP 3 IDLE breath removed oct18 — Andy: the bounce idle is "horrendous (and unsmooth)"; the podium heroes stand still)

  const tabs = [
    { key: 'all', label: 'ALL TIME', sub: '★ → R → LV' },
    ...(caps.weekly ? [{ key: 'week', label: 'THIS WEEK', sub: formatResetIn(weekResetInMs()) }] : []),
    // a place on the board is what puts you in a league: no row, no tab
    ...(allMe && leagueOf(allMe.rank) ? [{ key: 'league', label: 'MY LEAGUE', sub: leagueOf(allMe.rank).name }]
      // dec16 first-paint sweep: a named player's MY LEAGUE tab is held (disabled, '…') while the board loads, so ALL TIME /
      // THIS WEEK don't shrink ~14px when it lands
      : !data.loaded && profile ? [{ key: 'league', label: 'MY LEAGUE', sub: '…', wait: true }] : []),
  ];

  return (
    <div className={`lb2${narrow ? ' lb2--narrow' : ''}`} role="dialog" aria-modal="true" aria-label="Leaderboard" tabIndex={-1} ref={rootRef}>
      <div className="lb2-stripes" aria-hidden="true" />
      <div className="lb2-stage">
        <header className="lb2-head">
          <div className="lb2-left">
            <KitBackButton label="MENU" ariaLabel="Back to menu" onClick={onBack} className="lb2-back" />
            {profile && (
              <button type="button" className="lb2-me-btn" onClick={() => setRenaming((v) => !v)} aria-expanded={renaming} aria-label={`Your name is ${profile.username}. Change name`}>
                <span className="lb2-me-k">YOU</span>
                <FitText className="lb2-me-v" min={0.5}>{profile.username}</FitText>
                <span className="lb2-me-a">CHANGE</span>
              </button>
            )}
            {!profile && (
              <button type="button" className="lb2-me-btn is-claim" onClick={() => setRenaming((v) => !v)} aria-expanded={renaming} aria-label="You have no name on the board yet. Claim a name">
                <span className="lb2-me-k">YOU</span>
                <FitText className="lb2-me-v" min={0.5}>NO NAME</FitText>
                <span className="lb2-me-a">CLAIM</span>
              </button>
            )}
            {renaming && (
              <RenameBox
                current={profile ? profile.username : ''}
                claim={!profile}
                cjk={!!caps.cjk}
                onDone={(row) => {
                  setRenaming(false);
                  if (row) { setProfile({ id: row.id, username: row.username }); loadAll(); }
                }}
              />
            )}
          </div>
          <h2 className="lb2-title">LEADERBOARD</h2>
          <div className={`lb2-tabs${capsKnown && all.loaded ? '' : ' is-pending'}`} role="tablist" aria-label="Board">
            {tabs.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} data-tab={t.key} className={`lb2-tab${tab === t.key ? ' is-on' : ''}${t.wait ? ' is-wait' : ''}`} disabled={!!t.wait} onClick={() => pick(t.key)}>
                <span className="lb2-tab-l">{t.key === 'week' ? <KitIcon name="gems" size={22} shadow={1} extras={false} className="lb2-tab-gem" /> : null}{t.label}</span>
                <span className="lb2-tab-s">{t.sub}</span>
              </button>
            ))}
          </div>
        </header>

        {/* THE TOP 3 AS RAISED ROWS (Andy nov2: "for bigger games they dont give so much space to first - third place"; the
            research table - Clash Royale / Brawl Stars / Duolingo show the top 3 as medal rows, not a trophy wall). Three
            rows ≈ 11% of the board; the room the podium took goes to YOUR CLIMB below them. */}
        {band ? (
          <div className="lb2-lg lb2-slide" data-league={band.league.key} data-testid="lb2-league">
            <img className="lb2-lg-art" src={LEAGUE_ART[band.league.key]} width="320" height="320" alt="" aria-hidden="true" draggable="false" />
            <span className="lb2-lg-mid">
              <span className="lb2-lg-name">{band.league.name}</span>
              <span className="lb2-lg-range" data-testid="lb2-league-range">{rangeLabel(band.league)}</span>
              {band.next ? (
                <>
                  <span className="lb2-lg-goal" data-testid="lb2-league-goal"><b>{fmt(band.toNext)}</b> {band.toNext === 1 ? 'PLACE' : 'PLACES'} TO {band.next.name}</span>
                  <span className="lb2-lg-bar" aria-hidden="true"><i style={{ transform: `scaleX(${band.fill})` }} /></span>
                </>
              ) : <span className="lb2-lg-goal" data-testid="lb2-league-goal">THE TOP OF THE BOARD</span>}
            </span>
            <b className="lb2-lg-rank">#{fmt(meRow.rank)}</b>
            {band.next ? <img className="lb2-lg-next" src={LEAGUE_ART[band.next.key]} width="320" height="320" alt={`Next: ${band.next.name}`} draggable="false" /> : null}
            <button type="button" className="lb2-lg-open lb2-lg-all" onClick={() => setLadder(true)} data-testid="lb2-league-all">ALL LEAGUES</button>
          </div>
        ) : !isLeague ? (
        <div className="lb2-top3" aria-label="Top three">
          {[1, 2, 3].map((place) => {
            const p = podium[place - 1];
            const mine = !!(p && myId && p.id === myId);
            const n = p ? nums(p, tab, gains) : null;
            const who = podCast[place - 1];
            const name = p ? p.username : (data.loaded ? 'YOUR NAME HERE?' : '…'); // nov6: a loading board is not an empty one
            return (
              <div key={place} className={`lb2-col lb2-col--${place} lb2-slide${mine ? ' is-me' : ''}${p ? ' is-peek' : ' is-open'}`} data-place={place} data-tier={p && !wk ? leagueOf(place).key : undefined} data-id={p ? p.id : ''} data-cast={who.id} {...peekProps(p, setPeek)}>
                {p && !wk ? <RankSeal rank={place} className="lb2-pod-seal" /> : <span className="lb2-t3-open">{place}</span>}
                <span className="lb2-t3-face" aria-hidden="true">{facesIn || !p ? <img className="lb2-buddy" src={castSrc(who.id)} alt="" draggable="false" decoding="async" /> : null}</span>
                <span className="lb2-t3-who">
                  <span className="lb2-t3-line">
                    {mine && <span className="lb2-you">YOU</span>}
                    {/* one line at the row's width; a name too long for the floor size wraps only at a word edge (softBreak) */}
                    <span className="lb2-pod-name-t" title={name} style={{ '--nl': nameEms(name) }}>{softBreak(name)}</span>
                  </span>
                  <span className="lb2-t3-sub">
                    {mine && newTier ? <span className="lb2-new-tier is-pod">NEW · {newTier.label}</span> : p && !wk ? <LeagueBadge rank={place} art={false} className="lb2-pod-plate lb2-pod-league" /> : null}
                    {wk ? <Prize rank={place} pod /> : null}
                  </span>
                </span>
                <span className="lb2-pod-stats">
                  <span className="lb2-pod-r">{n ? n.r : '—'}</span>
                  {n ? <span className="lb2-pod-lv">{n.lv} <span className="lb2-pod-lvk">{wk && !gains ? 'WORDS' : 'LV'}</span></span> : null}
                </span>
              </div>
            );
          })}
        </div>
        ) : null}

        {/* YOUR CLIMB (the room the podium gave back; desktop only - a phone has the sticky YOUR row): your hero, your
            rank, and the one next step - the player to pass and the gap, or the next cut line. THIS WEEK adds the gem
            ladder the week pays. */}
        {!narrow && !band && (
          <aside className={`lb2-climb lb2-slide${wk ? ' is-week' : ''}`} aria-label="Your climb">
            <span className="lb2-climb-k">YOUR CLIMB</span>
            {meRow ? (
              <div className="lb2-climb-me">
                <span className="lb2-climb-hero" aria-hidden="true"><CastArt className="lb2-climb-cast" id={heroById(heroes[meRow.id]) ? heroes[meRow.id] : castFor(meRow.id, true).id} live={climbLive} keepFrames /></span>
                <span className="lb2-climb-rank">
                  {!wk ? <RankSeal rank={meRow.rank} className="lb2-climb-seal" /> : <b className="lb2-climb-n">#{fmt(meRow.rank)}</b>}
                  {myPct ? <span className="lb2-climb-pct">TOP {myPct}%</span> : null}
                  {!wk ? (
                    <button type="button" className="lb2-lg-open lb2-climb-open" onClick={() => setLadder(true)} aria-label="See all leagues">
                      <LeagueBadge rank={meRow.rank} art={false} range className="lb2-climb-league" data-testid="lb2-climb-league" />
                    </button>
                  ) : null}
                </span>
              </div>
            ) : (
              // not on the board yet (dec12 fit sweep): the panel was one line at the foot of an empty box. YOUR hero stands
              // in it, and a player with no name gets the CLAIM button right there (the same form as the YOU pill)
              <div className="lb2-climb-empty">
                <span className="lb2-climb-hero" aria-hidden="true"><CastArt className="lb2-climb-cast" id={heroById(readMain()) ? readMain() : 'bomb'} live={climbLive} keepFrames /></span>
                {/* dec16: while the board loads it is not an empty board (the podium's '…' rule, nov6) — no 'play a game' line yet */}
                <p className={`lb2-climb-none${profile && !data.loaded ? ' is-wait' : ''}`}>{profile && !data.loaded ? 'FINDING YOUR PLACE…' : profile ? 'PLAY A GAME TO GET ON THE BOARD' : 'CLAIM A NAME TO GET ON THE BOARD'}</p>
                {!profile ? <button type="button" className="lb2-climb-claim" onClick={() => setRenaming(true)}>CLAIM A NAME</button> : null}
              </div>
            )}
            {meRow && climbTo ? (
              <p className="lb2-climb-next">
                <span className="lb2-climb-pass">PASS <b>{softBreak(climbTo.username)}</b></span>
                {climbGap ? <span className="lb2-climb-gap">{climbGap.text}</span> : null}
                {climbGap ? <span className="lb2-climb-bar" aria-hidden="true"><i className="lb2-fill" style={{ width: `${Math.round(climbGap.fill * 100)}%` }} /></span> : null}
              </p>
            ) : null}
            {meRow && Number(meRow.rank) > 10 ? (() => { const g = climbGoal(Number(meRow.rank), wk); return <p className="lb2-climb-band"><b>{fmt(g.n)}</b> TO {g.to}</p>; })() : null}
            {/* SAVE YOUR RANK (nov21): a guest with a name is asked here, in the panel's own flow (SignInPrompt) */}
            {!wk && profile ? <SignInPrompt key={profile.id} place="board" className="lb2-signin" title="SAVE YOUR RANK" why={signWhy(meRow, profile)} /> : null}
            {wk ? (
              <ol className="lb2-climb-prizes" aria-label="This week's prizes">
                {Array.from({ length: 10 }, (_, i) => i + 1).filter((k) => weekPrize(k)).map((k) => (
                  <li key={k} className={meRow && Number(meRow.rank) === k ? 'is-me' : undefined}><span>#{k}</span><KitIcon name="gems" size={16} shadow={1} extras={false} />+{fmt(weekPrize(k))}</li>
                ))}
              </ol>
            ) : null}
          </aside>
        )}

        {narrow && profile ? <SignInPrompt key={profile.id} place="board" className="lb2-signin is-narrow" title="SAVE YOUR RANK" why={signWhy(meRow, profile)} fold="(max-height: 700px)" /> : null}
        <div className="lb2-cols" aria-hidden="true">
          <span>#</span><span className="lb2-cols-who"><span className={myPct ? 'lb2-cols-pl has-pct' : 'lb2-cols-pl'}>PLAYER</span>{wk ? <span className="lb2-cols-prize"> · TOP 10 WIN GEMS</span> : myPct ? <span className="lb2-pct" data-testid="lb2-pct">YOU: TOP {myPct}%</span> : null}</span><span /><span className="lb2-num">{hR}</span><span className="lb2-num">{hL}</span>
        </div>
        <div className="lb2-list lb2-slide"><div className="lb2-scroll" ref={scrollRef}>
          {!data.loaded && (
            <div className="lb2-skel" aria-label="Loading the board">
              {Array.from({ length: 8 }, (_, i) => <div key={i} className={`lb2-skel-row${i % 2 ? '' : ' is-odd'}`} aria-hidden="true"><span /><span /></div>)}
              <KitState kind="loading" className="lb2-state is-over" title="LOADING THE BOARD" testId="lb2-state" />
            </div>
          )}
          {data.loaded && data.error && (
            <KitState kind="error" className="lb2-state" title="BOARD OFFLINE" line="Couldn’t reach the board. Your levels are saved on this device." action="RETRY" onAction={tab === 'week' ? loadWeekTab : loadAll} testId="lb2-state" />
          )}
          {data.loaded && !data.error && rows.length === 0 && <KitState kind="empty" className="lb2-state" title={wk ? 'NOBODY YET THIS WEEK' : 'NOBODY ON THE BOARD YET'} line={wk ? 'Play a game and be the first to climb.' : 'Play a game to take the top spot.'} testId="lb2-state" />}
          {data.loaded && !data.error && list.map((r, k) => {
            const mine = !!(myId && r.id === myId);
            // RIVAL + CHASE (Andy oct15 night "ways for people on leaderboard to feel even more addicted"; research: the
            // player right above you is the strongest pull a board has — a near, beatable target beats a distant top 10)
            const meK = myId ? list.findIndex((x) => x.id === myId) : -1;
            const rival = meK > 0 && list[meK - 1].rank === list[meK].rank - 1 ? list[meK - 1] : null;
            const isRival = !!(rival && r.id === rival.id);
            const gap = mine && rival ? gapTo(r, rival, tab, gains) : null;
            const n = nums(r, tab, gains);
            // the row's head: the hero they wear, else the cast member their id gives them, cropped to ITS head (faceBox.js)
            const faceId = heroById(heroes[r.id]) ? heroes[r.id] : castFor(r.id, mine).id;
            // BANDS (Andy oct14): a divider where a band starts — TOP 10 (the list opens on it), TOP 25, TOP 50 — and
            // past the board, the pinned YOU row gets its own. The rank number wears its band's colour.
            const rowBand = rankBand(r.rank);
            const tier = wk ? null : leagueOf(r.rank); // ALL TIME: every row wears its league's badge, its place on the plate
            const prevBand = k > 0 ? rankBand(list[k - 1].rank) : null;
            // ALL TIME: the cut lines are the RANK LEAGUE boundaries (leagues.js - CHAMPION, TITAN at #11, MASTER at #51, and
            // past the board YOUR league over your row), read from leagueOf so the dividers can never drift from the badges.
            // THIS WEEK keeps its TOP bands (the week board's places are not league places; TOP 10 is the prize zone).
            const league = wk ? null : leagueOf(r.rank);
            const sep = isLeague ? null : wk
              ? (rowBand ? (rowBand !== prevBand ? `TOP ${rowBand.top}` : null) : k > 0 && prevBand ? 'YOUR RANK' : null)
              : (league && (k === 0 || leagueOf(list[k - 1].rank) !== league) ? league.name : null);
            return (
              <Fragment key={r.id}>
              {/* the cut line: a slim flat divider - the league badge (or the week's band name), then a rule in its colour
                  (Andy nov2: the painted ribbons "look horrendous") */}
              {sep && (league
                ? <button type="button" className="lb2-sep is-league" data-league={league.key} onClick={() => setLadder(true)} aria-label={`${league.name}, ${rangeLabel(league).toLowerCase()}. See all leagues`}><LeagueBadge rank={r.rank} range className="lb2-sep-league" /></button>
                : <div className="lb2-sep" data-band={rowBand ? rowBand.tone : 'you'} aria-hidden="true"><span className="lb2-sep-name">{sep}</span></div>)}
              <div className={`lb2-row is-peek${mine ? ' is-me' : ''}${isRival ? ' is-rival' : ''}${isNear(r) ? ' is-near' : ''}${k % 2 ? ' is-odd' : ''}`} data-rank={r.rank} data-band={band ? band.tone : undefined} data-tier={tier ? tier.key : undefined} data-id={r.id} {...peekProps(r, setPeek)}>
                {/* a 4+ digit rank (#1,000 … #99,999, Andy nov2 "rankings in 1000's overlap") steps its number down a size per
                    digit and widens only its own row's rank column, never running into the face */}
                <span className={`lb2-rk${tier ? ' has-seal' : ''}`} data-len={tier ? undefined : String(fmt(r.rank)).length}>{tier ? <RankSeal rank={r.rank} className="lb2-seal" /> : fmt(r.rank)}</span>
                <span className="lb2-who-cell">
                  {/* A FACE ON EVERY ROW (oct28: rows read as people, not plain text): the hero they wear, else the cast
                      member their seat colour gives them (the podium's rule) */}
                  <span className="lb2-face" aria-hidden="true" data-hero={faceId}>{facesIn ? <img src={headSrc(faceId)} onError={headFallback} style={headImgStyle(faceId)} alt="" draggable="false" decoding="async" loading="lazy" /> : null}</span>
                  <span className="lb2-who-text">
                  <span className="lb2-name-line">
                    {mine && <span className="lb2-you">YOU</span>}
                    {/* oct29 audit: FitText shrank long names to 6.5px. A row name keeps a readable size (13px floor desktop,
                        16px phone) and takes a SECOND LINE instead; the row grows to hold it */}
                    <span className="lb2-name lb2-name--wrap" style={{ '--nl': nameEms(r.username) }}>{softBreak(r.username)}</span>
                    {isRival && <span className="lb2-rival">RIVAL</span>}
                    {wk ? <Prize rank={r.rank} /> : null}
                  </span>
                  {/* a TOP 10 player's description owns the second line (yours steps aside for the chase / tier news) */}
                  {/* the visit you climbed INTO a tier, that news owns the second line (the chase is back next look) */}
                  {mine && newTier ? <span className="lb2-chase"><span className="lb2-new-tier">NEW · {newTier.label}</span></span> : null}
                  {mine && !newTier && (rival || r.rank > 10) ? (
                    <span className={`lb2-chase${rival ? ' has-rival' : ''}`}>
                      {/* THE GAP BAR (Andy nov2 climb pick 1): the chase line's underline fills with how much of the deciding
                          stat you already have; the number it still needs replaces "FOR #n" */}
                      {gap ? <i className="lb2-gap lb2-fill" style={{ width: `${Math.round(gap.fill * 100)}%` }} aria-hidden="true" /> : null}
                      {/* YOUR distance to the NEAREST band rides INSIDE this line's FitText, after the rival — never beside your
                          name, where a long or shrunk name ran under it (Andy oct26 "overlap with my username and '15 TO TOP
                          10'"): the two scale as one, so they can never cross */}
                      {rival ? <FitText className="lb2-chase-fit" min={0.55}>PASS <b>{rival.username}</b>{gap ? <span className="lb2-gap-n"> {gap.text}</span> : <span className="lb2-chase-for"> FOR #{fmt(rival.rank)}</span>}{r.rank > 10 ? <span className="lb2-band-tag"><b>{fmt(climbGoal(r.rank, wk).n)}</b> TO {climbGoal(r.rank, wk).to}</span> : null}</FitText> : null}
                      {/* the NEAREST band, not always TOP 10 (Andy oct15: winnability motivates — a goal you can reach); on a
                          small stage with a rival it steps aside so neither is cut */}
                      {r.rank > 10 && !rival ? <span className="lb2-chase-band"><b>{fmt(climbGoal(r.rank, wk).n)}</b> TO {climbGoal(r.rank, wk).to}</span> : null}
                    </span>
                  ) : null}
                  {/* Andy oct8: only the TOP 3 wear name plates (the podium) — rows 4+ give that room to the FULL name */}
                  </span>
                </span>
                <Move n={data.moves[r.id] || 0} />
                <span className="lb2-r">{n.r}</span>
                <span className="lb2-lv">{n.lv}</span>
              </div>
              </Fragment>
            );
          })}
        </div></div>

      </div>
      {ladder ? <LeagueLadder rank={allMe ? allMe.rank : null} onClose={() => setLadder(false)} /> : null}
      {peek ? <Suspense fallback={null}><ProfileCard row={peek} mine={!!(myId && peek.id === myId)} onClose={() => setPeek(null)} /></Suspense> : null}
    </div>
  );
}
