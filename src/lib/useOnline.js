// useOnline.js — is the browser online? Seeded from navigator.onLine, kept live by the online / offline events.
// The CREATE / JOIN connect label reads it, so a wait with no internet says NO INTERNET instead of WAKING THE SERVER
// (dec14 failure-state sweep, PR 899) and so does the menu's OFFLINE note (components/OfflineNote.jsx, dec29).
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
