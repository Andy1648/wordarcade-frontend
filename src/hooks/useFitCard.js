// useFitCard.js — keep an end card (the CHAIN / FUSE run-over card) inside the viewport on ANY screen, phones included.
// Andy oct21-22: nothing scrolls unless it is a list. The card's content varies by run (a third row of words, a gem chip that
// wraps, CONTRACT DONE, a level chest), so short-phone CSS alone left a 360x640 card 11–31px over on some runs. This
// measures the card's natural height and, only when it would overflow, shrinks it with `zoom` (layout-true, so it stays
// centred) down to MIN. useFitZoom deliberately leaves phones at 1; this is the end card's own backstop.
//
// PERF: the one layout read runs on mount, on window resize and when the card's own content changes size (ResizeObserver),
// coalesced into one rAF — never per frame or per keystroke. The zoom is a plain style write; nothing animates.
import { useLayoutEffect } from 'react';

const MIN = 0.85; // never below this: the 52px way-out pill stays a 44px touch target (and text at the type floor)
const EDGE = 16; // the scrim's padding + the card's hard shadow
// BIG SCREENS (dec14, Andy: space filled, bigger content): on a 1800x1000+ window the card GROWS too, to GROW_FILL of the
// height (or of the width), up to GROW_MAX — it sat at 31% of a 1920x1080 screen. Laptops and phones are unchanged.
// LAPTOP FILL (dec14): the grow path starts at the common PC sizes (1366x768 / 1536x864), not 1800x1000 - the card
// sat in a third of the window there. CHROMEBOOK FILL (dec15): from 1000x580 (1280x720 / 1093x614 too); shorter
// windows and phones never grow.
const GROW_MIN_W = 1000;
const GROW_MIN_H = 580;
const GROW_FILL = 0.88;
const GROW_MAX = 2;
// SIZE ONCE (dec16, follow-up to the Blitz card): the progress parade's rows land up to ~1 s after the card, and re-fitting on
// them shrank a grown card under the player's eyes (CHAIN @1366: 1.47 -> 1 -> 1.17). With { lock: true } a GROWN card is
// sized ONCE: it fills as before, but never so far that the card plus `reserve` natural px (what lands later — the caller
// knows whether a quest row can come) would leave the window, and that
// zoom stays for this window size: content changes never re-size it, only a window resize does. The parade then judges its
// rows at the grown size (no fitGrow un-grow) and drops a row rather than spill. Phones / short windows keep the re-fit.

export default function useFitCard(ref, active = true, { lock = false, reserve = 0 } = {}) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el || typeof window === 'undefined') return undefined;
    let raf = 0;
    let z = 1;
    let lockedAt = ''; // the window size a grown card was locked at
    const fit = () => {
      raf = 0;
      // sized once for this window — unless what landed outgrew the reservation: spilling off-screen is worse than one re-size
      if (lockedAt && lockedAt === `${window.innerWidth}x${window.innerHeight}` && el.offsetHeight * z <= window.innerHeight - EDGE) return;
      lockedAt = '';
      el.style.zoom = '';
      const h = el.offsetHeight; // natural height at zoom 1
      const avail = window.innerHeight - EDGE;
      let next = h > avail ? Math.max(MIN, avail / h) : 1;
      if (next === 1 && window.innerWidth >= GROW_MIN_W && window.innerHeight >= GROW_MIN_H && h) {
        const w = el.offsetWidth;
        next = Math.max(1, Math.min(GROW_MAX, (window.innerHeight * GROW_FILL) / h, lock ? avail / (h + reserve) : GROW_MAX, w ? (window.innerWidth * GROW_FILL) / w : GROW_MAX));
      }
      z = next;
      el.style.zoom = z !== 1 ? String(Math.floor(z * 1000) / 1000) : '';
      // a GROWN card says so: the progress parade (ResultsParade) un-grows it before deciding which rows fit
      el.dataset.fitGrow = z > 1 && !lock ? '1' : '';
      if (lock && z > 1) lockedAt = `${window.innerWidth}x${window.innerHeight}`;
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(fit); };
    fit();
    window.addEventListener('resize', queue);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => queue()) : null;
    if (ro) ro.observe(el);
    return () => {
      window.removeEventListener('resize', queue);
      if (ro) ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
      el.style.zoom = '';
      el.dataset.fitGrow = '';
    };
  }, [ref, active, lock, reserve]);
}
