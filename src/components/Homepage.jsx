// Homepage.jsx
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lazyWithReload } from '../lib/chunkReload';
import OverlaySkeleton from './OverlaySkeleton';
import { rollsEnabled } from '../progress/rollsFlag';
import { GAMES, ALWAYS_SHOWN } from '../gameData';
import { pickMenuModes, readMenuPicks, bumpMenuPick, MENU_CARD_MAX } from '../progress/menuModes.js';
import { masteryWords } from '../progress/mastery.js';
import { useSound } from '../contexts/SoundContext';
import { playWipe } from '../lib/navWipe';
import { sfx, setMuted as setJuiceMuted } from '../juice';
import GameCard from './GameCard';
import { MenuXpFx } from './MenuXp';
import { KitXpBar } from './kit/KitXpBar.jsx';
import { useMenuRoomsPoll } from './menuRoomsPoll.js';
// OPEN ROOMS (nov2): the panel / chip are a lazy chunk (payload ratchet), mounted once the first public_rooms reply lands
const MenuRooms = lazyWithReload(() => import('./MenuRooms.jsx'), 'MenuRooms');
import { MenuIcons, MenuRail, MenuMarkChip, MenuGearSlot, MenuGearSlot2, MenuGear2Chip, focusNav } from './MenuNav';
import { useXpCapture } from '../progress/useXpCapture';
import { letterXpNow } from '../progress/letterXp';
import { nextLevelChest, climbPeak } from '../progress/v3/levelChest.js';
import { useWinsBalance } from '../progress/useWinsBalance';
import { consumePendingWinsStamp, hasSeenWinsHint, markWinsHintSeen } from '../progress/wins';
import { consumePendingRebirth, getRebirths, rebirthThreshold, needAt, loadProgress, getKeyTier, tableRebirthThreshold } from '../progress/xp';
import { careerLevel } from '../progress/popGrowth';
import { powerForm } from '../progress/powerArt.js';
import { peekRebirthNow, takeRebirthNow, isRebirthReadyNow, nextRebirthStep } from '../progress/rebirthNow';
import { rebirthWordsShort, lifetimeGameWords } from '../progress/rebirthWords';
import { setStatsTab } from '../lib/statsTab';
import { getStreak } from '../progress/streak';
import { modeOpened as evModeOpened, lockedModeClicked as evLockedModeClicked, firstWinsEarned as evFirstWinsEarned, streakDay as evStreakDay, refreshSessionProps } from '../lib/events.js';
import { canAffordAny, buyKeyPower, wornPopStyle, EQUIP_CHANGE } from '../progress/shop';
// THE KIT's BAR (oct27): a worn POP STYLE dresses the whole XP bar. kitArt.js (+ its kitBar.css) is a LAZY chunk,
// imported only while a paid look is worn — CLASSIC never fetches it, so it never weighs on the first paint.
import { runAutomation } from '../progress/stars';
import { isModeLocked } from '../progress/modeAccess';
import { peakLevel } from '../progress/peakLevel';
import { liveReveal } from '../progress/reveal';
import { gearsGate } from '../progress/gearsGate'; // FIRST-RUN PROGRESSIVE REVEAL: which menu systems a newcomer sees yet
import TitlePlay from './TitlePlay.jsx'; // the fresh menu's TITLE (hero + PLAY) — stage 0 of the reveal
// unlock-ladder: FRAME cosmetics + the NEXT-unlock teaser. The ladder's THEME half was dropped
// on merge — main's themes system (syncThemeUnlocks above) supersedes it — so this only supplies
// LV-badge frames now (see unlockLadder.js LADDER, frames-only).
import { grantUnlocks, grantRebirthUnlock, getFreeUnlocks, currentCosmetic } from '../progress/unlockLadder';
import MenuFrame from './MenuFrame';
import { menuTier, getSeenTier, setSeenTier, TIER_NAMES, MILESTONE_MAX_HOLD_MS } from '../progress/menuTier';
import { flagOn } from '../lib/featureFlags';
import { noteWallLevel, wallTierFor, getWallTier, WALL_FX_DONE_EVENT } from '../progress/wallTier';

import ScreenBoundary from './ScreenBoundary';
// E6: MARKS opens on a tap — its own lazy chunk, out of the homepage's initial payload
// MARK ROLLS ship dormant behind rollsFlag (rule P held them, PR #156): the legacy panel until Andy turns rolls on.
// With rolls ON, MARKS opens the full-screen ROLL screen (Andy oct5); its INDEX button opens the MARKS INDEX.
const ROLLS = rollsEnabled();
const MarksIndex = ROLLS
  ? lazyWithReload(() => import('./rollScreen/RollScreen'), 'RollScreen')
  : lazyWithReload(() => import('./MarksIndexLegacy'), 'MarksIndexLegacy');
import { markById, unlockedMarks, getEquippedMark, hasUnseenMarks, markMarksSeen, takeMarkRankUp, MARK_RANK_NAMES, markBlurbAt, marksRevealed, equipMark, MARKS_UNLOCK_LEVEL } from '../progress/marks';
import { wornMarkId, markEntry, loadRollState } from '../progress/markRollsCore'; // the menu chip only — the roll system is lazy with MARKS
import { useGems } from './gems/GemChip';
import { canAffordRoll, ROLL_PRICE_GEMS } from '../progress/gemsCore';
import { ACHIEVEMENTS, loadEarned } from '../progress/achievements';

// The achievement each mark comes from, by name — the locked cards say what to go and do rather
// than showing a silhouette, because a mark you cannot have is only interesting if it is a goal.
const ACH_NAME = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a.secret ? 'A SECRET' : a.name]));
// LAZY (dec26): the tour spotlight is a first-visit-only overlay, so it no longer rides every menu's first paint.
const Spotlight = lazyWithReload(() => import('./Spotlight'), 'Spotlight');
import { hasSeenMenuSpotlight, markMenuSpotlightSeen, markMenuSeen, isGamesTourDue, setGamesTourDue } from '../progress/onboarding';

// FIRST-RUN TOUR timing: wait out the intro (the READY? sweep + knife-split, as PatchNotesHost's SLICE_WAIT_MS), a beat
// between the steps, and a short hold on step 2 so a tap still in flight from step 1 cannot dismiss it
const TOUR_WAIT_MS = 2600;
const TOUR_GAP_MS = 1200;
const TOUR_HOLD_MS = 700;
const TOUR_READ_MS = 1800; // step 2: a LETTER closes it only after this long up (a tap / Enter / Esc / Space after the hold)
let tourWaited = false; // the intro plays on the first menu of a page load only
import BoostDock from '../frenzy/LazyBoostDock';
import AudioControls from './AudioControls';
import ConnectingContent from './ConnectingContent';
import ErrorBoundary from './ErrorBoundary.js';
import OfflineNote from './OfflineNote.jsx';
import { useOnline } from '../lib/useOnline.js';
import MobileMenu from './MobileMenu';
import ClaimPopup from '../claims/ClaimPopup.jsx';
import { patchSeen } from './patchNotes/patchSeen.js';
import { mainFaceSrc, titleHeroSrc } from '../cast/mainFace.js';
import { wornAvatarFrame, KIT_CHANGE } from '../cast/avatarFrame.js';
const AvatarFrame = lazyWithReload(() => import('../cast/AvatarFrame.jsx'), 'AvatarFrame'); // only when a frame is worn (payload ratchet)
import { useClaims } from '../claims/useClaims.js';
import { queueClaim, trimClaimInbox } from '../progress/claims.js';
import { moments } from '../lib/moments';
import { momentOpts, MENU_MOMENTS, CARD_MS, WALL_SETTLE_MS } from '../lib/menuMoments';
import { useMomentHold } from '../lib/useMomentSlot';
import { LEADERBOARD_ENABLED, getMyProfile, submitStats as submitBoardStats, startClimbPush, checkRankUp, markBoardSeen, getBoardSeenEpoch, hasRankNews, setRankNews, getLastRank, rankStatus, onRankAnswer, restoreFromCloud, hasDevResetNotice, clearDevResetNotice } from '../leaderboard/client.js';
// Rare one-shot moments ride their own lazy chunks: they render on a tiny fraction of menu visits,
// so they stay out of the homepage's initial payload (e2e/payload-budget ratchet).
const ProfilePopup = lazyWithReload(() => import('./profile/ProfilePopup.jsx'), 'ProfilePopup');
const RankUpMoment = lazyWithReload(() => import('../leaderboard/RankUpMoment.jsx'), 'RankUpMoment');
const DevResetNotice = lazyWithReload(() => import('../leaderboard/DevResetNotice.jsx'), 'DevResetNotice');
// T (Andy oct2): the unlock tutorials — lazy, mounted only on a settled menu past LV1 (see below)
// Overlays that only render when opened load on first open (payload ratchet; H2 batch offset).
const LockedPreviewDialog = lazyWithReload(() => import('./LockedPreviewDialog'), 'LockedPreviewDialog');
const GearsLockedPreview = lazyWithReload(() => import('./gearsPreview/GearsLockedPreview'), 'GearsLockedPreview');
// PROGRESSION v3 (SEASON2, default OFF): no menu claim notifications (claims.js is empty in season 2); every claim
// lives in ACHIEVEMENTS (gems) — V3.Trophy takes the ACHIEVEMENTS tile's place in the top-right cluster. OFF = unchanged.
// The REWARDS panel loads on first open (H4 payload offset): only the small ClaimPopup is on the menu at rest.
const ClaimsPanel = lazyWithReload(() => import('../claims/ClaimsPanel.jsx'), 'ClaimsPanel');
// The mode dialog loads on demand (payload ratchet, PV10 offset): fetched the moment a pointer or focus first
// enters the menu (long before a card can be clicked), so the first open never waits on the network.
// ONE import promise for the warm-up AND the lazy() (dec14 fix/layout-shift): Vite's preload helper waits for a chunk's
// stylesheet only on the call that inserts its <link>. With two import() calls, the second resolved when the JS did,
// so the dialog's first frame could mount UNSTYLED (a static block 1500px tall under the menu; the page scrolled to it,
// then snapped back when ModeDialog.css landed). A failed load clears the promise so the next open retries.
let modeDialogP = null;
const loadModeDialog = () => {
  if (!modeDialogP) modeDialogP = import('./ModeDialog').catch((e) => { modeDialogP = null; throw e; });
  return modeDialogP;
};
const ModeDialog = lazyWithReload(loadModeDialog, 'ModeDialog');
let modeDialogWarm = false;
const warmModeDialog = () => {
  if (modeDialogWarm) return;
  modeDialogWarm = true;
  loadModeDialog().catch(() => { modeDialogWarm = false; });
};
// The NEW SYSTEM / NEW MARK reveal sticker loads when a claim reveals (payload ratchet).
const ClaimReveal = lazyWithReload(() => import('../claims/ClaimReveal.jsx'), 'ClaimReveal');
const TutorialHost = lazyWithReload(() => import('../tutorials/TutorialHost.jsx'), 'TutorialHost');
const PatchNotesHost = lazyWithReload(() => import('./patchNotes/PatchNotesHost.jsx'), 'PatchNotesHost');
const PatchNotesReplay = lazyWithReload(() => import('./patchNotes/PatchNotes.jsx'), 'PatchNotes');
// SIGN IN WITH GOOGLE (085): a restore still waiting on the player's OK (the popup's own landing mounts itself: mountLanding.jsx)
import { GOOGLE_ON } from '../leaderboard/googleFlag.js';
const AuthLanding = lazyWithReload(() => import('./account/AuthLanding.jsx'), 'AuthLanding');
const authLanding = () => {
  if (!GOOGLE_ON) return false; // VITE_GOOGLE_ON off: no landing, ever (googleFlag.js)
  try { return !!localStorage.getItem('taw.auth.pending'); } catch { return false; }
};
// the paid gems' flight (KitFly) — lazy: it mounts only when a purchase owes the GEMS pill a flight, never on boot
const GemFly = lazyWithReload(() => import('./kit/KitFly.jsx').then((m) => ({ default: m.KitFlyLayer })), 'GemFly');
// YOUR GEAR → the worn gear's sheet (Andy oct9): the INDEX's GEAR SHEET, loaded on the tap (payload ratchet)
const EquipScreen = lazyWithReload(() => import('./EquipScreen.jsx'), 'EquipScreen');
import LiveTicker from '../leaderboard/LiveTicker.jsx';
import { announceTick, isLevelMilestone } from '../leaderboard/live.js';
import useMediaQuery from '../lib/useMediaQuery';
import { formatNum, formatShort } from '../format';
import { hasPlayedBefore } from '../visitHistory';
import { V3, SEASON2 } from '../progress/season';
import { leagueOf, leagueMove, LEAGUE_ART } from '../leaderboard/leagues.js';
import { takeRefundNote } from '../progress/cosmeticsRetire';
import DailyTile from './contracts/DailyTile.jsx'; // DAILY CONTRACTS + the streak flame (joins the rail)
import { PAYMENTS_ON } from '../payments/flag.js';
import { whenArrivalClosed } from './linkArrival/arrivalHold.js'; // PAID GEMS (default OFF): the lazy pick-up below
import './wall-system.css';
import './Homepage.css';
import './MobileMenu.css';
import { reduceMotion } from '../lib/reduceMotion';
import { preloadMode } from '../lib/modePreload';
import { installNavPreload } from '../lib/screenPreload';

// PHONE FIRST SCREEN (feat/mobile-first-screen). At or below this width the menu renders as
// three full-width typographic rows instead of the card grid — see MobileMenu.jsx. This is a
// RENDER branch, not a CSS one, because the win is the ~390 card nodes never mounting.
const PHONE_MENU_QUERY = '(max-width: 480px)';

// SHORT-WIDE DESKTOP (the old CHROMEBOOK PAGES query). The menu used to page three cards at a time here
// behind ← / → arrows; since feat/menu-six-grid the cards are one 3-across grid with no arrows: the six modes
// you open most fill the first screen (progress/menuModes.js), the next row peeks in under them, and the cards
// area scrolls down to the rest (Andy nov25). The query picks the stage's centre-column arrangement (data-paged).
const PAGED_MENU_QUERY = '(min-width: 761px) and (min-aspect-ratio: 5/4)';
// the right-column PROFILE layout on the wide paged menu: 'chip' (default) | 'slab' (?menu=slab — for comparing)
const MENU_VARIANT = (() => { try { return new URLSearchParams(window.location.search).get('menu') === 'slab' ? 'slab' : 'chip'; } catch { return 'chip'; } })();
const PAGED_CARD_MAX_W = 560;
// the scrolling grid (short-wide stage): rows on the first screen, and how much of the next row peeks in under them
const MENU_VIS_ROWS = 2;
// the filled grid's narrowest card: its pay line steps down to 13px there and wraps whole at "/ WORD" (GameCard.css)
const FILL_CARD_MIN_W = 130;
// the third row's visible strip: ~6% of the cards area, 24-44px — plainly "there's more"; on a short Chromebook
// (1366x657) as little height as the cards can spare (two full rows there already use every pixel at 3:4), and under
// a 400px cards area (1280x551, 1163x501) a 12px sliver, so the squat cards keep room for their names
const menuPeekPx = (regionH) => (regionH < 400 ? 12 : Math.min(44, Math.max(24, Math.round(regionH * 0.06))));

// How long a queued connect attempt shows the plain CONNECTING… state before we
// assume a COLD START (the Render free tier sleeps when idle and takes ~30-60s to
// wake) and switch to the reassuring WAKING THE SERVER… copy — a static spinner
// reads as broken over that long, so people bail. Named production default; a
// dev/test override (?coldstart=<ms>, 0-60000) lets E2E trip the phase-2 copy
// without a real 4s wait. The connect/auto-fire flow itself is untouched.
const COLD_START_HINT_MS = 4000;
// GIVE UP on a connect after 75 s: past the 30–60 s Render cold start, so a real wake-up still lands.
// ?giveup=<ms> (0-120000) is the same kind of test seam as ?coldstart=.
const CONNECT_GIVE_UP_MS = 75000;
function connectGiveUpMs() {
  try {
    const raw = new URLSearchParams(window.location.search).get('giveup');
    if (raw != null) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0 && n <= 120000) return n;
    }
  } catch {
    /* location unavailable */
  }
  return CONNECT_GIVE_UP_MS;
}
function coldStartHintMs() {
  try {
    const raw = new URLSearchParams(window.location.search).get('coldstart');
    if (raw != null) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0 && n <= 60000) return n;
    }
  } catch {
    /* location unavailable — fall back to the default */
  }
  return COLD_START_HINT_MS;
}

/**
 * The lobby/homepage screen. Clicking a card or an action button calls the
 * matching passed-in handler from App (which owns the create/join room flow and
 * WebSocket wiring). The handlers are guarded so a missing one is simply a no-op.
 */
// What the menu XP bar last showed this session (see SESSION MEMORY in Homepage).
const barSeen = { level: null, frac: 0 };

// One cloud check per PAGE LOAD (restore + the dev's reset flag) — see the effect below.
let cloudBootChecked = false;

// the word the nav wipe flashes as each menu sheet opens = that sheet's own title (closing wipes back with no word)
const SHEET_WIPE_WORDS = { roll: 'ROLL', index: 'INDEX', gear: 'YOUR GEAR', gear2: '2ND GEAR', claims: 'REWARDS', profile: 'PROFILE' };

let paidAsked = false; // PAID GEMS: the pick-up runs once a page load

export default function Homepage({ onSelectGame, onPlaySolo, onRaceQuickMatch, onCreateRoom, onJoinRoom, onQuickPlay, onCredits, onStats, onLeaderboard, onShop, onRebirth, onSatRush, onChain, onFuse, onOddball, wsStatus, serverEventId, blitzPacks, onToggleBlitzPack, onSetAllBlitzPacks, blitzRounds, onSetBlitzRounds, restoreFocus = null, onFocusRestored, musicMuted = false, onToggleMusic, rooms = null, onRefreshRooms = null, onJoinPublicRoom = null, onWatchPublicRoom = null, onCreatePublic = null, playerName = '' }) {
  // Once any navigation action fires we're about to transition away; lock the
  // buttons so a rapid second click can't double-fire. State resets naturally
  // because the component unmounts on the screen change.
  const [navigating, setNavigating] = useState(false);
  // True on phones (<=480px). Drives the whole first-screen swap below.
  const isPhoneMenu = useMediaQuery(PHONE_MENU_QUERY);
  // Short-wide desktop (Chromebook / 125%-scaled laptop): the card row pages, 3 full-ratio cards a page.
  const isPagedMenu = useMediaQuery(PAGED_MENU_QUERY) && !isPhoneMenu;
  // the paged desktop's right column (≥ 1200px, Homepage.css .hp-main) carries the DAILY chip; the icon cluster's
  // flame is only RENDERED where that column isn't — a CSS-hidden twin kept its dot in the DOM under nothing (oct19-ui)
  const hasMainColumn = useMediaQuery('(min-width: 1200px)') && isPagedMenu;
  // THE SIX CARDS (progress/menuModes.js): the six modes this browser opens most (featured pinned), the rest
  // under MORE GAMES. Read ONCE per menu mount, so a card never swaps seats while the menu is up.
  const [menuModes] = useState(() => {
    const words = {};
    for (const g of GAMES) { try { words[g.id] = masteryWords(g.id); } catch { words[g.id] = 0; } }
    return pickMenuModes({ games: GAMES, picks: readMenuPicks(), words, pinned: ALWAYS_SHOWN, max: MENU_CARD_MAX });
  });
  // every mode is on the grid: the six most-opened first (they fill the first screen), the rest in the rows below —
  // the cards area scrolls down to them (Andy nov25 "make it scrollable downwards")
  const menuGames = useMemo(() => [...menuModes.shown, ...menuModes.more], [menuModes]);
  // The phone menu's TYPE A WORD hook (WordHook.jsx) is for visitors who have never started a
  // game. Read once per mount: starting a round navigates away, so it is gone on the way back.
  const [firstTimer] = useState(() => !hasPlayedBefore());
  // CONNECT-GATING: the socket connects in the background while this menu is
  // already live (a cold Render backend can take 30-60s). If the user fires a
  // connect-dependent action (CREATE / JOIN) before the socket is open we must
  // NOT no-op: we mark that control "CONNECTING…", stash the intent, and the
  // effect below fires the SAME action the instant wsStatus flips to 'open'. When
  // the socket is already open this path is byte-identical to firing immediately.
  const [connecting, setConnecting] = useState(null); // 'create' | 'join' | null
  const pendingActionRef = useRef(null);
  // GIVE UP (dec12): a server that never answers used to leave CREATE / JOIN on WAKING THE SERVER… forever — and the
  // whole menu disabled (`navigating` never came back). The wait now ends: at CONNECT_GIVE_UP_MS (a Render cold start
  // is 30–60 s, so this stays honest about the wake-up) or at once with no internet. Then the dialog shows SERVER
  // ASLEEP with TRY AGAIN (the same intent, re-armed) and PLAY SOLO (a precached mode). Presentation + this timer only:
  // the socket, its reconnect loop and every message handler are untouched — the socket keeps retrying underneath.
  const intentRef = useRef(null); // { controlId, action } — the last connect intent, for TRY AGAIN
  const connectStartRef = useRef(0); // when the current wait began (the socket's backoff flips wsStatus; the clock must not restart)
  const [gaveUp, setGaveUp] = useState(null); // null | { controlId, offline }

  // Run a connect-dependent action now if the socket is open; otherwise record
  // the intent (and which control to show "CONNECTING…" on) for auto-fire.
  function runWhenConnected(controlId, action) {
    // Mark the control pending on BOTH paths. On the warm path (socket already
    // open) the action fires immediately, but for quickplay/daily it only SENDS
    // create+start over the socket — the view doesn't change until game_started
    // lands — so without this the button would show nothing but opacity 0.6 for
    // the whole round-trip. (For CREATE/JOIN, whose action changes the view
    // synchronously, this commits in the same batch as the view swap and never
    // paints, so the warm path stays instant.) The pending state is cleared on the
    // serverEventId bump (see the effect below), not here.
    intentRef.current = { controlId, action };
    connectStartRef.current = Date.now();
    setGaveUp(null);
    setConnecting(controlId);
    if (wsStatus === 'open') {
      action();
    } else {
      pendingActionRef.current = action;
    }
  }

  // Fire the one queued intent the moment the socket opens (warm path leaves this
  // a no-op - nothing was ever queued, so no "CONNECTING…" flash). We deliberately
  // do NOT clear `connecting` here: the socket opening is only the FIRST half of
  // the wait — quickplay/daily then round-trip create+start before the view flips
  // on game_started. The pending state is cleared on the serverEventId bump below.
  // EVERY VISITOR GETS A NAME (Andy oct13): on the first key / tap, a browser with no board name claims a generated
  // one (leaderboard/autoName.js — lazy, once per load, never in the way). No sign-up step in front of the board.
  useEffect(() => {
    if (!LEADERBOARD_ENABLED) return undefined;
    const go = () => {
      window.removeEventListener('keydown', go, true);
      window.removeEventListener('pointerdown', go, true);
      import('../leaderboard/autoName.js').then((m) => m.autoName()).catch(() => {});
    };
    window.addEventListener('keydown', go, true);
    window.addEventListener('pointerdown', go, true);
    return () => {
      window.removeEventListener('keydown', go, true);
      window.removeEventListener('pointerdown', go, true);
    };
  }, []);

  useEffect(() => {
    if (wsStatus === 'open' && pendingActionRef.current) {
      const action = pendingActionRef.current;
      pendingActionRef.current = null;
      action();
    }
  }, [wsStatus]);

  // Clear the pending state when a server frame actually RESOLVES — serverEventId
  // (App.jsx) bumps once per drain carrying room_update/game_started/etc, i.e. the
  // moment the view is about to change. This keeps the spinner up through the whole
  // wait (connect + the create→start round-trip) instead of dying the instant the
  // socket opens. On the home screen no resolving frames arrive until our own
  // action triggers them, so this only ever fires for the action we started; the
  // mount run is a no-op (connecting is already null).
  useEffect(() => {
    setConnecting(null);
    pendingActionRef.current = null;
  }, [serverEventId]);

  // Stop waiting: drop the queued intent and hand the menu back (nothing fires if the socket opens later).
  const cancelConnect = useCallback(() => {
    pendingActionRef.current = null;
    setConnecting(null);
    setNavigating(false);
  }, []);
  useEffect(() => {
    if (!connecting || wsStatus === 'open') return undefined;
    const giveUp = () => {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      cancelConnect();
      setGaveUp({ controlId: connecting, offline });
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      giveUp();
      return undefined;
    }
    const left = Math.max(0, connectStartRef.current + connectGiveUpMs() - Date.now());
    const t = setTimeout(giveUp, left);
    window.addEventListener('offline', giveUp);
    return () => {
      clearTimeout(t);
      window.removeEventListener('offline', giveUp);
    };
  }, [connecting, wsStatus, cancelConnect]);
  // TRY AGAIN: the same intent, re-armed (fires the instant the still-retrying socket opens).
  function retryConnect() {
    const it = intentRef.current;
    if (!it) return;
    sound.click();
    setNavigating(true);
    runWhenConnected(it.controlId, it.action);
  }

  // COLD-START HINT (presentation only): while a connect attempt is pending and
  // the socket still isn't open, arm a per-attempt timer; when it fires we flip
  // the pending control from CONNECTING… to the WAKING THE SERVER… copy. Reset the
  // instant the attempt clears or the socket opens, and the effect's cleanup
  // clears the timer on any of those + on unmount. This layers ON TOP of the
  // connect/auto-fire flow above without changing it.
  const [coldStart, setColdStart] = useState(false);
  useEffect(() => {
    if (connecting && wsStatus !== 'open') {
      const t = setTimeout(() => setColdStart(true), coldStartHintMs());
      return () => clearTimeout(t);
    }
    setColdStart(false);
    return undefined;
  }, [connecting, wsStatus]);
  // The card currently hovered (drives the mascot's reaction pose).
  const [hoverGame, setHoverGame] = useState(null);
  // MARKS (feat/progression-clarity): the one equipped badge, and its picker. Read once on mount
  // and after an equip — the earned-achievement set only changes on a grant, which re-renders the
  // menu anyway.
  const [showMarks, setShowMarks] = useState(false);
  // a gear sheet's "SEE ACHIEVEMENT" (lib/openAchievement.js): the gear layer closes so the ACHIEVEMENTS screen is on top
  useEffect(() => {
    const close = () => setShowMarks(false);
    window.addEventListener('taw:open-achievement', close);
    return () => window.removeEventListener('taw:open-achievement', close);
  }, []);
  // REWARDS (Andy oct2): non-game rewards wait here until claimed; the button + its count only
  // exist while something is pending (the badge IS the notification).
  const claims = useClaims();
  const [showClaims, setShowClaims] = useState(false);
  const [claimReveal, setClaimReveal] = useState(null); // the NEW SYSTEM / NEW MARK reveal sticker
  // MARK ROLLS: the worn MAIN may be a ROLLED id (marks.js getEquippedMark only knows the legacy ones)
  const [equippedMark, setEquippedMark] = useState(() => wornMarkId());
  const earnedAch = loadEarned();
  const markUnlocked = unlockedMarks(earnedAch);
  const [marksNew, setMarksNew] = useState(() => hasUnseenMarks(markUnlocked.map((m) => m.id)));
  // E4: a new mark is owned the moment it unlocks (no inbox), so re-check on every claims event —
  // the MARKS button then says NEW MARK without waiting for the next menu mount.
  const markIdsKey = markUnlocked.map((m) => m.id).join(',');
  // a STABLE list for MARKS (keyed on its content, not a fresh array per render — the roll review's
  // must-fix 1: a new array every render made the index re-read storage mid-reveal)
  const markIdList = useMemo(() => (markIdsKey ? markIdsKey.split(',') : []), [markIdsKey]);
  useEffect(() => {
    if (hasUnseenMarks(markIdsKey ? markIdsKey.split(',') : [])) setMarksNew(true);
  }, [markIdsKey, claims]);
  // FIRST-RUN TOUR (Andy oct14 "people dk how to play … type for xp, games for wins … should instantly show for new
  // accts"): TWO spotlights, phone and desktop — 1 TYPE = XP (the level bar), then 2 GAMES = WINS (the Word Bomb
  // card / row; wins buy POWER, the multiplier). Step 1 is the old once-ever menu spotlight (same seen flag), so a
  // returning player never sees either. It waits for the intro (the READY? sweep + knife-split): mounted behind it,
  // the key/tap that skipped the intro used to dismiss it unseen. 0 = none · 1 = TYPE · 2 = GAMES.
  const [tourStep, setTourStep] = useState(() => (!hasSeenMenuSpotlight() ? 1 : isGamesTourDue() ? 2 : 0));
  const [tourReady, setTourReady] = useState(tourWaited);
  useEffect(() => {
    if (tourReady || !tourStep) return undefined;
    const t = setTimeout(() => { tourWaited = true; setTourReady(true); }, TOUR_WAIT_MS);
    return () => clearTimeout(t);
  }, [tourReady, tourStep]);
  const showMenuSpot = tourStep !== 0; // blocks the tutorials / patch notes for the whole tour, gap included
  // PATCH NOTES: returning = had already seen the menu spotlight when this menu mounted (fixed for the mount)
  // ALL RANKS popup (Andy oct11): the RANK plate opens it
  // Andy oct12 "make sure it does show up on everyone's screen": EVERY player with this release unseen gets it after
  // the knife-split — a first-timer too, once the menu spotlight is done (it blocks the host until then)
  const [patchDue] = useState(() => !patchSeen());
  // the UPDATE LOG tile (top-right cluster) re-opens the notes any time; the gift still pays only once
  const [showPatch, setShowPatch] = useState(false);
  // PROFILE (oct17): your hero + stats + description, a popup off the right column (paged) or the icon cluster (else)
  const [showProfile, setShowProfile] = useState(false);
  const [mainId, setMainId] = useState(null); // null = read from storage (mainFaceSrc); the popup reports a change
  const openProfile = useCallback(() => setShowProfile(true), []);
  // a side screen (BOARD / SHOP / GEARS / STATS / CONTRACTS / PROFILE …) starts loading when its button is hovered, pressed or
  // focused (lib/screenPreload.js, dec16): one delegated listener set for the whole menu, removed with it
  useEffect(() => installNavPreload(), []);
  // T: unlock tutorials mount once the menu has settled (the arrival wipe) and the mount-time moments — a
  // rank-up waits on the network — have announced themselves; from there the queue orders them (H5)
  const [tutReady, setTutReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setTutReady(true), 4500); return () => clearTimeout(t); }, []);
  const tourNextRef = useRef(0);
  useEffect(() => () => clearTimeout(tourNextRef.current), []);
  // step 1 → (a beat, so the first XP lands where they are looking) → step 2 → done
  const dismissMenuSpot = useCallback(() => {
    if (tourStep === 1) {
      markMenuSpotlightSeen();
      setGamesTourDue(true);
      setTourStep(-1); // between steps: nothing drawn, the tutorials / patch notes still wait
      tourNextRef.current = setTimeout(() => setTourStep(2), TOUR_GAP_MS);
    } else {
      setGamesTourDue(false);
      setTourStep(0);
    }
  }, [tourStep]);
  // "This browser has seen the menu" — recorded on MOUNT (not on any interaction), because the
  // only reader is the solo run-over offer, which exists to pitch the rest of the game to a
  // stranger who has never been here. Seeing the menu at all disqualifies you from that pitch.
  useEffect(() => { markMenuSeen(); }, []);
  // The mode whose expand-dialog is open: { game, el } (el = the clicked card
  // element, measured for the FLIP morph). Null when no dialog is showing.
  const [dialog, setDialog] = useState(null);
  // The locked mode whose read-only preview is open ({ game }), or null. Opened by clicking
  // a level-gated CHAIN/FUSE card; closes on scrim/Escape/✕. No play button.
  const [lockedPreview, setLockedPreview] = useState(null);
  const { sound, muted } = useSound();
  const news = useMemo(() => ({ onClick: () => { sound.click(); setShowPatch(true); } }), [sound]);


  // ---- Cards peek-scroll region (presentational) -------------------------------
  // The 3-column grid can wrap to >1 row; the region shows one full row + a peek of
  // the next and a "N MORE" pager scrolls down a row at a time. --rowh (the row-1
  // card height incl. its stagger margin) is MEASURED here on mount + resize and
  // written as a CSS var; the accept path never measures.
  // ---- Container-driven menu scale (item 1: title↔XP collision + fit/fill) ------
  // The stage is a fit-to-height flex column. We measure the available inner height
  // once on mount + on resize and derive --menu-scale — the factor the TITLE, CARD
  // GRID and XP BAR all key off — so the menu shrinks to fit short screens (no
  // overlap, no overflow) and the tall card region fills large screens. Capped at 1
  // (never grows past the tuned base sizes); floored so it never becomes illegible.
  const stageRef = useRef(null);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    // PHONE: none of this fit-math applies — the phone menu is a plain flex column that sizes
    // itself, and every element this measures (corner nav, XP cluster, card grid) is unmounted
    // at that width. Bailing here also keeps the resize handler's layout reads off phones.
    if (isPhoneMenu) return undefined;
    let raf = 0;
    let lastRegionH = 0; // the cards region's height as the last fit left it (the ResizeObserver below compares against it)
    // ---- CARD FIT (fix/card-fit-height) ------------------------------------------------------
    // The cards used to be the largest 3:4 box the region's HEIGHT allowed, so a short laptop got
    // a 171px card and its payout line ran 56-126px off the edge. Now a card has a MINIMUM width —
    // what its own text needs at the type floor — and a viewport that cannot give it that width at
    // 3:4 gets a different ARRANGEMENT, never a smaller card:
    //   1. 'normal' — the old layout; 3:4 cards if they clear the minimum, otherwise cards that
    //      keep the minimum width and take a squatter box (the scene is slice-to-cover).
    //   2. 'short'  — the stage re-flows (Homepage.css [data-fit='short']): the corner nav, JOIN
    //      and CREDITS share ONE bottom row, which frees the nav's right-hand reserve and a row.
    //   3. still short of height — the WORDMARK (only) shrinks by the measured deficit.
    // Layout reads here run on mount / resize only, never per frame.
    const textEm = (el) => {
      if (!el) return 0;
      const fs = parseFloat(getComputedStyle(el).fontSize) || 0;
      if (!fs) return 0;
      let w = 0;
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const r = document.createRange();
        r.selectNodeContents(n);
        for (const rc of r.getClientRects()) w += rc.width;
      }
      return w / fs;
    };
    // Whole-line em (sets the fit-to-slot size) and widest UNBREAKABLE chunk em (sets the minimum
    // card width): a line may wrap before "/ WORD" and before "(xN)", nowhere else.
    const lineEms = (lines) => {
      let whole = 0;
      let chunk = 0;
      for (const el of lines) {
        const all = textEm(el);
        // every breakable piece (" / WORD", and since oct3 the inline " · POWER ×N" perk) — summed out of the
        // unbreakable head, and each one is its own candidate chunk
        const pers = Array.from(el.querySelectorAll('.game-card-payout-per')).map(textEm);
        const per = pers.reduce((a, b) => a + b, 0);
        const perMax = pers.length ? Math.max(...pers) : 0;
        const mult = textEm(el.querySelector('.game-card-payout-mult'));
        // The perk's second line ("LONGER WORDS PAY MORE", its own block since E3) drops whole on a
        // narrow or short card (then it measures 0), so it never sets the minimum card width; the
        // slot is sized to the WIDER of the two lines, not their sum.
        const tail = textEm(el.querySelector('.game-card-perk-tail'));
        // the WINS icon (Andy oct10) is no text — its box + gap, in em of the line (KitIcon 22px at the line's size)
        const ico = el.querySelector('.game-card-payout-ico') ? 1.85 : 0;
        whole = Math.max(whole, all - tail + ico, tail);
        chunk = Math.max(chunk, all - per - mult - tail + ico, perMax, mult);
      }
      return { whole, chunk };
    };
    const measureMinW = (grid) => {
      const q = (sel) => Array.from(grid.querySelectorAll(sel));
      const xp = lineEms(q('.game-card-titlebar .game-card-xp'));
      const pay = lineEms(q('.game-card-titlebar .game-card-payout'));
      const foot = lineEms(q('.game-card-foot .game-card-xp, .game-card-foot .game-card-payout'));
      if (xp.whole) grid.style.setProperty('--xp-em', xp.whole.toFixed(3));
      if (pay.whole) grid.style.setProperty('--pay-em', pay.whole.toFixed(3));
      if (foot.whole) grid.style.setProperty('--foot-em', foot.whole.toFixed(3));
      // border 2x5 + side padding (bar: clamp(10px, 4.5cqw, 18px); foot: clamp(9px, 3.5cqw, 14px))
      // + the 2px slack in --line-room, at the 15px (bar) / 13px (foot) floors.
      const need = (em, floor, padMin, padK, padMax) => {
        let w = 12 + 2 * padMin + floor * em;
        const pad = Math.min(padMax, Math.max(padMin, padK * (w - 10)));
        w = 12 + 2 * pad + floor * em;
        return Math.ceil(w);
      };
      // 182 keeps the card's content box over 170px, where GameCard.css's small-card container
      // queries start dropping the badge / lock sub-line — this gate forbids hiding text to fit.
      // R1 (six cards — WORD RACE on for everyone): six 182px cards cannot share a 1163px row, and the
      // squat 3x2 fallback cut the names. At ≤170px GameCard.css only restyles (padding, name size) and
      // drops the perk tail — the badge, lock line and payout all stay — so six cards may go to 162 (a
      // 152px content box: at ≤150 the payout's unit drops). card-fit's "no hidden text, ≥13px" gate
      // is what holds this floor honest.
      const floor = grid.querySelectorAll('.game-card-magnet').length >= 6 ? 162 : 182;
      return Math.max(
        floor,
        need(Math.max(xp.chunk, pay.chunk), 15, 10, 0.045, 18),
        need(foot.chunk, 13, 9, 0.035, 14),
      );
    };
    // How far each card's text reaches past its own box (horizontal) and how much height it lacks.
    // Also publishes each card's --bar-text-h (the title bar's TEXT height) so a locked card's
    // plaque + scrim sit in the art ABOVE the name instead of on top of it (GameCard.css).
    const cardShortfall = (grid) => {
      let wide = 0;
      let tall = 0;
      const barText = [];
      for (const card of grid.getElementsByClassName('game-card')) {
        if (!card.offsetParent) continue; // not rendered (never expected: compute shows every page)
        const inner = card.clientHeight;
        for (const el of card.querySelectorAll('.game-card-name, .game-card-xp, .game-card-payout, .game-card-badge')) {
          if (el.clientWidth) wide = Math.max(wide, el.scrollWidth - el.clientWidth);
        }
        const bar = card.querySelector('.game-card-titlebar');
        if (bar) {
          const padT = parseFloat(getComputedStyle(bar).paddingTop) || 0;
          const textH = bar.offsetHeight - padT;
          const plaque = card.querySelector('.game-card-lock-plaque');
          // A locked card owes its plaque (plus the lock layer's own 14px padding) above the name.
          const lockH = plaque ? plaque.offsetHeight + 28 : 0;
          tall = Math.max(tall, textH + lockH - inner);
          barText.push([card, textH]);
        }
        const mast = card.querySelector('.game-card-masthead');
        const foot = card.querySelector('.game-card-foot');
        if (mast && foot) tall = Math.max(tall, mast.offsetHeight + foot.offsetHeight - inner);
      }
      for (const [card, h] of barText) card.style.setProperty('--bar-text-h', `${Math.ceil(h)}px`);
      return { wide, tall };
    };

    const compute = () => {
      // e2e/menu-fit-once.spec.js counts fit runs (each is several forced layouts of the whole menu: ~100-200 ms at 4x CPU)
      try { window.__tawMenuFits = (window.__tawMenuFits || 0) + 1; } catch { /* no window */ }
      // Reset to the natural (unscaled) size for a clean, non-compounding measurement.
      stage.style.setProperty('--menu-scale', '1');
      stage.style.height = '';
      const region = stage.querySelector('.homepage-cards-region');
      const grid = stage.querySelector('.homepage-cards-grid');
      const scroll = stage.querySelector('.homepage-cards-scroll');
      if (!region || !grid || !scroll) return;
      fit(region, grid, scroll);
      // the fit's OWN change to the region is not an input: remember it, so the observer below does not fit again for it
      lastRegionH = region.clientHeight;
    };
    const fit = (region, grid, scroll) => {
      const minW = measureMinW(grid);
      grid.setAttribute('data-minw', String(minW)); // the narrowest card that shows all its text (gates read it)
      const narrow = window.innerWidth < 360;

      // One arrangement pass: lay the stage out in `mode`, shrink the wordmark if `deficit` px of
      // card height is still owed, then pick and apply the card grid. Returns what it could not fit.
      const pass = (mode, deficit) => {
        stage.setAttribute('data-fit', mode);
        // v2 MENU (claude/mockups/v2/Menu.dc.html): the stage is a GRID. 'normal' = the rail beside the
        // wordmark + XP cluster, the cards one full-width row under them; 'short' = the rail runs the
        // full height on the left and the cards sit right of it (Homepage.css). --menu-scale shrinks the
        // TOP ROW (the wordmark) by whatever card height is still owed — never above 1x, never under 0.4.
        const logo = stage.querySelector('.homepage-logo-wrap');
        const logoH = logo ? logo.offsetHeight : 0;
        if (deficit > 0 && logoH > 0) {
          const cur = parseFloat(stage.style.getPropertyValue('--menu-scale')) || 1;
          const scale = Math.max(0.4, Math.min(1, cur * (1 - deficit / logoH)));
          stage.style.setProperty('--menu-scale', scale.toFixed(4));
        }
        // The region shares an AUTO grid row (the foot), so two rows of tall cards can stretch it past the
        // stage: read its height with the cards collapsed (mount / resize only — the real size is set below).
        grid.style.setProperty('--card-h', '0px');
        let regionH = region.clientHeight;
        // Available WIDTH from the REGION (full, stable) minus the scroll's gutter — never from the
        // shrink-to-content grid, which would feed its own card width back in.
        const scs = getComputedStyle(scroll);
        const gutter = (parseFloat(scs.paddingLeft) || 0) + (parseFloat(scs.paddingRight) || 0);
        let availW = region.clientWidth - gutter;
        // The scrolling cards area (short-wide stage): its own padding (room for the cards' hard shadow + hover
        // lean inside the scrollport) comes off the height, and a stable scrollbar gutter off the width.
        if (isPagedMenu) {
          regionH -= (parseFloat(scs.paddingTop) || 0) + (parseFloat(scs.paddingBottom) || 0);
          availW -= Math.max(0, scroll.offsetWidth - scroll.clientWidth);
        }
        const gcs = getComputedStyle(grid);
        const colGap = parseFloat(gcs.columnGap) || 14;
        if (regionH <= 0 || availW <= 0) { grid.style.removeProperty('--card-h'); return null; }
        const rGap = parseFloat(gcs.rowGap) || colGap;
        const count = grid.querySelectorAll('.game-card-magnet').length || 5;
        // NEVER THREE ACROSS ON A <360px SCREEN (exactly two columns there; the region scrolls).
        // SCROLLING GRID (feat/menu-six-grid, Andy nov25): on the short-wide stage the cards are three across; the
        // first TWO rows (six cards) fill the first screen and the third row PEEKS in under them (menuPeekPx), so
        // the scroll down to the rest is obvious. Elsewhere (a portrait window) every card fits, no scroll.
        // FILLED (dec10, Andy: "theres so much extra space for the game cards to be bigger"): with seven modes the desktop
        // shows EVERY card in two rows that take the whole area, four over three wider ones (Homepage.css [data-fill]).
        // No scroll, no empty band beside the cards.
        const fill = isPagedMenu && count >= 7 && count <= 8 && (availW - 3 * colGap) / 4 >= FILL_CARD_MIN_W;
        if (fill) {
          const w = (availW - 3 * colGap) / 4;
          const h = (regionH - rGap) / 2;
          grid.setAttribute('data-fill', '');
          grid.setAttribute('data-cols', '4');
          grid.style.setProperty('--cards-cols', '4');
          grid.style.setProperty('--card-w', `${Math.floor(w)}px`);
          grid.style.setProperty('--card-h', `${Math.floor(h)}px`);
          return { ...cardShortfall(grid), rows: 2 };
        }
        grid.removeAttribute('data-fill');
        const LAYOUTS = isPagedMenu
          ? [[Math.min(3, count), Math.ceil(count / Math.min(3, count))]]
          : (narrow ? [2] : [count, 4, 3, 2, 1]).map((c) => [c, Math.ceil(count / c)]);
        let best = null;
        for (const [cols, rows] of LAYOUTS) {
          if (!isPagedMenu && cols * rows < count) continue; // must hold all five
          const colW = (availW - (cols - 1) * colGap) / cols;
          // paged: size against the rows ON SCREEN — two, plus a peek of the third when there is one
          const vis = isPagedMenu ? Math.min(rows, MENU_VIS_ROWS) : rows;
          const peek = isPagedMenu && rows > vis ? menuPeekPx(regionH) + rGap : 0;
          const rowH = (regionH - (vis - 1) * rGap - peek) / vis;
          let f = null;
          if (narrow) {
            f = { w: colW, h: (colW * 4) / 3, cols, rows, aspect: true };
          } else if (isPagedMenu) {
            // ALWAYS 3:4 (Andy oct5: squat cards "look horrendous"). Under the text minimum the card keeps
            // the minimum (3:4 still) and the height it owes goes to the short arrangement + the
            // wordmark shrink below.
            // PAGED_CARD_MAX_W: a card past ~560px is a poster, and its payout line clips by a sub-pixel on an
            // ultrawide (card-fit 3440x1440) — the row never needs to be that big.
            let w = Math.min(colW, (rowH * 3) / 4, PAGED_CARD_MAX_W);
            if (w < minW) w = Math.min(colW, minW);
            f = { w, h: (w * 4) / 3, cols, rows: vis, aspect: true };
            // LAST RESORT (only once the short arrangement and the 0.4 wordmark are both spent): the card
            // stops at the row's height, so two rows + the peek still fit the first screen.
            if (clampPaged && f.h > rowH) f = { ...f, h: rowH, aspect: false };
            f.owed = Math.max(0, f.h - rowH);
          } else {
            const w0 = Math.min(colW, (rowH * 3) / 4);
            if (w0 >= minW) f = { w: w0, h: (w0 * 4) / 3, cols, rows, aspect: true };
            // The 3:4 card would be under its minimum: it takes the WHOLE column (the wider the
            // card, the fewer payout lines wrap) and the height there is.
            else if (colW >= minW) f = { w: colW, h: rowH, cols, rows, aspect: false };
          }
          if (!f || f.w <= 4 || f.h <= 4) continue;
          // A true 3:4 card beats a squat one; among 3:4 the widest wins; among squat the tallest.
          const better = !best
            || (f.aspect && !best.aspect)
            || (f.aspect === best.aspect && (f.aspect ? f.w > best.w + 0.5 : f.h > best.h + 0.5));
          if (better) best = f;
        }
        if (!best) { grid.style.removeProperty('--card-h'); return { wide: minW, tall: 0, rows: 1 }; }
        grid.style.setProperty('--cards-cols', String(best.cols));
        grid.style.setProperty('--card-w', `${Math.floor(best.w)}px`);
        grid.style.setProperty('--card-h', `${Math.floor(best.h)}px`);
        // data-cols lets the CSS centre a lone last card (a 2-col grid of five ends 2+2+1).
        grid.setAttribute('data-cols', String(best.cols));
        if (narrow) return { wide: 0, tall: 0, rows: best.rows };
        // the row scrolls sideways, so width is never owed — but a full 3:4 height still is (the short
        // arrangement + the wordmark shrink below pay it as far as they can)
        const sf = cardShortfall(grid);
        // the height owed is the CHOSEN layout's (each candidate carries its own — a 3x2 grid and a row of six differ)
        return { ...sf, tall: Math.max(sf.tall, best.owed || 0), rows: best.rows };
      };

      // WHERE THE LEFTOVER GOES on a wide screen: the 3:4 cards are width-bound and the region
      // hugs its TOP, so the surplus sits below the cards (see .homepage-cards-region).
      let clampPaged = false;
      let r = pass('normal', 0);
      if (narrow) return;
      // no room at all in the normal arrangement (a short screen, measured with the cards collapsed): go short
      if (!r || r.wide > 0.5 || r.tall > 0.5) r = pass('short', 0);
      if (!r) return;
      // Still short of height: take it out of the wordmark, a row's worth per row of cards.
      for (let i = 0; r && r.tall > 0.5 && i < 2; i += 1) r = pass('short', Math.ceil(r.tall * r.rows) + 2);
      if (r && isPagedMenu && r.tall > 0.5) {
        clampPaged = true;
        pass('short', 0);
      }
    };
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(compute);
    };
    // FIT ONCE (dec12, cold load): one fit on mount, then only when an INPUT changes — a resize, the region's own
    // size (below), or a webfont landing. This used to fit three times on every mount: here, again in an
    // unconditional rAF "second pass", and again on fonts.ready (which resolves on every mount, fonts or not), each
    // fit several forced layouts of the whole menu (~1.8 s at 4x CPU on a return visit). e2e/menu-fit-once.spec.js.
    compute();
    // The card minimum is MEASURED text; a fallback face measures differently from Space Mono, so re-fit when a
    // webfont finishes loading — 'loadingdone' fires only then (and for a face that starts loading later, e.g. the
    // Google stylesheet arriving after mount), never for fonts that were already in when the fit above ran.
    let live = true;
    const fonts = document.fonts;
    // faces land in batches (Bungee, then Space Mono 400 / 700, …): one re-fit when the LAST batch is in, not one per batch
    const onFonts = () => { if (live && fonts.status !== 'loading') onResize(); };
    if (fonts && fonts.addEventListener) fonts.addEventListener('loadingdone', onFonts);
    window.addEventListener('resize', onResize);
    // The cards' region changes size when an in-flow item above it comes or goes (the REWARDS popup, REBIRTH
    // READY): re-fit then too. Observed, never read per frame — the fit runs once per change, in a rAF.
    const regionEl = stage.querySelector('.homepage-cards-region');
    if (regionEl) lastRegionH = regionEl.clientHeight;
    const ro = typeof ResizeObserver === 'function' && regionEl
      ? new ResizeObserver((entries) => {
        const h = Math.round(entries[0].contentRect.height);
        if (Math.abs(h - lastRegionH) > 1) { lastRegionH = h; onResize(); }
      })
      : null;
    if (ro) ro.observe(regionEl);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      if (fonts && fonts.removeEventListener) fonts.removeEventListener('loadingdone', onFonts);
      window.removeEventListener('resize', onResize);
      if (ro) ro.disconnect();
    };
  }, [isPhoneMenu, isPagedMenu]);

  const cardsGridRef = useRef(null);
  const cardsRowRef = useRef(null);

  // NOTE (fix/logic-and-onboarding): the old peek-scroll + "N MORE" pager machinery was
  // REMOVED here. The card-sizing effect above sizes all five cards to fit ONE screen and
  // .homepage-cards-scroll is `overflow:visible` (never scrolls), so the fold-count state
  // (cardsBelow/cardsAtEnd/cardsScrollable/cardsMobile), the --rowh measurement and
  // scrollCardsDown only ever fed a pager that couldn't scroll and an `is-atend` class with
  // no CSS. Worse, on mount/resize the fold count could transiently read 1 before the sizing
  // pass settled, flashing a phantom "1 MORE" while all five cards were on screen. Gone.

  // ---- Menu XP meta-progression (presentational) -------------------------------
  // Typing anywhere on the menu earns XP (no text input here). The capture/credit/streak
  // logic is the SHARED hook (also used by the splash) so the two can't drift; it only
  // ever surfaces as the pops + the bar. No-ops while a mode dialog is open.
  const xpFxRef = useRef(null);
  const dialogOpenRef = useRef(false);
  useEffect(() => {
    dialogOpenRef.current = !!dialog;
  }, [dialog]);
  // Wins balance shown in the chip — LIVE off the one balance channel (W, Andy oct2 22:28): a claim
  // from STATS, a code, a purchase or a level-up payout all land here at once, no remount needed.
  const wins = useWinsBalance();
  // GEMS (Andy oct5): the roll currency, live off its own channel. The MARKS dot means only "you can afford a roll":
  // gems ≥ 10, or the free starter roll is still waiting. The roll store is read when the balance moves or MARKS
  // opens/closes (where the starter roll is spent) — never per render: menu typing re-renders this every keystroke.
  const gems = useGems();
  const starterWaiting = useMemo(() => { const st = loadRollState(); return !(st && st.starter); }, [gems, showMarks]); // eslint-disable-line react-hooks/exhaustive-deps
  // The INDEX rail's OWNED/TOTAL (SEASON 2 #5): read with the roll store, on the same cheap triggers (a roll only
  // lands inside the ROLL screen, so MARKS closing re-reads it) — never per keystroke.
  const rollDot = canAffordRoll(gems) || starterWaiting;
  // Rebirth count (read once on mount) — keys the XP-bar fill colour. Equipping/rebirth
  // happen on other screens, which remount this component, so a snapshot is correct.
  const [rebirths, setRebirths] = useState(() => getRebirths());
  // Can the player buy at least one unowned item? Drives the wins-chip dot. Refreshed
  // alongside the balance so earning enough on the menu lights the dot immediately.
  const [winsAffordable, setWinsAffordable] = useState(() => canAffordAny());
  useEffect(() => { setWinsAffordable(canAffordAny(wins)); }, [wins]);
  // THE SHOP's NEW-THING DOTS (oct28, v3/shopDots.js): a newly affordable look also lights UPGRADES (the shelf tabs read the same)
  const [shopNew, setShopNew] = useState(false);
  useEffect(() => (SEASON2 && V3.dots ? V3.dots.watchShopNew(gems, setShopNew) : undefined), [gems]);
  // THE DAILY WHEEL (season 2, oct24): its tile's dot = today's free spin not spun yet (local; the panel asks the server)
  const [authLand, setAuthLand] = useState(authLanding);
  // PAID GEMS FLY HOME: the pill holds a purchase (gemsInFlight) until the lazy fly layer lands it
  const [gemsInFlight, setGemsInFlight] = useState(0);
  const [gemFly, setGemFly] = useState(null); // { from, amounts } while the lazy fly layer is up
  // safety: the pill is never left holding gems (a fly chunk that fails to load, a hidden tab) — release after 3 s
  useEffect(() => {
    if (!gemFly) return undefined;
    const t = setTimeout(() => { setGemsInFlight(0); setGemFly(null); }, 3000);
    return () => clearTimeout(t);
  }, [gemFly]);
  // PAID GEMS (payments flag, default OFF; migration 082): once a page load the menu picks up paid-gem ledger rows —
  // polling when back from Stripe (?paid=1) — and flies them into the pill (payments/payReturn.js; zero bytes when off)
  useEffect(() => {
    if (!PAYMENTS_ON || paidAsked) return;
    paidAsked = true;
    // the fly waits while PAYMENT RECEIVED is on screen (linkArrival/arrivalHold.js): its COLLECT sends the gems in
    const flyWhenSeen = (v) => whenArrivalClosed(() => setGemFly(v), v && Array.isArray(v.amounts) ? v.amounts.reduce((a, b) => a + b, 0) : 0);
    import('../payments/payReturn.js').then((m) => m.default(setGemsInFlight, flyWhenSeen)).catch(() => {});
  }, []);
  const shownGems = Math.max(0, gems - gemsInFlight);
  // the lazy fly layer's ref: called once it has mounted — fly, then unmount it when every gem has landed
  const gemFlyMounted = useCallback((api) => {
    if (!api || !gemFly || gemFly.flown) return;
    gemFly.flown = true;
    api.fly({ from: gemFly.from, amounts: gemFly.amounts, onLand: (a) => setGemsInFlight((n) => Math.max(0, n - a)), onDone: () => { setGemsInFlight(0); setGemFly(null); } });
  }, [gemFly]);
  const { progress: xpProgress, refresh: refreshXp } = useXpCapture({
    fxRef: xpFxRef,
    isBlocked: () => dialogOpenRef.current,
    // (the wins chip no longer polls here — useWinsBalance above hears every balance change)
    onCredit: () => {},
  });
  // AUTO REBIRTH (PROGRESSION FINAL, the R2 toggle on the REBIRTH screen): on the menu, whenever the level passes the
  // gate, rebirth — still ONE server call per rebirth through performRebirth (lb_rebirth: idempotent, ≤ 12 an hour).
  // A refusal (pace / offline) stops it until the level moves again.
  const autoRbRef = useRef(false);
  useEffect(() => {
    if (!SEASON2 || !V3.hooks || !V3.hooks.autoRebirthOn() || autoRbRef.current) return;
    if (xpProgress.level < rebirthThreshold(getRebirths())) return;
    if (rebirthWordsShort() > 0) return; // 035: the next rebirth needs game words first (menu keys never count)
    autoRbRef.current = true;
    import('../leaderboard/serverRebirth.js')
      .then(async (m) => {
        for (let i = 0; i < 12 && loadProgress().level >= rebirthThreshold(getRebirths()) && rebirthWordsShort() === 0; i++) {
          const r = await m.performRebirth();
          if (!r || !r.ok) break;
        }
      })
      .catch(() => {})
      .finally(() => {
        autoRbRef.current = false;
        refreshXp();
        setRebirths(getRebirths());
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [xpProgress.level]);
  // SESSION MEMORY for the XP bar: the menu you come back to from a game shows the bar where you left
  // it, then CLIMBS to where you are now (the whole game's gain, one flash per level — KitXpBar). A
  // rebirth (a drop) or a first visit just lands.
  const [barFrom] = useState(() => {
    const f = barSeen.level;
    return f != null && (f < xpProgress.level || (f === xpProgress.level && barSeen.frac < xpProgress.frac)) ? { level: f, frac: barSeen.frac } : null;
  });
  const [barLive, setBarLive] = useState(!barFrom);
  useEffect(() => {
    if (barLive) return undefined;
    const t = requestAnimationFrame(() => setBarLive(true));
    return () => cancelAnimationFrame(t);
  }, [barLive]);
  useEffect(() => {
    barSeen.level = xpProgress.level;
    barSeen.frac = xpProgress.frac;
  }, [xpProgress.level, xpProgress.frac]);
  // THE FIVE SECRETS ARE NOT A MENU FEATURE ANY MORE (feat/cut-secrets-rarity). They used to
  // fire here and announce themselves as a centre-screen sticker over a modal backdrop — a
  // one-off popup, mid-aim, that you clicked away and that could swallow the click meant for the
  // card behind it. The detections are unchanged (secrets/secrets.js); they now fire while you
  // PLAY, pay into that round, and surface at the word you typed (secrets/useWordSecrets +
  // components/WordLanding). What is left of them on the menu is nothing, which is the point.
  // FREE UNLOCK LADDER (Job 3): grant every level-reached cosmetic (idempotent, its own
  // storage — separate from the shop), then hold the owned set so the "NEXT UNLOCK" line and
  // the applied FRAME stay in sync as XP climbs on the menu. (The ladder's THEME cosmetics were
  // dropped on merge — main's themes system owns menu colour now — so only FRAMES remain here.)
  const [freeUnlocks, setFreeUnlocks] = useState(() => getFreeUnlocks());
  useEffect(() => {
    const fresh = grantUnlocks(xpProgress.level);
    // Also catch up any rebirth cosmetics already earned (rebirth happens on another screen,
    // which remounts this one, so a mount-time sweep is enough — no ShopScreen coupling).
    let rebirthFresh = false;
    for (let r = 1; r <= rebirths; r++) if (grantRebirthUnlock(r)) rebirthFresh = true;
    if (fresh.length || rebirthFresh) setFreeUnlocks(getFreeUnlocks());
  }, [xpProgress.level, rebirths]);

  // feat/analytics — attach progression session properties (so every later event segments by stage)
  // and fire streak_day at most once per active calendar day. Guarded; never blocks the menu.
  useEffect(() => {
    try {
      const st = getStreak();
      refreshSessionProps({ level: xpProgress.level, rebirths, streak: st.count });
      if (st.count > 0 && st.lastDay) {
        const dayKey = `taw.ev.streakDay.${st.lastDay}`;
        if (typeof localStorage === 'undefined' || localStorage.getItem(dayKey) !== '1') {
          try { if (typeof localStorage !== 'undefined') localStorage.setItem(dayKey, '1'); } catch { /* blocked */ }
          evStreakDay(st.count);
        }
      }
    } catch { /* analytics never blocks the menu */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const menuFrame = currentCosmetic(freeUnlocks, 'frame', rebirths) || '';

  // STEP 22 / A1 — THE MENU TIER. Level + rebirth → how rich the menu looks (corner frame art,
  // pop length, level-up burst). Crossing into a tier this browser has not seen yet slams the
  // new frame in once and names it; every level-up punches the corners once.
  // STEP 50: the shown tier is the BEST this player has reached — a rebirth resets the level, and
  // the menu (frame + the wall's scene) must never move back a tier for it.
  const [worldFrom] = useState(() => getSeenTier());
  const tier = Math.max(menuTier(xpProgress.level, rebirths), worldFrom);
  const [frameFresh, setFrameFresh] = useState(false);
  const [framePunch, setFramePunch] = useState(0);
  const lastLevelRef = useRef(xpProgress.level);
  // H5 (Andy oct3 02:24 "important = announced … never stacking"): the menu's big moments take turns on the
  // ONE moments queue (lib/moments.js; kinds, priorities and safety lengths in lib/menuMoments.js). Each
  // keeps its own art and clock; only its START is queued, and it releases the queue when it ends. Every
  // moment this mount announced is dropped (queued) or released (playing) when the menu unmounts.
  const mountedAtRef = useRef(Date.now());
  const aliveRef = useRef(true);
  const momentCancelsRef = useRef(new Set());
  const levelRef = useRef(xpProgress.level);
  levelRef.current = xpProgress.level;
  const tierRef = useRef(tier);
  tierRef.current = tier;
  const announceMenu = (kind, start, over) => {
    const cancel = moments.announce({ ...momentOpts(kind), ...over, start: (done) => (aliveRef.current ? start(done) : done()) });
    momentCancelsRef.current.add(cancel);
    return cancel;
  };
  useEffect(() => {
    aliveRef.current = true;
    const cancels = momentCancelsRef.current;
    return () => {
      aliveRef.current = false;
      cancels.forEach((c) => { try { c(); } catch { /* already released */ } });
      cancels.clear();
    };
  }, []);
  // N4: every 100 levels the WALL re-forms (wallTier.js → WallScene). On the menu only — never mid-game —
  // so a 100 crossed inside a game plays when the player comes back here. It is a LEVEL moment, announced
  // BEFORE the tier-up (effect order = FIFO within a priority), so on LV100 (both) the wall goes first and
  // the new frame is named after it. Its own timing is unchanged: it re-forms once the menu has settled
  // (the arrival wipe, WALL_SETTLE_MS after mount), and holds the queue until WallScene says it is over.
  const wallWait = () => Math.max(0, WALL_SETTLE_MS - (Date.now() - mountedAtRef.current));
  // The wall follows the BEST level this save reached (wallTier.js), not just the live one: the one-time
  // REBIRTH RUSH conversion (econMigrate.js) turns a LV230 save into LV1 + rebirths at boot, before the menu
  // ever notes its level — reading the live level alone, that player would lose their wall for good. The
  // conversion writes the run's peak into taw.records.maxLevel first (peakLevel), so it is read here too.
  const wallLevel = () => Math.max(levelRef.current, peakLevel());
  useEffect(() => {
    const lv = wallLevel();
    // within 10 levels of the next wall: warm its (lazy) choreography so the moment never waits on a fetch
    if (wallTierFor(lv + 10) > getWallTier()) import('./wallFx.jsx').catch(() => {});
    if (wallTierFor(lv) <= getWallTier()) return;
    announceMenu('wall', (done) => {
      let t = 0;
      const end = () => {
        clearTimeout(t);
        window.removeEventListener(WALL_FX_DONE_EVENT, end);
        done();
      };
      t = setTimeout(() => {
        if (!aliveRef.current) { end(); return; } // left the menu during the settle: replay next visit
        window.addEventListener(WALL_FX_DONE_EVENT, end);
        if (!noteWallLevel(wallLevel())) end();
      }, wallWait());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [xpProgress.level]);
  // STEP 22: the tier-up card (MenuXp tierUp, 1.5 s) — a LEVEL moment after the wall. The tier is marked
  // seen when the card actually plays, so leaving the menu before its turn replays it next visit.
  useEffect(() => {
    const seen = getSeenTier();
    if (tier > Math.max(0, seen)) {
      setFrameFresh(true);
      if (flagOn('milestones')) {
        // MILESTONE MOMENTS: every milestone is also a tier start, and the tier-up shares the level-up
        // card's element — played at once it would overwrite the bigger LEVEL N the same frame. So the
        // tier-up waits out a milestone card still on screen (0 ms otherwise), and its safety release
        // grows by the longest such card.
        announceMenu('tier-up', (done) => {
          const t = tierRef.current;
          setSeenTier(t);
          const fx = xpFxRef.current;
          if (!fx || !fx.tierUp) { done(); return; }
          const play = () => {
            if (!aliveRef.current || !xpFxRef.current) { done(); return; }
            xpFxRef.current.tierUp(TIER_NAMES[t]);
            setTimeout(done, CARD_MS);
          };
          const wait = fx.milestoneBusyMs ? fx.milestoneBusyMs() : 0;
          if (wait > 0) setTimeout(play, wait);
          else play();
        }, { maxMs: MENU_MOMENTS['tier-up'].maxMs + CARD_MS + MILESTONE_MAX_HOLD_MS });
      } else announceMenu('tier-up', (done) => {
        const t = tierRef.current;
        setSeenTier(t);
        if (!xpFxRef.current || !xpFxRef.current.tierUp) { done(); return; }
        xpFxRef.current.tierUp(TIER_NAMES[t]);
        setTimeout(done, CARD_MS);
      });
    } else if (seen < tier) {
      setSeenTier(tier);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier]);
  useEffect(() => {
    if (xpProgress.level > lastLevelRef.current) {
      setFramePunch((k) => k + 1);
      // STEP 51 ticker: "NAME just hit LV 50" (claimed players, milestone levels only)
      for (let lv = lastLevelRef.current + 1; lv <= xpProgress.level; lv += 1) if (isLevelMilestone(lv)) announceTick('lv', lv);
    }
    lastLevelRef.current = xpProgress.level;
  }, [xpProgress.level]);

  // The menu root: focus-restore finds its control by data-nav (the kit buttons take no ref — React 18).
  const navRootRef = useRef(null);
  // THEMES: grant any level-unlocked theme (LV10 MIDNIGHT, LV30 TOXIC) as progression reaches it,
  // so the free path works even if the player never opens the shop. Idempotent + persisted.
  // (STEP 50: themes are retired — no more level-granted themes. A refund for BOUGHT ones waits as
  // a claim; it is queued here, where the claims module is loaded.)
  useEffect(() => {
    try {
      const n = Number(localStorage.getItem('taw.themeRefundPending'));
      if (n > 0) {
        queueClaim({ id: 'theme-refund', kind: 'welcome', label: 'THEME REFUND', amount: n, detail: 'themes-retired' });
        localStorage.removeItem('taw.themeRefundPending');
      }
    } catch {
      /* blocked */
    }
  }, []);
  // WIN FX + SOUND PACKS retired (nov2, cosmeticsRetire.js runs at boot): the gems refunded for paid ones are said ONCE,
  // as one small edge toast on a settled menu — never a silent change to the balance
  useEffect(() => {
    const t = setTimeout(() => {
      const n = takeRefundNote();
      if (n > 0 && typeof V3.toast === 'function') V3.toast({ head: `+${formatNum(n)} GEMS BACK`, label: 'WIN FX + SOUND PACKS RETIRED', icon: 'gems', tile: '#9A1AFF' });
    }, 900);
    return () => clearTimeout(t);
  }, []);
  // A11y: when an overlay (Shop/Stats) closes, App passes which control opened it so we
  // restore focus to that footer link on this remount, then clear the flag.
  useEffect(() => {
    if (restoreFocus) focusNav(navRootRef.current, restoreFocus);
    if (restoreFocus && onFocusRestored) onFocusRestored();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // AUTOMATION (stars.js layer 2): AUTO-KEY spends on every menu return, and the menu says what it
  // bought, once. AUTO-FORGE is NOT run: Rebirth Rush took the LETTER FORGE off the shelf (it no longer
  // pays), so an owned AUTO-FORGE must not keep spending wins on it.
  useEffect(() => {
    const r = runAutomation({ buyKey: buyKeyPower });
    if (!r.keys) return undefined;
    const parts = [`+${formatNum(r.keys)} POWER`];
    // H5: an INFO moment on the queue (was an 800 ms guess at clearing the level-up card)
    announceMenu('automation', (done) => {
      if (!xpFxRef.current || !xpFxRef.current.announce) { done(); return; }
      xpFxRef.current.announce('AUTOMATION', parts.join(' · '), 'BOUGHT WHILE YOU PLAYED');
      setTimeout(done, CARD_MS);
    });
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // STEP 21: the worn mark ranked up during the last games → name it once, on the menu. H5: an INFO moment
  // on the queue, after any level/tier card (was a 1600 ms guess at that card's length).
  useEffect(() => {
    const id = getEquippedMark();
    const r = takeMarkRankUp(id);
    if (!r) return undefined;
    const m = markById(id);
    announceMenu('mark-up', (done) => {
      if (!xpFxRef.current || !xpFxRef.current.announce) { done(); return; }
      // H6 audit M7: RANK names the level titles only — a mark levels up as "SMITH IV · MARK UPGRADED"
      xpFxRef.current.announce(`${m.name} ${MARK_RANK_NAMES[r - 1]}`, 'MARK UPGRADED', markBlurbAt(m, r).toUpperCase());
      setTimeout(done, CARD_MS);
    });
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // REBIRTH READY → ×5 FOREVER from a round-end card: that screen armed the intent and left through
  // its own exit (solo onExit / the room's leave path), landing here. Go straight on into the REBIRTH
  // view (ShopScreen takes the intent and plays the ceremony). Layout effect: before the menu paints.
  // Below the gate (a stale intent), it is simply dropped.
  useLayoutEffect(() => {
    if (!peekRebirthNow()) return;
    if (isRebirthReadyNow() && onRebirth) onRebirth();
    else takeRebirthNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const rb = consumePendingRebirth();
    if (rb > 0) announceTick('rb', rb); // STEP 51 ticker: "NAME reached REBIRTH 5"
    if (rb > 0 && xpFxRef.current) {
      // H5: a LEVEL moment on the queue (the rank-up used to wait 1.6 s blind for this card)
      announceMenu('rebirth', (done) => {
        if (!xpFxRef.current) { done(); return; }
        xpFxRef.current.rebirthCelebration(rb);
        setTimeout(done, CARD_MS);
      });
    } else {
      const stamp = consumePendingWinsStamp();
      if (stamp > 0 && xpFxRef.current) {
        // The FIRST time a round ever pays out, show the one-time explainer ("SPEND WINS IN
        // UPGRADES") instead of the bare "+N WINS" — a newcomer has no idea what wins are for
        // (the audit's #1 leak). Every later payout shows the normal stamp.
        if (!hasSeenWinsHint()) {
          markWinsHintSeen();
          xpFxRef.current.winsHint();
          evFirstWinsEarned(stamp); // analytics: the first-ever payout (once)
        } else {
          xpFxRef.current.winsStamp(stamp);
        }
      }
    }
  }, []);

  // Keep the juice layer's sound flag in sync with the app-wide SFX mute, so the
  // existing mute toggle silences the new press cues too (default on, honored).
  useEffect(() => {
    setJuiceMuted(muted);
  }, [muted]);

  // Hovering a card plays a subtle blip - but only when moving onto a NEW card,
  // so it never machine-guns while you sit on one card. (hoverGame is kept just
  // for that dedup now; the card art reveal is pure CSS :hover.)
  function handleHover(id) {
    if (id && id !== hoverGame) sound.menuHover();
    setHoverGame(id);
  }

  // Clicking a mode card no longer navigates straight to the lobby - it expands
  // the card into the intermediate dialog (CREATE / JOIN). `el` is the clicked
  // .game-card node, handed to ModeDialog as the FLIP morph's origin box.
  function handleOpenDialog(gameId, el) {
    if (navigating) return;
    const game = GAMES.find((g) => g.id === gameId);
    if (!game || !game.enabled) return;
    sound.click();
    // SAT RUSH opens the same mode dialog as CHAIN / FUSE (Andy oct8: "should be a popup as well"); its two
    // buttons are the mode pick (BRIEFING / LINEUP) and go straight into that run.
    // CHAIN / FUSE are solo, but (unlocked) they now open the SAME mode dialog as
    // Word Bomb / Blitz — a solo variant with one PLAY button — so entering a mode
    // reads consistent across the menu. The PLAY button calls onChain/onFuse.
    preloadMode(game.id); // its screen + first-round data start loading while the dialog is read (dec13 cold path)
    evModeOpened(game.id); // analytics: a mode dialog opened
    bumpMenuPick(game.id); // the menu's first screen keeps the six modes you open most (progress/menuModes.js)
    // LONGSHOT (dec25): the same dialog as every mode (it used to skip it and open a title screen of its own); its
    // choices are TODAY'S 6 / ENDLESS / ROOM, handled in handleDialogPlay.
    setDialog({ game, el });
  }

  // Dialog CREATE ROOM: the existing "pick this game -> lobby" path (App's
  // onSelectGame => goToLobby(gameId)). The screen transitions away, unmounting
  // the dialog with it, so no reverse-morph is needed here.
  function handleDialogCreate() {
    if (navigating || !dialog) return;
    sound.click();
    setNavigating(true);
    const gameId = dialog.game.id;
    runWhenConnected('create', () => onSelectGame && onSelectGame(gameId));
  }

  // Phone hook PLAY SOLO: the first-timer typed a word on the menu and took the one-tap offer.
  // Straight into a round vs a medium bot (App's handlePlaySolo), no dialog.
  function handleHookSolo() {
    if (navigating) return;
    sound.click();
    setNavigating(true);
    runWhenConnected('solo', () => onPlaySolo && onPlaySolo());
  }

  // Dialog PLAY VS BOT (dec26, audit #1): WORD BOMB + CATEGORY BLITZ lead with the big PLAY button's own handler
  // (App's handlePlaySolo), so the card is one tap from a round instead of CREATE ROOM → name → room → bot → START.
  function handleDialogSolo() {
    if (navigating || !dialog) return;
    sound.click();
    setNavigating(true);
    const gameId = dialog.game.id;
    runWhenConnected('solo', () => onPlaySolo && onPlaySolo(gameId));
  }

  // Dialog JOIN ROOM: the existing unified join-by-code / public-rooms screen
  // (App's onJoinRoom => handleOpenBrowser). Same flow as the bottom-bar JOIN.
  function handleDialogJoin() {
    if (navigating) return;
    sound.click();
    setNavigating(true);
    runWhenConnected('join', () => onJoinRoom && onJoinRoom());
  }

  // Dialog PLAY (solo CHAIN / FUSE): local modes, no socket round-trip — navigate
  // straight into the mode via the matching handler. The dialog unmounts with the
  // screen change, so no reverse-morph is needed.
  function handleDialogPlay(choice) {
    if (navigating || !dialog) return;
    sound.click();
    setNavigating(true);
    const id = dialog.game.id;
    if (id === 'chain' && onChain) onChain();
    else if (id === 'fuse' && onFuse) onFuse();
    else if (id === 'sat-rush' && onSatRush) onSatRush(choice);
    else if (id === 'oddball' && onOddball) onOddball(choice);
  }

  // PLAY SOLO from SERVER ASLEEP: a mode that needs no server (precached) — CHAIN once it is unlocked, else SAT RUSH.
  function playOfflineSolo() {
    if (navigating) return;
    sound.click();
    setGaveUp(null);
    setNavigating(true);
    const chain = GAMES.find((g) => g.id === 'chain');
    if (chain && onChain && !isModeLocked(chain, xpProgress.level)) onChain();
    else if (onSatRush) onSatRush();
  }

  function handleStats() {
    if (navigating) return;
    sound.click();
    if (onStats) onStats();
  }
  // ACHIEVEMENTS (v2 menu): rewards waiting → the claims panel (they are achievement payouts and
  // rank-ups); nothing waiting → Stats, opened on its ACHIEVEMENTS tab.
  function handleAchievements() {
    if (navigating) return;
    if (claims.length > 0) {
      sound.click();
      setShowClaims(true);
      return;
    }
    setStatsTab('achievements');
    handleStats();
  }

  // STEP 24: the leaderboard. Every menu visit also pushes this browser's stats to the board (if it
  // has claimed a name; throttled to once per 30 s inside client.js, fire-and-forget, never blocks).
  function handleLeaderboard() {
    if (navigating) return;
    sound.click();
    setRankNews(false); // opening the board is reading the news (the board reads rankFrom, not this flag)
    markBoardSeen(); // an in-flight menu rank check must not re-raise the news after this open
    setBoardNews(false);
    if (onLeaderboard) onLeaderboard();
  }
  // STEP 47: after the push, compare my live rank with the last one this browser saw. A RISE shows
  // the "#12 → #7" moment once and badges the trophy until the board is opened.
  const [boardNews, setBoardNews] = useState(() => LEADERBOARD_ENABLED && hasRankNews());
  // N3: the board icon wears your last known rank (#N) — re-read whenever rank news changes
  const boardRank = LEADERBOARD_ENABLED ? getLastRank() : null;
  const [rankUp, setRankUp] = useState(null);
  // Andy oct3 11:42 (podium): the icon shows the OLD rank until the rank-up card's "#to" pops, then bounces
  // and ticks down to the new one. boardHold = the rank to show meanwhile (the tile's #rank tag bumps when it changes — KitIconButton).
  const [boardHold, setBoardHold] = useState(null);
  const rankDoneRef = useRef(null);
  const rankCancelRef = useRef(null);
  const boardShown = boardHold != null ? boardHold : boardRank;
  // 012_admin_reset: the one-shot "reset by the dev" line, left by obeyDevReset before its reload
  const [devReset, setDevReset] = useState(() => LEADERBOARD_ENABLED && hasDevResetNotice());
  useEffect(() => { if (devReset) clearDevResetNotice(); }, [devReset]);
  // STEP 52 — CLOUD SAVE: if the cloud copy of this player's progress is AHEAD of this browser (a
  // wiped Safari, a new device after a recovery code), bring it back and reload into it. Once per
  // session at most, and never when local progress is equal or ahead (cloudSave.js).
  // E4: claims that no longer belong in the inbox (codes, marks, systems, collection, welcome back)
  // are applied or dropped once — the inbox is achievements + rank-ups only.
  useEffect(() => { trimClaimInbox(); }, []);
  // 012_admin_reset: the same lb_load also carries the dev's FULL RESET flag, so it runs once per PAGE
  // LOAD (not once per session): a reset outranks the restore, wipes, and reloads into a fresh LV 1.
  useEffect(() => {
    if (!LEADERBOARD_ENABLED || cloudBootChecked) return undefined;
    cloudBootChecked = true;
    let restore = true;
    try {
      if (sessionStorage.getItem('taw.cloud.restored') === '1') restore = false;
    } catch {
      return undefined;
    }
    restoreFromCloud({ restore })
      .then((r) => {
        if (r && r.reset) {
          window.location.reload(); // even if the menu unmounted: every module must re-read zeros
          return;
        }
        // the save is already imported by now, so the reload must not depend on this mount (StrictMode
        // remounts in dev; a quick tap into a mode unmounts the menu)
        if (!r || !r.restored) return;
        try {
          sessionStorage.setItem('taw.cloud.restored', '1');
        } catch {
          return;
        }
        window.location.reload();
      })
      .catch(() => {});
    return undefined;
  }, []);
  // WEEKLY TOP 10 (Andy oct12, migration 034): once a page load, after the arrival settles, ask whether a finished week
  // owes this player a prize — it lands in the claims inbox (lazy: the menu chunk carries none of it)
  useEffect(() => {
    if (!SEASON2 || !LEADERBOARD_ENABLED) return undefined;
    const t = setTimeout(() => {
      import('../leaderboard/weeklyPrize.js').then((m) => m.claimWeekPrizes()).catch(() => {});
    }, 3000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    let live = true;
    // H2a: the epoch is taken NOW, before the push — if the board is opened while this chain is in
    // flight, the late result is dropped instead of re-raising news the board already consumed.
    const epoch = getBoardSeenEpoch();
    submitBoardStats(true) // forced: the rank check must see THIS visit's stats (the DB throttles at 5 s)
      .then((pushed) => { startClimbPush(); return pushed; }) // dec12: then keep the row current (once per page; climbPush.js)
      .then(() => checkRankUp(epoch))
      .then((r) => {
        if (live && r && r.kind === 'passed') {
          // extensions-spec a (dormant, flagOn('rival') inside checkRankUp): "XAVI PASSED YOU" — the rank-up
          // card's passed variant, at INFO on the same queue. No news dot / icon hold: the trophy's
          // "rank went up" wording would lie, and the icon already wears the live rank.
          rankCancelRef.current = moments.announce({
            ...momentOpts('rival'),
            start: (done) => {
              if (!live) { done(); return; }
              rankDoneRef.current = done;
              setRankUp(r);
            },
          });
          return;
        }
        if (live && r) {
          setBoardNews(true);
          setBoardHold(r.from);
          // the rank-up goes through the ONE moments queue, so it never plays over another heavy moment
          // H5: a LEVEL moment (was REWARD + a 1.6 s RANKUP_DELAY_MS inside the card): it plays the moment
          // its turn comes, after a wall / tier-up / rebirth card, and the claim popup steps aside for it.
          rankCancelRef.current = moments.announce({
            ...momentOpts('rank-up'),
            start: (done) => {
              if (!live) { done(); return; }
              rankDoneRef.current = done;
              setRankUp(r);
              // never strand the OLD rank on the icon if the card's chunk never arrives
              setTimeout(() => { if (live) setBoardHold(null); }, MENU_MOMENTS['rank-up'].maxMs);
            },
          });
          if (r.to <= 10) announceTick('rank', r.to); // STEP 51 ticker: "NAME took #3"
        }
      })
      .catch(() => {});
    return () => {
      live = false;
      if (rankCancelRef.current) rankCancelRef.current();
    };
  }, []);
  const rankPop = () => {
    setBoardHold(null);
  };
  const rankDone = () => {
    setRankUp(null);
    setBoardHold(null);
    const d = rankDoneRef.current;
    rankDoneRef.current = null;
    if (d) d();
  };

  function handleShop() {
    if (navigating) return;
    sound.click();
    if (onShop) onShop();
  }

  function handleRebirth() {
    if (navigating) return;
    sound.click();
    if (onRebirth) onRebirth();
  }
  function handleCredits() {
    if (navigating) return;
    sound.click();
    setNavigating(true);
    if (onCredits) onCredits();
  }


  // A locked (level-gated) card was clicked: open its read-only preview dialog instead of
  // navigating. `gameId` comes from GameCard's locked-click hook.
  function handleLockedSelect(gameId) {
    if (navigating) return;
    const game = GAMES.find((g) => g.id === gameId);
    if (!game) return;
    sound.click();
    evLockedModeClicked(gameId, game.unlockLevel); // analytics: interest in a still-locked mode
    setLockedPreview({ game });
  }

  // v3 (SEASON2 only): the ACHIEVEMENTS trophy — installed with the v3 chunk, joins whichever nav cluster renders
  // SETTINGS (Andy oct9: "top right placement instead"): the cog is the top-right cluster's last tile, both trees
  // Andy oct6 SEASON 2 #5: the four rail buttons show FROM THE START (a gated one is LOCKED with its gate) — REBIRTH
  // included: at LV1 it says how many levels to go, which is what a newcomer needs to know about it.
  const rebirthGate = useMemo(() => rebirthThreshold(rebirths), [rebirths]);
  // STEP 21: REBIRTH badges itself the moment it's available — it IS an upgrade, the biggest one.
  // 035: game words since the last rebirth — they only move in a game, so read once per mount / rebirth, never per key
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read when a rebirth lands (the mark moves), not per key
  const wordsShort = useMemo(() => rebirthWordsShort(), [rebirths]);
  const rebirthReady = xpProgress.level >= rebirthGate && wordsShort === 0;

  // H5: an open panel / overlay holds the moments queue — nothing new starts under it (a moment already
  // playing finishes). Stats, shop and the board are their own screens (they hold it themselves).
  useMomentHold(!!(dialog || lockedPreview || showClaims || showMarks || claimReveal));

  // NAV WIPE for the menu's own full-screen sheets (Andy oct24 "transition screens for all buttons (or at least
  // major ones)"): GEARS / INDEX / YOUR GEAR, REWARDS and PROFILE open + close under the SAME pooled wipe as a view
  // change. Fired from an effect, i.e. AFTER the sheet has already committed — purely cosmetic, never gating.
  const sheetKey = showMarks || (showClaims ? 'claims' : showProfile ? 'profile' : null);
  const lastSheetRef = useRef(sheetKey);
  useEffect(() => {
    const prev = lastSheetRef.current;
    lastSheetRef.current = sheetKey;
    if (prev === sheetKey) return;
    const word = sheetKey ? SHEET_WIPE_WORDS[sheetKey] || '' : '';
    if (playWipe(word, sheetKey ? 'forward' : 'back')) sound.whoosh();
  }, [sheetKey]); // eslint-disable-line react-hooks/exhaustive-deps -- sound is a stable context value

  // ---- v2 MENU chrome (claude/mockups/v2/Menu.dc.html) — one set of props, both trees -------------
  // ROLL + INDEX: the REAL gate per season. Season 1: the MARKS layer reveals at LV10 (or any rebirth / an owned mark).
  // Season 2 (PROGRESSION FINAL): v3/unlocks 'rollScreen' — open from the start (at 0); a gate above 0 shows "R<n>".
  // (Season 2 never reads the season-1 MARKS reveal / LV10: a fresh season-2 save gets ROLL + INDEX at once.)
  const s2Unlocks = SEASON2 && V3.unlocks ? V3.unlocks : null;
  const s2State = s2Unlocks ? s2Unlocks.liveUnlockState() || {} : null;
  const rollGateAt = s2Unlocks ? s2Unlocks.unlockAt('rollScreen') : null;
  const markShown = s2Unlocks
    ? rollGateAt == null || s2Unlocks.unlocked('rollScreen', s2State)
    : markUnlocked.length > 0 || marksRevealed();
  const rollLock = markShown ? null : s2Unlocks ? `R${rollGateAt}` : `LV${MARKS_UNLOCK_LEVEL}`;
  // REBIRTH (season 2): LOCKED until it is first reachable — padlock + the gate level ("LV26") while this climb has
  // never rebirthed (R0, ★0) and the level is under the gate. Season 1 keeps it open with its "IN N LV" line.
  // the lock is the LEVEL gate only — at the gate it opens and says "PLAY N WORDS" if game words are short (035)
  // read once per change of the owned list / the worn gear / the overlay (never per keystroke)
  const ownedGear = useMemo(() => {
    const st = loadRollState();
    return new Set([...markIdList, ...(st && st.marks ? Object.keys(st.marks) : []), ...(equippedMark ? [equippedMark] : [])]).size;
  }, [equippedMark, markIdList, showMarks]); // eslint-disable-line react-hooks/exhaustive-deps
  const ownsAnyGear = ownedGear > 0;
  // FIRST-RUN PROGRESSIVE REVEAL (progress/reveal.js): a newcomer's menu opens a step at a time — the TITLE (hero +
  // PLAY), then the core (wins / upgrades / stats / contracts / board / achievements) after a first game or LV3, then
  // gears + gems, then rebirth when near. Existing saves are grandfathered to ALL. Keyed on the signals only (cheap,
  // a storage read — never per keystroke: the level moves a few times a minute at most).
  const playedGame = firstTimer === false || wins > 0;
  const canRoll = canAffordRoll(gems);
  const gearsTeaser = gearsGate({ level: xpProgress.level, peak: peakLevel(), gems, price: ROLL_PRICE_GEMS });
  const reveal = useMemo(
    () => liveReveal({ level: xpProgress.level, peak: peakLevel(), rebirths: s2State ? s2State.rebirths : rebirths, stars: s2State ? s2State.stars : 0, playedGame, canRoll, ownsGear: ownsAnyGear, rebirthGate, wins, gems }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- wins/gems only matter as "any" (first-run grandfathering)
    [xpProgress.level, rebirths, playedGame, canRoll, ownsAnyGear, rebirthGate, wins > 0, gems > 0],
  );
  // THE DAILY WHEEL (Andy oct24) takes the top-right slot once the core menu is revealed; NEWS + SETTINGS then move to
  // the top-right icons (NEWS) and the rail (SETTINGS) and CREDITS moves inside SETTINGS. Before that (the first-run title, season 1)
  // the corners are exactly as they were.
  const railLayout = !!(SEASON2 && reveal.core); // season 2's rail: SETTINGS + NEWS in the left rail's utility row
  const settingsSlot = <AudioControls variant="kit" accent="#2EFFE0" musicMuted={musicMuted} onToggleMusic={onToggleMusic} onCredits={railLayout ? handleCredits : null} />;
  // oct28 (Andy "tf why is it at the corner"): once the rail is up, the desktop's SETTINGS is a NAMED button in it, not a cog
  // in the bottom-right corner; NEWS keeps that corner
  const settingsRail = railLayout ? <AudioControls variant="rail" accent="#2EFFE0" musicMuted={musicMuted} onToggleMusic={onToggleMusic} onCredits={handleCredits} /> : null;
  const rebirthLock = s2Unlocks && !(s2State.rebirths > 0) && !(s2State.stars > 0) && xpProgress.level < rebirthGate ? `LV${formatNum(rebirthGate)}` : null;
  const openMarks = (view) => {
    if (navigating) return;
    sound.click();
    markMarksSeen(markUnlocked.map((m) => m.id));
    setMarksNew(false);
    setShowMarks(view);
  };
  const hover = () => sfx('hover');
  // SEASON 2 #5 — REBIRTH and STATS carry a LIVE status line, read from state the menu already holds (no per-keystroke
  // reads: the rebirth line follows the LEVEL). REBIRTH reads "IN 21 LV" (fits the phone slab). UPGRADES / GEARS: no count (below).
  // tile figures are ALWAYS abbreviated (formatShort — NIGHT oct8 #1a: "1,185,…" clipped in the FULL style)
  const toRebirth = Math.max(0, rebirthGate - xpProgress.level);
  const needWords = toRebirth === 0 && wordsShort > 0; // the level is there; the game words are not (035)
  const rebirthValue = toRebirth > 0 ? `IN ${formatShort(toRebirth)} LV` : needWords ? `PLAY ${formatShort(wordsShort)} WORDS` : 'READY';
  const rebirthShort = toRebirth > 0 ? `${formatShort(toRebirth)} LV` : needWords ? `${formatShort(wordsShort)} WORDS` : 'READY';
  const statsMult = letterXpNow(); // read on render only (the menu re-renders on its own state), never per key
  const railItems = {
    // TILE values (feat/menu-rail-2col, the 2-column desktop rail): the NUMBER big, the unit small — numbers first.
    // NO COUNTS (Andy oct9: "get rid of the number on the main menu … like on the upgrade icon as well"): UPGRADES and
    // GEARS are icon + label only; the DOT is the whole signal — on while something is actionable (an upgrade or a roll
    // affordable, a free roll, a new gear), off once it is not. REBIRTH's READY / gate and STATS' multiplier stay: those
    // are STATUS (where you stand), not a tally of things to buy.
    // THE POWER FORM (Andy oct26): the tile wears the painted form your POWER has reached (powerArt.js), not a stock bolt
    shop: reveal.core ? { onClick: handleShop, dot: winsAffordable || shopNew, onHover: hover, value: null, art: SEASON2 ? powerForm(getKeyTier()).src : null } : null,
    // GEARS (NIGHT oct8 #2) = ROLL + INDEX: opens the ROLL screen (its INDEX button is the index's door); the dot
    // says a roll is ready OR a new gear landed in the index
    // the reveal's ONE teaser: the next step shows padlocked with its level ("LV6"), the rest are hidden
    gears: reveal.gears ? { onClick: () => openMarks('roll'), dot: rollDot || marksNew, onHover: hover, value: null, locked: rollLock }
      // the teaser names the gate the player is CLOSER to (a roll's worth of gems OR the level — reveal.js gearsGate),
      // and a tap opens the GEARS preview (dec13: the tile only shook — a dead click)
      : reveal.teaser === 'gears' ? { onClick: () => {}, onLocked: () => { if (navigating) return; sound.click(); setLockedPreview({ kind: 'gears' }); }, dot: false, value: null, locked: gearsTeaser.label } : null,
    rebirth: !reveal.rebirth && reveal.teaser !== 'rebirth' ? null : { onClick: handleRebirth, dot: rebirthReady, onHover: hover, value: { full: rebirthValue, short: rebirthShort, big: toRebirth > 0 ? formatShort(toRebirth) : needWords ? `${formatShort(wordsShort)} WORDS` : 'READY', /* Andy oct14: the tile SAYS words when they are all that is left (the desktop tile hides its unit line) */ unit: toRebirth > 0 ? 'LEVELS TO GO' : needWords ? 'GAME WORDS TO GO' : `×${nextRebirthStep(rebirths)} XP · ×${nextRebirthStep(rebirths)} WINS` }, valueSays: toRebirth > 0 ? `in ${formatNum(toRebirth)} levels` : needWords ? `play ${formatNum(wordsShort)} more words in a game` : 'ready', locked: reveal.rebirth ? rebirthLock : `LV${formatNum(rebirthGate)}` },
    // STATS (moved down from the top-right): its number is the TOTAL multiplier on a key (v4: BASE 1 XP, so the rate IS it)
    stats: !reveal.core ? null : { onClick: handleStats, onHover: hover, value: !SEASON2 ? null : { full: `×${formatShort(statsMult)} XP`, short: `×${formatShort(statsMult)}`, big: `×${formatShort(statsMult)}`, unit: 'TOTAL MULTIPLIER' }, valueSays: SEASON2 ? `total multiplier ${formatNum(statsMult)}` : '' },
  };
  // the first-run tour never draws over a screen that covers the menu (overlap audit oct29 — see its render below)
  const tourCovered = !!(dialog || showMarks || showClaims || claimReveal || lockedPreview || showProfile || showPatch);
  const trophy = V3.Trophy && reveal.core && <V3.Trophy variant={isPhoneMenu ? 'phone' : 'desk'} disabled={navigating} />;
  const board = reveal.core && LEADERBOARD_ENABLED && onLeaderboard ? { rank: boardShown, myRank: boardRank, news: boardNews, onClick: handleLeaderboard } : null;
  const ach = reveal.core ? { count: claims.length, onClick: handleAchievements } : null;
  // STAGE 0 (reveal.title): the TITLE — your hero + ONE PLAY + the open modes as a quiet row — in the cards' place
  const titlePlay = reveal.title ? (
    <TitlePlay
      variant={isPhoneMenu ? 'phone' : 'desk'}
      heroSrc={titleHeroSrc(mainId)}
      games={GAMES.filter((g) => !isModeLocked(g, xpProgress.level))}
      onPlay={onPlaySolo ? handleHookSolo : null}
      onPick={handleOpenDialog}
      connecting={connecting === 'solo' && !dialog}
      coldStart={coldStart}
      navigating={navigating}
    />
  ) : null;
  // YOUR GEAR (Andy oct9 22:56: "the equip gear page will be separate in the 'your gear' icon"): the EQUIP screen —
  // the OWNED gears, the equipped one first, EQUIP / UNEQUIP on a tap (EquipScreen, lazy, the MARKS overlay slot, view
  // 'gear'). A save that owns no gear yet has nothing to equip: ROLL, as before.
  const wornGear = markShown && reveal.gears ? markEntry(equippedMark) : null;
  const openGear = () => {
    if (navigating) return;
    if (!ownsAnyGear) { openMarks('roll'); return; }
    sound.click();
    setShowMarks('gear');
  };
  const closeGear = () => {
    setShowMarks(false);
    requestAnimationFrame(() => focusNav(navRootRef.current, 'gear'));
  };
  // 2ND GEAR (Andy oct10): season 2's R5 slot, under YOUR GEAR — padlock + R5 below it (a tap opens REBIRTH, where the
  // unlock lives), else the worn 2nd gear / EQUIP ONE; a tap opens the EQUIP screen in slot-2 mode ('gear2').
  const gear2Gate = s2Unlocks ? s2Unlocks.unlockAt('mark2') : null;
  const gear2Lock = s2Unlocks && gear2Gate != null && !s2Unlocks.unlocked('mark2', s2State) ? `R${gear2Gate}` : null;
  const [gear2Id, setGear2Id] = useState(() => (SEASON2 && V3.store && V3.store.mark2Id ? V3.store.mark2Id() : null));
  const wornGear2 = markShown && !gear2Lock && gear2Id && gear2Id !== equippedMark ? markEntry(gear2Id) : null;
  // nov3 HONEST DOTS (design move 16): an empty gear slot's dot only when the visit pays — slot 1: a gear to EQUIP or a
  // roll you can take; slot 2: a SECOND gear to put in it. Never "the slot is empty" alone.
  const gearDot = !wornGear && (ownsAnyGear || rollDot);
  const gear2Dot = !wornGear2 && ownedGear >= 2;
  const openGear2 = () => {
    if (navigating) return;
    if (gear2Lock) { handleRebirth(); return; }
    if (!ownsAnyGear) { openMarks('roll'); return; }
    sound.click();
    setShowMarks('gear2');
  };
  const closeGear2 = () => {
    setShowMarks(false);
    requestAnimationFrame(() => focusNav(navRootRef.current, 'gear2'));
  };
  const showGear2 = SEASON2 && markShown && gear2Gate != null && reveal.gear2;
  const markChip = markShown && reveal.gears ? (
    showGear2 ? (
      <>
        <MenuMarkChip mark={wornGear} owns={ownsAnyGear} onClick={openGear} dot={gearDot} />
        <MenuGear2Chip mark={wornGear2} locked={gear2Lock} onClick={openGear2} dot={gear2Dot} />
      </>
    ) : <MenuMarkChip mark={wornGear} owns={ownsAnyGear} onClick={openGear} dot={gearDot} />
  ) : null;
  // NO RATE LINE (Andy oct9: "no need to write how much xp/key below the progression bar bc thats not always the
  // case" — crits, boosts and gear make a key's pay vary). The rate lives on STATS (the rail tile's ×N) and UPGRADES.
  // YOUR GEAR is the 2-column (paged) rail's foot; the narrower desktop rail keeps the chip in the row
  // DAILY CONTRACTS (Andy oct21 "put the dailies on right side where profile is"): the right column's chip (paged ≥1200)
  // and the icon cluster's first tile everywhere else
  // (DAILY BLITZ was retired for MINER, Andy oct26 — its chip/icon/row left this cluster; MINER is a game card.)
  // the worn look's bar kit (set by the effect further down); declared here so the DAILY chip's track can wear it too
  const [barSkin, setBarSkin] = useState(null);
  const dailyTile = reveal.core ? <DailyTile kit={barSkin} onPlay={handleOpenDialog} navigating={navigating} /> : null;
  const dailyIcon = reveal.core ? <DailyTile variant="icon" onPlay={handleOpenDialog} navigating={navigating} /> : null;
  const gearSlot = markShown && reveal.gears && isPagedMenu ? (
    <>
      <MenuGearSlot mark={wornGear} owns={ownsAnyGear} onClick={openGear} disabled={navigating} dot={gearDot} />
      {showGear2 ? <MenuGearSlot2 mark={wornGear2} locked={gear2Lock} onClick={openGear2} disabled={navigating} dot={gear2Dot} /> : null}
    </>
  ) : null;
  // NIGHT oct8 #1b (SEASON2): the LV numeral moves INSIDE the bar (its own plate at the left edge) and the old LV
  // slot becomes the RANK plate — the name big, a small RANK caption (labelled: Andy oct6, nobody may be confused)
  // PROFILE PLATE (Andy oct21 "switch profile to where title is … include title popup in the profile"): the XP bar's
  // lead plate is your PROFILE — your hero's face, PROFILE, and the title you wear. It opens the profile popup, whose
  // TITLE row opens ALL TITLES. (The dailies took the profile's old spots: the right column + the icon cluster.)
  // nov2 (Andy: titles out → RANK LEAGUES): the plate names your board league (leagues.js), UNRANKED with no board place
  const myLeague = leagueOf(boardRank);
  // dec16 first-paint sweep: a claimed player whose first rank answer hasn't come reads '…', never a false UNRANKED
  const rankPending = !myLeague && LEADERBOARD_ENABLED && rankStatus() === 'pending';
  const [, setRankTick] = useState(0); // a rank answer re-renders the plate ('…' → its league / UNRANKED)
  useEffect(() => onRankAnswer(() => setRankTick((n) => n + 1)), []);
  const titleName = myLeague ? myLeague.name : rankPending ? '…' : 'UNRANKED';
  // nov12 (Andy "have the profile button on menu design correspond with league ranking"): the plate wears its league's trim,
  // and the first menu after a PROMOTION powers its badge up once (a finite transform/opacity one-shot; never on a first look
  // or a drop). The last rank the plate showed is the one storage key it reads.
  const plateLeagueRef = useRef(null);
  useEffect(() => {
    if (!(Number(boardRank) >= 1)) return;
    let prev = null;
    try { prev = Number(localStorage.getItem('taw.plateRank')) || null; localStorage.setItem('taw.plateRank', `${Math.floor(Number(boardRank))}`); } catch { /* blocked */ }
    const m = leagueMove(prev, boardRank);
    const el = plateLeagueRef.current;
    if (!m || m.dir !== 'up' || !el || typeof el.animate !== 'function') return;
    if (reduceMotion()) return; // the in-game toggle, never the OS query (dec14 audit)
    el.style.willChange = 'transform, opacity';
    const a = el.animate([
      { transform: 'scale(.35) rotate(-14deg)', opacity: 0 },
      { transform: 'scale(1.5) rotate(6deg)', opacity: 1, offset: 0.48 },
      { transform: 'scale(.92) rotate(-2deg)', opacity: 1, offset: 0.74 },
      { transform: 'scale(1) rotate(0)', opacity: 1 },
    ], { duration: 640, delay: 700, easing: 'cubic-bezier(.25,1.2,.4,1)', fill: 'backwards' });
    const off = () => { el.style.willChange = ''; };
    a.finished.then(off, off);
  }, [boardRank]);
  // NEW HERO! (oct18, was the profile chip's line): heroes earned since your last look wait in the profile. The check
  // reads the cast data, so it loads after paint (its own chunk, as the chip was) and re-checks when the popup closes.
  const [heroNews, setHeroNews] = useState(false);
  useEffect(() => {
    if (showProfile) return undefined;
    let live = true;
    import('../cast/heroSeen.js').then((m) => { if (live) setHeroNews(m.peekUnseen().length > 0); }, () => {});
    return () => { live = false; };
  }, [showProfile]);
  // oct26 AVATAR FRAMES: the worn round frame (storage read, no kit data); equipping fires KIT_CHANGE
  const [avFrame, setAvFrame] = useState(wornAvatarFrame);
  useEffect(() => {
    const on = () => setAvFrame(wornAvatarFrame());
    window.addEventListener(KIT_CHANGE, on);
    return () => window.removeEventListener(KIT_CHANGE, on);
  }, []);
  const face = <img className="hp-profplate-face" src={mainFaceSrc(mainId)} alt="" aria-hidden="true" draggable="false" />;
  const rankPlate = (
    <button type="button" className="menu-xp-rank hp-rankplate hp-profplate" data-league={myLeague ? myLeague.key : 'unranked'} onClick={openProfile} disabled={navigating} aria-label={`Open your profile — ${rankPending ? 'rank loading' : titleName}${myLeague ? ' league' : ''}`} data-nav="profile" data-testid="profile-plate">
      {/* oct26 AVATAR FRAMES: the round frame you wear goes round your face (none worn = the plain tile, as before) */}
      {avFrame
        ? <Suspense fallback={face}><AvatarFrame src={mainFaceSrc(mainId)} className="hp-profplate-face">{face}</AvatarFrame></Suspense>
        : face}
      <span className="hp-profplate-t">
        <span className={`hp-rankplate-k${heroNews ? ' is-new' : ''}`}>{heroNews ? 'NEW HERO!' : 'PROFILE'}</span>
        <span className="hp-rankplate-n" data-league={myLeague ? myLeague.key : 'unranked'}>
          {myLeague ? <img ref={plateLeagueRef} className="hp-plate-league" src={LEAGUE_ART[myLeague.key]} width="320" height="320" alt="" aria-hidden="true" draggable="false" /> : null}
          {/* '…' holds UNRANKED's width (an invisible copy under it), so the XP bar beside the plate doesn't move when it lands */}
          {rankPending ? <span className="hp-plate-wait"><span className="hp-plate-ghost" aria-hidden="true">UNRANKED</span><span className="hp-plate-dots">…</span></span> : titleName}
        </span>
      </span>
    </button>
  );
  // JUICE P1: the bar's right end shows the next reward — the next level (never the REBIRTH icon — Andy oct21)
  const barLevel = barLive ? xpProgress.level : barFrom.level;
  // LEVEL CHESTS (oct22): the plate shows the gem chest when the next level pays one (every 5th, first time this climb, daily cap)
  const nextChest = SEASON2 ? nextLevelChest(barLevel + 1, climbPeak(rebirths)) : 0;
  const xpGoal = useMemo(() => (SEASON2 ? { lv: barLevel + 1, chest: nextChest } : null), [barLevel, nextChest]);
  useEffect(() => {
    let live = true;
    const on = () => (wornPopStyle() === 'classic' ? setBarSkin(null) : import('../progress/kitArt.js').then((m) => live && setBarSkin(m.kitOf(wornPopStyle())), () => {}));
    on();
    window.addEventListener(EQUIP_CHANGE, on);
    return () => { live = false; window.removeEventListener(EQUIP_CHANGE, on); };
  }, []);
  // NO KEYS-LEFT LINE (Andy oct24 "remove how many keys to next lvl… bc there's crit and stuff"): crits, boosts and gear
  // make a key's pay vary, so any countdown lies. The bar's fill and the next level's plate carry the pull.
  const xpBar = (
    <KitXpBar
      className="menu-xp-bar"
      level={barLevel}
      frac={barLive ? xpProgress.frac : barFrom.frac}
      need={barLive ? xpProgress.cost : needAt(barFrom.level)}
      lvInside={SEASON2}
      lead={rankPlate}
      goal={xpGoal}
      kit={barSkin}
    />
  );

  // OPEN ROOMS (Andy nov2): the live public-room list. The PANEL owns the paged desktop's right column (≥1200, under
  // CONTRACTS); everywhere else an "N OPEN" CHIP joins an existing cluster (phone LV row / desktop footer links). Data is
  // App's existing publicRooms + list_public_rooms on the one socket, polled only while this menu shows it (menuRoomsPoll.js); the panel itself is the lazy MenuRooms chunk.
  const roomsOn = !!(rooms && onRefreshRooms && reveal.core && !titlePlay);
  const roomsPanel = roomsOn && hasMainColumn && MENU_VARIANT !== 'slab';
  const browserOnline = useOnline(); // offline, the OFFLINE note takes the room list's slot (dec29)
  useMenuRoomsPoll(onRefreshRooms, roomsOn && wsStatus === 'open' && !tourCovered && !navigating);
  // "heard": the first public_rooms reply since mount (App rebuilds the array per reply; the mount run is a stale copy)
  const [roomsHeard, setRoomsHeard] = useState(false);
  const roomsFirstRef = useRef(true);
  useEffect(() => {
    if (roomsFirstRef.current) { roomsFirstRef.current = false; return; }
    setRoomsHeard(true);
  }, [rooms]);
  const roomsChip = roomsOn && !roomsPanel && roomsHeard ? (
    <Suspense fallback={null}><MenuRooms variant="chip" rooms={rooms} heard={roomsHeard} onOpenAll={handleDialogJoin} navigating={navigating} className={isPhoneMenu ? 'hp-m-rooms' : 'hp-rooms-chip'} /></Suspense>
  ) : null;

  return (
    <div ref={navRootRef} className="homepage-wrap" onPointerOver={warmModeDialog} onFocusCapture={warmModeDialog} onTouchStart={warmModeDialog}>
      <div
        ref={stageRef}
        className={`homepage-stage${dialog ? ' is-dimmed' : ''}${isPhoneMenu ? ' is-phone-menu' : ''}`}
        data-menu-frame={menuFrame || undefined}
        data-menu-tier={tier}
        data-paged={isPagedMenu ? '' : undefined}
        data-menu={MENU_VARIANT}
        data-first={reveal.title ? '' : undefined}
      >
        <MenuFrame tier={tier} rebirths={rebirths} fresh={frameFresh} punchKey={framePunch} />
        {/* the season-2 EDGE toast layer normally rides the ACHIEVEMENTS trophy; the TITLE hides the trophy, so it mounts
            here instead — the first look notes what is ready (silently) and a tier reached in the first game is said */}
        {!reveal.core && V3.Notify && <V3.Notify check={!navigating} />}
        {/* BEAT GLOW: the menu's one ambient pulse (MENU MOTION LAW) — opacity-only, under the content. */}
        <div className="homepage-beat-glow" aria-hidden="true" />
        {devReset && <Suspense fallback={null}><DevResetNotice onDone={() => setDevReset(false)} /></Suspense>}
        {rankUp && rankUp.kind !== 'passed' && <Suspense fallback={null}><RankUpMoment from={rankUp.from} to={rankUp.to} onPop={rankPop} onDone={rankDone} /></Suspense>}
        {rankUp && rankUp.kind === 'passed' && <Suspense fallback={null}><RankUpMoment kind="passed" from={rankUp.from} to={rankUp.to} name={rankUp.name} levels={rankUp.levels} rebirths={rankUp.rebirths} onDone={rankDone} onTap={() => { rankDone(); handleLeaderboard(); }} /></Suspense>}

        {/* PHONE (<=480px): MobileMenu instead of the desktop grid below (a RENDER branch — the card
            region alone is ~390 nodes). Same handlers, same kit chrome. */}
        {isPhoneMenu ? (
          <MobileMenu
            games={GAMES}
            onOpen={handleOpenDialog}
            onHookPlay={firstTimer && onPlaySolo ? handleHookSolo : null}
            hookPlayLabel={connecting === 'solo' && !dialog ? <ConnectingContent cold={coldStart} /> : null}
            title={titlePlay}
            navigating={navigating}
            musicMuted={musicMuted}
            onToggleMusic={onToggleMusic}
            lockedIds={GAMES.filter((g) => isModeLocked(g, xpProgress.level)).map((g) => g.id)}
            onLockedSelect={handleLockedSelect}
            onCredits={handleCredits}
            board={board}
            ach={ach}
            achSlot={trophy}
            news={reveal.gears ? news : null}
            railLayout={railLayout}
            daily={reveal.core ? <DailyTile variant="icon" onPlay={handleOpenDialog} navigating={navigating} /> : null}
            railItems={railItems}
            claimSlot={!showClaims && !claimReveal && !showMarks && !dialog && !lockedPreview
              ? <ClaimPopup inline onOpenPanel={() => setShowClaims(true)} onReveal={setClaimReveal} />
              : null}
            xpBar={xpBar}
            markChip={markChip}
            roomsChip={roomsChip}
            wins={wins}
            gems={markShown && reveal.gears ? shownGems : null}
          />
        ) : (
        <>
        {/* LEFT: the WINS / GEMS pills over the UPGRADES · ROLL · INDEX · REBIRTH rail. */}
        {reveal.core && <MenuRail items={railItems} wins={wins} gems={markShown && reveal.gears ? shownGems : null} navigating={navigating} settings={settingsRail} foot={gearSlot} />}

        {/* TOP CENTRE: the wordmark — the mockup's three stacked Bungee faces. */}
        <div className="homepage-logo-wrap">
          <div className="homepage-logo" role="img" aria-label="Type a Word">
            <span className="hp-face is-a" aria-hidden="true">TYPE A WORD</span>
            <span className="hp-face is-b" aria-hidden="true">TYPE A WORD</span>
            <span className="hp-face is-c" aria-hidden="true">TYPE A WORD</span>
          </div>
        </div>

        {/* TOP RIGHT: leaderboard / achievements / SETTINGS (the cog joined this cluster — Andy oct9). */}
        <MenuIcons board={board} ach={ach} achSlot={trophy} news={reveal.gears ? news : null} daily={hasMainColumn ? null : dailyIcon} settingsSlot={railLayout ? null : settingsSlot} navigating={navigating} />

        {/* BOTTOM RIGHT (Andy oct8 "a timer at the bottom right … like bee swarm sim"): the paged desktop's empty right
            column, below the icons — a grid cell, not a fixed orphan. */}
        <div className="hp-dock hp-dock--grid"><BoostDock /></div>

        {/* YOUR MAIN (oct16, Andy "the customizable section … on the right side of the screen (with the empty space there)"):
            the paged desktop's right column, under the icons — a grid cell, lazy (its own chunk, off the first paint). */}
        {/* PROFILE ≥ 1200 (oct17 night, Andy "still dont like the menu … the profile thing there (also off center)"): a CORNER CHIP
            under the icons sharing their right edge (Brawl Stars / Clash Royale); ?menu=slab = the framed right-column slab
            instead (research: claude notes menu-profile-layout-research.md). Under 1200 the face sits in the icon cluster. */}
        {isPagedMenu && dailyTile && <div className={`hp-main is-${MENU_VARIANT}`}>{dailyTile}</div>}

        {/* OPEN ROOMS (Andy nov2): the paged desktop's right column under CONTRACTS — a grid cell (Homepage.css .hp-rooms),
            never a fixed orphan. Under 1200 / on a phone the "N OPEN" chip joins the footer links / the LV row instead. */}
        {roomsPanel && (
          <div className="hp-rooms">
            {/* the grid slot is eager; the panel mounts once the socket is open and the list is asked for — until the first
                reply it is the panel's own dimmed LOOKING FOR ROOMS block (dec16 first-paint sweep: it used to pop into a blank cell) */}
            {browserOnline && (roomsHeard || wsStatus === 'open') && <Suspense fallback={null}><MenuRooms
              variant="panel"
              rooms={rooms}
              heard={roomsHeard}
              name={playerName}
              onJoin={onJoinPublicRoom}
              onWatch={onWatchPublicRoom}
              onCreate={onCreatePublic}
              onNavigate={() => setNavigating(true)}
              onOpenAll={handleDialogJoin}
              navigating={navigating}
              online={wsStatus === 'open'}
            /></Suspense>}
            {/* OFFLINE (dec29): it TAKES the room list's slot (no list loads offline) — never a fixed pill over the cards. Under
                the list it sat in the boost dock's column: 3+ running boosts stacked their timers over it. In the list's place it
                is shorter than the LOOKING FOR ROOMS block, so it reaches no lower than the list does online. */}
            <OfflineNote className="hp-offline" />
          </div>
        )}

        {/* CENTRE: LV + the XP bar + the worn mark. No typed-text box (Andy oct6): what you
            type shows only as the pre-v2 letter pops (MenuXpFx below, fed by useXpCapture). */}
        <div className="menu-xp-cluster">
          {xpBar}
          {/* the worn mark lives in the rail's YOUR GEAR slot on the paged (2-column) menu (feat/menu-perrow); the
              narrower desktop rail keeps the chip under the bar. Boost timers live in the BOTTOM-RIGHT dock (Andy oct8). */}
          {!isPagedMenu && markChip && <div className="hp-perrow">{markChip}</div>}
          {/* NIGHT oct8 #1c: no in-flow REBIRTH READY CTA on the menu — readiness is the REBIRTH tile's dot + READY. */}
        </div>

        {titlePlay || (
        <div className="homepage-cards-region">
          {/* SIX CARDS (feat/menu-six-grid): every desktop shows six cards at once — a 3x2 grid or one row
              of six, sized by the fit above — with no arrows. The modes past six sit behind MORE GAMES,
              in flow under the grid (no fixed UI). On the short-wide (data-paged) stage the row is the
              page's centre line; elsewhere it is display:contents. */}
          <div className="homepage-cards-pagerow" ref={cardsRowRef}>
            <div className="homepage-cards-scroll" data-count={menuGames.length}>
              <div
                ref={cardsGridRef}
                className="homepage-cards-grid"
                style={{ '--card-count': menuGames.length }}
              >
                {menuGames.map((game, i) => (
                  <GameCard
                    key={game.id}
                    game={game}
                    // the first screen's six load first and show together (Andy nov4); the rows below wait (lazy)
                    priority={i < MENU_CARD_MAX}
                    onSelect={handleOpenDialog}
                    onLockedSelect={handleLockedSelect}
                    onHover={handleHover}
                    // Level gate OR an earlier play of the mode (deep links open a gated
                    // mode with no level check) — see progress/modeAccess.js.
                    locked={isModeLocked(game, xpProgress.level)}
                    playerLevel={xpProgress.level}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
        )}
        {/* RIGHT, under the icons: CREDITS + the live room. LAST IN THE DOM (dec12, a11y): it is placed by grid-area, so the
            order only decides the Tab order — the game cards come before CREDITS. They JOIN this cluster (no orphan
            fixed UI) — the mockup has no slot for them. */}
        <div className="homepage-footer-links hp-extras">
          {/* OFFLINE (dec29) joins this cluster where the right column has no room list (renders nothing online) */}
          {!roomsPanel && <OfflineNote className="hp-offline" />}
          {/* dec10: NEWS sits with the top-right icons on every desktop — down here it lay on the room list / the 2ND GEAR slot */}
          {railLayout ? null : (
            <button type="button" className={`homepage-credits-link${navigating ? ' disabled' : ''}`} onClick={handleCredits} disabled={navigating}>
              CREDITS
            </button>
          )}
          {LEADERBOARD_ENABLED && reveal.core && <LiveTicker className="homepage-live" />}
          {roomsChip}
          {/* boost timers, where the paged layout has no bottom-right cell (Homepage.css .hp-dock--extras) */}
          <div className="hp-dock hp-dock--extras"><BoostDock /></div>
        </div>
        </>
        )}
      </div>

      {/* XP feedback layer — a SIBLING of the panel, filling the outer backdrop margin so
          the "+N" popups spawn outside the panel border and never overlap its content. */}
      <MenuXpFx ref={xpFxRef} menuTier={tier} career={careerLevel(xpProgress.level, rebirths, tableRebirthThreshold)} />

      {/* The card->dialog expand. Portals to <body> so the stage's overflow:hidden
          and the app zoom never clip it; closes back into the source card. */}
      {/* fix/error-boundaries — each menu OVERLAY gets its own boundary so a crash inside a dialog
          shows the inline panel + closes cleanly (GO BACK), never blanking the live menu behind it. */}
      {dialog && (
        <ScreenBoundary name="mode-dialog" onBack={() => setDialog(null)}>
          <Suspense fallback={<OverlaySkeleton title="LOADING" />}>
          <ModeDialog
            game={dialog.game}
            sourceEl={dialog.el}
            // ✕ during a wait cancels it (it used to leave the whole menu disabled behind the closed dialog)
            onClose={() => { if (connecting) cancelConnect(); setGaveUp(null); setDialog(null); }}
            onCreate={handleDialogCreate}
            onJoin={handleDialogJoin}
            onPlay={dialog.game.id === 'chain' || dialog.game.id === 'fuse' || dialog.game.id === 'sat-rush' || (dialog.game.id === 'oddball' && onOddball) ? handleDialogPlay : undefined}
            // Andy oct10 had "just 2 buttons - create room and join"; dec26 (addictiveness audit #1): WORD BOMB + BLITZ
            // lead with PLAY VS BOT (the big PLAY button's handler), CREATE ROOM / JOIN stay as the second row.
            onPlaySolo={onPlaySolo && (dialog.game.id === 'word-bomb' || dialog.game.id === 'category-blitz') ? handleDialogSolo : undefined}
            connecting={connecting}
            coldStart={coldStart}
            gaveUp={gaveUp}
            onRetry={retryConnect}
            onPlayOffline={playOfflineSolo}
            blitzPacks={blitzPacks}
            onToggleBlitzPack={onToggleBlitzPack}
            onSetAllBlitzPacks={onSetAllBlitzPacks}
            blitzRounds={blitzRounds}
            onSetBlitzRounds={onSetBlitzRounds}
          />
          </Suspense>
        </ScreenBoundary>
      )}

      {/* a purchase's gems fly into the GEMS pill (a pooled fly layer — never its own fixed UI
          position: it is a full-screen, pointer-events:none overlay with no layout of its own) */}
      {gemFly ? (
        <Suspense fallback={null}>
          <GemFly ref={gemFlyMounted} target={() => [...document.querySelectorAll('.menu-gems-chip .kp-icon')].find((el) => el.getClientRects().length)} icon="gems" />
        </Suspense>
      ) : null}
      {authLand ? (
        <Suspense fallback={null}>
          <AuthLanding resume onDone={() => setAuthLand(false)} />
        </Suspense>
      ) : null}

      {/* Locked preview: a level-gated mode (CHAIN/FUSE), or the padlocked GEARS teaser ({ kind: 'gears' }). Read-only. */}
      {lockedPreview && (
        <ScreenBoundary name="locked-preview" onBack={() => setLockedPreview(null)}>
          <Suspense fallback={null}>
            {lockedPreview.kind === 'gears' ? (
              <GearsLockedPreview gate={gearsTeaser} onClose={() => setLockedPreview(null)} />
            ) : (
              <LockedPreviewDialog
                game={lockedPreview.game}
                level={xpProgress.level}
                onClose={() => setLockedPreview(null)}
              />
            )}
          </Suspense>
        </ScreenBoundary>
      )}

      {/* REWARDS — the claim popup (unseen claims) and the inbox panel. */}
      {/* The popup never floats over another overlay (rank ladder, marks, a mode dialog). While it shows, the cards'
          region reserves its height at the bottom (Homepage.css), and the fit re-runs (the region's ResizeObserver). */}
      {!isPhoneMenu && !showClaims && !claimReveal && !showMarks && !dialog && !lockedPreview && (
        <ClaimPopup onOpenPanel={() => setShowClaims(true)} onReveal={setClaimReveal} />
      )}
      {showClaims && (
        <ScreenBoundary name="rewards" onBack={() => setShowClaims(false)}>
          <Suspense fallback={<OverlaySkeleton title="REWARDS" />}>
            <ClaimsPanel
              onClose={() => setShowClaims(false)}
              onReveal={(c) => { setShowClaims(false); setClaimReveal(c); }}
              onStats={() => { setShowClaims(false); handleStats(); }}
            />
          </Suspense>
        </ScreenBoundary>
      )}
      {patchDue && reveal.gears && !showPatch && <Suspense fallback={null}><PatchNotesHost blocked={!!(dialog || showMarks || showClaims || claimReveal || lockedPreview || showProfile || showMenuSpot)} /></Suspense>}
      {/* dec12 (PR 899): PROFILE + NEWS get their OWN boundary like every other overlay — offline, a chunk that can't download
          tripped the MENU's boundary, whose GO BACK reloads the page (offline: the browser's own error page). */}
      {showPatch && <ScreenBoundary name="news" onBack={() => setShowPatch(false)}><Suspense fallback={null}><PatchNotesReplay onClose={() => setShowPatch(false)} /></Suspense></ScreenBoundary>}
      {showProfile && <ScreenBoundary name="profile" onBack={() => setShowProfile(false)}><Suspense fallback={<OverlaySkeleton title="PROFILE" />}><ProfilePopup onClose={() => setShowProfile(false)} onMainChange={setMainId} /></Suspense></ScreenBoundary>}
      {tutReady && !dialog && !showMarks && !showClaims && !claimReveal && !showMenuSpot && (xpProgress.level > 1 || rebirths > 0) && (
        <Suspense fallback={null}>
          <TutorialHost
            level={xpProgress.level}
            rebirths={rebirths}
            powerReady={reveal.core && winsAffordable && (getKeyTier() || 0) === 0}
            gearsReady={reveal.gears && !rollLock && starterWaiting}
            onBoard={!!getMyProfile()}
            rebirthReady={rebirthReady}
          />
        </Suspense>
      )}
      {claimReveal && <Suspense fallback={null}><ClaimReveal claim={claimReveal} onDone={() => { const wasMark = claimReveal.kind === 'mark'; setClaimReveal(null); if (wasMark) setShowMarks('roll'); }} /></Suspense>}

      {/* MARKS overlay — one slot: the ROLL screen (its INDEX button opens the MARKS INDEX in the same slot); the
          rail's INDEX opens the INDEX straight away (its ✕ comes back to the menu). */}
      {showMarks === 'gear' && (
        <ScreenBoundary name="equip" onBack={closeGear}>
          <Suspense fallback={<OverlaySkeleton title="YOUR GEAR" />}>
            <EquipScreen
              equippedId={equippedMark}
              unlockedIds={markIdList}
              earned={earnedAch}
              onEquip={(id) => setEquippedMark(ROLLS ? id : equipMark(id, earnedAch))}
              onClose={closeGear}
            />
          </Suspense>
        </ScreenBoundary>
      )}
      {showMarks === 'gear2' && (
        <ScreenBoundary name="equip2" onBack={closeGear2}>
          <Suspense fallback={<OverlaySkeleton title="2ND GEAR" />}>
            <EquipScreen
              slot={2}
              equippedId={gear2Id}
              mainId={equippedMark}
              unlockedIds={markIdList}
              earned={earnedAch}
              onEquip={(id) => setGear2Id(id)}
              onClose={closeGear2}
            />
          </Suspense>
        </ScreenBoundary>
      )}
      {showMarks && showMarks !== 'gear' && showMarks !== 'gear2' && (
        <ScreenBoundary name="marks" onBack={() => setShowMarks(false)}>
          <Suspense fallback={<OverlaySkeleton title="GEARS" />}>
            <MarksIndex
              unlockedIds={markIdList}
              equippedId={equippedMark}
              achievementNames={ACH_NAME}
              level={xpProgress.level}
              earned={earnedAch}
              onEquip={(id) => setEquippedMark(ROLLS ? id : equipMark(id, earnedAch))}
              onClose={() => setShowMarks(false)}
              startIndex={showMarks === 'index'}
            />
          </Suspense>
        </ScreenBoundary>
      )}

      {/* FIRST-RUN spotlight (once ever): dim the menu, ring the XP bar, tell the player it
          responds to typing/clicks. pointer-events:none — the dismissing key/click still counts. */}
      {/* OVERLAP AUDIT (oct29): the tour waits while a screen covers the menu. It used to stay drawn UNDER the ROLL screen
          (a fresh visitor's first roll): its ring framed a menu card through the roll screen and "PLAY GAMES = WINS" bled
          over the ROLL highlight, stacked with the roll screen's own TAP ROLL spotlight. It comes back on close. */}
      {/* dec29: its OWN quiet boundary. Offline, the Spotlight chunk can't download, and the tour mounting (TOUR_WAIT_MS
          after the menu, or when PROFILE / a screen closes) threw into the MENU's boundary — the whole menu became
          YOU'RE OFFLINE / TRY AGAIN. The tour is optional: a failed load draws nothing and, never dismissed, stays due. */}
      <ErrorBoundary fallback={null} captureContext={{ tags: { screen: 'menu-tour' } }}>
      <Suspense fallback={null}>
      {tourStep === 2 && tourReady && !tourCovered && (
        <Spotlight
          key="tour-games"
          targetSelector={reveal.title ? '.tp-play' : isPhoneMenu ? '.hp-m-row--word-bomb' : '.game-card-magnet[data-game="word-bomb"]'}
          caption="PLAY GAMES = WINS"
          sub={reveal.title ? 'YOUR FIRST GAME OPENS UP THE MENU' : 'WINS BUY POWER — YOUR MULTIPLIER'}
          avoidTextIn=".homepage-stage"
          plateWhenCrowded
          // dec12: and never across the level bar (1920x743 printed it on the bar, the one row above the card)
          avoidSelector=".homepage-logo-wrap, .homepage-corner-nav, .hp-icons, .menu-xp-bar"
          dim
          holdMs={TOUR_HOLD_MS}
          // dec13: typing closes it too (step 1 just said TYPE ANYTHING), once it has been up long enough to read —
          // the dismissing key is never swallowed (Spotlight's listener is passive), so it still credits XP
          letterHoldMs={TOUR_READ_MS}
          // Andy oct15: room for the card's hover tilt + magnetic lean (it no longer lifts or grows)
          pad={isPhoneMenu ? 8 : 16}
          onDismiss={dismissMenuSpot}
        />
      )}
      {tourStep === 1 && tourReady && !tourCovered && (
        <Spotlight
          key="tour-type"
          targetSelector=".menu-xp-bar"
          // dec26 (audit #1): the wash never covers the big PLAY - dimmed, it read as disabled
          clearSelector={reveal.title ? '.tp-play' : null}
          caption="TYPE ANYTHING = XP"
          sub="EVERY KEY OR TAP FILLS YOUR LEVEL BAR"
          // Never over the wordmark or a card title (fine-tune oct2, loop C): the caption picks a
          // clear slot, drops to its compact headline, or hides and lets the ring teach.
          avoidTextIn=".homepage-stage"
          plateWhenCrowded
          avoidSelector=".homepage-logo-wrap, .homepage-cards-region, .homepage-corner-nav, .hp-icons"
          // No wash (fine-tune oct2): a first-time player's first screen was ~70% dimmed behind a
          // ring; the ring + the bar's own TYPE ANYWHERE line teach without hiding the modes.
          // Andy oct14 "the tutorial darkenings are gone": the wash is back (oct2 had dropped it)
          dim
          onDismiss={dismissMenuSpot}
        />
      )}
      </Suspense>
      </ErrorBoundary>
    </div>
  );
}
