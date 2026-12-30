// OfflineNote.jsx — the menu's OFFLINE status (dec29), IN the menu's own layout.
// It used to be a position:fixed pill App.jsx mounted bottom-centre over the menu with its own coordinates (the
// orphan-fixed-UI trap CLAUDE.md names): offline it lay on the CHAIN / FUSE / RACE cards on a PC and on the UPGRADES /
// GEARS rail on a phone. Now it JOINS a cluster: the paged desktop's right column under OPEN ROOMS (≥ 1200), the
// bottom-right extras cell under that, and on the phone the slot above the mode list. Online it renders nothing, so
// the menu neither moves nor scrolls. Static — no motion.
import { useOnline } from '../lib/useOnline.js';

// `short` (the phone): fewer lines, so the mode list keeps its room.
export default function OfflineNote({ className = '', short = false }) {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className={`offline-note ${className}`.trim()} data-testid="offline-note">
      <span className="offline-note-k">OFFLINE</span>
      <span className="offline-note-t">
        {short ? 'WORD BOMB & BLITZ NEED INTERNET. SOLO MODES STILL PLAY.' : 'CHAIN, FUSE & SAT RUSH STILL PLAY. WORD BOMB & CATEGORY BLITZ NEED INTERNET.'}
      </span>
    </div>
  );
}
