// oddball/stage.jsx — what the solo game and the versus screen share: the world behind everything (useWorld), the top
// line, the answer bar with its ONE button, the pause card, the landing card and the rows of the end card. The words sit
// on the canvas as plain DOM (selectable, readable, focusable).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createWorld } from './world.js';
import { loadList } from './lists.js';
import { reduceMotion, onReduceMotionChange } from '../lib/reduceMotion.js';
import { kitPlay } from '../components/kit/motion.js';
import { formatNum } from '../format';

const POP = [
  { transform: 'scale(1.4)', opacity: 0 },
  { transform: 'scale(0.96)', opacity: 1, offset: 0.7 },
  { transform: 'scale(1)', opacity: 1 },
];
const SHAKE = [{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }];
export const pop = (el) => el && kitPlay(el, POP, { duration: 240, easing: 'ease-out' });
export const shake = (el) => el && kitPlay(el, SHAKE, { duration: 180 });
export const fmtM = (m) => `${formatNum(Math.max(0, Math.round(m || 0)))} m`;

// Where the words are, told to the world so nothing is drawn under them. offset* and not the rect: an entrance that is
// still scaling must not count.
function tellCover(root, world) {
  const box = (e, roof) => ({ x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight, roof });
  world.setCover([
    ...[...root.querySelectorAll('.ob-prompt, .ob-live, .ob-card')].map((e) => box(e, true)),
    ...[...root.querySelectorAll('.ob-vs, .ob-foot')].map((e) => box(e, false)),
  ]);
}
/** Measure again when the words on top change. `words` = what decides them (phase, the word). */
export function useCover(rootRef, world, words) {
  useLayoutEffect(() => {
    if (rootRef.current && world.current) tellCover(rootRef.current, world.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, words);
}

/**
 * One world per screen. `on` = { land(id, n), distance(metres), bonk() }, read live from a ref so the world never holds
 * a stale handler. The canvas is sized by a ResizeObserver on the root: the keyboard, a rotate and a resize all arrive
 * there, and nothing is measured per frame.
 */
export function useWorld(rootRef, canvasRef, on) {
  const world = useRef(null);
  const live = useRef(on);
  live.current = on;
  useEffect(() => {
    const w = createWorld(canvasRef.current, {
      calm: reduceMotion(),
      onLand: (id, n) => live.current.land && live.current.land(id, n),
      onDistance: (m) => live.current.distance && live.current.distance(m),
      onBonk: () => live.current.bonk && live.current.bonk(),
    });
    world.current = w;
    const root = rootRef.current;
    const fit = () => {
      w.resize(root.clientWidth, root.clientHeight, root.getBoundingClientRect().width / Math.max(1, root.clientWidth));
      tellCover(root, w);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(root);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => world.current === w && tellCover(root, w)); // the pixel face changes every height
    const off = onReduceMotionChange((v) => w.setCalm(v));
    return () => {
      off();
      ro.disconnect();
      w.destroy();
      world.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return world;
}

/** What a refused answer says: short enough for one line on a small phone. */
export const notListed = (w) => `"${w.length > 14 ? `${w.slice(0, 13)}…` : w}" isn't on the list`;

/** The top line: leave / pause on the left, how far in the middle (the world writes it), sound on the right. */
export function TopBar({ left, odoRef = null, children = null, audio }) {
  return (
    <div className="ob-top">
      {left || <span />}
      <span className="ob-run">
        {odoRef && <b ref={odoRef} className="ob-odo" data-testid="oddball-odo" />}
        {children}
      </span>
      <span className="ob-audio">{audio}</span>
    </div>
  );
}

// The way out wears the solo modes' MENU pill (solo/SoloExit.jsx): "← MENU" on the title ("← LEAVE" in a room), the pause bars mid-run.
export function IconButton({ icon, label, onClick }) {
  return (
    <button type="button" className="ob-back" onClick={onClick} aria-label={label}>
      {icon === 'pause' ? (
        <svg viewBox="0 0 18 18" aria-hidden="true"><rect x="3" y="2" width="4" height="14" rx="1" /><rect x="11" y="2" width="4" height="14" rx="1" /></svg>
      ) : (
        <>
          <span aria-hidden="true">←</span>
          <span aria-hidden="true">{icon === 'leave' ? 'LEAVE' : 'MENU'}</span>
        </>
      )}
    </button>
  );
}

/** One square per prompt, filled with the tier you hit: the share grid, as you play it. */
export function Pips({ tiers, at, count }) {
  return (
    <span className="ob-pips" role="img" aria-label={`Prompt ${at < 0 ? tiers.length : at + 1} of ${count}`}>
      {Array.from({ length: count }, (_, i) => {
        const t = tiers[i];
        return <i key={i} className={!t && i === at ? 'is-on' : ''} style={t ? { background: t.id === 'common' ? '#b7a6d4' : t.deep } : undefined} />;
      })}
    </span>
  );
}

/**
 * What the one button does RIGHT NOW: empty box = SKIP, typed = FIRE / BOUNCE, a near miss on offer = YES. `spent` = the
 * bounce is used (or the shot was a dud), so there is nothing left to type.
 */
export function goLabel({ phase, text, sure, spent }) {
  const t = text.trim();
  if (!t || (phase === 'fly' && spent)) return 'SKIP';
  if (sure && sure === t) return 'YES';
  return phase === 'fly' ? 'BOUNCE' : 'FIRE';
}

/**
 * The bar at the bottom: one line of feedback, the clock, the field, ONE button. onSubmit(byKey): byKey = Enter in the
 * field, so an Enter on an empty box can hint and never skip. Pressing the button keeps the field's focus, so a phone's
 * keyboard stays up. keepOpen (a room): the hidden field keeps the keyboard through the card too, because the next prompt
 * starts by itself and a phone only raises a keyboard on a tap.
 */
export function AnswerBar({ barRef, inputRef, goRef, phase, text, onText, onSubmit, msg, bad, placeholder, go, clock = null, spent = false, keepOpen = false }) {
  const byKey = useRef(false);
  const noField = phase === 'reveal' || spent;
  const keepFocus = (e) => {
    byKey.current = false;
    if (keepOpen || phase !== 'reveal') e.preventDefault();
  };
  return (
    <form
      className="ob-foot"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        const k = byKey.current;
        byKey.current = false;
        onSubmit(k);
      }}
    >
      <p className={`ob-msg${bad ? ' is-bad' : ''}`} role="status">{msg}</p>
      <div className={`ob-bar${noField ? ' is-next' : ''}`} ref={barRef}>
        {clock !== null && <span className={`ob-clock${clock <= 5 ? ' is-low' : ''}`} role="timer" aria-label={`${clock} seconds left`}>{clock}</span>}
        <input
          ref={inputRef}
          className="ob-input"
          data-testid="oddball-input"
          value={text}
          maxLength={48}
          placeholder={placeholder}
          aria-label="Your answer"
          tabIndex={noField ? -1 : 0}
          readOnly={noField && !keepOpen}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          onKeyDown={(e) => { byKey.current = e.key === 'Enter'; }}
          onChange={(e) => { if (!noField) onText(e.target.value); }}
        />
        {go && (
          <button
            type="submit"
            ref={goRef}
            data-testid="oddball-go"
            className={`ob-btn ob-go${go === 'SKIP' ? ' is-pale' : go === 'BOUNCE' ? ' is-pink' : ''}`}
            onPointerDown={keepFocus}
            onMouseDown={keepFocus}
          >
            {go}
          </button>
        )}
      </div>
    </form>
  );
}

/** Over everything, solid: a paused prompt can't be read as free thinking time. */
export function PauseCard({ title, text, onResume, onLeave }) {
  const keep = useRef(null);
  useEffect(() => { if (keep.current) keep.current.focus(); }, []);
  return (
    <div className="ob-pause" role="dialog" aria-modal="true" aria-label={title}>
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
        <button type="button" ref={keep} className="ob-btn" onClick={onResume}>KEEP PLAYING</button>
        <button type="button" className="ob-btn is-pale" onClick={onLeave}>LEAVE</button>
      </div>
    </div>
  );
}

// what the reject log takes: up to three plain words (telemetry/rejectLog.js)
const LOGGABLE = /^[a-z]{2,15}( [a-z]{1,15}){0,2}$/;
const plain = (w) => String(w).normalize('NFD').replace(/[^a-zA-Z\s-]/g, '').replace(/[\s-]+/g, ' ').trim().toLowerCase();
/** A refused answer, logged against its list. A SHOULD COUNT vote goes in under its own heading, so it isn't deduped away. */
export function logReject(word, listName, vote = false) {
  import('../telemetry/rejectLog.js').then((m) => m.noteReject(plain(word), 'blitz', vote ? `${listName} (should count)` : listName)).catch(() => {});
}

/** The answers we refused this run: one tap says it should have counted. misses: [{ word, list }]. */
export function MissList({ misses }) {
  const [sent, setSent] = useState(() => new Set());
  const list = misses.filter((m) => LOGGABLE.test(plain(m.word))).slice(-3);
  if (!list.length) return null;
  return (
    <div className="ob-miss">
      {list.map((m) => (
        <div key={`${m.list} ${m.word}`}>
          <span>We said no to <b>{m.word}</b></span>
          <button
            type="button"
            className="ob-mini"
            disabled={sent.has(m.word)}
            onClick={() => {
              logReject(m.word, m.list, true);
              setSent((s) => new Set(s).add(m.word));
            }}
          >
            {sent.has(m.word) ? 'SENT' : 'SHOULD COUNT'}
          </button>
        </div>
      ))}
    </div>
  );
}

/** One prompt on the end card. Tap it: what everybody says, and the rarest. */
export function ResultRow({ color, title, got, sub, listName }) {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(false);
  const toggle = () => {
    setOpen((o) => !o);
    if (!list) loadList(listName).then(setList).catch(() => {});
  };
  return (
    <li style={{ '--z': color }}>
      <button type="button" className="ob-row" aria-expanded={open} onClick={toggle}>
        <b>{title}</b>
        <em>{fmtM(got)}</em>
        <span>{sub}</span>
        {open && list && (
          <span className="ob-more">
            Everyone says: {list.d.slice(0, 3).join(', ')}
            <br />
            Rarest: {list.d.slice(Math.max(0, list.n - 3), list.n).join(', ')}
          </span>
        )}
      </button>
    </li>
  );
}

/** THE LANDING: tier, distance, the word, how rare it was, and what would have gone further. */
export function LandingCard({ tier, bonk = false, got, word, why, extra }) {
  const ref = useRef(null);
  useEffect(() => { pop(ref.current); }, []);
  return (
    <div className="ob-card" ref={ref} role="status" data-testid="oddball-reveal" data-tier={tier.id} data-bonk={bonk ? '1' : undefined}>
      <span className="ob-tier" style={{ background: bonk ? '#e0352b' : tier.deep }}>{bonk ? 'BONK!' : tier.id === 'miss' ? 'DUD' : tier.name}</span>
      <span className="ob-dist">+{fmtM(got)}</span>
      <span className="ob-word">{word}</span>
      <span className="ob-why">{why}</span>
      {extra && <span className="ob-extra">{extra}</span>}
    </div>
  );
}

/** "Rarer than 83% of answers." — the honest line under a landing. */
export function whyLine({ points, rarer }) {
  if (!points) return 'The cannon went pfft.';
  if (points >= 100) return 'Almost nobody says that one.';
  if (rarer === null || rarer === undefined) return 'A proper deep cut.';
  if (rarer < 1) return 'The one everybody says.';
  return `Rarer than ${rarer}% of answers.`;
}
