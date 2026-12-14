// CreditsScreen.jsx
// A standalone credits / attribution page reached from the homepage. For now it
// just carries the background-music attribution (required by CC BY-SA 4.0), but
// it's the place to list any future third-party assets too.
import './CreditsScreen.css';
import { KitBackButton } from './kit/KitButton.jsx';
import './kit/tokens.css';
import { useRef } from 'react';
import { useDialogFocus } from '../lib/useDialogFocus';

export default function CreditsScreen({ onBack }) {
  // Keyboard: Escape goes back (like every other overlay), Tab stays on the page, focus lands on BACK.
  const rootRef = useRef(null);
  useDialogFocus(rootRef, { onEscape: onBack, focusOnOpen: true });
  return (
    <div className="credits-wrap" ref={rootRef}>
      <div className="credits-box">
        <KitBackButton label="BACK" ariaLabel="Back to menu" className="credits-back-btn" onClick={onBack} />

        <div className="credits-title">CREDITS</div>

        <div className="credits-section">
          <div className="credits-section-label">MADE BY</div>
          <div className="credits-creator">NoBuffCookies</div>
          <div className="credits-creator-name">Andy Wang</div>
        </div>

        <div className="credits-section">
          <div className="credits-section-label">MUSIC</div>
          <a
            className="credits-link"
            href="https://www.youtube.com/watch?v=ulfoU2MziOc"
            target="_blank"
            rel="noopener noreferrer"
          >
            LEMMiNO — Firecracker
          </a>
          <div className="credits-detail">CC BY-SA 4.0</div>
        </div>

        {/* nov4: the privacy policy + terms (static pages in public/ — Google's OAuth review needs them reachable): one quiet
            row under the boxes, not a third box (a box made the panel scroll on a 1280x600 laptop) */}
        <nav className="credits-legal" aria-label="Legal">
          <a className="credits-legal-link" href="/privacy" data-testid="credits-privacy">PRIVACY</a>
          <a className="credits-legal-link" href="/terms" data-testid="credits-terms">TERMS</a>
        </nav>
      </div>
    </div>
  );
}
