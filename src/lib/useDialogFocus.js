// useDialogFocus — the keyboard contract every modal overlay keeps (dec14 keyboard-only audit:
// Chromebook players tab around without a mouse).
//
//   * Tab / Shift+Tab stay INSIDE the dialog. Without it, Tab walked off the locked-preview panel,
//     the claims panel and the daily wheel onto menu buttons hidden under the scrim — a focus ring
//     nobody could see, on a control the player could then "press" blind.
//   * Closing gives focus BACK to whatever opened the dialog (the game card, the rail button), so a
//     keyboard player lands where they were instead of at the top of the document.
//   * Optional onEscape for dialogs that have no Escape handler of their own.
//
// Only the TOP dialog acts (a stack), so a panel opened over another keeps the keys to itself.
// Pure DOM: no layout reads at rest, listeners only while a dialog is mounted.
import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const stack = [];

/** The keyboard-reachable controls inside root, in DOM (= tab) order. */
export function focusables(root) {
  if (!root) return [];
  return Array.from(root.querySelectorAll(FOCUSABLE)).filter((el) => (
    !el.disabled
    && el.getAttribute('aria-hidden') !== 'true'
    && !el.closest('[inert]')
    && el.getClientRects().length > 0
  ));
}

export function useDialogFocus(ref, { onEscape, focusOnOpen = false, enabled = true, trap = true } = {}) {
  const escRef = useRef(onEscape);
  escRef.current = onEscape;
  // The opener is read at FIRST RENDER: a dialog that focuses itself in a layout effect has already
  // taken focus by the time a plain effect runs.
  const openerRef = useRef(undefined);
  if (openerRef.current === undefined && typeof document !== 'undefined') {
    const a = document.activeElement;
    openerRef.current = a && a !== document.body ? a : null;
  }
  useEffect(() => {
    if (!enabled) return undefined;
    const token = { ref };
    stack.push(token);
    const opener = openerRef.current;
    const root = ref.current;
    if (focusOnOpen && root && !root.contains(document.activeElement)) {
      const first = focusables(root)[0];
      (first || root).focus({ preventScroll: true });
    }
    const onKey = (e) => {
      // the TOP mounted dialog acts (an entry whose node is not on the page does not block the ones under it)
      let top = null;
      for (let k = stack.length - 1; k >= 0; k--) { const n = stack[k].ref.current; if (n && n.isConnected) { top = stack[k]; break; } }
      if (top !== token) return;
      const el = ref.current;
      if (!el) return;
      if (e.key === 'Escape' && escRef.current) { escRef.current(e); return; }
      if (e.key !== 'Tab' || !trap) return;
      const list = focusables(el);
      if (list.length === 0) { e.preventDefault(); el.focus({ preventScroll: true }); return; }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      const inside = el.contains(active) && active !== el;
      if (e.shiftKey) {
        if (!inside || active === first) { e.preventDefault(); last.focus(); }
      } else if (!inside || active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      const i = stack.indexOf(token);
      if (i >= 0) stack.splice(i, 1);
      // Hand focus back only if it is lost (on body, or inside the dialog that is going away).
      const a = document.activeElement;
      const lost = !a || a === document.body || (root && root.contains(a));
      if (lost && opener && opener.isConnected && opener.getClientRects().length && typeof opener.focus === 'function') {
        opener.focus({ preventScroll: true });
      }
    };
  }, [enabled, focusOnOpen, trap, ref]);
}
