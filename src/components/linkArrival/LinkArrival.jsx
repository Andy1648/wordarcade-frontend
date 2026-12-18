// LinkArrival.jsx — the screen a cold visitor sees while a link's promise is on its way (dec12): JOINING ROOM KZRTB /
// XAVI CHALLENGED YOU / PAYMENT RECEIVED / CHECKOUT CANCELLED. It COVERS the menu (which App still renders underneath,
// off the live view — this never decides which screen is shown) until the room / race arrives, then App drops it.
// Every state has a way out. ONE finite entrance + finite "busy" dots; nothing loops at rest.
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { formatNum } from '../../format.js';
import { holdOpen, holdRelease, onCredited } from './arrivalHold.js';
import { arrivalCopy } from './arrival.js';
import { lazyWithReload } from '../../lib/chunkReload.js';
import './LinkArrival.css';

// the house KitButton (dec12 shop pass 3) is LAZY: this screen rides App's first paint (e2e/payload-budget.spec.js — a
// static import put the whole kit button into the homepage's first load, +21 KB) and only a handed-out link shows it
const KitButton = lazyWithReload(() => import('../kit/KitButton.jsx').then((m) => ({ default: m.KitButton })), 'KitButton');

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
  // the lazy kit button attaches after that effect ran: it takes the focus as it mounts
  const focusRef = useCallback((el) => { btnRef.current = el; if (el) el.focus({ preventScroll: true }); }, []);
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
        <Suspense fallback={<div className="la-actions is-wait" aria-hidden="true" />}>
        <div className="la-actions">
          {/* dec12 shop pass 3: the house KitButton (was a hand-made flat button) */}
          {primary ? <KitButton ref={focusRef} tone="yellow" className="la-btn" label={primary.label} labelSize={primary.label.length > 8 ? 24 : 30} width={250} onClick={primary.run} data-testid="link-arrival-go" /> : null}
          {/* PAYMENT RECEIVED has one way on: COLLECT is the menu (a second MENU button did the same thing) */}
          {arrival.kind === 'paid' ? null : (
            <KitButton ref={primary ? null : focusRef} tone="cyan" className="la-btn" label={pending ? 'BACK TO MENU' : 'MENU'} labelSize={pending ? 24 : 30} width={250} onClick={leave} data-testid="link-arrival-menu" />
          )}
        </div>
        </Suspense>
      </section>
    </div>
  );
}
