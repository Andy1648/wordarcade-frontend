// oddball/OddballGame.jsx — ODDBALL v2 (dec9, Andy on the prototype: "love it"): NAME WHAT NOBODY ELSE WOULD, AND YOUR
// HERO IS FIRED OUT OF A CANNON. The rarer the answer, the further you fly, through a pixel world with no end. A second
// answer typed in the air bounces you. TODAY'S 6 (+ share) and ENDLESS; both play alone, on the client, with no account.
//
// A lazy chunk (App.jsx). Each prompt loads ONE list file (lists.js), answers are judged here (judge.js), and the only
// network call is the one daily tally submit at the end (dailyBlitz/client.js, it never blocks).
//
// phase: title -> play (type) -> fly (in the air: bounce) -> reveal (the landing card, NEXT) -> results | over.
// world.js draws; this file owns the rules. Distance is saved the moment a shot is fired, so a reload can't replay it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { localDateKey } from '../daily/dailySeed.js';
import {
  DAILY_COUNT, DAILY_MS, ENDLESS_MS, ENDLESS_LIVES, TIER, dayNumberFor, dailyLists, nextEndless,
  priorPoints, tierFor, rarerThan, scoreDaily, formatPct, dailyShareText, endlessShareText, CROWD_MIN,
} from './engine.js';
import { METRES, gainFor } from './flight.js';
import { judge, deepCut, nearMiss } from './judge.js';
import { loadList, askFor, ENDLESS_DECK } from './lists.js';
import { loadRun, saveRun, resumeAt, finishDay, currentStreak, loadBest, recordEndless, loadDayBest, recordDayBest } from './store.js';
import { bankOddballAnswer } from './payout.js';
import { answerKey } from '../dailyBlitz/answerKey.js';
import { submitDay, fetchTallies } from '../dailyBlitz/client.js';
import { sndWordRejected, sndRunOver, sndStreakExtended } from '../audio/gameSounds.js';
import { sndBoom, sndLand, sndLoaded, sndMaybe, sndTick, sndTada } from './sounds.js';
import { track } from '../lib/analytics.js';
import { formatNum } from '../format';
import { heroById, readMain } from '../cast/cast.js';
import { SHARE_ARRIVAL } from './launch.js';
import { AnswerBar, LandingCard, bouncesText, fmtM, pop, shake, useWorld, whyLine } from './stage.jsx';
import './Oddball.css';

const REVEAL_GUARD_MS = 350; // an Enter meant for a bounce can't skip the card it just opened
const ME = 'me';

function msToMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next - now;
}
function formatLeft(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
}
const logRejected = (word, ctx) => {
  import('../telemetry/rejectLog.js').then((m) => m.noteReject(word, 'blitz', ctx)).catch(() => {});
};
/** Metres a saved daily row flew (a row from before v2 has only its points). */
const rowMetres = (r) => (r && r.key ? (Number.isFinite(r.got) ? r.got : priorPoints(r.pct) * METRES) : 0);
const flown = (rows) => rows.reduce((s, r) => s + rowMetres(r), 0);

export default function OddballGame({ onExit, audioSlot = null }) {
  const today = useMemo(() => {
    const dateKey = localDateKey();
    const day = dayNumberFor(dateKey);
    return { dateKey, day, lists: dailyLists(day) };
  }, []);
  const hero = useMemo(() => heroById(readMain()) || heroById('riot'), []);
  const heroName = hero.name || 'RIOT';
  const [run, setRunState] = useState(() => resumeAt(loadRun(today.day)).run);
  const [mode, setMode] = useState('daily'); // daily | endless
  const [phase, setPhaseState] = useState('title');
  const [listName, setListName] = useState(null);
  const [loadErr, setLoadErr] = useState(false);
  const [list, setListState] = useState(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState({ msg: '', bad: false });
  const [live, setLive] = useState(''); // the word in the air
  const [landing, setLanding] = useState(null);
  const [secs, setSecs] = useState(DAILY_MS / 1000);
  const [streak, setStreak] = useState(() => currentStreak(today.day));
  const [shareNote, setShareNote] = useState('');
  const [earned, setEarned] = useState(0); // WINS banked this visit
  const [endless, setEndlessState] = useState(null); // { lives, total (m), answers, best, rows }
  const [best, setBest] = useState(() => loadBest());
  const [newBest, setNewBest] = useState(false);

  // live mirrors: the world and the timers call back outside React's render
  const runRef = useRef(run);
  const endlessRef = useRef(null);
  const modeRef = useRef('daily');
  const phaseRef = useRef('title');
  const listRef = useRef(null);
  const nameRef = useRef(null);
  const setRun = (r) => { runRef.current = r; setRunState(r); };
  const setEndless = (s) => { endlessRef.current = s; setEndlessState(s); };
  const setPhase = (p) => { phaseRef.current = p; setPhaseState(p); };
  const setList = (l) => { listRef.current = l; setListState(l); };

  const turn = useRef(null); // { used, got, word, points, pct, idx, bounces, queued }
  const usedLists = useRef(new Set());
  const nextName = useRef(null);
  const pay = useRef({ words: 0, weight: 0 }); // the Blitz-rails payout gate (per run)
  const dbData = useRef(null); // DAILY BLITZ data.json (its keys = the 062 tally keys the answers pages read)
  const timers = useRef({ tick: 0, end: 0 });
  const deadline = useRef(0);
  const revealedAt = useRef(0);
  const finishedHere = useRef(false);
  const loadToken = useRef(0);

  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const odoRef = useRef(null);
  const inputRef = useRef(null);
  const goRef = useRef(null);
  const barRef = useRef(null);
  const askRef = useRef(null);
  const liveRef = useRef(null);

  const world = useWorld(rootRef, canvasRef, {
    land: () => onLand(),
    distance: (m) => { if (odoRef.current) odoRef.current.textContent = fmtM(m); },
  });

  const clearTimers = () => {
    clearInterval(timers.current.tick);
    clearTimeout(timers.current.end);
  };
  const stand = (m) => world.current.setActors([{ id: ME, name: heroName, hero: hero.id, you: true, m }]);
  useEffect(() => {
    stand(0);
    world.current.title();
    track('oddball_open', { day: today.day, share: SHARE_ARRIVAL ? 1 : 0, done: run.done ? 1 : 0, v: 2 });
    // the 062 tally keys come from DAILY BLITZ's data.json (so /daily/answers names them)
    import('../dailyBlitz/data.json').then((m) => { dbData.current = m.default || m; }).catch(() => {});
    loadList(today.lists[Math.min(run.rows.length, DAILY_COUNT - 1)]).catch(() => {});
    return () => clearTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- a prompt ----
  function startClock(ms) {
    clearTimers();
    deadline.current = Date.now() + ms;
    let shown = Math.ceil(ms / 1000);
    setSecs(shown);
    timers.current.tick = setInterval(() => {
      const n = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      if (n === shown) return;
      shown = n;
      setSecs(n);
      if (n <= 5 && n > 0) sndTick();
    }, 100);
    timers.current.end = setTimeout(() => { if (phaseRef.current === 'play') fire(null); }, ms);
  }

  const openPrompt = useCallback((name) => {
    const token = ++loadToken.current;
    turn.current = { used: new Set(), got: 0, word: '', points: 0, pct: null, idx: -1, bounces: 0, queued: null };
    nameRef.current = name;
    setListName(name);
    setList(null);
    setLoadErr(false);
    setText('');
    setLanding(null);
    setLive('');
    setNote({ msg: 'Rarer answers fly further', bad: false });
    setPhase('play');
    world.current.aim();
    loadList(name)
      .then((l) => { if (token === loadToken.current) setList(l); }) // a stale load (the player moved on) is dropped
      .catch(() => { if (token === loadToken.current) setLoadErr(true); });
  }, [world]);

  // the clock starts once the list is in (a slow chunk never eats the player's seconds)
  useEffect(() => {
    if (phaseRef.current !== 'play' || !list) return;
    if (mode === 'daily') {
      const r = { ...runRef.current, started: Math.max(runRef.current.started || 0, runRef.current.rows.length + 1) };
      setRun(r);
      saveRun(r);
    }
    startClock(mode === 'endless' ? ENDLESS_MS : DAILY_MS);
    pop(askRef.current);
    if (inputRef.current && document.activeElement !== inputRef.current) inputRef.current.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);

  // ---- answering ----
  function bank(display, tier) {
    const paid = bankOddballAnswer({ answer: display, tier, prevWords: pay.current.words, prevWeight: pay.current.weight });
    pay.current.words += 1;
    pay.current.weight = paid.nowWeight;
    if (paid.wins > 0) setEarned((e) => e + paid.wins);
  }

  function tallyKey(name, typed, display) {
    const data = dbData.current;
    const cat = data && data.cats ? data.cats[name] : null;
    if (cat && Array.isArray(cat.a)) {
      const raw = answerKey(typed);
      const k = (cat.alias && cat.alias[raw]) || raw;
      if (cat.a.some((row) => row[0] === k)) return k;
      const kd = answerKey(display);
      if (cat.a.some((row) => row[0] === kd)) return kd;
    }
    return answerKey(display).slice(0, 48) || null;
  }

  const say = (msg, bad = false) => setNote({ msg, bad });

  function submit(e) {
    if (e) e.preventDefault();
    if (phaseRef.current === 'reveal') { advance(); return; }
    const t = turn.current;
    const typed = text.trim();
    if (!typed || !listRef.current || !t) return;
    const air = phaseRef.current === 'fly';
    if (phaseRef.current !== 'play' && !(air && t.points)) return;
    if (air && t.queued) { say('One bounce at a time. It goes when you land'); return; } // the text stays for the next one
    const r = judge(listRef.current, typed);
    if (!r.ok || t.used.has(r.idx)) {
      const near = !r.ok && r.reason !== 'too_short' ? nearMiss(listRef.current, typed) : null;
      if (near) { // one letter off: offered, never silently taken or thrown away
        setText(near);
        say(`Did you mean ${near}? Press Enter`, true);
        sndMaybe();
        return;
      }
      if (r.ok) say('You already used that one', true);
      else if (r.reason === 'too_short') say('Type a real answer', true);
      else {
        say(`"${typed.slice(0, 22)}" isn't on the list. Try another`, true);
        logRejected(typed, nameRef.current);
      }
      sndWordRejected();
      shake(barRef.current);
      if (inputRef.current) inputRef.current.select();
      return;
    }
    t.used.add(r.idx);
    const a = { word: r.display, typed, points: priorPoints(r.pct), pct: r.pct, idx: r.idx };
    setText('');
    if (air) {
      t.queued = a;
      say(`${a.word}! Bounce ready`);
      sndLoaded();
    } else fire(a);
  }

  /** The shot (a = null: the clock ran out, a dud). */
  function fire(a) {
    clearTimers();
    const t = turn.current;
    const pts = a ? a.points : 0;
    const tier = tierFor(pts);
    t.got = gainFor(pts);
    if (a) Object.assign(t, { word: a.word, points: pts, pct: a.pct, idx: a.idx });
    setPhase('fly');
    setLive(a ? a.word : 'Dud!');
    say(a ? `Keep ${heroName} in the air!` : '');
    sndBoom();
    world.current.shoot(ME, { points: pts });
    if (a) bank(a.word, tier);
    const name = nameRef.current;
    if (modeRef.current === 'daily') {
      const row = a
        ? { key: tallyKey(name, a.typed, a.word), pct: a.pct, display: a.word, typed: a.typed, idx: a.idx, got: t.got, b: 0 }
        : { key: null, pct: null, display: null, typed: '', got: 0, b: 0 };
      const next = { ...runRef.current, rows: [...runRef.current.rows, row] };
      setRun(next);
      saveRun(next);
    } else {
      const s = endlessRef.current;
      setEndless({
        ...s,
        lives: a ? s.lives : s.lives - 1,
        total: s.total + t.got,
        answers: s.answers + (a ? 1 : 0),
        best: a && (!s.best || pts > s.best.points) ? { tier, points: pts } : s.best,
        rows: [...s.rows, { ask: askFor(name), display: a ? a.word : null, tier, got: t.got, b: 0 }],
      });
    }
  }

  /** A queued answer goes on landing: 40% of its distance, and it banks like a plain COMMON answer, never more. */
  function bounce(a) {
    const t = turn.current;
    t.queued = null;
    t.bounces += 1;
    const gain = gainFor(a.points, t.bounces);
    t.got += gain;
    world.current.shoot(ME, { points: a.points, n: t.bounces });
    setLive(a.word);
    pop(liveRef.current);
    say(`Bounce x${t.bounces}! Keep going`);
    sndTada(t.bounces + 1);
    bank(a.word, TIER.common);
    const addTo = (rows) => rows.map((r, i) => (i === rows.length - 1 ? { ...r, got: t.got, b: t.bounces } : r));
    if (modeRef.current === 'daily') {
      const next = { ...runRef.current, rows: addTo(runRef.current.rows) };
      setRun(next);
      saveRun(next);
    } else {
      const s = endlessRef.current;
      setEndless({ ...s, total: s.total + gain, answers: s.answers + 1, rows: addTo(s.rows) });
    }
  }

  function onLand() {
    const t = turn.current;
    if (!t || phaseRef.current !== 'fly') return;
    sndLand();
    if (t.queued) { bounce(t.queued); return; }
    const cut = t.points < 70 && listRef.current ? deepCut(listRef.current, Math.random, t.idx) : null;
    setLanding({
      tier: tierFor(t.points),
      got: t.got,
      word: t.points ? t.word : 'Out of time',
      why: whyLine({ points: t.points, rarer: rarerThan(t.pct) }),
      extra: t.bounces ? bouncesText(t.bounces) : cut ? `${t.points ? 'Would go further' : 'Could have said'}: ${cut}` : '',
    });
    setText('');
    say('');
    revealedAt.current = Date.now();
    if (inputRef.current) inputRef.current.blur();
    setPhase('reveal');
    sndTada(Math.ceil(t.points / 17));
    // the next prompt's list loads while the card is up
    nextName.current = null;
    if (modeRef.current === 'daily') {
      if (runRef.current.rows.length < DAILY_COUNT) nextName.current = today.lists[runRef.current.rows.length];
    } else if (endlessRef.current.lives > 0) {
      nextName.current = nextEndless(ENDLESS_DECK, usedLists.current);
      usedLists.current.add(nextName.current);
    }
    if (nextName.current) loadList(nextName.current).catch(() => {});
  }

  function advance() {
    if (phaseRef.current !== 'reveal' || Date.now() - revealedAt.current < REVEAL_GUARD_MS) return;
    if (nextName.current) {
      const name = nextName.current;
      flushSync(() => openPrompt(name)); // the field is back before this tap ends, so a phone raises its keyboard
      if (inputRef.current) inputRef.current.focus({ preventScroll: true });
    } else if (modeRef.current === 'daily') finishDaily();
    else finishEndless();
  }

  useEffect(() => {
    if (phase === 'fly') pop(liveRef.current);
    if (phase !== 'reveal') return undefined;
    if (goRef.current) goRef.current.focus({ preventScroll: true });
    const onKey = (e) => { // Enter anywhere is NEXT (a button under the focus keeps its own Enter)
      if (e.key !== 'Enter' || (e.target && e.target.closest && e.target.closest('button'))) return;
      e.preventDefault();
      advance();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ---- starting and finishing ----
  function begin(kind, name) {
    clearTimers();
    pay.current = { words: 0, weight: 0 };
    setEarned(0);
    setShareNote('');
    modeRef.current = kind;
    stand(kind === 'daily' ? flown(runRef.current.rows) : 0);
    world.current.setBest(kind === 'daily' ? loadDayBest() : loadBest().total);
    flushSync(() => {
      setMode(kind);
      openPrompt(name);
    });
    if (inputRef.current) inputRef.current.focus({ preventScroll: true });
  }

  function playDaily() {
    const r = runRef.current;
    if (r.done) {
      modeRef.current = 'daily';
      setMode('daily');
      stand(flown(r.rows));
      world.current.aim();
      setPhase('results');
    } else if (r.rows.length >= DAILY_COUNT) finishDaily();
    else begin('daily', today.lists[r.rows.length]);
  }

  function startEndless() {
    usedLists.current = new Set();
    const name = nextEndless(ENDLESS_DECK, usedLists.current);
    usedLists.current.add(name);
    setEndless({ lives: ENDLESS_LIVES, total: 0, answers: 0, best: null, rows: [] });
    setNewBest(false);
    begin('endless', name);
    track('oddball_endless_start', {});
  }

  /** ← : out of a run. A daily prompt already on the clock counts as fired blank, exactly like a reload. */
  function toTitle() {
    clearTimers();
    setShareNote('');
    loadToken.current += 1;
    if (modeRef.current === 'daily' && phaseRef.current === 'play') {
      const r = resumeAt(runRef.current).run;
      setRun(r);
      saveRun(r);
    }
    world.current.title();
    setPhase('title');
  }

  function finishDaily() {
    clearTimers();
    modeRef.current = 'daily';
    setMode('daily');
    finishedHere.current = true;
    const r = runRef.current;
    const st = finishDay(today.day, scoreDaily(r.rows, null).total);
    const nextStreak = currentStreak(today.day);
    if (nextStreak >= 2 && nextStreak > streak) sndStreakExtended();
    else sndRunOver();
    setStreak(nextStreak || (st && st.streak) || 0);
    setNewBest(recordDayBest(flown(r.rows)).isNew);
    const done = { ...r, done: true };
    setRun(done);
    saveRun(done);
    setPhase('results');
    track('oddball_daily_done', { day: today.day, total: flown(r.rows), v: 2 });
  }

  // the one submit when the day ends here; a revisit just reads the tallies. FIRST answers only: a bounce never counts.
  useEffect(() => {
    if (phase !== 'results' || mode !== 'daily') return undefined;
    const r = runRef.current;
    if (r.tallies && !finishedHere.current) return undefined;
    let on = true;
    const keys = r.rows.map((x) => (x && x.key) || '');
    const call = r.sent ? fetchTallies(today.dateKey, keys) : submitDay(today.dateKey, keys);
    call.then((t) => {
      if (!on || !t) return;
      const next = { ...runRef.current, sent: true, tallies: t };
      setRun(next);
      saveRun(next);
    });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, mode]);

  function finishEndless() {
    clearTimers();
    const s = endlessRef.current;
    sndRunOver();
    const rec = recordEndless(s.total, s.answers);
    setBest(rec.best);
    setNewBest(rec.isNew && s.total > 0);
    setPhase('over');
    track('oddball_endless_done', { total: s.total, answers: s.answers, v: 2 });
  }

  // ---- share ----
  async function doShare(shareText, file) {
    try {
      if (navigator.share) {
        let files = null;
        if (file) {
          try {
            const blob = await file();
            if (blob) {
              const f = new File([blob], `oddball-${today.day}.png`, { type: 'image/png' });
              if (navigator.canShare && navigator.canShare({ files: [f] })) files = [f];
            }
          } catch { /* text alone */ }
        }
        await navigator.share(files ? { text: shareText, files } : { text: shareText });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setShareNote('Copied. Paste it anywhere');
    } catch {
      setShareNote('Copy failed');
    }
  }

  // ================================== RENDER ==================================
  const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const playing = phase === 'play' || phase === 'fly' || phase === 'reveal';
  const at = Math.min(run.rows.length + (phase === 'play' ? 1 : 0), DAILY_COUNT);
  const left = DAILY_COUNT - run.rows.length;

  const dailyEnd = () => {
    const scored = scoreDaily(run.rows, null); // the flight's own points: the crowd is a fact beside them
    const crowd = scoreDaily(run.rows, run.tallies).rows;
    const total = flown(run.rows);
    const first = scored.total * METRES;
    const plays = run.tallies ? run.tallies.plays : 0;
    const shareText = dailyShareText({ dayNumber: today.day, rows: scored.rows, total: scored.total, streak, origin });
    const notes = [
      total > first && `${fmtM(first)} on first answers, ${fmtM(total - first)} bounced.`,
      streak >= 2 && `${streak}-day streak.`,
      plays >= CROWD_MIN && `${formatNum(plays)} players today.`,
      earned > 0 && `+${formatNum(earned)} WINS.`,
      `New six in ${formatLeft(msToMidnight())}`,
    ].filter(Boolean);
    return (
      <div className="ob-end">
        <span className="ob-end-k">{heroName} flew{newBest && <em>New best!</em>}</span>
        <span className="ob-end-total" data-testid="oddball-total">{fmtM(total)}</span>
        <ol className="ob-rows">
          {scored.rows.map((r, i) => {
            const b = run.rows[i].b;
            const said = crowd[i].said;
            return (
              <li key={i} style={{ '--z': r.tier.deep }}>
                <b>{r.display || 'Dud'}</b>
                <em>{fmtM(rowMetres(run.rows[i]))}</em>
                <span>{askFor(today.lists[i]).toLowerCase()}{b ? `, ${bouncesText(b)}` : ''}{said !== null ? `, ${formatPct(said)} said it` : ''}</span>
              </li>
            );
          })}
        </ol>
        <p className="ob-end-note">{notes.join(' ')}</p>
        <div className="ob-btns">
          <button
            type="button"
            className="ob-btn is-cyan"
            onClick={() => {
              track('oddball_share', { kind: 'daily', day: today.day });
              doShare(shareText, async () => (await import('./shareImage.js')).renderShareImage({ dayNumber: today.day, rows: scored.rows, total: first, streak, origin }));
            }}
          >
            SHARE
          </button>
          <button type="button" className="ob-btn" onClick={startEndless}>PLAY ENDLESS</button>
        </div>
        {shareNote && <p className="ob-share-note" role="status">{shareNote}</p>}
      </div>
    );
  };

  const endlessEnd = () => (
    <div className="ob-end">
      <span className="ob-end-k">{heroName} flew</span>
      <span className="ob-end-total" data-testid="oddball-total">{fmtM(endless.total)}</span>
      <span className="ob-end-k">{newBest ? <em>New best!</em> : `Your best: ${fmtM(best.total)}`}</span>
      <ol className="ob-rows">
        {endless.rows.slice(-5).map((r, i) => (
          <li key={i} style={{ '--z': r.tier.deep }}>
            <b>{r.display || 'Dud'}</b>
            <em>{fmtM(r.got)}</em>
            <span>{r.ask.toLowerCase()}{r.b ? `, ${bouncesText(r.b)}` : ''}</span>
          </li>
        ))}
      </ol>
      <p className="ob-end-note">
        {endless.answers} answers{endless.best ? `, rarest ${endless.best.tier.name.toLowerCase()}` : ''}{earned > 0 ? `. +${formatNum(earned)} WINS` : ''}
      </p>
      <div className="ob-btns">
        <button type="button" className="ob-btn" onClick={startEndless} autoFocus>PLAY AGAIN</button>
        <button
          type="button"
          className="ob-btn is-cyan"
          onClick={() => {
            track('oddball_share', { kind: 'endless' });
            doShare(endlessShareText({ total: endless.total, answers: endless.answers, bestTier: endless.best && endless.best.tier, origin }), null);
          }}
        >
          SHARE
        </button>
        <button type="button" className="ob-btn is-pale" onClick={playDaily}>TODAY&apos;S 6</button>
      </div>
      {shareNote && <p className="ob-share-note" role="status">{shareNote}</p>}
    </div>
  );

  return (
    <div className="ob-root" ref={rootRef} data-testid="oddball" data-phase={phase} data-mode={mode} data-hero={hero.id}>
      <canvas className="ob-world" ref={canvasRef} aria-hidden="true" />

      <div className="ob-top">
        <button type="button" className="ob-back" onClick={phase === 'title' ? onExit : toTitle} aria-label={phase === 'title' ? 'Back to the menu' : 'Back'}>←</button>
        {playing && (
          <span className="ob-run">
            <b ref={odoRef} className="ob-odo" data-testid="oddball-odo" />
            {mode === 'daily' ? <i>{at} of {DAILY_COUNT}</i> : endless && (
              <span className="ob-lives" aria-label={`${endless.lives} lives`}>
                {Array.from({ length: ENDLESS_LIVES }, (_, i) => (
                  <img key={i} src={i < endless.lives ? '/fx/heart.webp' : '/fx/heart-empty.webp'} alt="" draggable="false" />
                ))}
              </span>
            )}
          </span>
        )}
        <span className="ob-audio">{audioSlot}</span>
      </div>

      {phase === 'title' && (
        <div className="ob-title">
          <h1>ODDBALL</h1>
          <p>Name something nobody else would. The rarer it is, the further {heroName} flies.</p>
          <div className="ob-btns">
            <button type="button" className="ob-btn is-big" onClick={playDaily} autoFocus>
              TODAY&apos;S 6
              <small>{run.done ? `You flew ${fmtM(flown(run.rows))}` : left < DAILY_COUNT ? `${left} left` : streak >= 2 ? `${streak}-day streak` : 'Same six for everyone'}</small>
            </button>
            <button type="button" className="ob-btn is-big is-pink" onClick={startEndless}>
              ENDLESS
              <small>{best.total > 0 ? `Best ${fmtM(best.total)}` : 'Three lives'}</small>
            </button>
          </div>
        </div>
      )}

      {phase === 'play' && (
        <div className="ob-prompt" ref={askRef}>
          <span className="ob-name-k">Name one</span>
          <h1 className="ob-ask" data-testid="oddball-ask">{listName ? askFor(listName) : '…'}</h1>
          <span className={`ob-clock${secs <= 5 ? ' is-low' : ''}`} aria-label={`${secs} seconds left`}>{secs}</span>
        </div>
      )}
      {phase === 'fly' && <div className="ob-live" ref={liveRef}>{live}</div>}
      {phase === 'reveal' && landing && <LandingCard {...landing} />}

      {playing && (
        <AnswerBar
          barRef={barRef}
          inputRef={inputRef}
          goRef={goRef}
          phase={phase}
          text={text}
          onText={(v) => { setText(v); if (note.bad) say(''); }}
          onSubmit={submit}
          msg={note.msg}
          bad={note.bad}
          placeholder={loadErr ? 'Could not load. Check your connection' : !list ? 'Loading…' : phase === 'fly' ? 'One more = bounce' : 'Type one answer'}
          go={phase === 'fly' ? 'BOUNCE' : phase === 'reveal' ? (nextName.current ? 'NEXT' : 'RESULT') : 'FIRE'}
        />
      )}

      {phase === 'results' && dailyEnd()}
      {phase === 'over' && endless && endlessEnd()}
    </div>
  );
}
