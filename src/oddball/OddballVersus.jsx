// oddball/OddballVersus.jsx — ODDBALL in a room: 2-8 heroes, the same six prompts, everybody fired at once. THE SERVER
// JUDGES: this sends text and draws what comes back (versusState.js). Nobody's answer is on this screen before the launch.
//
// phase: wait (3-2-1) -> play (type; once you are in, the same box is already open for your bounce) -> fly -> reveal (my
// landing card; NEXT counts down and the next prompt starts by itself) -> over. One main button at a time, as in solo.
// A room never pauses: the X asks if you want to leave. A watcher gets the same world with no box.
import { useEffect, useMemo, useRef, useState } from 'react';
import { TIER, tierFor, rarerThan } from './engine.js';
import { bankOddballAnswer } from './payout.js';
import { displayName } from './display.js';
import { askFor } from './lists.js';
import { askSoft } from './askSoft.js';
import { ranked, ordinal, bonkedWith, nameList, versusShareText } from './versusState.js';
import { shareOut } from './share.js';
import { castFor, heroById, readMain } from '../cast/cast.js';
import { payGameResult } from '../progress/gems';
import { otherSeatIds } from '../progress/seats';
import { WatchPill, WatchersChip } from '../components/watch/WatchBits.jsx';
import { sndWordRejected, sndRunOver } from '../audio/gameSounds.js';
import { sndBoom, sndBonk, sndLand, sndLoaded, sndMaybe, sndTick, sndTada } from './sounds.js';
import { track } from '../lib/analytics.js';
import { formatNum } from '../format';
import { AnswerBar, IconButton, LandingCard, MissList, PauseCard, Pips, TopBar, fmtM, goLabel, logReject, notListed, pop, shake, useCover, useWorld, whyLine } from './stage.jsx';
import './Oddball.css';

const GUARD_MS = 500; // a late Enter from typing can't skip the card it just opened
const MEDALS = ['#ffb800', '#9db0c4', '#c4703a'];
const paid = new Set(); // `${game}:${seq}`: an answer banks once, whatever this screen does

const SAY = {
  too_short: 'Type a real answer',
  already_used: 'Somebody already used that one',
  already_locked: 'Your answer is already in',
  round_over: 'Too late for that one',
};

function Standings({ list, myId, words }) {
  return (
    <ol className="ob-vs" aria-label="Standings" data-testid="oddball-standings">
      {list.map((p, i) => (
        <li key={p.id} className={`${p.id === myId ? 'is-you' : ''}${p.left ? ' is-left' : ''}${i > 2 && p.id !== myId ? ' is-cut' : ''}`}>
          <b translate="no">{p.id === myId ? 'YOU' : p.name}</b>
          <u>{formatNum(Math.round(p.m))}</u>
          {words && words[p.id] && <em>{words[p.id]}</em>}
        </li>
      ))}
    </ol>
  );
}

/** One player on the result card. Tap: what they said, prompt by prompt. */
function PlayerRow({ p, you }) {
  const [open, setOpen] = useState(false);
  const rows = p.rows || [];
  const best = rows.reduce((a, r) => (r.answer && (!a || r.gain > a.gain) ? r : a), null);
  return (
    <li style={{ '--z': MEDALS[p.place - 1] || '#6b5a86' }} className={you ? 'is-you' : ''} data-place={p.place}>
      <button type="button" className="ob-row" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <b translate="no">{p.place}. {you ? 'YOU' : p.name}</b>
        <em>{fmtM(p.m)}</em>
        {!open && <span>{best ? `best: ${displayName(best.answer)}` : 'never left the cannon'}</span>}
        {open && (
          <span className="ob-more">
            {rows.map((r, i) => (
              <i key={i} className="ob-said">
                {askSoft(askFor(r.prompt))}: {r.answer ? displayName(r.answer) + (r.second ? ` + ${displayName(r.second)}` : '') : 'nothing'}, {fmtM(r.gain)}
              </i>
            ))}
          </span>
        )}
      </button>
    </li>
  );
}

export default function OddballVersus({ game, myId, watchOnly = false, watchers = 0, audioSlot = null, onSend, onAgain, onLeave }) {
  const s = game && game.key ? game : null;
  const status = s ? s.status : 'start';
  const mine = useMemo(() => readMain(), []);
  const heroOf = (p) => {
    if (p.id === myId && heroById(mine)) return mine;
    return heroById(p.hero) ? p.hero : castFor(p.id, false).id;
  };
  const heroName = (heroById(mine) || { name: 'RIOT' }).name;
  const nameOf = (id) => ((s && s.players.find((p) => p.id === id)) || { name: 'SOMEBODY' }).name;

  const [text, setText] = useState('');
  const [sure, setSure] = useState('');
  const [note, setNote] = useState({ msg: '', bad: false });
  const [locked, setLocked] = useState(null); // { answer: 'Kiwi' | null }: mine, this prompt
  const [spent, setSpent] = useState(false); // my bounce is in
  const [down, setDown] = useState(false); // my flight is over
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [spots, setSpots] = useState(null); // where everybody is mid-flight
  const [asking, setAsking] = useState(false); // "Leave the room?"
  const [earned, setEarned] = useState(0);
  const [gems, setGems] = useState(0);
  const [misses, setMisses] = useState([]);
  const [tiers, setTiers] = useState([]);
  const [shareNote, setShareNote] = useState('');

  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const odoRef = useRef(null);
  const inputRef = useRef(null);
  const goRef = useRef(null);
  const barRef = useRef(null);
  const bigRef = useRef(null);
  const live = useRef({});
  const air = useRef({ landed: new Set(), bounced: new Set() });
  const sentAt = useRef(0); // a word is on its way to the server
  const seen = useRef(0); // last verdict handled
  const pay = useRef({ words: 0, weight: 0 });
  const cardAt = useRef(0);

  const say = (msg, bad = false) => setNote({ msg, bad });
  const world = useWorld(rootRef, canvasRef, {
    distance: (m) => { if (odoRef.current) odoRef.current.textContent = fmtM(m); },
    land: (id, n) => onLand(id, n),
    bonk: () => sndBonk(),
  });

  const myShot = s && s.shots ? s.shots.find((x) => x.id === myId) : null;
  let phase = 'fly';
  if (status === 'over') phase = 'over';
  else if (status === 'start') phase = 'wait';
  else if (status === 'aim') phase = 'play';
  else if (status === 'landed' || (down && !watchOnly)) phase = 'reveal';
  live.current = { s, myShot };

  // ---- the world follows the game ----
  const seat = () => world.current.setActors(s.players.filter((p) => !p.left).map((p) => (
    { id: p.id, name: p.id === myId ? 'YOU' : p.name, hero: heroOf(p), you: p.id === myId, m: p.m || 0 })));
  useEffect(() => {
    if (!s) return;
    seat();
    world.current.aim();
    seen.current = 0;
    pay.current = { words: 0, weight: 0 };
    setEarned(0);
    setGems(0);
    setMisses([]);
    setTiers([]);
    setAsking(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s && s.key]);
  // FIRST-PROMPT READY (dec16): this player's screen is up for this game (key) - the server holds prompt 1 for it
  // (capped at 8 s). Once per game; a watcher never sends.
  const readyKeyRef = useRef(null);
  const amPlayer = !!(s && s.players.some((p) => p.id === myId));
  useEffect(() => {
    if (!s || watchOnly || !amPlayer || status !== 'start' || readyKeyRef.current === s.key) return;
    readyKeyRef.current = s.key;
    onSend('client_ready', {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s && s.key, status, watchOnly, amPlayer]);

  useEffect(() => {
    if (!s || !s.round) return;
    air.current = { landed: new Set(), bounced: new Set() };
    seat();
    world.current.aim();
    setText('');
    setSure('');
    setLocked(null);
    setSpent(false);
    setDown(false);
    setReady(false);
    setSpots(null);
    sentAt.current = 0;
    say(s.round === 1 && !watchOnly ? 'Same answer as somebody else? BONK!' : '');
    pop(bigRef.current);
    if (inputRef.current) inputRef.current.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s && s.key, s && s.round]);

  const lockedKey = s ? s.lockedIds.join() : '';
  useEffect(() => {
    if (status !== 'aim') return;
    for (const id of s.lockedIds) if (id !== myId) world.current.arm(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedKey, status]);

  useEffect(() => {
    if (!s || !s.shots) return;
    for (const x of s.shots) world.current.shoot(x.id, { points: x.points, bonk: x.bonk, gain: x.gain, ms: x.ms });
    sndBoom();
    if (watchOnly || !myShot) return;
    setTiers((t) => [...t, tierFor(myShot.points)]);
    const who = bonkedWith(s.shots, myId).map(nameOf);
    if (!myShot.points) say('');
    else say(who.length ? `BONK! ${nameList(who)} said it too` : `Type one more and ${heroName} bounces`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s && s.shots]);

  function bounceNow(id, b) {
    if (air.current.bounced.has(id)) return;
    air.current.bounced.add(id);
    world.current.shoot(id, { points: b.points, n: 1, gain: b.gain, ms: b.ms });
    if (id !== myId) return;
    setDown(false);
    say('Bounce!');
    sndTada(2);
    pop(bigRef.current);
  }
  // a bounce is announced before that flight ends (it waits for the landing) or in the last moment after it
  useEffect(() => {
    if (status !== 'flight') return;
    for (const id of Object.keys(s.bounces)) if (air.current.landed.has(id)) bounceNow(id, s.bounces[id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s && s.bounces, status]);
  function onLand(id, n) {
    const g = live.current.s;
    if (!g) return;
    const you = id === myId;
    if (you) sndLand();
    if (n === 0) {
      air.current.landed.add(id);
      if (g.bounces[id] && g.status === 'flight') { bounceNow(id, g.bounces[id]); return; }
    }
    if (you && g.status === 'flight') showCard();
  }
  function showCard() {
    cardAt.current = Date.now();
    setDown(true);
    setText('');
    setSure('');
    say('');
    if (live.current.myShot) sndTada(Math.ceil(live.current.myShot.points / 17));
  }

  useEffect(() => {
    if (status !== 'landed') return;
    seat(); // the server's distances are the truth (a hidden tab never flew)
    setSpots(null);
    if (!down) showCard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, s && s.round]);

  // ---- the clock: one interval while something counts ----
  useEffect(() => {
    if (status === 'over') return undefined;
    const tick = () => {
      setNow(Date.now());
      if (live.current.s && live.current.s.status === 'flight' && world.current) setSpots(world.current.places());
    };
    tick();
    const id = setInterval(tick, 150);
    return () => clearInterval(id);
  }, [status, world]);
  const secs = s && status === 'aim' ? Math.max(0, Math.ceil((s.endsAt - Math.max(now, s.startsAt)) / 1000)) : 0;
  const nextIn = s && status === 'landed' ? Math.max(1, Math.ceil((s.nextAt - now) / 1000)) : 0;
  useEffect(() => {
    if (status === 'aim' && secs <= 5 && secs > 0 && !locked) sndTick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secs]);

  // ---- the server's word on what I typed (each verdict once, in order) ----
  useEffect(() => {
    if (!s) return;
    for (const r of s.results) {
      if (r.seq <= seen.current) continue;
      seen.current = r.seq;
      sentAt.current = 0;
      verdict(r);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s && s.seq]);
  function verdict(r) {
    const word = displayName(r.answer);
    if (r.accepted) {
      const slip = `${s.key}:${r.seq}`;
      if (r.answer && r.points > 0 && !paid.has(slip)) {
        paid.add(slip);
        const got = bankOddballAnswer({ answer: word, tier: r.kind === 'bounce' ? TIER.common : tierFor(r.points), prevWords: pay.current.words, prevWeight: pay.current.weight });
        pay.current = { words: pay.current.words + 1, weight: got.nowWeight };
        if (got.wins > 0) setEarned((e) => e + got.wins);
      }
      if (r.round !== s.round) return;
      setText('');
      setSure('');
      if (r.kind === 'bounce') {
        setSpent(true);
        say(`${word}! ${heroName} bounces on landing`);
      } else setLocked({ answer: r.answer ? word : null });
      sndLoaded();
      return;
    }
    if (r.round !== s.round) return;
    if (r.reason === 'near' && r.maybe) { // one letter off: offered, never silently taken or thrown away
      const near = displayName(r.maybe);
      setText(near);
      setSure(near);
      say(`Did you mean ${near}?`, true);
      sndMaybe();
      return;
    }
    if (r.reason === 'not_on_list') {
      say(notListed(String(r.answer)), true);
      logReject(r.answer, r.prompt);
      const miss = { word: r.answer, list: r.prompt };
      setMisses((m) => (m.some((x) => x.word === miss.word) ? m : [...m, miss]));
    } else say(SAY[r.reason] || SAY.round_over, true);
    sndWordRejected();
    shake(barRef.current);
    if (inputRef.current) inputRef.current.select();
  }

  // ---- the one button ----
  const dud = !!(myShot && !myShot.points);
  function submit(byKey) {
    if (!s || watchOnly) return;
    if (phase === 'reveal') {
      if (status !== 'landed' || ready || Date.now() - cardAt.current < GUARD_MS) return;
      setReady(true);
      onSend('odd_ready', {});
      return;
    }
    if (phase === 'play' && locked) return; // in already: what is typed now is kept for the bounce
    const typed = text.trim();
    if (!typed || (phase === 'fly' && (spent || dud))) {
      if (byKey) {
        if (phase === 'play') say('Type an answer, or press SKIP', true);
      } else if (phase === 'play') onSend('odd_skip', {});
      else if (phase === 'fly') world.current.skip(myId); // only my own view: the others keep flying
      return;
    }
    if (Date.now() - sentAt.current < 1500) return;
    sentAt.current = Date.now();
    onSend('submit_word', { word: typed });
  }
  useEffect(() => {
    if (phase !== 'reveal' || watchOnly) return undefined;
    const onKey = (e) => { // Enter anywhere is NEXT (the field and the buttons keep their own Enter)
      if (e.key !== 'Enter' || (e.target && e.target.closest && e.target.closest('button, input'))) return;
      e.preventDefault();
      submit(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    const onEsc = (e) => { if (e.key === 'Escape') setAsking((a) => !a); };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  // ---- the end ----
  const standings = s && s.over ? ranked(s.over.standings) : [];
  const me = standings.find((p) => p.id === myId);
  useEffect(() => {
    if (!s || !s.over) return;
    sndRunOver();
    if (watchOnly || !me) return;
    const rivals = standings.filter((p) => p.id !== myId).map((p) => ({ id: p.id, isBot: !!p.isBot, beaten: p.place > me.place }));
    // Blitz's rails, as MINER had: no payout of its own
    const got = payGameResult({ key: `odd-${s.key}`, iWon: s.over.winnerIds.includes(myId), rivals, selfIds: otherSeatIds(), mode: 'category-blitz' });
    setGems((g) => Math.max(g, got.total || 0));
    track('oddball_room_done', { place: me.place, players: standings.length, m: Math.round(me.m) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s && s.over]);

  async function share() {
    track('oddball_share', { kind: 'room' });
    setShareNote(await shareOut({ text: versusShareText({ m: me.m, place: me.place, count: standings.length, origin: window.location.origin }) }));
    setTimeout(() => setShareNote(''), 1600);
  }
  function endTitle() {
    if (!me) return `${standings[0] ? standings[0].name : 'Nobody'} wins`;
    if (s.over.reason === 'forfeit') return 'Everybody else left';
    if (me.place > 1) return `You came ${ordinal(me.place)}`;
    return s.over.winnerIds.length > 1 ? 'A tie for 1st!' : 'You win!';
  }

  // ================================== RENDER ==================================
  const board = useMemo(() => {
    if (!s) return [];
    const at = new Map((spots || []).map((x) => [x.id, x.m]));
    return ranked(s.players.map((p) => ({ ...p, m: at.has(p.id) ? at.get(p.id) : p.m || 0 })));
  }, [s, spots]);
  const words = s && s.shots ? Object.fromEntries(s.shots.map((x) => [x.id, x.answer ? displayName(x.answer) : 'nothing'])) : null;

  // whose landing the card shows: mine, or (a watcher) the furthest this prompt
  const shot = myShot || (s && s.shots ? s.shots.reduce((a, x) => (!a || x.gain > a.gain ? x : a), null) : null);
  function card() {
    if (!shot) return null;
    const b = s.bounces[shot.id];
    const who = bonkedWith(s.shots, shot.id).map(nameOf);
    const deep = status === 'landed' && s.deep && shot.points < 70 ? displayName(s.deep) : '';
    const said = shot.answer ? displayName(shot.answer) : locked ? 'Skipped' : 'Out of time';
    let extra = '';
    if (b) extra = `${displayName(b.answer)} bounced it further`;
    else if (deep) extra = `${shot.points ? 'Would go further' : 'Could have said'}: ${deep}`;
    return {
      tier: tierFor(shot.points),
      bonk: !!shot.bonk,
      got: shot.gain + (b ? b.gain : 0),
      word: shot.id === myId ? said : `${nameOf(shot.id)}: ${displayName(shot.answer) || 'nothing'}`,
      why: shot.bonk ? `${nameList(who)} said it too. Half distance!` : whyLine({ points: shot.points, rarer: rarerThan(shot.pct) }),
      extra,
    };
  }
  function flying() {
    if (!shot) return '';
    const b = air.current.bounced.has(shot.id) ? s.bounces[shot.id] : null;
    const word = displayName(b ? b.answer : shot.answer);
    return shot.id === myId ? word || 'Dud!' : `${nameOf(shot.id)}: ${word || 'nothing'}`;
  }

  const here = s ? s.players.filter((p) => !p.left && p.id !== myId) : [];
  const waiting = here.filter((p) => !s.lockedIds.includes(p.id)).map((p) => p.name);
  const unready = here.filter((p) => !p.isBot && !s.readyIds.includes(p.id)).map((p) => p.name);
  let msg = note.msg;
  let bad = note.bad;
  let go = goLabel({ phase, text, sure, spent: spent || dud });
  if (phase === 'reveal') {
    bad = false;
    go = status === 'landed' && !ready ? `${s.last ? 'RESULT' : 'NEXT'} ${nextIn}` : null;
    msg = status === 'flight' ? 'The others are still in the air' : ready && unready.length ? `Waiting for ${nameList(unready)}` : '';
  } else if (phase === 'play' && locked) {
    bad = false;
    go = null;
    msg = `${locked.answer ? `${locked.answer} is in.` : 'Skipped.'}${waiting.length ? ` Waiting for ${nameList(waiting)}` : ''}`;
  }
  const landing = phase === 'reveal' ? card() : null;
  const count = s ? Math.min(3, Math.max(1, Math.ceil((s.goAt - now) / 1000))) : 3;
  useCover(rootRef, world, [phase, s && s.round, phase === 'fly' ? flying() : '', landing && landing.extra, board.length]);

  return (
    <div className="ob-root is-room" ref={rootRef} data-testid="oddball-room" data-phase={phase} data-round={s ? s.round : 0} data-count={board.length}>
      <canvas className="ob-world" ref={canvasRef} aria-hidden="true" />
      <TopBar
        left={<IconButton icon="leave" label="Leave the room" onClick={() => (phase === 'over' || watchOnly ? onLeave() : setAsking(true))} />}
        odoRef={phase === 'over' || watchOnly ? null : odoRef}
        audio={<>{phase !== 'over' && !watchOnly && <WatchersChip n={watchers} />}{audioSlot}</>}
      >
        {phase !== 'over' && !watchOnly && s && <Pips tiers={tiers} at={phase === 'play' ? s.round - 1 : -1} count={s.of} />}
        {phase !== 'over' && watchOnly && <WatchPill />}
      </TopBar>
      {phase !== 'over' && s && <Standings list={board} myId={myId} words={phase === 'reveal' ? words : null} />}

      {phase === 'wait' && (
        <div className="ob-prompt">
          {/* prompt 1 is held until everybody's screen is up (capped): past the count, say so instead of a frozen 1 */}
          {s && now > s.goAt + 400
            ? <span className="ob-name-k" data-testid="oddball-waiting">Waiting for players…</span>
            : <span className="ob-name-k">Say what nobody else in here will</span>}
          <h1 className="ob-ask">{count}</h1>
        </div>
      )}
      {phase === 'play' && (
        <div className="ob-prompt" ref={bigRef}>
          <span className="ob-name-k">Name one</span>
          <h1 className="ob-ask" data-testid="oddball-ask" data-prompt={s.prompt}>{askFor(s.prompt) || s.ask}</h1>
        </div>
      )}
      {phase === 'fly' && <div className="ob-live" ref={bigRef}>{flying()}</div>}
      {landing && <LandingCard key={s.round} {...landing} />}

      {(phase === 'play' || phase === 'fly' || phase === 'reveal') && !watchOnly && (
        <AnswerBar
          barRef={barRef}
          inputRef={inputRef}
          goRef={goRef}
          phase={phase}
          text={text}
          onText={(v) => {
            setText(v);
            if (sure && v !== sure) setSure('');
            if (note.bad) say('');
          }}
          clock={phase === 'play' ? secs : null}
          spent={(phase === 'play' && !!locked && !locked.answer) || (phase === 'fly' && (spent || dud))}
          keepOpen
          onSubmit={submit}
          msg={msg}
          bad={bad}
          placeholder={phase === 'fly' ? 'One more' : locked ? 'One more for the bounce' : 'Your answer'}
          go={go}
        />
      )}
      {phase !== 'over' && watchOnly && s && (
        <p className="ob-foot ob-watch" data-testid="watch-bar">
          {phase === 'play' && `${secs}: they are typing. Answers show at the launch`}
          {phase === 'reveal' && `Next up in ${nextIn}`}
          {(phase === 'fly' || phase === 'wait') && `Prompt ${Math.max(1, s.round)} of ${s.of}`}
        </p>
      )}

      {phase === 'over' && (
        <div className="ob-end" data-testid="oddball-room-over">
          <span className="ob-end-k">{endTitle()}</span>
          <span className="ob-end-total" data-testid="oddball-total">{fmtM(me ? me.m : standings[0] ? standings[0].m : 0)}</span>
          <div className="ob-scroll">
            <ol className="ob-rows" aria-label="Final standings">
              {standings.map((p) => <PlayerRow key={p.id} p={p} you={p.id === myId} />)}
            </ol>
            {(earned > 0 || gems > 0) && (
              <p className="ob-end-note">{[earned > 0 && `+${formatNum(earned)} WINS`, gems > 0 && `+${formatNum(gems)} GEMS`].filter(Boolean).join(' · ')}</p>
            )}
            <MissList misses={misses} />
          </div>
          <div className="ob-btns">
            {!watchOnly && <button type="button" className="ob-btn" onClick={onAgain} autoFocus>REMATCH</button>}
            {me && <button type="button" className="ob-btn is-cyan" onClick={share}>{shareNote || 'SHARE'}</button>}
            <button type="button" className="ob-btn is-pale" onClick={onLeave}>LEAVE</button>
          </div>
        </div>
      )}
      {asking && phase !== 'over' && !watchOnly && (
        <PauseCard title="Leave the room?" text="The others keep playing." onResume={() => setAsking(false)} onLeave={onLeave} />
      )}
    </div>
  );
}
