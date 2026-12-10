// oddball/stage.jsx — what the solo game and the versus screen share: the world behind everything (useWorld), the answer
// bar, and the landing card. The words sit on the canvas as plain DOM (selectable, readable, focusable).
import { useEffect, useRef } from 'react';
import { createWorld } from './world.js';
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
    const fit = () => w.resize(root.clientWidth, root.clientHeight, root.getBoundingClientRect().width / Math.max(1, root.clientWidth));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(root);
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

/** The bar at the bottom: one line of feedback, the field, one button (FIRE / BOUNCE / NEXT). */
export function AnswerBar({ barRef, inputRef, goRef, phase, text, onText, onSubmit, msg, bad, placeholder, go, locked = false }) {
  const off = phase === 'reveal' || locked;
  return (
    <form className="ob-foot" onSubmit={onSubmit} autoComplete="off">
      <p className={`ob-msg${bad ? ' is-bad' : ''}`} role="status">{msg}</p>
      <div className={`ob-bar${phase === 'reveal' ? ' is-next' : ''}`} ref={barRef}>
        <input
          ref={inputRef}
          className="ob-input"
          data-testid="oddball-input"
          value={text}
          maxLength={48}
          placeholder={placeholder}
          aria-label="Your answer"
          tabIndex={off ? -1 : 0}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          onChange={(e) => onText(e.target.value)}
        />
        {go && <button type="submit" ref={goRef} className={`ob-btn ob-go${phase === 'fly' ? ' is-bounce' : ''}`} disabled={locked}>{go}</button>}
      </div>
    </form>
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

export const bouncesText = (n) => `${n} bounce${n === 1 ? '' : 's'}`;
