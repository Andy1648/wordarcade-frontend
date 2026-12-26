// XpPop.jsx — the "+N XP" pop on EVERY accepted CHAIN / FUSE word (dec25 addictiveness audit #2: the gem drop was the
// only per-word number, so most words showed none). ONE pooled node inside the input field (already positioned), its
// text written directly and replayed with a finite WAAPI transform/opacity one-shot; will-change only for the run.
// popXp(n) is pure writes — no layout reads, no React render per word.
import { memo, useEffect, useRef } from 'react';
import { formatNum } from '../format';

const subs = new Set();
/** Pop "+N XP" on the mounted field (a no-op when nothing is mounted or n is 0). */
export function popXp(n) {
  if (!(n > 0)) return;
  for (const fn of subs) fn(n);
}

const FRAMES = [
  { opacity: 0, transform: 'translate(0, 6px) scale(0.5) rotate(8deg)' },
  { opacity: 1, transform: 'translate(0, -6px) scale(1.15) rotate(-4deg)', offset: 0.2 },
  { opacity: 1, transform: 'translate(0, -9px) scale(1) rotate(0deg)', offset: 0.36 },
  { opacity: 1, transform: 'translate(0, -12px) scale(1) rotate(0deg)', offset: 0.72 },
  { opacity: 0, transform: 'translate(0, -20px) scale(0.92) rotate(0deg)' },
];
const STILL = [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }];

export const XpPop = memo(function XpPop() {
  const ref = useRef(null);
  const anim = useRef(null);
  useEffect(() => {
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const play = (n) => {
      const el = ref.current;
      if (!el) return;
      el.textContent = `+${formatNum(Math.round(n))} XP`;
      if (anim.current) { try { anim.current.cancel(); } catch { /* gone */ } }
      if (typeof el.animate !== 'function') return;
      el.style.willChange = 'transform, opacity';
      const a = el.animate(reduced ? STILL : FRAMES, { duration: 700, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'none' });
      anim.current = a;
      const clear = () => { if (anim.current === a) { el.style.willChange = ''; anim.current = null; } };
      a.finished.then(clear, clear);
    };
    subs.add(play);
    return () => { subs.delete(play); if (anim.current) { try { anim.current.cancel(); } catch { /* gone */ } } };
  }, []);
  return <span ref={ref} className="solo-xp-pop" aria-hidden="true" />;
});
