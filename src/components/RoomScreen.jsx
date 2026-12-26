// RoomScreen.jsx
import { useState, useEffect, useRef } from 'react';
import { KitBackButton } from './kit/KitButton.jsx';
import { useSound } from '../contexts/SoundContext';
import WaveText from './WaveText';
import Mascot from './Mascot';
import LayeredWord from './LayeredWord';
import useFitZoom from '../hooks/useFitZoom';
import PlayerDot from './PlayerDot';
import { resolvePlayerColor } from '../playerColors';
import { track } from '../lib/analytics';
import { DIFFICULTIES, difficultyDesc, difficultyReadout } from '../difficulty';
import { SEASON2, V3 } from '../progress/season';
import KitIcon from './kit/KitIcon.jsx';
import RoomHeroButton, { SeatHero } from '../cast/RoomHeroButton.jsx';
import { readMain } from '../cast/cast.js';
import './RoomScreen.css';
import './kit/tokens.css';

const MAX_NAME_LENGTH = 20; // same cap as the lobby / browser name fields
import './RoomScreenV2.css';
import FitText from './kit/FitText.jsx';
import useAutoStartSec from '../hooks/useAutoStartSec.js';

// P9c/9d (claude/mockups/v2/RoomSettings.dc.html LOBBY): the SEASON2 skin — the code as LETTER TILES, an 8-SEAT grid
// (empty seats drawn as open slots), a big START. Same handlers, same server messages; live (flag OFF) is untouched.
const SEATS = 8; // roomManager MAX_PLAYERS_PER_ROOM

// The two playable game modes. `key` is the value the server expects in
// set_game_type / reports back in room_update's gameType; `label` is the
// display text.
const GAME_TYPES = [
  { key: 'word-bomb', label: 'WORD BOMB' },
  { key: 'category-blitz', label: 'CATEGORY BLITZ' },
];

function gameTypeLabel(gameType) {
  const match = GAME_TYPES.find((gt) => gt.key === gameType);
  return (match || GAME_TYPES[0]).label;
}
// Minimum players to start, by game type. Mirrors the backend (the server is
// the real source of truth and will reject an under-count start_game), but
// matching it here gives instant feedback (a disabled button) instead of a
// round-trip error.
const MIN_PLAYERS_TO_START = 2;
const MIN_PLAYERS_BY_TYPE = {};

function minPlayersFor(gameType) {
  return MIN_PLAYERS_BY_TYPE[gameType] || MIN_PLAYERS_TO_START;
}

// Bot opponent difficulty (solo Word Bomb / Category Blitz). These are the
// BOT's own skill tiers - how fast and how much it answers - and are
// deliberately separate from the game's timer difficulty (HARD/CRAZY/HELL
// above). The `key` matches the backend's BOT_DIFFICULTY keys
// (easy/medium/hard); the descs stay mode-agnostic since both modes share
// this picker.
const BOT_DIFFICULTIES = [
  { key: 'easy', label: 'EASY', desc: 'slow · beatable' },
  { key: 'medium', label: 'MEDIUM', desc: 'quick · solid' },
  // C2: not "HARD" — the Word Bomb timer tier picker on this same screen has its own HARD (the
  // 2nd-easiest tier, key 'easy'), so one word named the hardest bot and an easy timer.
  { key: 'hard', label: 'TOUGH', desc: 'fast · brutal' },
];

// Modes with a server-side bot opponent (roomManager's BOT_FACTORY_BY_GAME_TYPE).
const BOT_GAME_TYPES = ['word-bomb', 'category-blitz'];

function botDifficultyLabel(key) {
  return (BOT_DIFFICULTIES.find((d) => d.key === key) || {}).label || 'BOT';
}

/**
 * Shown once a room has been successfully created or joined.
 *
 * `myId` (the player's own connection id, learned from the server's
 * 'connected' message in App.jsx) determines whether host-only controls
 * - the difficulty selector and Start Game button - are shown. Non-host
 * players instead see the current difficulty as read-only text and a
 * "waiting for host" message.
 */
/**
 * YOUR name in the roster is editable (Andy oct15 "change your name even after you join a multiplayer lobby"): tap it,
 * type, Enter / tap away saves (set_name — the server only takes it between games), Escape cancels.
 */
function RenameName({ name, onRename, host = false }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const inputRef = useRef(null);
  useEffect(() => {
    if (editing && inputRef.current) inputRef.current.select();
  }, [editing]);
  const save = () => {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== name) onRename(next);
  };
  const start = () => { setDraft(name); setEditing(true); };
  // the EDIT tag rides the TAG row with HOST, under the name — never beside it (Andy oct26: on a laptop the seat's
  // name line is ~100px beside the hero, and "NAME EDIT" ran under the hero / past the seat). A tap on it renames too.
  const tags = (
    <span className="room-seat-tags">
      {host ? <span className="room-host-badge">HOST</span> : null}
      {editing ? null : <span className="room-rename-hint" aria-hidden="true" onClick={start}>EDIT</span>}
    </span>
  );
  if (!editing) {
    return (
      <>
        <button
          type="button"
          className="room-player-name room-rename-btn"
          translate="no"
          onClick={start}
          aria-label="Change your name"
          title="Change your name"
        >
          <FitText>{name}</FitText>
        </button>
        {tags}
      </>
    );
  }
  return (
    <>
      <input
        ref={inputRef}
        className="room-player-name room-rename-input"
        value={draft}
        maxLength={MAX_NAME_LENGTH}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') { setDraft(name); setEditing(false); }
        }}
        aria-label="Your name"
        autoComplete="off"
        spellCheck={false}
      />
      {tags}
    </>
  );
}

export default function RoomScreen({ room, myId, playerColors = {}, preselectedGame, serverError, startPending, diffPending, botPending, onLeave, onSetGameType, onSetDifficulty, onStartGame, onAddBot, onRemoveBot, onRename, onSetHero }) {
  // Start / difficulty / bot are one-shot, server-acked actions: their guards
  // (disable-on-click + recover-on-ack/error) live in App via useOneShotAction
  // and arrive here as the *Pending booleans, so a repeated identical error can
  // never strand a button. Leave is a one-way local lock (you're on your way out).
  const [leaving, setLeaving] = useState(false);
  // Whether the bot difficulty picker is expanded (after tapping ADD BOT).
  const [showBotPicker, setShowBotPicker] = useState(false);
  const { sound } = useSound();

  // Mascot reacts when the roster GROWS: a quick excited pop (pure presentation,
  // diffed off the existing player list - no new game state). The 600ms window
  // also keeps the waiting mascot mounted just long enough to play the pop even
  // when that same join makes the room startable (and the block would otherwise
  // unmount instantly).
  const [joinPop, setJoinPop] = useState(false);
  const prevPlayerCountRef = useRef(room ? room.players.length : 0);
  const joinPopTimerRef = useRef(null);
  useEffect(() => {
    const n = room ? room.players.length : 0;
    if (n > prevPlayerCountRef.current) {
      setJoinPop(true);
      sound.playerJoin(); // a bright arrival pop as the new chip slams in
      if (joinPopTimerRef.current) clearTimeout(joinPopTimerRef.current);
      joinPopTimerRef.current = setTimeout(() => setJoinPop(false), 600);
    }
    prevPlayerCountRef.current = n;
    // sound is stable (apiRef); react to roster changes only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);
  useEffect(() => () => clearTimeout(joinPopTimerRef.current), []);

  // AUTO-START (nov12, every public lobby): the server's clock (room_update.autoStartInMs), counted down here
  const autoSec = useAutoStartSec(room);

  // (Andy oct21: no COPY INVITE LINK / SHARE row — the code tiles copy the code; heroes get the room instead.)
  // R3 oct8: the CODE itself is copyable — tap the tiles, get the five letters (a friend on a call wants the code). Same brief ✓ beat, its own timer.
  const [codeCopied, setCodeCopied] = useState(false);
  const codeCopiedTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(codeCopiedTimerRef.current), []);

  // HEROES IN EVERY SEAT (oct21): tell the room your equipped hero once it holds a roster entry for you, and again
  // whenever you pick another (RoomHeroButton onPicked). Sent only when the room's copy differs from what we last sent,
  // so a room_update storm never re-sends. Cosmetic: no game state. Above the guard: Rules of Hooks.
  const [myHeroId, setMyHeroId] = useState(() => readMain());
  const sentHeroRef = useRef(null);
  const myRoomHero = room ? (room.players.find((p) => p.id === myId) || {}).hero : undefined;
  const inRoom = !!(room && room.players.some((p) => p.id === myId));
  const roomCode = room ? room.code : null;
  useEffect(() => {
    if (!SEASON2 || !onSetHero || !inRoom || !myHeroId) return;
    const key = `${roomCode}:${myHeroId}`; // per room: a new room always hears your hero
    if (myRoomHero === myHeroId || sentHeroRef.current === key) return;
    sentHeroRef.current = key;
    onSetHero(myHeroId);
  }, [inRoom, roomCode, myRoomHero, myHeroId, onSetHero]);

  // PLAY SOLO (dec26, audit #1/#5): a host alone in a WORD BOMB room got "NEED 2+ PLAYERS". The button now reads PLAY
  // SOLO like Blitz: it sends the existing add_bot (MEDIUM, the big PLAY button's bot) and, once the bot is seated in
  // the next room_update, the existing start_game - the same two actions as ADD BOT → START, one tap. Above the guard.
  const [soloPending, setSoloPending] = useState(false);
  const hasSoloBot = !!(room && room.players.some((p) => p.isBot && !p.lobbyBot));
  useEffect(() => {
    if (!soloPending || !hasSoloBot) return;
    setSoloPending(false);
    onStartGame();
  }, [soloPending, hasSoloBot, onStartGame]);
  useEffect(() => {
    if (serverError) setSoloPending(false); // a refused add_bot never auto-starts a later, manual one
  }, [serverError]);

  // Scale the lobby to the viewport (see hooks/useFitZoom.js). Above the guard: Rules of Hooks.
  const boxRef = useRef(null);
  useFitZoom(boxRef, !!room, { refitOn: room ? room.players.length : 0 });

  if (!room) return null;

  const isHost = myId !== null && myId === room.hostId;
  const minPlayers = minPlayersFor(room.gameType);
  // Category Blitz has a solo mode: a single player racing the clock alone, so
  // it can start with just one. Word Bomb still needs a crowd.
  const isSoloCategoryBlitz =
    room.gameType === 'category-blitz' && room.players.length === 1;
  const canStart = isSoloCategoryBlitz || room.players.length >= minPlayers;

  // ---- Solo bot opponent (Word Bomb / Category Blitz) ----
  const humanCount = room.players.filter((p) => !p.isBot).length;
  // the SOLO bot the host added (its difficulty / remove controls); LOBBY bots are drawn as players (backend #43)
  const bot = room.players.find((p) => p.isBot && !p.lobbyBot);
  // The host can add ONE bot when they're alone in a bot-capable mode. (The
  // server enforces the same; this just shows/hides the control.) A public room the LOBBY BOTS have filled has no
  // seat for one, so the button hides there (dec12: it showed on an 8/8 room).
  const canAddBot =
    isHost && BOT_GAME_TYPES.includes(room.gameType) && humanCount === 1 && !bot && room.players.length < SEATS;

  function handleAddBot(difficulty) {
    sound.click();
    setShowBotPicker(false);
    if (onAddBot) onAddBot(difficulty);
  }

  // the host is alone in a Word Bomb room with no bot yet: START becomes PLAY SOLO
  const canPlaySolo = canAddBot && room.gameType === 'word-bomb' && room.players.length === 1;
  function handlePlaySolo() {
    if (soloPending || botPending) return;
    setSoloPending(true);
    handleAddBot('medium');
  }

  function handleRemoveBot() {
    sound.click();
    setShowBotPicker(false);
    if (onRemoveBot) onRemoveBot();
  }

  function handleStartGame() {
    if (startPending) return; // guard re-enables on the server ack/error (App)
    sound.click(); // the countdown beeps follow once the game screen mounts
    onStartGame();
  }

  function handleLeave() {
    if (leaving) return;
    sound.click();
    setLeaving(true);
    onLeave();
  }

  async function handleCopyCode() {
    sound.click();
    try {
      await navigator.clipboard.writeText(String(room.code));
      setCodeCopied(true);
      clearTimeout(codeCopiedTimerRef.current);
      codeCopiedTimerRef.current = setTimeout(() => setCodeCopied(false), 1400);
      track('room_code_copied');
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  return (
    <div className="room-wrap" data-skin={SEASON2 ? 'v2' : undefined}>
      <div className="room-box" ref={boxRef}>
        {/* OVERLAP AUDIT (oct29): everything but START lives in .room-main, START in .room-foot. On a landscape desktop
            .room-main is display:contents (the SHARE | SETUP grid is unchanged); on a phone it is the box's scroll
            region and the foot sits UNDER it — START used to be position:sticky over the scrolling card, so it covered
            GAME MODE at 390x844 and the bot's ✕ at 360x640. */}
        <div className="room-main">
        {/* THE WAY OUT, IN THE CORNER CLUSTER. It was a full-width LEAVE ROOM button at the
            very bottom of the box, below the start button — the last thing on a screen whose
            job is the code at the top. Same control, same class, same handler; it now sits
            where every other screen keeps its exit (cf. SoloExit) and is >=44px. */}
        <div className="room-corner">
          <KitBackButton label="LEAVE" tone="leave" ariaLabel="Leave the room" className={`room-leave-btn${leaving ? ' disabled' : ''}`} onClick={handleLeave} disabled={leaving} />
        </div>
        {/* TWO COLUMNS ON A LANDSCAPE DESKTOP (fix/join-screens-scale): SHARE (code, roster)
            on the left, SETUP (bot / mode / difficulty / start) on the right. One stacked column was
            ~820px tall at design size, so on a 625px laptop the only way to fit it was to shrink the
            whole screen to 0.6 — and at 8 players START went off the bottom. On phones and portrait
            both wrappers are display:contents and the screen is the single column it always was. */}
        <div className="room-col room-col--share">
        {/* THE CODE IS WHY THIS SCREEN EXISTS, so it is the largest thing on it. Four Bungee
            faces stacked in register — Shade, the accent fill, Inline, Outline — the same
            treatment as the CHAIN/FUSE hero and the menu wordmark. No text-shadow: the depth
            is the font's own. The "ROOM CODE" label above it is GONE — a five-character Bungee
            monogram in the accent does not need to be told what it is, and the line below says
            what to do with it. WaveText goes too: it splits the string into per-letter spans,
            which cannot be stacked in register.
            The stack is LayeredWord now. The hand-written copy here re-declared the same four
            faces AND lacked the Shade metric correction: Bungee Shade advances +0.10em per
            character, so on a 4-character code the extrude had already slipped ~0.4em out from
            under the fill and read as a heavy shadow rather than a layer. This div keeps its own
            job — the wrapper carries `translate="no"` (an identifier: never translate it), the
            accessible name, and the beat reaction. */}
        <div className="room-code" translate="no" aria-label={`Room code ${room.code}`}>
          {SEASON2 ? (
            <button
              type="button"
              className={`room-code-tiles${codeCopied ? ' is-copied' : ''}`}
              onClick={handleCopyCode}
              aria-label={`Copy room code ${room.code}`}
              title="Copy the code"
            >
              {String(room.code).split('').map((ch, i) => <span key={i} className="room-code-tile" aria-hidden="true">{ch}</span>)}
              <span className="room-code-copied" aria-live="polite">{codeCopied ? '✓ CODE COPIED' : 'TAP TO COPY'}</span>
            </button>
          ) : (
            <LayeredWord className="room-code-face" text={room.code} accent="#ffe94a" />
          )}
        </div>
        {SEASON2 && isHost ? <div className="room-you-host">YOU ARE HOST</div> : null}
        <div className="room-players-label">{SEASON2 ? <>PLAYERS <b>{room.players.length}/{SEATS}</b></> : `PLAYERS (${room.players.length})`}</div>
        <div className="room-players-list">
          {room.players.map((player) => {
            const pc = resolvePlayerColor(playerColors, player.id);
            // Each player sits in a keyed SLOT. Because the list is keyed by
            // player id, an existing player's slot is preserved across room
            // updates while a newly-arrived player mounts a FRESH slot - which
            // replays the one-shot colored slam-in entrance (chip-slam-in) on
            // the inner chip. So people "slam into" the lobby as they arrive
            // (Jackbox-style), and on first entry the whole roster slams in. The
            // slot carries the gentle idle rock; the chip carries the entrance,
            // so the two transforms never fight (same split as the game cards).
            return (
              <div key={player.id} className="room-player-slot">
                <div
                  className="room-player-chip"
                  style={{ '--pc': pc.color, '--pc-dark': pc.dark }}
                >
                  {/* oct18: YOUR seat shows your hero as a button — tap to change it */}
                  {/* oct21 HEROES IN EVERY SEAT: everyone else's seat shows THEIR hero (room_update), else BOMB */}
                  {SEASON2 && player.id === myId ? <RoomHeroButton onPicked={setMyHeroId} />
                    : SEASON2 ? <SeatHero id={player.hero} />
                    : <PlayerDot color={pc.color} dark={pc.dark} tier={pc.tier} />}
                  {player.id === myId && onRename ? (
                    <RenameName name={player.name} onRename={onRename} host={player.id === room.hostId} />
                  ) : (
                    <FitText className="room-player-name" translate="no">{player.name}</FitText>
                  )}
                  {player.id === room.hostId && !(player.id === myId && onRename) && <span className="room-host-badge">HOST</span>}
                  {SEASON2 && player.id === myId ? <span className="room-you-badge">YOU</span> : null}
                  {player.isBot && !player.lobbyBot && (
                    <span className="room-bot-badge">
                      BOT · {botDifficultyLabel(player.botDifficulty)}
                    </span>
                  )}
                  {player.isBot && !player.lobbyBot && isHost && (
                    <button
                      className="room-bot-remove"
                      disabled={botPending}
                      onClick={handleRemoveBot}
                      title="Remove this bot"
                      aria-label="Remove bot"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {SEASON2 ? Array.from({ length: Math.max(0, SEATS - room.players.length) }).map((_, i) => (
            <div key={`open-${i}`} className="room-player-slot room-seat-open" aria-hidden="true"><span>+</span></div>
          )) : null}
        </div>
        </div>

        <div className="room-col room-col--setup">
        {/* Fill the dead air while there still aren't enough players: the mascot
            loiters next to the roster, impatiently swaying (the bored sway is a
            wrapper animation, so it composes with the mascot's own idle bounce +
            its bored fidget), under a softly pulsing "waiting for players" cue.
            Also shown briefly on a join so the excited pop can play even once the
            room has become startable. */}
        {((!canStart && !canAddBot) || joinPop) && (
          // shown ONLY for the join pop (the room can already start): it floats over the corner instead of taking a row,
          // so a join no longer shoves the seats down and back for 600ms (dec13: at 360x640 it hid the roster)
          <div className={`room-waiting${!canStart && !canAddBot ? '' : ' room-waiting--pop'}`}>
            <div className="room-waiting-mascot">
              <Mascot
                pose={joinPop ? 'celebrate' : 'idle'}
                emote={joinPop ? 'pop' : 'bored'}
                size={84}
              />
            </div>
            {/* CLUTTER PASS: host-side this repeated the START button's "NEED 2+ PLAYERS"; guests keep it. */}
            {!canStart && !canAddBot && !isHost && (
              <div className="room-waiting-cue">WAITING FOR PLAYERS...</div>
            )}
          </div>
        )}

        {/* Solo Word Bomb / Category Blitz: rather than wait for a human, the
            lone player can add a bot opponent at a difficulty of their choosing
            (the bot's own skill, separate from the timer difficulty below). */}
        {canAddBot && (
          <div className="room-addbot">
            {!showBotPicker ? (
              <button
                className="room-addbot-btn"
                onClick={() => {
                  sound.click();
                  setShowBotPicker(true);
                }}
              >
                🤖 ADD BOT OPPONENT
              </button>
            ) : (
              <>
                {/* CLUTTER PASS: no "PICK BOT DIFFICULTY" — the EASY / MEDIUM / TOUGH buttons say it. */}
                <div className="room-addbot-row">
                  {BOT_DIFFICULTIES.map((d) => (
                    <button
                      key={d.key}
                      className="room-addbot-diff"
                      disabled={botPending}
                      onClick={() => handleAddBot(d.key)}
                    >
                      <span className="room-addbot-name">{d.label}</span>
                      {/* Andy oct10: say what beating it PAYS in gems (season 2's table — v3/econ BOT_WIN_BY_DIFF) */}
                      {V3.econ && V3.econ.BOT_WIN_BY_DIFF[d.key] ? (
                        <span className="room-addbot-gems" data-gems={V3.econ.BOT_WIN_BY_DIFF[d.key]}>
                          <KitIcon name="gems" size={24} shadow={1} extras={false} />
                          <b>+{V3.econ.BOT_WIN_BY_DIFF[d.key]}</b>
                          <span className="room-addbot-gems-u">WIN</span>
                        </span>
                      ) : (
                        <span className="room-addbot-desc">{d.desc}</span>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* The game-mode picker is hidden when the player already chose a
            specific game from the homepage (preselectedGame) - it's locked in.
            It only appears when they came through generic "Create Room". */}
        {!preselectedGame && (
          <>
            <div className="room-section-label">GAME MODE</div>
            {isHost ? (
              <div className="room-gametype-row">
                {GAME_TYPES.map((gt) => (
                  <button
                    key={gt.key}
                    className={`room-gametype-btn${room.gameType === gt.key ? ' selected' : ''}`}
                    onClick={() => {
                      sound.click();
                      onSetGameType(gt.key);
                    }}
                  >
                    {gt.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="room-difficulty-readonly">{gameTypeLabel(room.gameType)}</div>
            )}
          </>
        )}

        {/* DIFFICULTY is a Word Bomb concept (the HARD/CRAZY/HELL timer tiers).
            Category Blitz has no difficulty control, so render none for it. */}
        {room.gameType === 'word-bomb' && (
          <>
            <div className="room-section-label">DIFFICULTY</div>
            {isHost ? (
              <div className="room-difficulty-row">
                {DIFFICULTIES.map((diff) => (
                  <button
                    key={diff.key}
                    className={`room-difficulty-btn${room.difficultyKey === diff.key ? ' selected' : ''}`}
                    disabled={diffPending}
                    onClick={() => {
                      sound.click();
                      onSetDifficulty(diff.key);
                    }}
                  >
                    <span className="room-difficulty-name">{diff.label}</span>
                    <span className="room-difficulty-desc">{difficultyDesc(diff.key).split(' · ').map((part) => <span key={part} className="room-difficulty-part">{part}</span>)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="room-difficulty-readonly">{difficultyReadout(room.difficultyKey)}</div>
            )}
          </>
        )}

        </div>
        </div>

        <div className="room-foot">
        {/* A bounced start (server rejection: room full, game already going, etc.)
            re-enables the button via the effect above - surface WHY right next to
            START so the host isn't left guessing. Host-only (only they see START);
            App clears serverError on the next room_update, so it never lingers. */}
        {isHost && serverError && (
          <div className="room-error" role="alert">{serverError}</div>
        )}

        {autoSec != null ? (
          <div className="room-autostart" role="status" data-testid="room-autostart">
            {autoSec > 0 ? <>STARTS IN <b>{autoSec}</b></> : 'STARTING…'}
          </div>
        ) : null}
        {isHost ? (
          <button
            className="room-start-btn"
            onClick={canPlaySolo ? handlePlaySolo : handleStartGame}
            disabled={canPlaySolo ? soloPending || !!botPending : !canStart || startPending}
            data-testid={canPlaySolo ? 'room-play-solo' : undefined}
          >
            {canPlaySolo
              ? soloPending ? 'STARTING...' : 'PLAY SOLO'
              : !canStart
              ? `NEED ${minPlayers}+ PLAYERS`
              : startPending
              ? 'STARTING...'
              : isSoloCategoryBlitz
              ? 'PLAY SOLO'
              : SEASON2
              ? 'START'
              : 'START GAME'}
            {SEASON2 && canStart && !startPending ? <span className="room-start-mode">{gameTypeLabel(room.gameType)}</span> : null}
          </button>
        ) : autoSec != null ? null : (
          <div className="room-waiting-msg">WAITING FOR HOST...</div>
        )}
        </div>

      </div>
    </div>
  );
}