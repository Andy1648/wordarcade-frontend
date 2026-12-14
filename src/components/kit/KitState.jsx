// KitState.jsx — THE empty / loading / error card (dec12, "every empty, loading and error state
// house-styled, centred in its space, not a tiny line of monospace"). One look everywhere a list or a
// panel has nothing to show yet: a flat panel with a coloured outline + hard shadow, a Bungee title, one
// short line, and at most one action (RETRY / CREATE …) that is a real ≥ 44px button.
//   kind  loading (cyan, three dots) · empty (yellow) · error (orange, role=alert)
// It centres itself in whatever box holds it (the host gives the space; the card never sets a position).
// Motion: one finite entrance pop + the loading dots' FINITE bounce (≈ 18 s, then they rest). No loops.
import './tokens.css';
import './KitState.css';

export default function KitState({ kind = 'empty', title, line, action, onAction, actionDisabled = false, compact = false, className = '', testId }) {
  return (
    <div
      className={`kstate kstate--${kind}${compact ? ' kstate--compact' : ''}${className ? ` ${className}` : ''}`}
      role={kind === 'error' ? 'alert' : 'status'}
      aria-busy={kind === 'loading' || undefined}
      data-state={kind}
      data-testid={testId}
    >
      <div className="kstate-card">
        {kind === 'loading' ? <span className="kstate-dots" aria-hidden="true"><i /><i /><i /></span> : null}
        <div className="kstate-title">{title}</div>
        {line ? <p className="kstate-line">{line}</p> : null}
        {action ? (
          <button type="button" className="kstate-btn" onClick={onAction} disabled={actionDisabled}>{action}</button>
        ) : null}
      </div>
    </div>
  );
}
