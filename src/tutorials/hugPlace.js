// hugPlace.js — where a menu tip's line HUGS its tile (dec12, Andy via mission control: "keep the large text, but make
// each caption sit right beside its tile instead of 760px wide centred"). PURE: the component measures the line at a few
// wrap widths and the menu's text / controls once (on show + resize), and hands the boxes in here.
//
// Every candidate TOUCHES the ring (a GAP off one of its four sides, slid along that side so it still faces the tile) and
// stays on screen. The winner covers the least of the menu (text boxes and controls, by area) — a candidate that covers
// nothing wins outright, the same clear-spot rule as the tour's Spotlight — then the wider (shorter) form, then the one
// best centred on the tile. The ring itself is never a candidate's to cover.

export const HUG_GAP = 14; // ring edge → plate
export const HUG_EDGE = 12; // plate → viewport edge
const STEP = 8;

const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/**
 * @param ring       {left, top, right, bottom} — the lit hole
 * @param forms      [{ w, h, mw }] — the line's laid-out size at each tried max-width (widest first)
 * @param obstacles  [{left, top, right, bottom}] — the menu's visible text boxes + controls (the target excluded)
 * @param vw, vh     the viewport
 * @returns { left, top, w, h, mw, covered } | null (no form fits beside the ring on screen)
 */
export function hugPlace(ring, forms, obstacles, vw, vh) {
  let best = null;
  const cx = (ring.left + ring.right) / 2;
  const cy = (ring.top + ring.bottom) / 2;
  forms.forEach((f, fi) => {
    const { w, h } = f;
    const cands = [];
    // right / left of the ring: slide vertically while the plate still faces the ring
    for (const left of [ring.right + HUG_GAP, ring.left - HUG_GAP - w]) {
      for (let top = ring.top - h + 24; top <= ring.bottom - 24; top += STEP) cands.push({ left, top });
    }
    // below / above: slide horizontally
    for (const top of [ring.bottom + HUG_GAP, ring.top - HUG_GAP - h]) {
      for (let left = ring.left - w + 24; left <= ring.right - 24; left += STEP) cands.push({ left, top });
    }
    for (const c of cands) {
      // keep it on screen: slide in from an edge (this can only move it further along the side it hugs)
      const left = Math.max(HUG_EDGE, Math.min(c.left, vw - HUG_EDGE - w));
      const top = Math.max(HUG_EDGE, Math.min(c.top, vh - HUG_EDGE - h));
      const box = { left, top, right: left + w, bottom: top + h };
      if (overlap(box, ring) > 0) continue; // never on the tile it points at
      // still beside the ring after the clamp: within a gap-and-a-half of one of its edges
      const dx = Math.max(0, ring.left - box.right, box.left - ring.right);
      const dy = Math.max(0, ring.top - box.bottom, box.top - ring.bottom);
      if (Math.max(dx, dy) > HUG_GAP * 1.5) continue;
      let covered = 0;
      for (const o of obstacles) covered += overlap(box, o);
      const off = Math.hypot(left + w / 2 - cx, top + h / 2 - cy);
      // area first (1px² ≈ nothing: rounding), then the wider form, then centred on the tile
      const score = Math.round(covered / 50) * 1e6 + fi * 1e4 + off;
      if (!best || score < best.score) best = { score, left, top, w, h, mw: f.mw, covered };
    }
  });
  if (!best) return null;
  const { score, ...out } = best;
  void score;
  return out;
}
