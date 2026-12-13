// LinkArrival.jsx — the screen a cold visitor sees while a link's promise is on its way (dec12): JOINING ROOM KZRTB /
// XAVI CHALLENGED YOU / PAYMENT RECEIVED / CHECKOUT CANCELLED. It COVERS the menu (which App still renders underneath,
// off the live view — this never decides which screen is shown) until the room / race arrives, then App drops it.
// Every state has a way out. ONE finite entrance + finite "busy" dots; nothing loops at rest.
import { useEffect, useRef, useState } from 'react';
import { formatNum } from '../../format.js';
import { holdOpen, holdRelease, onCredited } from './arrivalHold.js';
import { arrivalCopy } from './arrival.js';
import './LinkArrival.css';

export default function LinkArrival({ arrival, onDismiss, onShop }) {
  const btnRef = useRef(null);
  const paid = arrival?.kind === 'paid';
  const [gems, setGems] = useState(0);
  // PAYMENT RECEIVED holds the gem fly until COLLECT (arrivalHold.js), and prints the amount once the credit lands
  useEffect(() => {
    if (!paid) return undefined;
    holdOpen();
    const off = onCredited(setGems);
    return () => { off(); holdRelease(); };
  }, [paid]);
  const base = arrivalCopy(arrival);
  const copy = base && paid && gems > 0 ? { ...base, plate: `+${formatNum(gems)} GEMS`, line: 'COLLECT SENDS THEM TO YOUR WALLET' } : base;
  useEffect(() => { btnRef.current?.focus({ preventScroll: true }); }, [arrival?.kind, arrival?.error]);
  if (!copy) return null;
  const pending = copy.busy;
  // a pending join / race is LEFT by a full navigation home (App's cancel rule: a late room_update must never pull a
  // visitor who walked away back into a room); everything else just closes the screen
  const leave = () => { if (pending) window.location.assign('/'); else onDismiss?.(); };
  const primary = arrival.kind === 'paid'
    ? { label: 'COLLECT', run: onDismiss }
    : arrival.kind === 'cancelled'
      ? { label: 'BACK TO SHOP', run: () => { onDismiss?.(); onShop?.(); } }
      : null;
  return (
    <div className={`la la--${copy.tone}`} role={arrival.error ? 'alert' : 'status'} aria-live="polite" data-testid="link-arrival" data-kind={arrival.kind} data-state={arrival.error ? 'error' : pending ? 'pending' : 'done'}>
      <section className="la-card">
        <p className="la-kicker">{copy.kicker}</p>
        <h1 className="la-title">{copy.title}</h1>
        {copy.plate ? <p className="la-plate" data-testid="link-arrival-plate">{copy.plate}</p> : null}
        <p className="la-line">{copy.line}</p>
        {pending ? <span className="la-dots" aria-hidden="true"><i /><i /><i /></span> : null}
        <div className="la-actions">
          {primary ? <button ref={btnRef} type="button" className="la-btn la-btn--go" onClick={primary.run} data-testid="link-arrival-go">{primary.label}</button> : null}
          {/* PAYMENT RECEIVED has one way on: COLLECT is the menu (a second MENU button did the same thing) */}
          {arrival.kind === 'paid' ? null : (
            <button ref={primary ? null : btnRef} type="button" className="la-btn la-btn--menu" onClick={leave} data-testid="link-arrival-menu">{pending ? 'BACK TO MENU' : 'MENU'}</button>
          )}
        </div>
      </section>
    </div>
  );
}
