// OfflineNote.jsx — the menu's NEEDS INTERNET status (feat/offline), now IN the menu's own layout.
// It used to be a position:fixed pill App mounted over the menu (bottom-centre, its own coordinates): at
// 1366x625 / 1920x743 it lay on the CHAIN / FUSE cards and on the phone on the UPGRADES / GEARS rail — the
// orphan-fixed-UI trap CLAUDE.md names. It now JOINS a cluster: the desktop menu's bottom-right extras
// (CREDITS · live room) and, on the phone, the slot above the mode list. Same copy, same orange status card.
// Seeded from navigator.onLine, kept live by the online / offline events (useOnline, shared with the
// CREATE / JOIN connect label so a wait with no internet says so instead of WAKING THE SERVER).
import { useEffect, useState } from 'react';

export function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

// `short` (the phone): one line fewer, so the five mode rows still fit under it on a 390x844 phone.
export default function OfflineNote({ className = '', short = false }) {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className={`offline-note ${className}`.trim()} data-testid="offline-note">
      <span className="offline-note-k">OFFLINE</span>
      <span className="offline-note-t">{short ? 'WORD BOMB & BLITZ NEED INTERNET. SOLO STILL PLAYS.' : 'CHAIN, FUSE & SAT RUSH STILL PLAY. WORD BOMB & CATEGORY BLITZ NEED INTERNET.'}</span>
    </div>
  );
}
