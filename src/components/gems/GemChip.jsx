// GemChip.jsx — the EAGER half of GEMS on screen: the icon, the live balance hook and the icon + count. The menu
// (MenuXp / MobileMenu / Homepage) imports only this, so the index chunk carries the chip and nothing else; the
// end-of-game line and the GEM POP live in Gems.jsx (lazy with the game screens). PAYLOAD SPLIT, PR #194.
// ART VS MOTION: the gem is a real asset (/art/gems/gem.svg). Nothing here moves.
import { memo, useLayoutEffect, useState } from 'react';
import { formatNum } from '../../format';
import { getGems, subscribeGems } from '../../progress/gemsCore';
import './GemChip.css';

export const GEM_SRC = '/art/gems/gem.svg';

/** The gem asset, decorative. */
export const GemIcon = memo(function GemIcon({ size = 18, className = '' }) {
  return <img className={`gem-icon ${className}`.trim()} src={GEM_SRC} width={size} height={size} alt="" aria-hidden="true" draggable="false" />;
});

/** The live gems balance (every grant / spend tells it). */
export function useGems() {
  const [gems, setGems] = useState(getGems);
  // a LAYOUT effect that re-reads on subscribe (dec17 fix/layout-shift): a game pays its result in its own layout effect, in
  // the commit that mounts the results card - after this hook's first read, before a passive subscribe. The card's GEMS
  // wallet then painted the old balance and grew a beat later (390x844: 0 -> 110 wrapped the corner row, the card fell 42px).
  useLayoutEffect(() => {
    setGems(getGems());
    return subscribeGems(setGems);
  }, []);
  return gems;
}

/** Icon + count (formatNum). */
export function GemCount({ value, size = 18, className = '', label = true }) {
  const v = Number.isFinite(value) ? value : 0;
  return (
    <span className={`gem-count ${className}`.trim()} data-gems={v} aria-label={label ? `${formatNum(v)} gems` : undefined}>
      <GemIcon size={size} />
      <span className="gem-count-num" aria-hidden={label ? 'true' : undefined}>{formatNum(v)}</span>
    </span>
  );
}
