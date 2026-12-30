// oddball/OddballGame.jsx — ODDBALL v3 (dec9, Andy on the prototype: "love it"; then "make sure the buttons make sense"): NAME WHAT NOBODY ELSE WOULD, AND YOUR
// HERO IS FIRED OUT OF A CANNON. The rarer the answer, the further you fly, through a pixel world with no end. ONE
// more answer typed in the air bounces you. PLAY (today's 6, + share) and ENDLESS play alone, on the client, no account.
//
// A lazy chunk (App.jsx). Each prompt loads ONE list file (lists.js), answers are judged here (judge.js), and the only
// network call is the one daily tally submit at the end (dailyBlitz/client.js, it never blocks).
//
// phase: title -> play (type) -> fly (in the air: one bounce) -> reveal (the landing card, NEXT) -> results | over.
// ONE main button at any moment, and Enter does the same: SKIP (empty box, click only) / FIRE / YES / BOUNCE / NEXT.
// world.js draws; this file owns the rules. Distance is saved the moment a shot is fired, so a reload can't replay it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { localDateKey } from '../daily/dailySeed.js';
import {
  DAILY_COUNT, DAILY_MS, ENDLESS_LIVES, LEAD_MS, endlessMs, costsLife, TIER, dayNumberFor, dailyLists,
  priorPoints, tierFor, rarerThan, scoreDaily, formatPct, dailyShareText, endlessShareText, CROWD_MIN,
} from './engine.js';
import { METRES, gainFor } from './flight.js';
import { judge, deepCut, nearMiss } from './judge.js';
import { loadList, askFor } from './lists.js';
import { askSoft } from './askSoft.js';
import { dealNext } from './mix.js';
import { tidy } from './slug.js';
import { MODE_NAME } from './name.js';
import { loadRun, saveRun, resumeAt, finishDay, currentStreak, loadBest, recordEndless, loadDayBest, recordDayBest } from './store.js';
import { bankOddballAnswer } from './payout.js';
import { answerKey } from '../dailyBlitz/answerKey.js';
import { submitDay, fetchTallies } from '../dailyBlitz/client.js';
import { sndWordRejected, sndRunOver, sndStreakExtended } from '../audio/gameSounds.js';
import { sndBoom, sndLand, sndLoaded, sndMaybe, sndTick, sndTada } from './sounds.js';
import { cannonThump, acceptTick } from '../juice/acceptSounds.js';
import { kitPlay } from '../components/kit/motion.js';
import { flagOn } from '../lib/featureFlags';
import { track } from '../lib/analytics.js';
import { formatNum } from '../format';
import { XpEarnedLine, useGameXpRound } from '../components/xp/XpEarned';
import { heroById, readMain } from '../cast/cast.js';
import { SHARE_ARRIVAL } from './launch.js';
import {
  AnswerBar, IconButton, LandingCard, MissList, PauseCard, Pips, ResultRow, TopBar, fmtM, goLabel, logReject, notListed, pop, shake, useCover, useWorld, whyLine,
} from './stage.jsx';
import { shareOut } from './share.js';
import './Oddball.css';

// THE FLIGHT COUNTER (?obticks=1, dec30 feel experiment): the 4-5 s flight after FIRE was the one stretch of the game with
// nothing to hear and nothing to see outside the canvas (measured: the longest no-feedback gap of the five unmeasured modes).
// Every 100 m flown ticks the CHAIN/FUSE accept pluck (default-on, its pitch climbing the escalation ladder with the count)
// and punches the odometer; every 500 m signpost punches it harder. The flight slows as it lands, so the ticks wind down
// with it, and a rarer answer flies further, so it counts longer. One node (the odometer), finite WAAPI transform one-shots
// (kitPlay cancels the last), ticks at most one per 90 ms. Written from the world's per-frame distance callback, never a read.
const OB_TICKS = flagOn('obticks');
const TICK_M = 100;
const SIGN_M = 500;
const TICK_GAP_MS = 90;
const ODO_TICK = [{ transform: 'scale(1)' }, { transform: 'scale(1.08)', offset: 0.35 }, { transform: 'scale(1)' }];
const ODO_SIGN = [{ transform: 'scale(1) rotate(0deg)' }, { transform: 'scale(1.2) rotate(-3deg)', offset: 0.3 }, { transform: 'scale(1) rotate(0deg)' }];

const REVEAL_GUARD_MS = 500; // a late Enter from typing can't skip the card it just opened
const READ_IT = 'The clock starts when you type';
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
/** Metres a saved daily row flew (a row from before v2 has only its points). */
const rowMetres = (r) => (r && r.key ? (Number.isFinite(r.got) ? r.got : priorPoints(r.pct) * METRES) : 0);
/** "Kyrgyzstan + Cambodia": the answer, and the one that bounced it. */
const rowTitle = (r) => (r && r.display ? r.display + (r.second ? ` + ${r.second}` : '') : 'No answer');
const flown = (rows) => rows.reduce((s, r) => s + rowMetres(r), 0);

export default function OddballGame({ onExit, onRoom = null, audioSlot = null, start = null }) {
  // Opened from the menu's mode dialog (dec25): straight into TODAY'S 6 or ENDLESS, and leaving goes back to the menu, the
  // way every mode does. A deep link (/longshot) has no start and keeps the title screen.
  const fromMenu = useRef(start === 'daily' || start === 'endless');
  const today = useMemo(() => {
    const dateKey = localDateKey();
    const day = dayNumberFor(dateKey);
    return { dateKey, day, lists: dailyLists(day, loadRun(day)) };
  }, []);
  const hero = useMemo(() => heroById(readMain()) || heroById('riot'), []);
  const heroName = hero.name || 'RIOT';
  const [run, setRunState] = useState(() => resumeAt(loadRun(today.day)).run);
  const [mode, setMode] = useState('daily'); // daily | endless
  const [phase, setPhaseState] = useState('title');
  // GAME XP (dec13): every accepted answer credits XP (payout.js awardWordXp) — the end card says how much, like every mode.
  // One mark per RUN (begin() bumps runNo, beside the WINS reset), never per prompt: phase flips play → fly → reveal each answer.
  const [runNo, setRunNo] = useState(0);
  const xpSince = useGameXpRound(runNo);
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
  const [sure, setSure] = useState(''); // the near miss on offer: submitting it again is a YES
  const [spent, setSpent] = useState(false); // the one bounce is used (or the shot was a dud)
  const [paused, setPausedState] = useState(false);
  const [misses, setMisses] = useState([]); // { word, list } refused this run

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

  const pausedRef = useRef(false);
  const fresh = useRef(true); // the first prompt of a run says how the clock works
  const turn = useRef(null); // { used, got, word, points, pct, idx, bounces, queued }
  const usedLists = useRef(new Set()); // endless prompts seen this visit
  const dealt = useRef([]); // and in this run, in order
  const nextName = useRef(null);
  const pay = useRef({ words: 0, weight: 0 }); // the Blitz-rails payout gate (per run)
  const dbData = useRef(null); // DAILY BLITZ data.json (its keys = the 062 tally keys the answers pages read)
  const clock = useRef({ timer: 0, lead: 0, left: 0, last: 0 });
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

  const flightTick = useRef({ m: 0, last: 0, at: 0, n: 0, on: false });
  const world = useWorld(rootRef, canvasRef, {
    land: () => onLand(),
    distance: (m) => {
      if (odoRef.current) odoRef.current.textContent = fmtM(m);
      const f = flightTick.current;
      f.m = m;
      if (!OB_TICKS || !f.on) return;
      const step = Math.floor(m / TICK_M);
      if (step <= f.last) return;
      f.last = step;
      const now = performance.now();
      if (now - f.at < TICK_GAP_MS) return;
      f.at = now;
      f.n += 1;
      acceptTick(f.n);
      const sign = (step * TICK_M) % SIGN_M === 0;
      kitPlay(odoRef.current, sign ? ODO_SIGN : ODO_TICK, { duration: sign ? 260 : 160, easing: 'cubic-bezier(.2,1.4,.4,1)' });
    },
  });

  const clearTimers = () => clearInterval(clock.current.timer);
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
  /** Three seconds to read it (the first key ends them), then the seconds run. Paused = neither moves. */
  function startClock(ms) {
    clearTimers();
    const c = clock.current;
    Object.assign(c, { lead: LEAD_MS, left: ms, last: performance.now() });
    let shown = Math.ceil(ms / 1000);
    setSecs(shown);
    c.timer = setInterval(() => {
      const now = performance.now();
      const dt = now - c.last;
      c.last = now;
      if (pausedRef.current || phaseRef.current !== 'play') return;
      if (c.lead > 0) {
        c.lead -= dt;
        if (c.lead <= 0) startNow();
        return;
      }
      c.left -= dt;
      const n = Math.max(0, Math.ceil(c.left / 1000));
      if (n !== shown) {
        shown = n;
        setSecs(n);
        if (n <= 5 && n > 0) sndTick();
      }
      if (c.left <= 0) fire(null);
    }, 100);
  }
  function startNow() {
    clock.current.lead = 0;
    setNote((n) => (n.msg === READ_IT ? { msg: '', bad: false } : n));
  }

  const openPrompt = useCallback((name) => {
    const token = ++loadToken.current;
    turn.current = { used: new Set(), got: 0, word: '', points: 0, pct: null, idx: -1, bounces: 0, queued: null, second: '', skipped: false };
    nameRef.current = name;
    setListName(name);
    setList(null);
    setLoadErr(false);
    setText('');
    setLanding(null);
    setLive('');
    setSure('');
    setSpent(false);
    setNote({ msg: fresh.current ? READ_IT : '', bad: false });
    fresh.current = false;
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
    startClock(mode === 'endless' ? endlessMs(endlessRef.current.rows.length) : DAILY_MS);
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
    return answerKey(listRef.current && listRef.current.t ? tidy(display) : display).slice(0, 48) || 'other'; // null is a miss
  }

  const say = (msg, bad = false) => setNote({ msg, bad });

  /** The one button, or Enter in the field (byKey). Enter never skips: it hints. */
  function submit(byKey) {
    if (phaseRef.current === 'reveal') { advance(); return; }
    const t = turn.current;
    const typed = text.trim();
    const air = phaseRef.current === 'fly';
    if (!t || !listRef.current || (!air && phaseRef.current !== 'play')) return;
    if (!typed || (air && (t.queued || t.bounces || !t.points))) {
      if (!byKey) {
        if (air) world.current.skip();
        else fire(null, true);
      } else if (!air) say('Type an answer, or press SKIP', true);
      return;
    }
    const r = judge(listRef.current, typed);
    if (!r.ok || t.used.has(r.idx)) {
      const near = !r.ok && r.reason !== 'too_short' ? nearMiss(listRef.current, typed) : null;
      if (near) { // one letter off: offered, never silently taken or thrown away
        setText(near);
        setSure(near);
        say(`Did you mean ${near}?`, true);
        sndMaybe();
        return;
      }
      if (r.ok) say('Already used that one', true);
      else if (r.reason === 'too_short') say('Type a real answer', true);
      else {
        say(notListed(typed), true);
        logReject(typed, nameRef.current);
        const miss = { word: typed, list: nameRef.current };
        setMisses((m) => (m.some((x) => x.word === typed) ? m : [...m, miss]));
      }
      sndWordRejected();
      shake(barRef.current);
      if (inputRef.current) inputRef.current.select();
      return;
    }
    t.used.add(r.idx);
    const a = { word: r.display, typed, points: priorPoints(r.pct), pct: r.pct, idx: r.idx };
    setText('');
    setSure('');
    if (air) {
      t.queued = a;
      setSpent(true);
      say(`${a.word}! ${heroName} bounces on landing`);
      sndLoaded();
    } else fire(a);
  }

  /** The shot (a = null: the clock ran out or SKIP, a dud). */
  function fire(a, skipped = false) {
    clearTimers();
    const t = turn.current;
    const pts = a ? a.points : 0;
    const tier = tierFor(pts);
    t.got = gainFor(pts);
    t.skipped = skipped;
    if (a) Object.assign(t, { word: a.word, points: pts, pct: a.pct, idx: a.idx });
    setPhase('fly');
    setLive(a ? a.word : 'Dud!');
    setText('');
    setSure('');
    setSpent(!a);
    say(a ? `Type one more and ${heroName} bounces` : '');
    if (a) cannonThump(); // dec25 audit #2: an instant thump the frame you fire (the boom is the default-off event set)
    if (OB_TICKS) Object.assign(flightTick.current, { last: Math.floor(flightTick.current.m / TICK_M), at: 0, n: 0, on: !!a }); // a dud counts nothing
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
        lives: costsLife(pts) ? s.lives - 1 : s.lives,
        total: s.total + t.got,
        answers: s.answers + (a ? 1 : 0),
        best: a && (!s.best || pts > s.best.points) ? { tier, points: pts } : s.best,
        rows: [...s.rows, { list: name, display: a ? a.word : null, tier, got: t.got, b: 0 }],
      });
    }
  }

  /** The queued answer goes off on landing: 40% of its distance, and it banks like a plain COMMON answer, never more. */
  function bounce(a) {
    const t = turn.current;
    t.queued = null;
    t.bounces = 1;
    t.second = a.word;
    const gain = gainFor(a.points, 1);
    t.got += gain;
    world.current.shoot(ME, { points: a.points, n: 1 });
    setLive(a.word);
    pop(liveRef.current);
    say('Bounce!');
    sndTada(2);
    bank(a.word, TIER.common);
    const addTo = (rows) => rows.map((r, i) => (i === rows.length - 1 ? { ...r, got: t.got, b: 1, second: a.word } : r));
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
    flightTick.current.on = false; // landed: the counter stops (a bounce keeps it running)
    const cut = t.points < 70 && listRef.current ? deepCut(listRef.current, Math.random, t.idx) : null;
    const lostLife = modeRef.current === 'endless' && costsLife(t.points);
    const lives = lostLife ? endlessRef.current.lives : 0;
    const livesLeft = lives > 1 ? `${lives} lives left` : lives ? '1 life left' : 'Out of lives';
    setLanding({
      tier: tierFor(t.points),
      got: t.got,
      word: t.points ? t.word : t.skipped ? 'Skipped' : 'Out of time',
      why: whyLine({ points: t.points, rarer: rarerThan(t.pct) }),
      extra: lostLife ? `${t.points ? 'Too common. ' : ''}${livesLeft}` : t.second ? `${t.second} bounced it further` : cut ? `${t.points ? 'Would go further' : 'Could have said'}: ${cut}` : '',
    });
    setText('');
    say('');
    if (inputRef.current) inputRef.current.blur();
    revealedAt.current = Date.now();
    setPhase('reveal');
    sndTada(Math.ceil(t.points / 17));
    // the next prompt's list loads while the card is up
    nextName.current = null;
    if (modeRef.current === 'daily') {
      if (runRef.current.rows.length < DAILY_COUNT) nextName.current = today.lists[runRef.current.rows.length];
    } else if (endlessRef.current.lives > 0) {
      nextName.current = dealNext(usedLists.current, dealt.current);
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
    revealedAt.current = Date.now(); // again, now the card is drawn: a slow device gets the whole guard
    if (goRef.current) goRef.current.focus({ preventScroll: true });
    const onKey = (e) => { // Enter anywhere is NEXT (a button under the focus keeps its own Enter)
      if (e.key !== 'Enter' || pausedRef.current || (e.target && e.target.closest && e.target.closest('button'))) return;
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
    setRunNo((n) => n + 1);
    setMisses([]);
    setNewBest(false);
    fresh.current = true;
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
    dealt.current = [];
    const name = dealNext(usedLists.current, dealt.current);
    setEndless({ lives: ENDLESS_LIVES, total: 0, answers: 0, best: null, rows: [] });
    setNewBest(false);
    begin('endless', name);
    track('oddball_endless_start', {});
  }

  /** Solo only. The clock, the flight and the prompt all stop; the card that covers them is solid. */
  function setPaused(on) {
    pausedRef.current = on;
    setPausedState(on);
    world.current.pause(on);
    if (on) return;
    requestAnimationFrame(() => {
      const el = phaseRef.current === 'reveal' ? goRef.current : inputRef.current;
      if (el) el.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    const onEsc = (e) => {
      if (e.key === 'Escape' && ['play', 'fly', 'reveal'].includes(phaseRef.current)) setPaused(!pausedRef.current);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** LEAVE / HOME: out of a run, back to the title. A daily prompt already on the clock counts as fired blank, exactly like a reload. */
  function toTitle() {
    clearTimers();
    pausedRef.current = false;
    setPausedState(false);
    world.current.pause(false);
    setShareNote('');
    loadToken.current += 1;
    if (modeRef.current === 'daily' && phaseRef.current === 'play') {
      const r = resumeAt(runRef.current).run;
      setRun(r);
      saveRun(r);
    }
    if (fromMenu.current) {
      onExit();
      return;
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
    setShareNote(await shareOut({ text: shareText, file, name: `${MODE_NAME.toLowerCase()}-${today.day}.png` }));
    setTimeout(() => setShareNote(''), 1600);
  }

  // ================================== RENDER ==================================
  const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const playing = phase === 'play' || phase === 'fly' || phase === 'reveal';
  const tiers = run.rows.map((x) => tierFor(x && x.key ? priorPoints(x.pct) : 0));
  const leftToday = DAILY_COUNT - run.rows.length;

  const dailyEnd = () => {
    const scored = scoreDaily(run.rows, null); // the flight's own points: the crowd is a fact beside them
    const crowd = scoreDaily(run.rows, run.tallies).rows;
    const total = flown(run.rows);
    const first = scored.total * METRES;
    const plays = run.tallies ? run.tallies.plays : 0;
    const shareText = dailyShareText({ dayNumber: today.day, rows: scored.rows, total: scored.total, streak, origin });
    const notes = [
      streak >= 2 && `${streak}-day streak.`,
      plays >= CROWD_MIN && `${formatNum(plays)} players today.`,
      earned > 0 && `+${formatNum(earned)} WINS.`,
      `New six in ${formatLeft(msToMidnight())}`,
    ].filter(Boolean);
    return (
      <div className="ob-end">
        <span className="ob-end-k">{heroName} flew{newBest && <em>New best!</em>}</span>
        <span className="ob-end-total" data-testid="oddball-total">{fmtM(total)}</span>
        <div className="ob-scroll">
          <ol className="ob-rows">
            {scored.rows.map((r, i) => {
              const said = crowd[i].said;
              return (
                <ResultRow
                  key={i}
                  color={r.tier.deep}
                  title={rowTitle(run.rows[i])}
                  got={rowMetres(run.rows[i])}
                  sub={`${askSoft(askFor(today.lists[i]))}${said !== null ? `, ${formatPct(said)} said it` : ''}`}
                  listName={today.lists[i]}
                />
              );
            })}
          </ol>
          <p className="ob-end-note">{notes.join(' ')}</p>
          <XpEarnedLine since={xpSince} className="ob-xp" />
          <MissList misses={misses} />
        </div>
        <div className="ob-btns">
          <button
            type="button"
            className="ob-btn"
            onClick={() => {
              track('oddball_share', { kind: 'daily', day: today.day });
              doShare(shareText, async () => (await import('./shareImage.js')).renderShareImage({ dayNumber: today.day, rows: scored.rows, total: first, streak, origin }));
            }}
          >
            {shareNote || 'SHARE'}
          </button>
          <button type="button" className="ob-btn is-cyan" onClick={startEndless}>KEEP GOING</button>
          <button type="button" className="ob-btn is-pale" onClick={toTitle}>HOME</button>
        </div>
      </div>
    );
  };

  const endlessEnd = () => (
    <div className="ob-end">
      <span className="ob-end-k">{heroName} flew</span>
      <span className="ob-end-total" data-testid="oddball-total">{fmtM(endless.total)}</span>
      <span className="ob-end-k">{newBest ? <em>New best!</em> : `Your best: ${fmtM(best.total)}`}</span>
      <div className="ob-scroll">
        <ol className="ob-rows">
          {endless.rows.map((r, i) => (
            <ResultRow key={i} color={r.tier.deep} title={rowTitle(r)} got={r.got} sub={askSoft(askFor(r.list))} listName={r.list} />
          ))}
        </ol>
        {earned > 0 && <p className="ob-end-note">+{formatNum(earned)} WINS</p>}
        <XpEarnedLine since={xpSince} className="ob-xp" />
        <MissList misses={misses} />
      </div>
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
          {shareNote || 'SHARE'}
        </button>
        <button type="button" className="ob-btn is-pale" onClick={toTitle}>HOME</button>
      </div>
    </div>
  );

  useEffect(() => {
    if (start === 'daily') playDaily();
    else if (start === 'endless') startEndless();
    // once, on mount: the dialog's pick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useCover(rootRef, world, [phase, listName, live, landing]);
  return (
    <div className="ob-root" ref={rootRef} data-testid="oddball" data-phase={phase} data-mode={mode} data-hero={hero.id}>
      <canvas className="ob-world" ref={canvasRef} aria-hidden="true" />

      <TopBar
        left={phase === 'title'
          ? <IconButton icon="back" label="Back to the menu" onClick={onExit} />
          : playing && <IconButton icon="pause" label="Pause or leave" onClick={() => setPaused(true)} />}
        odoRef={playing ? odoRef : null}
        audio={audioSlot}
      >
        {playing && mode === 'daily' && <Pips tiers={tiers} at={phase === 'play' ? run.rows.length : -1} count={DAILY_COUNT} />}
        {playing && mode === 'endless' && endless && (
          <span className="ob-lives" role="img" aria-label={`${endless.lives} lives left`}>
            {Array.from({ length: ENDLESS_LIVES }, (_, i) => (
              <img key={i} src={i < endless.lives ? '/fx/heart.webp' : '/fx/heart-empty.webp'} alt="" draggable="false" />
            ))}
          </span>
        )}
      </TopBar>

      {phase === 'title' && !fromMenu.current && (
        <div className="ob-title">
          <h1>{MODE_NAME}</h1>
          <p>Name something nobody else would. The rarer it is, the further {heroName} flies.</p>
          <button type="button" className="ob-btn is-main" onClick={playDaily} autoFocus>
            {run.done ? "SEE TODAY'S RESULT" : 'PLAY'}
            <small>{run.done ? `You flew ${fmtM(flown(run.rows))}` : leftToday < DAILY_COUNT ? `${leftToday} of today's 6 left` : `today's 6 prompts${streak >= 2 ? `, ${streak}-day streak` : ''}`}</small>
          </button>
          <div className="ob-btns">
            <button type="button" className="ob-btn is-big is-cyan" onClick={startEndless}>
              ENDLESS
              <small>{best.total > 0 ? `best ${fmtM(best.total)}` : '3 lives'}</small>
            </button>
            {onRoom && (
              <button type="button" className="ob-btn is-big is-pink" onClick={onRoom}>
                ROOM
                <small>with friends</small>
              </button>
            )}
          </div>
        </div>
      )}

      {phase === 'play' && (
        <div className="ob-prompt" ref={askRef}>
          <span className="ob-name-k">Name one</span>
          <h1 className="ob-ask" data-testid="oddball-ask">{listName ? askFor(listName) : '…'}</h1>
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
          onText={(v) => {
            setText(v);
            startNow();
            if (sure && v !== sure) setSure('');
            if (note.bad) say('');
          }}
          clock={phase === 'play' ? secs : null}
          spent={phase === 'fly' && spent}
          onSubmit={submit}
          msg={note.msg}
          bad={note.bad}
          placeholder={loadErr ? 'Could not load. Check your connection' : !list ? 'Loading…' : phase === 'fly' ? 'One more' : 'Your answer'}
          go={phase === 'reveal' ? (nextName.current ? 'NEXT' : 'SEE RESULT') : goLabel({ phase, text, sure, spent })}
        />
      )}

      {paused && (
        <PauseCard
          title="Paused"
          text={mode === 'endless' ? 'Leaving ends this run.' : phase === 'play' ? 'Leaving uses up this prompt.' : 'Your distance is saved.'}
          onResume={() => setPaused(false)}
          onLeave={toTitle}
        />
      )}
      {phase === 'results' && dailyEnd()}
      {phase === 'over' && endless && endlessEnd()}
    </div>
  );
}
