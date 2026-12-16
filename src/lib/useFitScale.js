// useFitScale.js — a centred popup GROWS to fill a PC screen (dec12, Andy: every PC screen "as clean and full as the menu";
// the mode dialogs and the gem shop sat in about a third of a 1920x743 screen). The panel keeps its own layout; the CSS
// `scale` property (independent of `transform`, which the open / close fades drive) enlarges it to fill `wFrac` of the
// screen's width or `hFrac` of its height, whichever comes first, up to `max`. Never below 1 (it never shrinks anything)
// and off under `minWidth` (phones / tablets keep their own layouts).
//
// Measured on open, on a window resize, and when the panel's own box changes (a tab with more rows): never per frame. The
// `scale` property doesn't change offsetWidth / offsetHeight, so a measure can't feed back into itself.
import { useLayoutEffect } from 'react';

export function fitScaleFor(w, h, vw, vh, { max = 1.8, minWidth = 1000, wFrac = 0.86, hFrac = 0.92 } = {}) {
  if (vw < minWidth || !w || !h) return 1;
  const k = Math.min(max, (vw * wFrac) / w, (vh * hFrac) / h);
  return k > 1 ? Math.round(k * 1000) / 1000 : 1;
}

export default function useFitScale(ref, opts) {
  const { max, minWidth, wFrac, hFrac } = opts || {};
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      const k = fitScaleFor(el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight, { max, minWidth, wFrac, hFrac });
      el.style.scale = k === 1 ? '' : String(k);
      // the kit ✕ / back hull inside divide by it, so they DRAW the house size on a grown dialog (KitButton.css --kb-stage)
      if (k === 1) el.style.removeProperty('--kb-stage'); else el.style.setProperty('--kb-stage', String(k));
      el.toggleAttribute('data-fit', k > 1);
    };
    fit();
    window.addEventListener('resize', fit);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(el);
    return () => {
      window.removeEventListener('resize', fit);
      if (ro) ro.disconnect();
    };
  }, [ref, max, minWidth, wFrac, hFrac]);
}
