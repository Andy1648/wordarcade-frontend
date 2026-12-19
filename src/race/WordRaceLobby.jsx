// WordRaceLobby.jsx — the waiting room for a WORD RACE room. Two shapes of the same screen:
//   QUICK MATCH  the server launches it (full, or 10s after it opened). Shows who's in and the
//                bot-fill countdown; nobody has to press START.
//   ROOM         share the code (PUBLIC: listed, and the server's auto-start clock runs; PRIVATE: code only); the host adds bots (up to 5 racers) and starts. Under 2 humans at
//                the start, the server tops the grid up to 3 with bots.
import { useEffect, useState } from 'react';
import LayeredWord from '../components/LayeredWord';
import Mascot from '../components/Mascot';
import { RACE_WORDS } from './config';
import './WordRace.css';
import FitText from '../components/kit/FitText.jsx';
import useAutoStartSec from '../hooks/useAutoStartSec.js';
import useAnnounceHero from '../cast/useAnnounceHero.js';

const MAX_RACERS = 5;
const MIN_GRID = 3; // the server tops a lone human's grid up to this many racers at the start

export default function WordRaceLobby({
  room,
  myId,
  race,
  audioSlot,
  serverError,
  startPending,
  botPending,
  onStart,
  onAddBot,
  onLeave,
  onSetHero,
}) {
  useAnnounceHero(room, myId, onSetHero); // the other racers draw ME as my hero (nov12)
  const isHost = room.hostId === myId;
  const autoSec = useAutoStartSec(room); // a public lobby starts on its own (server clock)
  // Only THIS room's queue state counts — never a leftover from a quick match the player left.
  const queue = race && race.status === 'queue' && race.code === room.code ? race : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!queue) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [queue]);
  const fillIn = queue ? Math.max(0, Math.ceil((queue.fillAt - now) / 1000)) : null;
  const players = room.players || [];
  const humans = players.filter((p) => !p.isBot).length;
  const full = players.length >= MAX_RACERS;

  return (
    <div className="wr-root wr-lobby wall-surface">
      <header className="wr-head">
        <span className="wr-chip">WORD RACE</span>
        {/* dec14: a PUBLIC room (listed, the server's STARTS IN clock) printed PRIVATE ROOM: room_update carries isPublic */}
        <span className="wr-clock" data-testid="race-lobby-kind">{queue ? 'QUICK MATCH' : room.isPublic ? 'PUBLIC ROOM' : 'PRIVATE ROOM'}</span>
        <div className="wr-head-actions">
          {audioSlot}
          <button type="button" className="wr-btn wr-btn-ghost" onClick={onLeave}>
            LEAVE
          </button>
        </div>
      </header>

      {!queue && (
        <div className="wr-code" aria-label={`Room code ${room.code}`}>
          <span className="wr-code-label">ROOM CODE</span>
          <LayeredWord className="wr-code-face" text={room.code} accent="#FFE94A" />
        </div>
      )}

      <p className="wr-rules">
        SAME WORDS FOR EVERYONE. FIRST TO {RACE_WORDS} — OR MOST WORDS AT 1:00 — WINS.
      </p>

      <ol className="wr-roster" aria-label="Racers">
        {players.map((p) => (
          <li key={p.id} className={p.id === myId ? 'is-me' : ''}>
            <Mascot pose="idle" size={32} className="wr-roster-mascot" />
            <FitText className="wr-roster-name fit-center" translate="no">{p.name}</FitText>
            {p.id === myId && <span className="wr-tag wr-tag-me">YOU</span>}
            {p.isBot && <span className="wr-tag">BOT</span>}
            {p.id === room.hostId && !queue && <span className="wr-tag">HOST</span>}
          </li>
        ))}
        {Array.from({ length: Math.max(0, MAX_RACERS - players.length) }, (_, i) => (
          <li key={`open-${i}`} className="is-open">
            <span className="wr-roster-name">OPEN SEAT</span>
          </li>
        ))}
      </ol>

      {!queue && autoSec != null ? (
        <p className="wr-status" role="status" data-testid="room-autostart">{autoSec > 0 ? `STARTS IN ${autoSec}s` : 'STARTING…'}</p>
      ) : null}
      {queue ? (
        <p className="wr-status" role="status">
          {fillIn > 0
            ? humans < 2
              ? `FINDING RACERS… BOTS FILL IN ${fillIn}s`
              : `STARTING IN ${fillIn}s`
            : 'STARTING…'}
        </p>
      ) : isHost ? (
        <div className="wr-lobby-actions">
          <button type="button" className="wr-btn wr-btn-ghost" onClick={onAddBot} disabled={full || botPending}>
            ADD BOT
          </button>
          <button type="button" className="wr-btn wr-btn-go" onClick={onStart} disabled={startPending}>
            START RACE
          </button>
          {/* dec19: only while it is true — a lobby with three or more racers gets no more bots */}
          {humans < 2 && players.length < MIN_GRID && <p className="wr-status">BOTS FILL THE GRID TO {MIN_GRID}.</p>}
        </div>
      ) : autoSec != null ? null : (
        <p className="wr-status" role="status">WAITING FOR HOST…</p>
      )}
      {serverError && <p className="wr-toast is-reject">{serverError}</p>}
    </div>
  );
}
