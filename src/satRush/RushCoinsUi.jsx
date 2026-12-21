// RushCoinsUi.jsx — THE RUN'S COINS on the board (dec20): the +N pop on a right answer and the 4-item shop.
//
// COIN POP: ONE node for the whole run (pooled), replayed by a finite WAAPI transform/opacity one-shot each time a
// new pay lands (its id changes); will-change is on only while it plays. Reduced motion: the number shows, no flight.
// SHOP: a strip over the bottom of the card while the next word waits (the hook holds the loop a short beat, never
// for a choice). One tap buys and the run moves straight on; an item you can't afford is shown, disabled, with its
// price. Every button is >= 44px. Nothing loops at rest.
import { useEffect, useRef } from 'react';
import { formatNum } from '../format';
import './RushCoins.css';

const reduce = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function CoinPop({ pop, words = null }) {
  const ref = useRef(null);
  const id = pop ? pop.id : 0;
  useEffect(() => {
    const el = ref.current;
    if (!el || !id || reduce() || typeof el.animate !== 'function') return undefined;
    el.style.willChange = 'transform, opacity';
    const a = el.animate(
      [
        { transform: 'translate(-50%, 10px) scale(0.6)', opacity: 0 },
        { transform: 'translate(-50%, -6px) scale(1.15)', opacity: 1, offset: 0.25 },
        { transform: 'translate(-50%, -14px) scale(1)', opacity: 1, offset: 0.7 },
        { transform: 'translate(-50%, -30px) scale(1)', opacity: 0 },
      ],
      { duration: 900, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)', fill: 'forwards' }
    );
    a.onfinish = () => {
      el.style.willChange = '';
    };
    return () => {
      a.cancel();
      el.style.willChange = '';
    };
  }, [id]);
  return (
    <div ref={ref} className={`fr-coinpop${pop && pop.doubled ? ' doubled' : ''}${pop && pop.shield ? ' shield' : ''}`} aria-hidden="true" data-testid="fr-coinpop" data-id={id}>
      {pop ? (pop.shield ? (words && words.items.shield) || 'SHIELD' : `+${formatNum(pop.amount)}`) : ''}
      {/* the streak multiplier rides the pay it made (×2 and up) */}
      {pop && !pop.shield && pop.mult > 1 ? <small className="fr-coinpop-mult">×{pop.mult}</small> : null}
    </div>
  );
}

export function RushShop({ shop, coins, words, onBuy, onSkip = null, skipLabel = '' }) {
  if (!shop || !shop.open) return null;
  return (
    <div className="fr-shop" role="group" aria-label={words.shop}>
      <div className="fr-shop-head">
        <div className="fr-shop-purse">
          <b className="fr-shop-title">{words.shop}</b>
          <span className="fr-shop-coins">
            {formatNum(coins)} {words.label}
          </span>
        </div>
        {/* the way on without buying: the shop never stands between the player and the next word */}
        {onSkip && (
          <button type="button" className="fr-shop-skip" data-testid="fr-shop-skip" onClick={(e) => { e.stopPropagation(); onSkip(); }}>
            {skipLabel} <span aria-hidden="true">→</span>
          </button>
        )}
      </div>
      <div className="fr-shop-grid">
        {shop.items.map((it) => (
          <button
            key={it.id}
            type="button"
            className={`fr-shop-item fr-shop-${it.id}`}
            disabled={!it.affordable}
            data-item={it.id}
            onClick={(e) => {
              e.stopPropagation();
              onBuy(it.id);
            }}
          >
            <b className="fr-shop-name">{words.items[it.id]}</b>
            <span className="fr-shop-what">{words.what[it.id]}</span>
            <span className="fr-shop-price">{formatNum(it.price)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
