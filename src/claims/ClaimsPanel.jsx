// ClaimsPanel.jsx — the REWARDS inbox (Andy oct2: non-game rewards are CLAIMED). Every pending
// claim with what it is and what it pays, a CLAIM per row and CLAIM ALL. Claiming pays through the
// labelled ledger (claims.js → grantWins), so the wins toast + the balance tick exactly as before —
// the difference is the player pressed the button.
import { useEffect, useRef, useState } from 'react';
import { useDialogFocus } from '../lib/useDialogFocus';
import { KitCloseButton } from '../components/kit/KitButton.jsx';
import '../components/kit/tokens.css';
import { claim, claimAll, claimAmount, CLAIM_KINDS } from '../progress/claims.js';
import { useClaims } from './useClaims.js';
import { formatNum } from '../format.js';
import { useCountUp } from '../hooks/useCountUp.js';
import { KIND_COLOUR } from './kindColour.js';
import './ClaimsPanel.css';

export { KIND_COLOUR };


export default function ClaimsPanel({ onClose, onReveal, onStats }) {
  const list = useClaims();
  const [paid, setPaid] = useState(null); // { key, wins } for the stamp after a claim
  const closeRef = useRef(null);
  const rootRef = useRef(null);
  useDialogFocus(rootRef); // Tab stays in the panel; focus returns to the tile that opened it
  useEffect(() => {
    if (closeRef.current) closeRef.current.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const total = list.reduce((a, c) => a + claimAmount(c), 0);
  const stamp = (wins) => setPaid({ key: Date.now(), wins });
  return (
    <div
      className="claims-overlay"
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Rewards to claim"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="claims-panel">
        <div className="claims-head">
          <h2 className="claims-title">REWARDS</h2>
          <KitCloseButton ref={closeRef} className="claims-close" onClick={onClose} ariaLabel="Close rewards" />
        </div>
        {list.length === 0 ? (
          <div className="claims-empty">ALL CLAIMED</div>
        ) : (
          <>
            <ul className="claims-list">
              {list
                .slice()
                .reverse()
                .map((c) => (
                  <li key={c.id} className="claims-row" style={{ '--k': KIND_COLOUR[c.kind] || '#FFE94A' }}>
                    <span className="claims-kind">{CLAIM_KINDS[c.kind] || 'REWARD'}</span>
                    <span className="claims-label">{c.label.replace(/^[A-Z ]+ — /, '')}</span>
                    <button
                      type="button"
                      className="claims-btn"
                      onClick={() => {
                        const r = claim(c.id);
                        if (r && claimAmount(r)) stamp(claimAmount(r));
                        if (r && (r.kind === 'layer' || r.kind === 'mark') && onReveal) onReveal(r);
                      }}
                    >
                      {c.kind === 'boost' && c.meta ? `START ×${c.meta.mult} · ${c.meta.min} MIN` : claimAmount(c) > 0 ? `CLAIM +${formatNum(claimAmount(c))}` : 'CLAIM'}
                    </button>
                  </li>
                ))}
            </ul>
            {list.length > 1 && (
              <button
                type="button"
                className="claims-all"
                onClick={() => {
                  const reveals = list.filter((c) => c.kind === 'layer' || c.kind === 'mark');
                  const r = claimAll();
                  if (r.wins) stamp(r.wins);
                  if (reveals.length && onReveal) onReveal(reveals[reveals.length - 1]);
                }}
              >
                CLAIM ALL{total > 0 ? ` +${formatNum(total)} WINS` : ''}
              </button>
            )}
          </>
        )}
        {/* Claims ride the STATS button (Andy oct2 A4), so Stats itself is one tap on from here. */}
        {onStats && (
          <button type="button" className="claims-to-stats" onClick={onStats}>
            OPEN STATS →
          </button>
        )}
        {paid && (
          <ClaimStamp key={paid.key} wins={paid.wins} />
        )}
      </div>
    </div>
  );
}

// THE PAY STAMP COUNTS (Andy oct3 #4): +0 → +N through THE one count-up, inside the stamp's own
// 1.7 s slam/hold/fade, so the player sees how much the claim was worth. Screen readers get the
// final amount once (role=status + label), not every frame of the count.
function ClaimStamp({ wins }) {
  const { shown } = useCountUp(wins, { from: 0, maxMs: 1300 });
  return (
    <div className="claims-stamp" role="status" aria-label={`+${formatNum(wins)} WINS`}>
      <span aria-hidden="true">+{formatNum(Math.round(shown))} WINS</span>
    </div>
  );
}
