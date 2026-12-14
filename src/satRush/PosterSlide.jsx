// PosterSlide.jsx — THE CASE CHANGE (dec10): the settled poster (its stamp still on it) slides off the desk to the
// left and the next one is dealt in from the right, so every word is a new case. It only moves the box the poster
// sits in: the new word is live from the moment it is served, and the hook (LEAVE_MS / ENTER_MS) owns the timing.
// Finite WAAPI, transform only, will-change for the run; REDUCE MOTION swaps the posters with no movement.
import { useLayoutEffect, useRef } from 'react';
import { reduceMotion } from '../lib/reduceMotion.js';
import { LEAVE_MS, ENTER_MS } from './useSatRushGame';

export default function PosterSlide({ leaving, wordNumber, onSkip, children }) {
  const ref = useRef(null);
  const shown = useRef(0); // the last word dealt: word 1 is under the count-in's sheet, so it never slides

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduceMotion() || typeof el.animate !== 'function') return undefined;
    let a = null;
    if (leaving) {
      a = el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-108%) rotate(-1.5deg)' }], {
        duration: LEAVE_MS,
        easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)',
        fill: 'forwards',
      });
    } else if (shown.current && shown.current !== wordNumber) {
      a = el.animate(
        [
          { transform: 'translateX(108%) rotate(1.5deg)', easing: 'cubic-bezier(0.15, 0.8, 0.3, 1)' },
          { transform: 'translateX(-1%) rotate(0deg)', offset: 0.78 },
          { transform: 'translateX(0)' },
        ],
        { duration: ENTER_MS },
      );
    }
    shown.current = wordNumber;
    if (!a) return undefined;
    el.style.willChange = 'transform';
    const anim = a;
    const rest = () => {
      el.style.willChange = '';
    };
    if (!leaving) anim.onfinish = rest;
    return () => {
      rest();
      anim.cancel();
    };
  }, [leaving, wordNumber]);

  return (
    <div className="sr-slide" ref={ref} onClick={onSkip || undefined}>
      {children}
    </div>
  );
}
