// LookStage.jsx — CUSTOMIZE's try-on (Andy nov4/nov6: the customize screen should feel like the game cards + gear cards).
// Your look as two real pieces dealt like a hand of cards (the patch-notes fan): your hero as a CARD in the frame, tilted
// back-left, and in front of it the big STICKER BADGE (AvatarFrame — what everyone sees next to your name) standing on a
// painted pedestal (public/cust/pedestal-v1.webp). Both are the real components, live.
// Motion: a switch (another frame / hero) deals the card in again and the badge LANDS (AvatarFrame's own act) — finite
// WAAPI one-shots, transform/opacity only, will-change only for the run, nothing at rest; reduced motion = still.
import { useEffect, useRef } from 'react';
import { heroById, CAST, castSrc } from './cast.js';
import HeroShowcase from './HeroShowcase.jsx';
import FramedCard from './FramedCard.jsx';
import AvatarFrame from './AvatarFrame.jsx';
import { reduceMotion } from '../lib/reduceMotion';
import './LookStage.css';

const DEAL = [
  { transform: 'translate(-14%, 6%) rotate(-10deg) scale(.86)', opacity: 0 },
  { transform: 'translate(2%, -2%) rotate(2deg) scale(1.04)', opacity: 1, offset: 0.65 },
  { transform: 'none', opacity: 1 },
];

/** One finite WAAPI run; will-change only while it plays. */
export function playOnce(el, frames, opts) {
  if (!el || !el.animate || reduceMotion()) return;
  el.style.willChange = 'transform, opacity';
  const a = el.animate(frames, { fill: 'none', ...opts });
  const off = () => { el.style.willChange = ''; };
  a.onfinish = off; a.oncancel = off;
}

/** @param hero the hero id · @param frame the frame being tried (null = none) · @param cheer bump to play the WIN pose (bought / worn) */
export default function LookStage({ hero, frame, cheer = 0, className = '' }) {
  const h = heroById(hero) || CAST[0];
  const deal = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    playOnce(deal.current, DEAL, { duration: 340, easing: 'cubic-bezier(.2,.8,.3,1.2)' });
  }, [frame, h.id]);
  const show = <HeroShowcase id={h.id} cheer={cheer} />;
  return (
    <div className={`lst skp-stage ${className}`} data-testid="look-stage" style={{ '--lst-c': h.color }}>
      <div className="lst-card"><div className="lst-deal" ref={deal}>
        {frame ? <FramedCard frame={frame} hero={h} className="lst-fc">{show}</FramedCard> : <div className="lst-bare">{show}</div>}
      </div></div>
      <div className="lst-front">
        <img className="lst-pedestal" src="/cust/pedestal-v1.webp" alt="" aria-hidden="true" draggable="false" />
        <AvatarFrame key={`${frame}-${h.id}`} preview={frame || null} src={castSrc(h.id, 'hero')} bg={h.color} className="skp-avatar lst-badge">
          <span className="lst-badge lst-plain" aria-hidden="true"><img src={castSrc(h.id, 'hero')} alt="" draggable="false" /></span>
        </AvatarFrame>
      </div>
    </div>
  );
}
