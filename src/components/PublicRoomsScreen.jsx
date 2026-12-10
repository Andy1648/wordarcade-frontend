// PublicRoomsScreen.jsx
// The unified JOIN ROOM screen. Two ways into a game, one screen:
//   1. Type a room code at the top (the join-by-code flow), or
//   2. Tap a room from the auto-refreshing public-games list below - a lobby (IN LOBBY → JOIN) or, SPECTATE
//      (nov4), a live game (PLAYING → SPECTATE: onWatch, the read-only watch). Lobbies first.
// Both paths send the SAME `join_room` (via onJoin) - App owns the messaging;
// this screen is presentational + validation only and holds no game logic.
//
// Refresh strategy: fetch on mount (entering the screen), a light auto-refresh
// on an interval so the list doesn't go stale while you read it, and a manual
// REFRESH button for the impatient.
import { useEffect, useMemo, useRef, useState } from 'react';
import { GAMES } from '../gameData';
import { useSound } from '../contexts/SoundContext';
import { rememberName } from '../playerName';
import useFitZoom from '../hooks/useFitZoom';
import './PublicRoomsScreen.css';
import './kit/tokens.css';
import './PublicRoomsScreenV2.css';
import { SEASON2 } from '../progress/season';
import { isHeroId } from '../cast/mainFace.js';
import { groupRooms, rowAction } from '../lib/roomList.js';
import { stickyGroups } from '../lib/stickyRooms.js';
import useRoomsClock from '../hooks/useRoomsClock.js';
import FitText from './kit/FitText.jsx';

const MAX_NAME_LENGTH = 20;
const ROOM_CODE_LENGTH = 5;
const AUTO_REFRESH_MS = 5000;

// gameType -> display label + accent colour, derived from the homepage game data
// so names/colours stay in sync with the cards. Unknown types fall back gracefully.
const GAME_INFO = GAMES.reduce((acc, g) => {
  acc[g.id] = { label: g.name.replace('\n', ' '), color: g.baseColor, art: g.artLayers ? g.artLayers.hero : null };
  return acc;
}, {});

function gameLabel(type) {
  return GAME_INFO[type]?.label || (type || 'GAME').toUpperCase();
}
function gameColor(type) {
  return GAME_INFO[type]?.color || '#2EFFE0';
}

/** One public room: the host's face, who + what, how full, and what pressing it does (roomList.rowAction). Every
 *  column has a fixed track (no row indents its own way); a long host name wraps, never ellipsized. */
function RoomRow({ room, action, joining, locked, onPick }) {
  const hero = room.hostHero && isHeroId(room.hostHero) ? room.hostHero : room.hostName ? 'bomb' : null; // a host with no hero on file: BOMB
  const art = GAME_INFO[room.gameType]?.art || null;
  const label = gameLabel(room.gameType);
  const who = room.hostName || label;
  const live = room.status === 'playing';
  const watchers = Number(room.spectators) || 0;
  return (
    <li>
      <button
        type="button"
        className={`browser-row is-${action.kind}${live ? ' is-live' : ''}${action.verb === 'FULL' ? ' is-full' : ''}`}
        style={{ '--row-accent': gameColor(room.gameType) }}
        onClick={() => onPick(room)}
        disabled={locked || action.kind === 'none'}
        data-testid="browser-room-row"
        data-status={live ? 'playing' : room.status === 'finished' ? 'finished' : 'waiting'}
        data-code={room.code}
        aria-label={`${action.verb === 'JOIN' || action.verb === 'SPECTATE' ? action.verb.toLowerCase() : action.verb.toLowerCase() + ':'} ${who}'s ${label} ${live ? 'game' : 'room'}, ${room.playerCount} of ${room.maxPlayers} players${watchers ? `, ${watchers} watching` : ''}`}
      >
        <span className={`browser-row-face${hero ? ' is-hero' : ''}`} aria-hidden="true">
          {hero
            ? <img src={`/cast/${hero}-hero.webp`} alt="" width="512" height="512" loading="lazy" decoding="async" draggable="false" />
            : art ? <img src={art} alt="" loading="lazy" decoding="async" draggable="false" /> : <span>{label.slice(0, 2)}</span>}
        </span>
        <span className="browser-row-main">
          <FitText className="browser-row-host" data-col="name" translate="no">{who}</FitText>
          <span className="browser-row-sub">
            <span className="browser-row-game">{label}</span>
            <span className="browser-row-code">#{room.code}</span>
            {watchers > 0 ? <span className="browser-row-watch">{watchers} WATCHING</span> : null}
          </span>
        </span>
        <span className={`browser-row-count${room.playerCount >= room.maxPlayers ? ' full' : ''}`} data-col="count">
          {room.playerCount}/{room.maxPlayers}
        </span>
        <span className="browser-row-act" data-col="action">
          <span className="browser-row-state">{action.status}</span>
          <span className="browser-row-status">{joining ? (live ? 'OPENING…' : 'JOINING…') : action.verb}</span>
        </span>
      </button>
    </li>
  );
}

export default function PublicRoomsScreen({
  rooms,
  serverError,
  name,
  onNameChange,
  onJoin,
  onWatch,
  onRefresh,
  onCreatePublic,
  onBack,
  mode = null, // opened from one mode (ODDBALL's ROOM): only its rooms, and a CREATE button that is always there
  onCreate = null,
}) {
  const { sound } = useSound();
  // Scale the screen to the viewport (see hooks/useFitZoom.js). WINDOW ONLY (nov18 "vibrating"): the box has a fixed
  // design size (the list region is a fixed-height scroller), so a refresh that adds a row must never re-fit the zoom.
  const boxRef = useRef(null);
  useFitZoom(boxRef, true, { observeContent: false });
  // The row we've sent a join for, locked until we either transition into the
  // room (this screen unmounts) or the server bounces it (cleared below).
  const [joiningCode, setJoiningCode] = useState(null);
  // The code typed into the join-by-code field at the top.
  const [codeInput, setCodeInput] = useState('');
  const [localError, setLocalError] = useState('');
  // True until the FIRST public_rooms response lands, so the initial render shows a
  // "loading" pulse instead of flashing the empty state (which looked like "no games"
  // when we simply hadn't heard back yet). App rebuilds the rooms array on every
  // response, so a change in the rooms prop = a fresh response = loading done.
  const [loading, setLoading] = useState(true);
  const firstRoomsRef = useRef(true);
  useEffect(() => {
    if (firstRoomsRef.current) {
      firstRoomsRef.current = false; // mount run carries App's initial [], not a response
      return;
    }
    setLoading(false);
  }, [rooms]);

  // onRefresh is stable (useCallback in App). Fetch on mount, then poll lightly.
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  useEffect(() => {
    refreshRef.current();
    const id = setInterval(() => refreshRef.current(), AUTO_REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  // A server error means our join attempt failed (room filled up / started
  // between fetch and tap) - unlock so they can pick another, and re-fetch so
  // the now-unjoinable room drops off the list.
  useEffect(() => {
    if (serverError) {
      setJoiningCode(null);
      refreshRef.current();
    }
  }, [serverError]);

  function handleJoin(code, watch = false) {
    if (joiningCode) return; // already committing to a join
    const trimmed = (name || '').trim();
    if (!trimmed) {
      setLocalError('DROP A NAME FIRST.');
      return;
    }
    setLocalError('');
    sound.click();
    setJoiningCode(code);
    if (watch && onWatch) onWatch(code, trimmed);
    else onJoin(code, trimmed);
  }

  function handleCodeChange(e) {
    // Same normalization as the lobby join field: uppercase, alphanumerics only,
    // capped at the fixed code length.
    const cleaned = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    setCodeInput(cleaned.slice(0, ROOM_CODE_LENGTH));
    if (localError) setLocalError('');
  }

  // Join by the typed code. Reuses the SAME join path as tapping a row, with the
  // same name-required guard, plus a code-length check.
  function handleJoinByCode() {
    if (joiningCode) return;
    const trimmed = (name || '').trim();
    if (!trimmed) {
      setLocalError('DROP A NAME FIRST.');
      return;
    }
    if (codeInput.length === 0) {
      setLocalError('ENTER A ROOM CODE.');
      return;
    }
    if (codeInput.length !== ROOM_CODE_LENGTH) {
      setLocalError(`CODES ARE ${ROOM_CODE_LENGTH} CHARACTERS — CHECK IT.`);
      return;
    }
    handleJoin(codeInput);
  }

  function handleCodeKeyDown(e) {
    if (e.key === 'Enter') handleJoinByCode();
  }

  function handleManualRefresh() {
    sound.click();
    setLoading(true); // cleared when the fresh list comes back (rooms prop changes)
    refreshRef.current();
  }

  const error = localError || serverError;
  // TWO GROUPS (nov9, roomList.js): lobbies (starting soonest, then fullest), then live games (watchable first).
  // STICKY (nov18, lib/stickyRooms.js): that sort only orders a room the first time it appears — after that it keeps
  // its slot across refreshes, and a status flicker can't hop it between groups until the new status has held ~10 s.
  const stickyRef = useRef(null);
  const { lobbies, live } = useMemo(() => {
    const shown = mode ? rooms.filter((r) => r.gameType === mode) : rooms;
    const out = stickyGroups(stickyRef.current, groupRooms(shown, { keepFull: true }), Date.now());
    stickyRef.current = out.state;
    return out;
  }, [rooms, mode]);
  const clock = useRoomsClock(rooms);
  const isEmpty = lobbies.length + live.length === 0;
  const pick = (room) => handleJoin(room.code, room.status === 'playing');
  const group = (key, title, list) => (list.length ? (
    <section className={`browser-group is-${key}`} data-testid="browser-group" aria-label={`${title}: ${list.length}`}>
      <h3 className="browser-group-head">{title} <b>{list.length}</b></h3>
      <ul className="browser-group-list">
        {list.map((room) => (
          <RoomRow
            key={room.code}
            room={room}
            action={rowAction(room, clock)}
            joining={joiningCode === room.code}
            locked={!!joiningCode || (room.status === 'playing' && !onWatch)}
            onPick={pick}
          />
        ))}
      </ul>
    </section>
  ) : null);

  return (
    <div className="browser-wrap" data-skin={SEASON2 ? 'v2' : undefined}>
      <div className="browser-box" ref={boxRef}>
        <div className="browser-header">
          <button
            className="browser-back-btn"
            onClick={() => {
              sound.click();
              onBack();
            }}
          >
            ← BACK
          </button>
          <button className="browser-refresh-btn" onClick={handleManualRefresh}>
            ⟳ REFRESH
          </button>
        </div>

        {/* TWO COLUMNS ON A SHORT LANDSCAPE WINDOW (see PublicRoomsScreen.css): the join-by-code
            form on the left, the public list on the right. Layout-only wrappers — display:contents
            everywhere else, so the phone / tall-window screen is the single column it always was. */}
        <div className="browser-col browser-col--code">
        <div className="browser-title">{mode ? `${gameLabel(mode)} ROOM` : 'JOIN ROOM'}</div>

        <label className="browser-field-label" htmlFor="browser-name-input">
          YOUR NAME
        </label>
        <input
          id="browser-name-input"
          className="browser-name-input"
          type="text"
          placeholder="e.g. WordWizard99"
          value={name}
          onChange={(e) => {
            onNameChange(e.target.value);
            if (localError) setLocalError('');
          }}
          maxLength={MAX_NAME_LENGTH}
        />

        {/* Join-by-code: a friend's room code + JOIN, the same path tapping a
            public row uses (onJoin), just with a typed code. */}
        <label className="browser-field-label" htmlFor="browser-code-input">
          ROOM CODE
        </label>
        {/* N SLOTS, ONE PER CODE CHARACTER — ported from LobbyScreen, which is where this
            treatment landed but never rendered (its join branch is gated on mode === 'join'
            and nothing sets that). This is the screen a friend actually types a code into.
            It is still ONE input, so paste, autofill and the mobile keyboard all behave: the
            field is transparent and stretched across the slots, and the slots underneath render
            the value. Not display:none / width:0 — a browser refuses to focus those, and a
            refused focus is a phone with no keyboard. Tapping anywhere focuses the real field. */}
        <div className="browser-code-row">
          <div
            className="browser-code-slots"
            onClick={() => document.getElementById('browser-code-input')?.focus()}
          >
            {Array.from({ length: ROOM_CODE_LENGTH }).map((_, i) => (
              <span
                key={i}
                className={`browser-code-slot${codeInput.length === i ? ' is-next' : ''}`}
                aria-hidden="true"
              >
                {codeInput[i] || ''}
              </span>
            ))}
            <input
              id="browser-code-input"
              className="browser-code-input"
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="one-time-code"
              aria-label={`Room code, ${ROOM_CODE_LENGTH} characters`}
              value={codeInput}
              onChange={handleCodeChange}
              onKeyDown={handleCodeKeyDown}
              maxLength={ROOM_CODE_LENGTH}
            />
          </div>
          <button
            className="browser-code-join-btn"
            onClick={handleJoinByCode}
            disabled={!!joiningCode}
          >
            JOIN
            {SEASON2 ? <span className="browser-code-count">{codeInput.length}/{ROOM_CODE_LENGTH}</span> : null}
          </button>
        </div>

        {mode && onCreate && (
          <button
            type="button"
            className="browser-btn browser-btn-create browser-btn-mode"
            data-testid="browser-create-mode"
            onClick={() => {
              sound.click();
              const who = name.trim();
              if (!who) { setLocalError('DROP A NAME FIRST.'); return; }
              rememberName(who);
              onCreate(who);
            }}
          >
            + CREATE ROOM
          </button>
        )}

        {error && (
          <div className="browser-error" role="alert">{error}</div>
        )}

        </div>

        <div className="browser-col browser-col--list">
        <div className="browser-divider">
          <span>OR PICK A PUBLIC GAME</span>
        </div>

        {/* A FIXED-HEIGHT REGION (nov18): loading, empty and 1..n rooms all take the same height, so a refresh never
            changes the box's size (the box is centred: a taller list moved the whole screen up and down). */}
        <div className="browser-list-area" data-testid="browser-list-area">
        {loading && isEmpty ? (
          // Still waiting on the first list - a calm pulse, never the empty state
          // (which would wrongly read as "no games" before we've heard back).
          <div className="browser-loading" role="status">
            <div className="browser-loading-dots" aria-hidden="true">
              <span>●</span><span>●</span><span>●</span>
            </div>
            <div className="browser-loading-text">SCANNING FOR GAMES…</div>
          </div>
        ) : isEmpty ? (
          // CRITICAL: an empty list must never look broken. Friendly nudge +
          // two ways to start a game right now.
          <div className="browser-empty">
            <div className="browser-empty-title">{mode ? `NO ${gameLabel(mode)} ROOMS OPEN` : 'NO PUBLIC GAMES RIGHT NOW'}</div>
            {/* CLUTTER PASS: no "BE THE ONE WHO STARTS THE PARTY." — the CREATE button below says it. */}
            {!mode && <div className="browser-empty-actions">
              <button
                className="browser-btn browser-btn-create"
                onClick={() => {
                  sound.click();
                  onCreatePublic();
                }}
              >
                + CREATE PUBLIC ROOM
              </button>
            </div>}
          </div>
        ) : (
          // ONLY THE LIST SCROLLS: the box keeps its header + code form in view, the groups scroll under sticky heads
          <div className="browser-list" data-testid="browser-list">
            {group('lobby', 'IN LOBBY', lobbies)}
            {group('live', 'PLAYING', live)}
          </div>
        )}
        </div>
        </div>
      </div>
    </div>
  );
}
