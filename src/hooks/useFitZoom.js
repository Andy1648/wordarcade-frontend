// useFitZoom.js — scale a short FORM screen (name entry, join-by-code, the room lobby) to the
// viewport it is actually on.
//
// WHY NOT --app-scale. The app-wide zoom (main.jsx) is tuned for the in-game stage: it caps the
// scale at innerHeight / 1040, the stage's natural height. These screens are 500-800px tall, so
// that cap shrank them for no reason — to 0.60 at 1366x625, where a 13px label rendered at 7.8px —
// and on a 1920x1080 monitor held them at 1.04, a small box in the middle of a big screen. Andy +
// friends: "too small, don't scale enough, text hard to see".
//
// THE RULE, in two parts.
//   GROW: on a big window, scale UP to the largest zoom at which the box fills FILL_H of the height
//         and FILL_W of the width, capped at MAX. Never below 1 on this path.
//   FIT:  the box may never leave the viewport. The HARD bound is the height/width actually
//         available (the window minus the wrapper's padding and the box's shadow, EDGE), and it
//         wins over GROW — so on a window shorter than the box's design size the box shrinks below
//         1 rather than pushing CONTINUE off the bottom. (It used to floor at 1: at 1280x551 — a
//         1366 laptop at 125% scaling — CONTINUE ended at 556px on a 551px window, no scroll.)
//         The screens' own short-window CSS keeps that shrink small; MIN_ZOOM is the backstop.
// Phones (<= PHONE_MAX) keep their own CSS and zoom 1.
//
// PERF. The one layout read (getBoundingClientRect) runs on mount, on window resize and when the
// box's own content changes size (a player joins) — coalesced into one rAF — never per frame or
// per keystroke. The zoom is a plain style write.
import { useLayoutEffect, useRef } from 'react';

const FILL_H = 0.8;
const FILL_W = 0.9;
// BIG SCREENS (dec14, Andy: space filled, bigger content): on a 1800x1000+ window 80% of the height left the room a small
// cluster with a wide empty band; there it fills 92% (the hard EDGE bound below still holds it inside the window).
const BIG_W = 1800;
const BIG_H = 1000;
const BIG_FILL_H = 0.92;
const BIG_FILL_W = 0.94;
const MAX = 1.9;
const MIN_ZOOM = 0.6;
// The wrapper's padding (24px a side) + the box's 7px hard shadow + ~4px for its tilt.
const EDGE = 2 * 24 + 7 + 4;
const PHONE_MAX = 600; // matches main.jsx: phones never zoom

// `active` re-runs the fit when the box first mounts after an early `return null` (RoomScreen).
// `observeContent: false` fits on mount + window resize only, never when the box's content changes size: for a screen
// whose box has a fixed design size and a list that refreshes under it (PublicRoomsScreen), so a row arriving can't
// re-fit (rescale) the screen.
// `refitOn`: a value whose change re-fits in the SAME frame (RoomScreen's player count). Left to the observer alone the new
// zoom lands two frames after the new row, and the roster visibly hops (12px at the 5th player, 1366x625).
export default function useFitZoom(ref, active = true, { observeContent = true, refitOn } = {}) {
  const fitRef = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el || typeof window === 'undefined') return undefined;
    let z = 1;
    let raf = 0;
    let fell = 0; // the zoom we last shrank FROM; falling from the same one twice LOCKS it (see NO PING-PONG)
    let locked = false;
    let restH = 0; // the box's own height, settled below a locked zoom

    const fit = () => {
      raf = 0;
      if (window.innerWidth <= PHONE_MAX) {
        if (z !== 1) {
          z = 1;
          el.style.removeProperty('zoom');
          el.style.removeProperty('--fit-zoom');
          el.style.removeProperty('--kb-stage');
        }
        return;
      }
      const r = el.getBoundingClientRect(); // visual size, i.e. natural × the current zoom
      if (!r.width || !r.height) return;
      const natW = r.width / z;
      const natH = r.height / z;
      const big = window.innerWidth >= BIG_W && window.innerHeight >= BIG_H;
      const fillW = big ? BIG_FILL_W : FILL_W;
      const fillH = big ? BIG_FILL_H : FILL_H;
      const grow = Math.max(1, Math.min(MAX, (window.innerWidth * fillW) / natW, (window.innerHeight * fillH) / natH));
      const hard = Math.min((window.innerWidth - EDGE) / natW, (window.innerHeight - EDGE) / natH);
      const next = Math.max(MIN_ZOOM, Math.min(grow, hard));
      // NO PING-PONG (dec20): a smaller zoom gives a fluid box more design width, its text wraps less and it measures
      // shorter, so it "fits" at the zoom that just overflowed, grows, wraps, overflows... the 1366x625 lobby flipped
      // between 1 and 0.971 for as long as it was open. After a second fall from the same zoom it stays below it until
      // the content itself gets shorter (a player left) or the window changes.
      if (locked && next > fell - 0.01) {
        if (!restH) restH = natH;
        if (natH > restH - 4) return;
        locked = false;
        fell = 0;
      }
      if (Math.abs(next - z) > 0.01) {
        if (next < z) {
          locked = Math.abs(z - fell) < 0.01;
          fell = z;
          restH = 0;
          schedule(); // settle (and, locked, take the height) now, before any content change
        }
        z = next;
        el.style.zoom = next.toFixed(3);
        // the zoom as a CSS var too, so a caption can hold the 13px floor under a shrink (RoomScreenV2.css .room-code-copied)
        el.style.setProperty('--fit-zoom', next.toFixed(3));
        // the kit back hull inside divides by it: it DRAWS the house 56px at any zoom (KitButton.css --kb-stage)
        el.style.setProperty('--kb-stage', next.toFixed(3));
      }
    };
    function schedule() {
      if (!raf) raf = requestAnimationFrame(fit);
    }
    const onResize = () => { fell = 0; locked = false; schedule(); };

    fit();
    fitRef.current = fit;
    const ro = observeContent && typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    if (ro) ro.observe(el);
    window.addEventListener('resize', onResize);
    // not observing content: still re-fit once the web fonts land (they can change the box's design size)
    let live = true;
    if (!ro && typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (live) schedule(); }, () => {});
    }
    return () => {
      live = false;
      fitRef.current = null;
      if (ro) ro.disconnect();
      window.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref, active, observeContent]);

  useLayoutEffect(() => {
    if (fitRef.current) fitRef.current();
  }, [refitOn]);
}
