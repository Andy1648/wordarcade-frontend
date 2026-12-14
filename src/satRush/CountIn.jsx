// CountIn.jsx — THE 3-2-1 before word 1 (dec10, Andy: "have like a 3,2,1 or like some transition in between or it
// loses its feel"). A fresh sheet lies over the page; 3, 2, 1 are stamped on it in ink, each with the mode's
// off-register screentone plate sliding in behind, then the sheet is pulled up off the first poster — the same
// printing-press language as the LANGUAGE rushes' screen change (press.js).
//
// The hook owns the clock (useSatRushGame startCount / endCount): this only draws `count` ({ n, label } | null). One
// node, always mounted, never keyed; finite WAAPI one-shots on transform + opacity; will-change only while it plays.
// REDUCE MOTION keeps the numbers and drops the movement.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { reduceMotion } from '../lib/reduceMotion.js';

export const PULL_MS = 240; // the same landing time as a new poster (ENTER_MS): the clue clock waits for it

export default function CountIn({ count, onSkip }) {
  const root = useRef(null);
  const num = useRef(null);
  const plate = useRef(null);
  const n = count ? count.n : 0;
  const label = useRef('');
  if (count) label.current = count.label;

  // the capture stamp's lettering is first used a second into word 1: fetch it now, so it never punches in a fallback
  useEffect(() => {
    if (document.fonts && document.fonts.load) document.fonts.load('64px Bangers').catch(() => {});
  }, []);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const still = reduceMotion() || typeof el.animate !== 'function';
    if (n > 0) {
      el.dataset.state = 'on';
      num.current.textContent = String(n);
      plate.current.textContent = String(n);
      if (still) return undefined;
      num.current.style.willChange = 'transform, opacity';
      plate.current.style.willChange = 'transform, opacity';
      const a = num.current.animate(
        [
          { transform: 'scale(1.9)', opacity: 0, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
          { transform: 'scale(0.94)', opacity: 1, offset: 0.55 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 260, fill: 'both' },
      );
      const b = plate.current.animate(
        [
          { transform: 'translate(-34px, -22px)', opacity: 0, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
          { transform: 'translate(-9px, -8px)', opacity: 1 },
        ],
        { duration: 240, delay: 110, fill: 'both' },
      );
      return () => {
        a.cancel();
        b.cancel();
      };
    }
    if (el.dataset.state !== 'on') return undefined;
    num.current.style.willChange = '';
    plate.current.style.willChange = '';
    if (still) {
      el.dataset.state = 'idle';
      return undefined;
    }
    el.dataset.state = 'out';
    el.style.willChange = 'transform';
    const pull = el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-103%)' }], {
      duration: PULL_MS,
      easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)',
      fill: 'both',
    });
    const rest = () => {
      el.dataset.state = 'idle';
      el.style.willChange = '';
      pull.cancel();
    };
    pull.onfinish = rest;
    return rest;
  }, [n]);

  return (
    <div className="sr-count" ref={root} data-state="idle" onClick={onSkip} role="timer" aria-hidden={n === 0}>
      <div className="sr-count-num">
        <span className="sr-count-plate" ref={plate} aria-hidden="true" />
        <span className="sr-count-digit" ref={num} />
      </div>
      <div className="sr-count-label">{label.current}</div>
    </div>
  );
}
