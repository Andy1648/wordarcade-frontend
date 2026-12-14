// oddball/OddballLobby.jsx — an ODDBALL room before the launch: everybody stands by the cannon as the hero they wear.
// One yellow button at a time: INVITE while you are alone, START once somebody is in. Alone is fine too: the server tops
// a game with fewer than two people up to four with bots. The room itself (code, seats, auto-start) is the existing one.
import { useEffect, useRef, useState } from 'react';
import { MAX_PLAYERS, CHAT } from './versusState.js';
import { shareOut } from './share.js';
import { MODE_NAME } from './name.js';
import { castFor, heroById, readMain } from '../cast/cast.js';
import useAnnounceHero from '../cast/useAnnounceHero.js';
import useAutoStartSec from '../hooks/useAutoStartSec.js';
import { sndTick } from './sounds.js';
import { IconButton, TopBar, useWorld } from './stage.jsx';
import './Oddball.css';

export default function OddballLobby({ room, myId, chat, audioSlot = null, serverError, startPending, botPending, onSetHero, onSend, onAddBot, onStart, onLeave }) {
  useAnnounceHero(room, myId, onSetHero);
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const world = useWorld(rootRef, canvasRef, {});
  const [copied, setCopied] = useState('');
  const isHost = room.hostId === myId;
  const players = room.players || [];
  const autoSec = useAutoStartSec(room); // a public room starts by itself (the server's clock)
  const alone = players.length < 2;
  const host = players.find((p) => p.id === room.hostId);

  const mine = readMain();
  const heroOf = (p) => {
    if (p.id === myId && heroById(mine)) return mine;
    return heroById(p.hero) ? p.hero : castFor(p.id, false).id;
  };
  const seats = players.map((p) => `${p.id}~${heroOf(p)}`).join('|');
  useEffect(() => {
    world.current.setActors(seats.split('|').map((x) => {
      const [id, hero] = x.split('~');
      return { id, name: '', hero, you: id === myId, m: 0 };
    }));
    world.current.lobby();
  }, [seats, myId, world]);
  const chatSeq = chat ? chat.seq : 0;
  useEffect(() => { if (chatSeq) sndTick(); }, [chatSeq]);

  async function invite() {
    const url = `${window.location.origin}/?join=${room.code}`;
    setCopied(await shareOut({ text: `Play ${MODE_NAME} with me`, url }));
    setTimeout(() => setCopied(''), 2000);
  }
  const speaker = chat ? players.find((p) => p.id === chat.id) : null;
  const heard = speaker ? `${speaker.id === myId ? 'YOU' : speaker.name}: ${CHAT[chat.line] || ''}` : '';
  const fill = Math.max(0, 4 - players.length); // oddballMode.js BOT_FILL_TO

  return (
    <div className="ob-root is-lobby" ref={rootRef} data-testid="oddball-lobby">
      <canvas className="ob-world" ref={canvasRef} aria-hidden="true" />
      <TopBar left={<IconButton icon="leave" label="Leave the room" onClick={onLeave} />} audio={audioSlot}>
        <span className="ob-code-k">Room code</span>
        <b className="ob-odo ob-code" data-testid="oddball-code" translate="no">{room.code}</b>
      </TopBar>

      <div className="ob-lobby">
        <div className="ob-btns">
          <button type="button" className={`ob-btn is-big${alone ? '' : ' is-cyan'}`} onClick={invite}>
            {copied || 'INVITE'}
            <small>{copied === 'COPIED' ? 'send it to a friend' : 'copy the link'}</small>
          </button>
          {isHost && !room.isPublic && (
            <button type="button" className="ob-btn is-big is-pale" onClick={() => onSend('odd_go_public', {})}>
              GO PUBLIC
              <small>nobody here?</small>
            </button>
          )}
        </div>
        <ol className="ob-seats" aria-label="Players">
          {players.map((p) => (
            <li key={p.id} className={p.id === myId ? 'is-you' : ''} translate="no">
              {p.id === myId ? 'YOU' : p.name}{p.isBot && !p.lobbyBot ? <i> bot</i> : null}
            </li>
          ))}
          {isHost && players.length < MAX_PLAYERS && (
            <li className="is-add"><button type="button" className="ob-mini" onClick={onAddBot} disabled={botPending}>+ BOT</button></li>
          )}
        </ol>
        {!alone && (
          <div className="ob-chat" role="group" aria-label="Quick chat">
            {CHAT.map((c, i) => <button type="button" key={c} className="ob-mini" onClick={() => onSend('odd_chat', { line: i })}>{c}</button>)}
          </div>
        )}
        <p className="ob-msg ob-heard" role="status">{serverError || heard || (room.isPublic ? 'Anybody can join this room' : '')}</p>
      </div>

      <div className="ob-foot">
        {isHost ? (
          <button type="button" className={`ob-btn is-main${alone ? ' is-pale' : ''}`} onClick={onStart} disabled={startPending}>
            START
            <small>{autoSec != null ? `by itself in ${autoSec}` : alone ? `with ${fill} bots` : `${players.length} players`}</small>
          </button>
        ) : (
          <p className="ob-msg ob-waits" data-testid="oddball-wait">{autoSec != null ? `Starts in ${autoSec}` : `Waiting for ${host ? host.name : 'the host'} to start`}</p>
        )}
      </div>
    </div>
  );
}
