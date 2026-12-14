// GearsLockedPreview.jsx — what a tap on the padlocked GEARS teaser opens (dec13 first-ten-minutes pass: the tile only
// shook — a dead click — while the locked CHAIN card right next to it opens a preview of its gate). Same panel as the
// locked-mode preview (LockedPreviewDialog.css: flat panel, coloured border, hard shadow, Esc / ✕ / the scrim close),
// read-only, no button but close. SHOW, DON'T LIST: three real gear paintings fanned, then the gate as it really is —
// the path the player is closer to first (reveal.js gearsGate: a roll's worth of gems OR GEARS_LV, whichever comes
// first), with its progress, and the other path under it.
import { useCallback, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { KitCloseButton } from '../kit/KitButton.jsx';
import { formatNum } from '../../format';
import '../kit/tokens.css';
import '../LockedPreviewDialog.css';
import './GearsLockedPreview.css';

const ACCENT = '#2EFFE0'; // the GEARS tile's colour
const FAN = ['/gear/jackpot.webp', '/gear/kraken.webp', '/gear/firebird.webp'];

export default function GearsLockedPreview({ gate, onClose }) {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const close = useCallback(() => onCloseRef.current && onCloseRef.current(), []);

  // like LockedPreviewDialog: focus the panel, Escape closes — a LAYOUT effect, so an Escape pressed the instant the
  // panel shows is never lost
  useLayoutEffect(() => {
    panelRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  if (!gate) return null;
  const gemsRow = (
    <div className="glp-row" data-gate="gems" key="gems">
      <div className="glp-row-k">OPENS AT <b>{formatNum(gate.price)} GEMS</b></div>
      <div className="glp-bar" aria-hidden="true"><span className="glp-bar-fill" style={{ transform: `scaleX(${Math.min(1, gate.gems / gate.price)})` }} /></div>
      <div className="glp-row-v">{formatNum(gate.gems)} / {formatNum(gate.price)} · {gate.gemsToGo > 0 ? `${formatNum(gate.gemsToGo)} TO GO` : 'READY'}</div>
      <div className="glp-row-hint">GAMES PAY GEMS — A WIN PAYS THE MOST</div>
    </div>
  );
  const levelRow = (
    <div className="glp-row" data-gate="level" key="level">
      <div className="glp-row-k">OPENS AT <b>LV {formatNum(gate.gateLv)}</b></div>
      <div className="glp-bar" aria-hidden="true"><span className="glp-bar-fill" style={{ transform: `scaleX(${Math.min(1, (gate.level - 1) / Math.max(1, gate.gateLv - 1))})` }} /></div>
      <div className="glp-row-v">LV {formatNum(gate.level)} · {gate.levelsToGo > 0 ? `${formatNum(gate.levelsToGo)} TO GO` : 'READY'}</div>
    </div>
  );
  const [first, second] = gate.by === 'level' ? [levelRow, gemsRow] : [gemsRow, levelRow];

  return createPortal(
    <div className="lp-overlay" role="presentation">
      <div className="lp-scrim" onClick={close} />
      <div
        className="lp-panel glp-panel"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="GEARS — locked preview"
        data-testid="gears-preview"
        tabIndex={-1}
        style={{ borderColor: ACCENT }}
        onClick={(e) => e.stopPropagation()}
      >
        <KitCloseButton className="lp-close" onClick={close} ariaLabel="Close" />
        <div className="glp-fan" aria-hidden="true">
          {FAN.map((src, i) => (
            <img key={src} className={`glp-card glp-card-${i}`} src={src} width="256" height="256" alt="" draggable="false" decoding="async" />
          ))}
        </div>
        <div className="lp-name" style={{ color: ACCENT }}>GEARS</div>
        <div className="lp-rules">ROLL GEMS FOR A GEAR. WEAR IT AND IT BOOSTS YOUR WINS, XP OR GEMS.</div>
        <div className="glp-gate">
          {first}
          <div className="glp-or">OR</div>
          {second}
        </div>
      </div>
    </div>,
    document.body,
  );
}
