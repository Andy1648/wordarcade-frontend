// shadeCheck.js — THE CHROMATIC STACK NEEDS REAL BUNGEE (dec14 fallback-font sweep).
//
// The display words are Bungee's chromatic family stacked in register (the menu title's three faces, LayeredWord's
// four). Bungee Shade is SELF-HOSTED (index.css), but Bungee / Inline / Outline come from Google Fonts. When Google
// Fonts fail (CI, a school filter, a blocked CDN) the Shade extrude still loads while the faces above it fall back to
// a system font with different advances, so the black extrude walks out from under the word and reads as a second,
// broken title. By design Shade runs exactly +0.1em per character over Bungee (LayeredWord.css); when the measured gap
// is off by more than 4%, `html[data-shade-off]` is set and the Shade layer steps aside (Homepage.css, LayeredWord.css)
// — the remaining faces fall back together and stay in register. With the real fonts nothing changes.
//
// THE OUTLINE KEYLINE NEEDS REAL BUNGEE OUTLINE TOO (dec16): LayeredWord paints Bungee Outline in black ON TOP of the
// accent fill. Without the real face (blocked Google Fonts, or the swap window before it lands) the fallback is a SOLID
// font, so the mode names read as black blobs on the dark bands. `html[data-lw-flat]` (set from the start, cleared once
// Outline is really there) draws the stack flat: the accent fill with a black stroke (LayeredWord.css).
// PERF: runs ONCE after the fonts settle (and again if a webfont lands later) — two canvas measurements, no layout read.
const SAMPLE = 'TYPEAWORD';
const PX = 100;

export function shadeMismatch(bungee, shade, chars = SAMPLE.length, px = PX) {
  if (!(bungee > 0) || !(shade > 0)) return false;
  return Math.abs(shade - chars * 0.1 * px - bungee) / bungee > 0.04;
}

/** true when `family` really renders: the same text measured over two different generic fallbacks comes out different
 *  only when both fell through to them (the face is missing). */
export function hasFace(width, family) {
  return width(`'${family}', monospace`) === width(`'${family}', serif`);
}

export function initShadeCheck() {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.ready) return;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return;
  const width = (fam) => { ctx.font = `${PX}px ${fam}`; return ctx.measureText(SAMPLE).width; };
  const check = () => {
    // a missing Bungee is caught by its face, not only by the width gap: a plain sans-serif fallback measured within 1.2%
    // of Shade − 0.1em on the sample (dec16), so the width test alone let the extrude walk out from under the title
    const off = !hasFace(width, 'Bungee') || shadeMismatch(width("'Bungee', sans-serif"), width("'Bungee Shade', sans-serif"));
    document.documentElement.toggleAttribute('data-shade-off', off);
    document.documentElement.toggleAttribute('data-lw-flat', !hasFace(width, 'Bungee Outline'));
  };
  document.documentElement.setAttribute('data-lw-flat', '');
  const run = () => {
    Promise.all([
      document.fonts.load(`${PX}px 'Bungee Shade'`).catch(() => null),
      document.fonts.load(`${PX}px 'Bungee Outline'`).catch(() => null),
      document.fonts.load(`${PX}px 'Bungee'`).catch(() => null),
    ]).then(() => document.fonts.ready).then(check, () => {});
  };
  run();
  if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', check);
}
