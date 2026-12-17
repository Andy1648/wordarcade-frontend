// src/hooks/useEscBack.js — Esc takes the screen's way back (dec15 back/close sweep 2). Every menu screen and popup
// already closed on Esc; CREATE (name) and JOIN (rooms) were the two full screens that ignored it. A popup open on top
// (any aria-modal dialog) keeps Esc for itself, and a key the page already handled (defaultPrevented) is left alone.
import { useEffect, useRef } from 'react';

export default function useEscBack(onBack, active = true) {
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.repeat || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (typeof back.current === 'function') back.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}
