// MobileMenu.jsx — the phone (<=480px) first screen.
//
// WHAT THIS REPLACES: at 390x844 the desktop menu renders five 109px game cards (two of them
// padlocked), a wins/XP/LEVEL chrome cluster and a corner nav — ~436 nodes inside
// .homepage-stage, of which the card region alone is ~391. None of it is readable at that
// width; the cards are a horizontal strip of thumbnails with 8px type.
//
// This is FULL-WIDTH TYPOGRAPHIC BANDS instead: the title + the v2 LEADERBOARD / STATS /
// ACHIEVEMENTS tiles, the level bar, the mode slabs, a split CHAIN | FUSE band, the v2 rail (WINS /
// GEMS pills over SHOP · ROLL · INDEX · REBIRTH — MenuNav.jsx, the same chrome as the desktop menu)
// (CREDITS rides the rail, sound the title row). JOIN ROOM lives in the multiplayer mode dialogs (JOIN WITH CODE). Everywhere the desktop menu can go, the phone can go — and the whole screen still
// fits one viewport with no scroll. It is a separate COMPONENT
// (not a pile of `display:none`) on purpose — see lib/useMediaQuery.js for why the node count
// is the point.
//
// SCOPE: rendered only when `(max-width: 480px)` matches. Desktop and tablet never mount this
// and render exactly the tree they always have.
//
// ART VS MOTION (CLAUDE.md): the one piece of vector art here is the chevron, an inline stroke
// SVG. There is no CSS-drawn art and no character illustration — the <Mascot> PNG component is
// untouched and simply has no place on this screen.
import { useLayoutEffect, useRef } from 'react';
import AudioControls from './AudioControls';
import { MenuIcons, MenuRail, MenuUtility } from './MenuNav';
import BoostPill from '../frenzy/BoostPill';
import LayeredWord from './LayeredWord';
import { formatNum } from '../format';
import LiveTicker from '../leaderboard/LiveTicker.jsx';
import { modePower } from '../progress/xp';
import { frenzyShort, formatFrenzy } from '../progress/frenzy';
import { useFrenzyClock } from '../frenzy/useFrenzyClock';
import KitIcon from './kit/KitIcon.jsx';
import { GEM_RATING } from './gemRating.js';
import { MODE_PATH } from '../oddball/name.js';

// The one thing that sets each solo mode apart, in the half-band's sub line (Andy oct2: FUSE's
// FRENZY must be obvious on the card; CHAIN's POWER is real money per word).
function SoloPerk({ id }) {
  const frenzy = useFrenzyClock();
  if (id === 'fuse') return frenzy.active ? `FRENZY ${formatFrenzy(frenzy.ms)}` : `FRENZY ${frenzyShort()}`;
  const p = modePower(id);
  return p > 1 ? `POWER ×${p}` : 'SOLO';
}

// The three BIG modes, in menu order. CHAIN and FUSE (level-gated) share the split solo band
// below it — smaller, because a newcomer meets them locked.
//
// `desc` is read from gameData (passed in) so the sub-copy has ONE source of truth and cannot
// drift from the mode dialog / card / SEO copy.
// WORD RACE joins as a fourth row only when its (dark-launch) card is in `games` at all.
// ODDBALL (dec6) takes the row MINER held (MINER had taken DAILY BLITZ's).
const MODE_IDS = ['word-bomb', 'category-blitz', 'oddball', 'sat-rush', 'word-race'];

// Per-row palette. The band is INVERTED: the slab is the dark panel base and the NAME carries
// the mode's neon, set in the chromatic Bungee stack (LayeredWord) — the treatment CHAIN, FUSE,
// Word Bomb and the room code already use. Flat black type on a flat colour block was below
// that bar. `sub` is a muted tint of the same accent so each band keeps its identity without
// competing with the name; every value clears 4.5:1 on the band (8.97:1 at worst).
const ROW_STYLE = {
  'word-bomb': { accent: '#2EFFE0', sub: '#8FC7BF' },
  'category-blitz': { accent: '#FF6B3D', sub: '#E0A88F' },
  'sat-rush': { accent: '#FFE94A', sub: '#D6C98A' },
  'word-race': { accent: '#FF4FA3', sub: '#E6A3C4' },
  oddball: { accent: '#C58BFF', sub: '#C9B2E8' },
};

// The in-app route each row points at, so the row is a REAL link: long-press gets a URL,
// middle-click/ctrl-click opens a tab, and a screen reader announces a link. The click handler
// preventDefault()s and hands off to the same in-app handler the cards use, so the actual
// navigation path is byte-identical to tapping a card.
const ROW_HREF = {
  'word-bomb': '/word-bomb/play',
  'category-blitz': '/category-blitz/play',
  'sat-rush': '/sat-rush/play',
  'word-race': '/?race=1',
  oddball: MODE_PATH,
};

function Chevron() {
  return (
    <svg
      className="hp-m-chev"
      viewBox="0 0 24 24"
      width="26"
      height="26"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

function LockGlyph() {
  return (
    <svg
      className="hp-m-lock"
      viewBox="0 0 24 24"
      width="11"
      height="11"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

// THE SOLO PAIR. CHAIN and FUSE share one band, split in two: each half is a real control that
// calls the SAME Homepage handler its desktop card calls — handleOpenDialog when unlocked (the
// solo mode dialog with its PLAY button), handleLockedSelect when level-gated (the read-only
// locked-preview panel). The accents are the two palette colours the three big rows do not use,
// so no band repeats another's colour; FUSE's is a light tint of the house purple because
// #9A1AFF itself is under 3:1 on the dark band.
const SOLO_IDS = ['chain', 'fuse'];
const SOLO_STYLE = {
  chain: { accent: '#FF4FA3', sub: '#E6A3C4' },
  fuse: { accent: '#C58BFF', sub: '#C9B3E6' },
};
// A locked half keeps its name but drops to the muted menu violet, so "not yet" reads at a
// glance without dimming the text below contrast.
const LOCKED_STYLE = { accent: '#A89EC4', sub: '#A89EC4' };
const SOLO_HREF = { chain: '/chain/play', fuse: '/fuse/play' };

// Let a modified click (new tab / new window) behave like a normal link.
const isModified = (e) => e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1;

/**
 * @param games   the GAMES array from gameData (for the description copy)
 * @param onOpen  (gameId, el) => void — the SAME handler the desktop cards call
 * @param onLockedSelect  (gameId) => void — the SAME handler a desktop locked card calls
 * @param lockedIds  ids of the modes that are level-gated for this player right now
 * @param board / ach / railItems  the v2 chrome (MenuNav.jsx) — built once in Homepage for both trees
 * @param xpBar / markChip  the level bar and the worn mark (Homepage)
 */
// WHOLE ROWS (dec25c live sweep: 375x667, the iPhone SE): the mode list scrolls in its own box, and the box cut the 4th row
// (SAT RUSH) through its label at rest. When the rows do not all fit, they are sized so a WHOLE number of them fills the box
// exactly (each still >= ROW_MIN, the big tap target) and the scroll snaps row by row - so no row is ever sliced at rest or
// after a flick. Measured on mount + when the box resizes (one ResizeObserver), never per frame.
const ROW_MIN = 63;
function useWholeRows(count, on) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const nav = ref.current;
    if (!nav || typeof ResizeObserver === 'undefined') return undefined;
    const gap = parseFloat(getComputedStyle(nav).rowGap) || 0;
    const fit = () => {
      const h = nav.clientHeight;
      const k = Math.floor((h + gap) / (ROW_MIN + gap));
      const whole = h > 0 && k >= 1 && k < count;
      const rowH = (h - (k - 1) * gap) / k;
      const v = whole ? `${rowH.toFixed(2)}px` : '';
      if (nav.style.getPropertyValue('--hp-m-row-h') !== v) {
        if (v) nav.style.setProperty('--hp-m-row-h', v); else nav.style.removeProperty('--hp-m-row-h');
        // the name is sized off the row's height (cqh): the rows grow, the TYPE does not (at 80px rows CATEGORY / LONGSHOT
        // ran into the gem pips) - the name keeps the size a ROW_MIN row gives it
        if (v) nav.style.setProperty('--hp-m-row-grow', `${(rowH - ROW_MIN).toFixed(2)}px`); else nav.style.removeProperty('--hp-m-row-grow');
        nav.toggleAttribute('data-whole', whole);
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [count, on]);
  return ref;
}

export default function MobileMenu({
  games,
  onOpen,
  onLockedSelect,
  lockedIds = [],
  navigating = false,
  musicMuted = false,
  onToggleMusic,
  onCredits,
  board = null,
  ach,
  achSlot = null, // v3 (SEASON2): the ACHIEVEMENTS trophy (lazy S2Trophy) in the tile's place
  news = null, // { onClick } — the UPDATE LOG tile (re-opens the patch notes)
  railLayout = false, // season 2's rail: SETTINGS + NEWS in the rail's utility row
  daily = null, // the DAILY CONTRACTS icon (contracts/DailyTile variant icon) — the icon cluster's first tile (oct21)
  railItems,
  xpBar = null,
  markChip = null,
  roomsChip = null, // OPEN ROOMS "N OPEN" chip (MenuRooms variant chip) — null / renders nothing at zero rooms
  wins = 0,
  gems = null,
  claimSlot = null,
  title = null, // STAGE 0 of the reveal (TitlePlay, variant phone): the hero + ONE PLAY instead of the rows + the rail
}) {
  // oct24: with the WHEEL up top, NEWS + SETTINGS join the rail row by the pills (CREDITS moves inside SETTINGS)
  const settingsSlot = <AudioControls variant="kit" accent="#2EFFE0" musicMuted={musicMuted} onToggleMusic={onToggleMusic} onCredits={railLayout ? onCredits : null} />;
  const rows = MODE_IDS
    .map((id) => games.find((g) => g.id === id))
    .filter(Boolean);
  const modesRef = useWholeRows(rows.length, !title);
  const solos = SOLO_IDS
    .map((id) => games.find((g) => g.id === id))
    .filter(Boolean);

  return (
    <div className={`hp-m${title ? ' is-first' : ''}`}>
      {/* 1. TITLE + the v2 LEADERBOARD / STATS / ACHIEVEMENTS tiles, sharing one row. */}
      <div className="hp-m-top">
        <h1 className="hp-m-title">
          TYPE A
          <br />
          WORD
        </h1>
        <div className="hp-m-topr">
          <MenuIcons board={board} ach={ach} achSlot={achSlot} news={railLayout ? null : news} daily={daily} settingsSlot={railLayout ? null : settingsSlot} navigating={navigating} />
        </div>
      </div>

      {/* 1a. THE LEVEL: LV + the XP bar (KitXpBar), then the worn mark (no rate line — Andy oct9). */}
      {xpBar && <div className="hp-m-xp">{xpBar}</div>}
      <div className="hp-m-per">
        {markChip}
        {/* E5 follow-up: a live BOOST shows on the phone too, joining this row (renders nothing at rest) */}
        <BoostPill className="hp-m-boost" />
        {board && <LiveTicker className="hp-m-live" />}
        {/* OPEN ROOMS (Andy nov2): "N OPEN" joins this row (renders nothing at zero rooms); opens JOIN ROOM */}
        {roomsChip}
      </div>

      {/* 1a'. REWARDS WAITING, IN FLOW (oct3 live check): the fixed top popup covered the title row — the gold
             podium button included. On the phone it sits here under the LV strip; the mode rows flex shorter. */}
      {claimSlot}

      {/* 1b. (oct21, Andy: "no one's really gonna be typing. I should just be tapping … I don't want a text box") the
             first-visit TYPE A WORD input is gone: a phone menu is taps only. */}

      {title}
      {title && (
        <div className="hp-m-foot">
          <button type="button" className={`hp-m-credits${navigating ? ' is-disabled' : ''}`} onClick={onCredits} disabled={navigating}>
            CREDITS
          </button>
        </div>
      )}

      {!title && <>
      {/* 2. The three mode rows. They flex-grow to share whatever height is left, so the
             screen always fills exactly one viewport with no scroll at any phone height. */}
      <nav className="hp-m-modes" aria-label="Game modes" ref={modesRef}>
        {rows.map((game) => {
          const s = ROW_STYLE[game.id];
          return (
            <a
              key={game.id}
              className={`hp-m-row hp-m-row--${game.id}${navigating ? ' is-disabled' : ''}`}
              href={ROW_HREF[game.id]}
              style={{ '--row-accent': s.accent, '--row-sub': s.sub }}
              /* The letterform stack is aria-hidden (four copies of the same word), so the
                 link has to carry the accessible name itself. */
              aria-label={`${game.name.replace('\n', ' ')} — ${game.description}`}
              onClick={(e) => {
                if (isModified(e)) return;
                e.preventDefault();
                if (navigating) return;
                onOpen(game.id, e.currentTarget);
              }}
            >
              <span className="hp-m-row-text">
                {/* game.name already carries its own break ("WORD\nBOMB"); the stack honours
                    it, which is what lets the type run at the band's full width instead of
                    shrinking to fit one long line. */}
                <LayeredWord className="hp-m-name" text={game.name} accent={s.accent} />
                {/* Old-notes audit: SAT RUSH pays the most per word (POWER ×5 vs Word Bomb) — the
                    desktop card says so, the phone row did not. */}
                <span className="hp-m-desc">
                  {game.description}
                  {game.id === 'sat-rush' && modePower(game.id) > 1 && (
                    <span className="hp-m-perk">{` POWER ×${formatNum(modePower(game.id))}`}</span>
                  )}
                </span>
              </span>
              {GEM_RATING[game.id] ? (
                <span className="hp-m-gems" aria-label={`Gem friendly: ${GEM_RATING[game.id]} of 3`}>
                  {[1, 2, 3].map((i) => <KitIcon key={i} name="gems" size={20} shadow={1} extras={false} className={i <= GEM_RATING[game.id] ? 'is-lit' : 'is-dim'} />)}
                </span>
              ) : null}
              <Chevron />
            </a>
          );
        })}
      </nav>

      {/* 3. CHAIN + FUSE — one band, two halves. This replaced the "CHAIN + FUSE UNLOCK AS YOU
             PLAY" line, which named two modes and gave no way to reach either (or even to see
             what they were). A locked half opens the same read-only preview the padlocked
             desktop card does; an unlocked half opens the same solo mode dialog. */}
      <div className="hp-m-solo" role="group" aria-label="Solo modes">
        {solos.map((game) => {
          const locked = lockedIds.includes(game.id);
          const s = locked ? LOCKED_STYLE : SOLO_STYLE[game.id];
          const style = { '--row-accent': s.accent, '--row-sub': s.sub };
          const cls = `hp-m-solo-btn hp-m-solo-btn--${game.id}${locked ? ' is-locked' : ''}${navigating ? ' is-disabled' : ''}`;
          // Locked: the padlock + the level it opens at ("LV 2"). The long form ("unlocks at
          // level 2") is the aria-label and the preview panel's own copy; spelled out here it
          // wraps to two lines in a 320px half-band.
          const body = (
            <>
              <LayeredWord className="hp-m-solo-name" text={game.name} accent={s.accent} />
              <span className="hp-m-solo-sub">
                {locked && <LockGlyph />}
                {locked ? `LV ${formatNum(game.unlockLevel)}` : <SoloPerk id={game.id} />}
              </span>
            </>
          );
          if (locked) {
            return (
              <button
                key={game.id}
                type="button"
                className={cls}
                style={style}
                disabled={navigating}
                aria-label={`${game.name} — locked, unlocks at level ${game.unlockLevel}`}
                onClick={() => onLockedSelect && onLockedSelect(game.id)}
              >
                {body}
              </button>
            );
          }
          return (
            <a
              key={game.id}
              className={cls}
              href={SOLO_HREF[game.id]}
              style={style}
              aria-label={`${game.name} — ${game.description}`}
              onClick={(e) => {
                if (isModified(e)) return;
                e.preventDefault();
                if (navigating) return;
                onOpen(game.id, e.currentTarget);
              }}
            >
              {body}
            </a>
          );
        })}
      </div>

      {/* 4. THE RAIL: WINS / GEMS (+ CREDITS) over SHOP · ROLL · INDEX · REBIRTH (MenuNav.jsx — the desktop rail). */}
      <MenuRail
        items={railItems}
        wins={wins}
        gems={gems}
        navigating={navigating}
        className="hp-m-rail"
        extra={railLayout ? <MenuUtility news={news} settingsSlot={settingsSlot} navigating={navigating} className="hp-m-util" /> : (
          <button type="button" className={`hp-m-credits${navigating ? ' is-disabled' : ''}`} onClick={onCredits} disabled={navigating}>
            CREDITS
          </button>
        )}
      />
      </>}
    </div>
  );
}
