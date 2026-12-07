// oddball/OddballGame.jsx — the ODDBALL screen (dec6, replaces MINER): TODAY'S 6 -> RESULTS (+ share), and ENDLESS.
// A lazy chunk of its own (App.jsx). No account, no room, no WebSocket: the card drops you straight into today's
// first prompt (or, if today is done, onto today's results with ENDLESS one tap away). Each prompt loads ONE list
// file (lists.js), answers are judged on the client (judge.js), and the only network call is the one daily tally
// submit at the end (dailyBlitz/client.js — it never blocks; it only turns the prior into "4% OF PLAYERS SAID IT").
//
// THE REVEAL is the moment: after every answer the tier plate SLAMS in its colour (COMMON … LEGENDARY, ODDBALL),
// the points pop, a marker slides along the list's rarity strip to where your answer sits, and the screen names a
// deep cut you could have said. Motion is one-shot WAAPI on transform/opacity only (kitPlay) — nothing loops at rest.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localDateKey } from '../daily/dailySeed.js';
import {
  DAILY_COUNT, DAILY_MS, ENDLESS_MS, ENDLESS_LIVES, MAX_POINTS, TIERS, TIER, dayNumberFor, dailyLists, nextEndless,
  priorPoints, tierFor, rarerThan, scoreDaily, formatPct, dailyShareText, endlessShareText, CROWD_MIN,
} from './engine.js';
import { judge, deepCut } from './judge.js';
import { loadList, askFor, ENDLESS_DECK } from './lists.js';
import { loadRun, saveRun, resumeAt, finishDay, currentStreak, loadBest, recordEndless } from './store.js';
import { bankOddballAnswer } from './payout.js';
import { answerKey } from '../dailyBlitz/answerKey.js';
import { submitDay, fetchTallies } from '../dailyBlitz/client.js';
import { kitPlay } from '../components/kit/motion.js';
import { sndWordAccepted, sndWordRejected, sndRunOver, sndStreakExtended } from '../audio/gameSounds.js';
import { track } from '../lib/analytics.js';
import { formatNum } from '../format';
import { SHARE_ARRIVAL } from './launch.js';
import { ODDBALL_ART } from './art.js';
import './Oddball.css';

const REVEAL_MS = 2300; // the reveal holds this long (Enter / tap skips it)
const SHAKE = [
  { transform: 'translateX(0)' }, { transform: 'translateX(-10px)' }, { transform: 'translateX(9px)' },
  { transform: 'translateX(-6px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' },
];
const SLAM = [
  { transform: 'scale(1.7) rotate(-9deg)', opacity: 0 },
  { transform: 'scale(0.9) rotate(-3deg)', opacity: 1, offset: 0.55 },
  { transform: 'scale(1) rotate(-3deg)', opacity: 1 },
];
const POP = [
  { transform: 'translateY(14px) scale(0.6)', opacity: 0 },
  { transform: 'translateY(0) scale(1.15)', opacity: 1, offset: 0.6 },
  { transform: 'translateY(0) scale(1)', opacity: 1 },
];
const BURST = [
  { transform: 'scale(0.3) rotate(-20deg)', opacity: 0 },
  { transform: 'scale(1.05) rotate(0deg)', opacity: 1, offset: 0.5 },
  { transform: 'scale(1.2) rotate(8deg)', opacity: 0 },
];
const RISE = [{ transform: 'translateY(16px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }];
// the rarity strip's tier bands (COMMON .. ODDBALL), as shares of the list (engine BANDS)
const STRIP = [['common', 8], ['uncommon', 17], ['rare', 30], ['epic', 25], ['legendary', 15], ['oddball', 5]];

function msToMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next - now;
}
function formatLeft(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}H ${m % 60}M` : `${m}M`;
}
const logRejected = (word, ctx) => {
  import('../telemetry/rejectLog.js').then((m) => m.noteReject(word, 'blitz', ctx)).catch(() => {});
};

export default function OddballGame({ onExit, audioSlot = null }) {
  const today = useMemo(() => {
    const dateKey = localDateKey();
    const day = dayNumberFor(dateKey);
    return { dateKey, day, lists: dailyLists(day) };
  }, []);
  const [run, setRun] = useState(() => resumeAt(loadRun(today.day)).run);
  // daily (TODAY'S 6) | endless; phase: play | reveal | results (daily) | over (endless)
  const [mode, setMode] = useState('daily');
  const [phase, setPhase] = useState(() => (run.done || run.rows.length >= DAILY_COUNT ? 'results' : 'play'));
  const [list, setList] = useState(null); // the loaded list for the prompt on screen
  const [listName, setListName] = useState(null);
  const [loadErr, setLoadErr] = useState(false);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [reveal, setReveal] = useState(null); // { tier, points, display, pct, cut, miss }
  const [secs, setSecs] = useState(DAILY_MS / 1000);
  const [streak, setStreak] = useState(() => currentStreak(today.day));
  const [shareNote, setShareNote] = useState('');
  const [earned, setEarned] = useState(0); // WINS banked this visit
  const [endless, setEndless] = useState(null); // { lives, total, answers, best, rows: [{ ask, display, tier, points }] }
  const [best, setBest] = useState(() => loadBest());
  const [newBest, setNewBest] = useState(false);

  const runRef = useRef(run);
  runRef.current = run;
  const endlessRef = useRef(endless);
  endlessRef.current = endless;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const listRef = useRef(null);
  listRef.current = list;
  const usedRef = useRef(new Set());
  const pay = useRef({ words: 0, weight: 0 }); // the Blitz-rails payout gate (per run)
  const dbData = useRef(null); // DAILY BLITZ data.json (its keys = the 062 tally keys the answers pages read)
  const inputRef = useRef(null);
  const cardRef = useRef(null);
  const fillRef = useRef(null);
  const plateRef = useRef(null);
  const ptsRef = useRef(null);
  const burstRef = useRef(null);
  const markRef = useRef(null);
  const cutRef = useRef(null);
  const timers = useRef({ tick: 0, end: 0, next: 0 });
  const deadline = useRef(0);
  const answering = useRef(false); // one answer per prompt (a double Enter can't bank twice)
  const finishedHere = useRef(false);

  const clearTimers = () => {
    clearInterval(timers.current.tick);
    clearTimeout(timers.current.end);
    clearTimeout(timers.current.next);
  };
  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    track('oddball_open', { day: today.day, share: SHARE_ARRIVAL ? 1 : 0, done: run.done ? 1 : 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- the clock ----
  const roundMs = mode === 'endless' ? ENDLESS_MS : DAILY_MS;
  function startClock(ms) {
    clearTimers();
    deadline.current = Date.now() + ms;
    setSecs(Math.ceil(ms / 1000));
    timers.current.tick = setInterval(() => {
      setSecs(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)));
    }, 250);
    timers.current.end = setTimeout(() => onTimeout(), ms);
    const fill = fillRef.current;
    if (fill) {
      // the bar drains as ONE finite linear transform (no per-frame writes)
      fill.getAnimations?.().forEach((a) => a.cancel());
      try {
        fill.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, easing: 'linear', fill: 'forwards' });
      } catch { /* old browser: the seconds still count */ }
    }
  }

  // ---- loading a prompt ----
  const loadToken = useRef(0);
  const openPrompt = useCallback((name) => {
    const token = ++loadToken.current;
    setListName(name);
    setList(null);
    setLoadErr(false);
    setText('');
    setMsg('');
    answering.current = false;
    loadList(name)
      .then((l) => {
        if (token === loadToken.current) setList(l); // a stale load (the player moved on) is dropped
      })
      .catch(() => {
        if (token === loadToken.current) setLoadErr(true);
      });
  }, []);

  // INSTANT START: an unfinished day opens straight on its next prompt
  useEffect(() => {
    if (phase === 'play' && run.rows.length < DAILY_COUNT) openPrompt(today.lists[run.rows.length]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the clock starts once the list is in (a slow chunk never eats the player's seconds)
  useEffect(() => {
    if (phase !== 'play' || !list) return;
    if (mode === 'daily') {
      const r = { ...runRef.current, started: Math.max(runRef.current.started || 0, runRef.current.rows.length + 1) };
      setRun(r);
      saveRun(r);
    }
    startClock(roundMs);
    kitPlay(cardRef.current, RISE, { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1.2)' });
    const t = setTimeout(() => inputRef.current && inputRef.current.focus({ preventScroll: true }), 30);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, phase]);

  // daily: the 062 tally keys come from DAILY BLITZ's data.json (so /daily/answers names them); loaded with the game
  useEffect(() => {
    if (mode !== 'daily' || dbData.current) return;
    import('../dailyBlitz/data.json').then((m) => { dbData.current = m.default || m; }).catch(() => {});
  }, [mode]);

  // ---- answering ----
  function bank(display, tier) {
    const paid = bankOddballAnswer({ answer: display, tier, prevWords: pay.current.words, prevWeight: pay.current.weight });
    pay.current.words += 1;
    pay.current.weight = paid.nowWeight;
    if (paid.wins > 0) setEarned((e) => e + paid.wins);
  }

  function showReveal(rv) {
    clearTimers();
    setReveal(rv);
    setPhase('reveal');
    timers.current.next = setTimeout(() => advance(), REVEAL_MS);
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

  function submit(e) {
    if (e) e.preventDefault();
    if (phase !== 'play' || !list || answering.current) return;
    const typed = text.trim();
    if (!typed) return;
    const r = judge(list, typed);
    if (!r.ok) {
      if (r.reason === 'not_on_list') {
        setMsg(`"${typed.toUpperCase().slice(0, 24)}" ISN'T ON THE LIST`);
        logRejected(typed, listName);
      } else setMsg('TYPE A REAL ANSWER');
      sndWordRejected();
      kitPlay(cardRef.current, SHAKE, { duration: 320 });
      setText('');
      return;
    }
    answering.current = true;
    const points = priorPoints(r.pct);
    const tier = tierFor(points);
    sndWordAccepted(tier.weight >= 6 ? 3 : tier.weight >= 4 ? 1 : 0);
    bank(r.display, tier);
    const cut = deepCut(list, Math.random, r.idx);
    if (mode === 'daily') {
      const row = { key: tallyKey(listName, typed, r.display), pct: r.pct, display: r.display, typed, idx: r.idx };
      const next = { ...runRef.current, rows: [...runRef.current.rows, row] };
      setRun(next);
      saveRun(next);
    } else {
      setEndless((s) => ({
        ...s,
        total: s.total + points,
        answers: s.answers + 1,
        best: !s.best || points > s.best.points ? { tier, points } : s.best,
        rows: [...s.rows, { ask: askFor(listName), display: r.display, tier, points }],
      }));
    }
    showReveal({ tier, points, display: r.display, pct: r.pct, cut });
  }

  function onTimeout() {
    if (answering.current) return;
    answering.current = true;
    sndWordRejected();
    const l = listRef.current;
    const cut = deepCut(l, Math.random);
    if (modeRef.current === 'daily') {
      const next = { ...runRef.current, rows: [...runRef.current.rows, { key: null, pct: null, display: null, typed: '' }] };
      setRun(next);
      saveRun(next);
    } else {
      setEndless((s) => ({ ...s, lives: s.lives - 1, rows: [...s.rows, { ask: askFor(l ? l.name : ''), display: null, tier: TIER.miss, points: 0 }] }));
    }
    showReveal({ tier: TIER.miss, points: 0, display: null, pct: null, cut, miss: true });
  }

  function advance() {
    clearTimers();
    setReveal(null);
    if (modeRef.current === 'daily') {
      if (runRef.current.rows.length >= DAILY_COUNT) finishDaily();
      else {
        openPrompt(today.lists[runRef.current.rows.length]);
        setPhase('play');
      }
    } else {
      const s = endlessRef.current;
      if (!s || s.lives <= 0) finishEndless();
      else {
        const name = nextEndless(ENDLESS_DECK, usedRef.current);
        usedRef.current.add(name);
        openPrompt(name);
        setPhase('play');
      }
    }
  }

  // ---- the reveal's one-shots ----
  useEffect(() => {
    if (phase !== 'reveal' || !reveal) return;
    kitPlay(plateRef.current, SLAM, { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1.3)' });
    kitPlay(ptsRef.current, POP, { duration: 360, delay: 160, easing: 'cubic-bezier(.2,.9,.3,1.3)', fill: 'backwards' });
    if (reveal.tier.weight >= 6) kitPlay(burstRef.current, BURST, { duration: 700, easing: 'ease-out' });
    kitPlay(cutRef.current, RISE, { duration: 260, delay: 420, fill: 'backwards' });
    const m = markRef.current;
    if (m && !reveal.miss) {
      kitPlay(m, [{ transform: 'translateX(-50%) scaleY(0.2)' }, { transform: 'translateX(-50%) scaleY(1.25)', offset: 0.7 }, { transform: 'translateX(-50%) scaleY(1)' }], { duration: 420, delay: 120, easing: 'ease-out', fill: 'backwards' });
    }
  }, [phase, reveal]);

  // Enter / Space / tap skips the reveal
  useEffect(() => {
    if (phase !== 'reveal') return undefined;
    const onKey = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ---- finishing ----
  function finishDaily() {
    clearTimers();
    finishedHere.current = true;
    const r = runRef.current;
    const prelim = scoreDaily(r.rows, null);
    const st = finishDay(today.day, prelim.total);
    const nextStreak = currentStreak(today.day);
    if (nextStreak >= 2 && nextStreak > streak) sndStreakExtended();
    else sndRunOver();
    setStreak(nextStreak || (st && st.streak) || 0);
    const done = { ...r, done: true };
    setRun(done);
    saveRun(done);
    setPhase('results');
    track('oddball_daily_done', { day: today.day, total: prelim.total });
  }

  // the one submit when the day ends here; a revisit just reads the tallies
  useEffect(() => {
    if (phase !== 'results' || mode !== 'daily') return;
    const r = runRef.current;
    if (r.tallies && !finishedHere.current) return;
    let live = true;
    const keys = r.rows.map((x) => (x && x.key) || '');
    const call = r.sent ? fetchTallies(today.dateKey, keys) : submitDay(today.dateKey, keys);
    call.then((t) => {
      if (!live || !t) return;
      const next = { ...runRef.current, sent: true, tallies: t };
      setRun(next);
      saveRun(next);
    });
    return () => {
      live = false;
    };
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
    track('oddball_endless_done', { total: s.total, answers: s.answers });
  }

  function startEndless() {
    clearTimers();
    pay.current = { words: 0, weight: 0 };
    usedRef.current = new Set();
    const name = nextEndless(ENDLESS_DECK, usedRef.current);
    usedRef.current.add(name);
    setEndless({ lives: ENDLESS_LIVES, total: 0, answers: 0, best: null, rows: [] });
    setNewBest(false);
    setShareNote('');
    setMode('endless');
    openPrompt(name);
    setPhase('play');
    track('oddball_endless_start', {});
  }

  function playDaily() {
    clearTimers();
    pay.current = { words: 0, weight: 0 };
    setShareNote('');
    setMode('daily');
    const r = runRef.current;
    if (r.done || r.rows.length >= DAILY_COUNT) setPhase('results');
    else {
      openPrompt(today.lists[r.rows.length]);
      setPhase('play');
    }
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
      setShareNote('COPIED — PASTE IT ANYWHERE');
    } catch {
      setShareNote('COPY FAILED');
    }
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const exitBtn = (
    <button type="button" className="ob-exit-btn" onClick={onExit} aria-label="Back to the menu">
      ← MENU
    </button>
  );

  // ================================== RENDER ==================================

  if (phase === 'results' && mode === 'daily') {
    const scored = scoreDaily(run.rows, run.tallies);
    const plays = run.tallies ? run.tallies.plays : 0;
    const shareText = dailyShareText({ dayNumber: today.day, rows: scored.rows, total: scored.total, streak, origin });
    return (
      <div className="ob-root is-results" data-testid="oddball" data-phase="results">
        <div className="ob-top">
          {exitBtn}
          <span className="ob-day">ODDBALL <b>#{today.day}</b></span>
          <span className="ob-right">{audioSlot}</span>
        </div>
        <div className="ob-res">
          <div className="ob-res-head">
            <img className="ob-res-hero" src={ODDBALL_ART.hero} alt="" draggable="false" />
            <div className="ob-res-score">
              <span className="ob-res-k">TODAY'S 6</span>
              <span className="ob-res-total" data-testid="oddball-total">{formatNum(scored.total)}<small>/{DAILY_COUNT * MAX_POINTS}</small></span>
              <span className="ob-res-squares" aria-label="your six tiers">
                {scored.rows.map((r, i) => <i key={i} style={{ background: r.tier.color }} title={r.tier.name} />)}
              </span>
              {streak >= 2 && <span className="ob-res-streak">🔥 {streak}-DAY STREAK</span>}
            </div>
          </div>
          <ol className="ob-res-rows">
            {scored.rows.map((r, i) => (
              <li key={i} className={`ob-res-row${i === scored.best ? ' is-best' : ''}`}>
                <span className="ob-res-ask">{askFor(today.lists[i])}</span>
                <span className="ob-res-ans">{r.display ? r.display : <em>TIME!</em>}</span>
                <span className="ob-chip" style={{ background: r.tier.color, color: r.tier.ink }}>{r.tier.name}</span>
                <span className="ob-res-pts">{formatNum(r.points)}</span>
                <span className="ob-res-said">{r.said !== null ? `${formatPct(r.said)} SAID IT` : ''}</span>
              </li>
            ))}
          </ol>
          <p className="ob-res-note">
            {plays >= CROWD_MIN
              ? `${formatNum(plays)} PLAYERS TODAY — SCORED BY WHAT THEY SAID`
              : run.tallies
                ? `${plays} PLAYER${plays === 1 ? '' : 'S'} SO FAR — THE CROWD COUNTS FROM ${CROWD_MIN}`
                : 'COUNTING THE CROWD…'}
            {earned > 0 && <b> · +{formatNum(earned)} WINS</b>}
          </p>
          <div className="ob-actions">
            <button
              type="button"
              className="ob-btn is-share"
              onClick={() => {
                track('oddball_share', { kind: 'daily', day: today.day });
                doShare(shareText, async () => (await import('./shareImage.js')).renderShareImage({ dayNumber: today.day, rows: scored.rows, total: scored.total, streak, origin }));
              }}
            >
              SHARE
            </button>
            <button type="button" className="ob-btn is-endless" onClick={startEndless}>
              PLAY ENDLESS
            </button>
          </div>
          {shareNote && <p className="ob-share-note" role="status">{shareNote}</p>}
          <p className="ob-next">NEW SIX IN {formatLeft(msToMidnight())}</p>
        </div>
      </div>
    );
  }

  if (phase === 'over' && endless) {
    const shareText = endlessShareText({ total: endless.total, answers: endless.answers, bestTier: endless.best && endless.best.tier, origin });
    const rows = endless.rows.slice(-8);
    return (
      <div className="ob-root is-results" data-testid="oddball" data-phase="over">
        <div className="ob-top">
          {exitBtn}
          <span className="ob-day">ODDBALL <b>ENDLESS</b></span>
          <span className="ob-right">{audioSlot}</span>
        </div>
        <div className="ob-res">
          <div className="ob-res-head">
            <img className="ob-res-hero" src={ODDBALL_ART.hero} alt="" draggable="false" />
            <div className="ob-res-score">
              <span className="ob-res-k">{newBest ? 'NEW BEST!' : `BEST ${formatNum(best.total)}`}</span>
              <span className="ob-res-total" data-testid="oddball-total">{formatNum(endless.total)}<small> PTS</small></span>
              <span className="ob-res-k">{endless.answers} ANSWERS{endless.best ? ` · RAREST ${endless.best.tier.name}` : ''}</span>
            </div>
          </div>
          <ol className="ob-res-rows">
            {rows.map((r, i) => (
              <li key={i} className="ob-res-row">
                <span className="ob-res-ask">{r.ask}</span>
                <span className="ob-res-ans">{r.display ? r.display : <em>TIME!</em>}</span>
                <span className="ob-chip" style={{ background: r.tier.color, color: r.tier.ink }}>{r.tier.name}</span>
                <span className="ob-res-pts">{formatNum(r.points)}</span>
                <span className="ob-res-said" />
              </li>
            ))}
          </ol>
          {earned > 0 && <p className="ob-res-note"><b>+{formatNum(earned)} WINS</b></p>}
          <div className="ob-actions">
            <button type="button" className="ob-btn is-share" onClick={() => { track('oddball_share', { kind: 'endless' }); doShare(shareText, null); }}>
              SHARE
            </button>
            <button type="button" className="ob-btn is-endless" onClick={startEndless}>
              AGAIN
            </button>
            <button type="button" className="ob-btn is-daily" onClick={playDaily}>
              {run.done ? "TODAY'S 6" : "PLAY TODAY'S 6"}
            </button>
          </div>
          {shareNote && <p className="ob-share-note" role="status">{shareNote}</p>}
        </div>
      </div>
    );
  }

  // ---- PLAY / REVEAL ----
  const ask = listName ? askFor(listName) : '';
  const at = mode === 'daily' ? Math.min(run.rows.length - (phase === 'reveal' ? 1 : 0), DAILY_COUNT - 1) : 0;
  const rv = reveal;
  const markPct = rv && !rv.miss ? Math.round(rv.pct === null ? 45 : Math.min(0.995, rv.pct) * 100) : 0;
  const rarer = rv ? rarerThan(rv.pct) : null;
  return (
    <div className={`ob-root is-${phase}`} data-testid="oddball" data-phase={phase} data-mode={mode}>
      <div className="ob-top">
        {exitBtn}
        <span className="ob-day">{mode === 'daily' ? <>ODDBALL <b>#{today.day}</b></> : <>ODDBALL <b>ENDLESS</b></>}</span>
        <span className="ob-right">
          {mode === 'daily' ? (
            <span className="ob-dots" aria-label={`prompt ${at + 1} of ${DAILY_COUNT}`}>
              {Array.from({ length: DAILY_COUNT }, (_, i) => {
                const row = run.rows[i];
                const sc = row ? (row.key ? tierFor(priorPoints(row.pct)) : TIER.miss) : null;
                return <i key={i} className={i === at && phase === 'play' ? 'is-now' : ''} style={sc ? { background: sc.color } : undefined} />;
              })}
            </span>
          ) : (
            endless && (
              <span className="ob-lives" aria-label={`${endless.lives} lives`}>
                {Array.from({ length: ENDLESS_LIVES }, (_, i) => (
                  <img key={i} src={i < endless.lives ? '/fx/heart.webp' : '/fx/heart-empty.webp'} alt="" draggable="false" />
                ))}
                <b className="ob-run-total">{formatNum(endless.total)}</b>
              </span>
            )
          )}
          {audioSlot}
        </span>
      </div>

      <div className="ob-card" ref={cardRef}>
        <span className="ob-name-k">NAME A</span>
        <h1 className="ob-ask" data-testid="oddball-ask">{ask || '…'}</h1>
        <span className="ob-name-sub">NOBODY ELSE WILL SAY</span>
        <div className="ob-clock" aria-hidden="true">
          <span className="ob-clock-fill" ref={fillRef} />
        </div>
        <span className={`ob-secs${secs <= 5 && phase === 'play' ? ' is-low' : ''}`}>{phase === 'play' ? secs : ''}</span>
      </div>

      {phase === 'play' && (
        <form className="ob-form" onSubmit={submit} autoComplete="off">
          <input
            ref={inputRef}
            className="ob-input"
            data-testid="oddball-input"
            value={text}
            maxLength={48}
            disabled={!list}
            placeholder={loadErr ? 'COULD NOT LOAD — CHECK YOUR CONNECTION' : list ? 'TYPE YOUR ANSWER' : 'LOADING…'}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            onChange={(e) => {
              setText(e.target.value);
              if (msg) setMsg('');
            }}
          />
          <button type="submit" className="ob-go-btn" disabled={!list || !text.trim()}>
            GO
          </button>
        </form>
      )}
      {phase === 'play' && <p className={`ob-msg${msg ? ' is-on' : ''}`} role="status">{msg || 'RARER ANSWER = MORE POINTS'}</p>}

      {phase === 'reveal' && rv && (
        <button type="button" className="ob-reveal" onClick={advance} aria-label="Next prompt" data-testid="oddball-reveal" data-tier={rv.tier.id}>
          <span className="ob-reveal-stage">
            <img className="ob-burst" ref={burstRef} src={rv.tier.id === 'oddball' || rv.tier.id === 'legendary' ? '/fx/burst-win.webp' : '/fx/burst-ring.svg'} alt="" draggable="false" />
            <span className="ob-plate" ref={plateRef} style={{ background: rv.tier.color, color: rv.tier.ink }}>{rv.miss ? "TIME'S UP" : rv.tier.name}</span>
          </span>
          {!rv.miss && (
            <span className="ob-said">
              <b>{rv.display}</b>
              <span className="ob-pts" ref={ptsRef}>+{formatNum(rv.points)}</span>
            </span>
          )}
          {!rv.miss && (
            <span className="ob-strip" aria-hidden="true">
              {STRIP.map(([id, w]) => <i key={id} style={{ flexGrow: w, background: TIERS.find((t) => t.id === id).color }} />)}
              <span className="ob-mark" ref={markRef} style={{ left: `${markPct}%` }} />
            </span>
          )}
          {!rv.miss && (
            <span className="ob-rarer">{rarer === null ? 'OFF THE MAP — NOBODY RANKS IT' : rarer >= 1 ? `RARER THAN ${rarer}% OF ANSWERS` : 'THE ANSWER EVERYONE SAYS'}</span>
          )}
          {rv.cut && <span className="ob-cut" ref={cutRef}>{rv.miss ? 'YOU COULD HAVE SAID ' : 'A DEEPER CUT: '}<b>{rv.cut}</b></span>}
          <span className="ob-tap">TAP OR ENTER FOR NEXT</span>
        </button>
      )}
    </div>
  );
}
