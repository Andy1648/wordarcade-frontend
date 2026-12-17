// artLoad.js — ONE system for art that has not arrived yet (Andy nov6: "a loading symbol or a filler for things that don't load
// immediately … remember the idea of smoothness"). Listed <img> slots (theme/artSlots.css) show a flat plate of their reserved
// box until the file lands; one capture-phase listener then marks them, and art that really had to travel fades in.
//   - data-art="in"   the art is here: the plate is gone
//   - data-art="fail" it would not load: the plate stays, no broken-image icon
//   - data-art="gone" any OTHER image that would not load (dec16 school-filter sweep: a blocked art host left the
//     browser's broken-image glyph on every icon, gem and coin): it steps aside, and comes back if its src later loads
//   - data-art="alt"  a failed ICON that a button or a number depends on (ART_ALT): its src is swapped for a tiny inline SVG
//     of a word or glyph (BOARD, AWARDS, ¢, ◆ …), so a filtered player still knows what the button does. Same element,
//     same box, nothing inserted into the DOM; the word is sized to stay ≥13px in the 44px+ corner buttons.
// Nothing is wrapped and no component changes. No timers run, no layout is read, and a cached file (under
// FADE_MIN_MS on the network) simply appears: no flash, no fade. The fade is one finite opacity one-shot.
import { reduceMotion } from './reduceMotion.js';

export const ART_SLOTS = 'img.sp2-art, img.sp2-chest-paint, img.sp2-plate-art, img.lb2-buddy, .lb2-face img, .hpv-ver-art img';
// no plate behind these (a rectangle behind a hero on a stage reads as a bug), only the fade
const FADE_ONLY = 'img.hpv-pedestal, img.hpv-art';
export const FADE_MIN_MS = 150;
const FADE_MS = 160;

/** The time the file spent on the network, or 0 if the browser has no record of it (treated as cached). */
export function networkMs(entries) {
  const e = entries && entries.length ? entries[entries.length - 1] : null;
  return e ? e.duration : 0;
}

// stem of the art file → [word or glyph, fill]. Glyphs swap in anywhere; a WORD swaps in only where the art box is ≥44px
// (contracts flame). The corner-nav icons are ~30px inside a 46px button, too small for a 13px word, so their button face
// prints the word itself (KitNavButton.css .kb-iface[data-art-alt]) — ≤5 letters of 13px Space Mono fit its 41px.
export const ART_ALT = {
  leaderboard: ['BOARD', '#FFE94A'], achievements: ['AWARD', '#FFE94A'], news: ['NEWS', '#FF4FA3'], settings: ['SET', '#2EFFE0'],
  flame: ['DAILY', '#FF6B3D'], upgrades: ['▲', '#FFE94A'], gears: ['⚙', '#2EFFE0'], rebirth: ['↻', '#ffffff'], stats: ['%', '#FF4FA3'],
  wins: ['¢', '#FFE94A'], gems: ['◆', '#2EFFE0'], gem: ['◆', '#2EFFE0'], heart: ['♥', '#FF4FA3'], 'heart-empty': ['♡', '#9c90b4'],
};

/** 'https://x/icons/news-128.webp?v=2' → 'news'; '/icons/gears-v2-160.webp' → 'gears' */
export function artStem(src) {
  const file = String(src || '').split(/[?#]/)[0].split('/').pop();
  return file.replace(/\.(webp|png|svg|jpe?g)$/i, '').replace(/(-v\d+|-\d+)+$/, '');
}

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** the stand-in art: a word (30 of 100 units — 13.8px in a 46px button) or a big glyph, flat fill + black keyline */
export function altSvg(label, fill) {
  const word = label.length > 1;
  const fit = label.length >= 5 ? " textLength='92' lengthAdjust='spacingAndGlyphs'" : '';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text x='50' y='52' dominant-baseline='central' text-anchor='middle' font-family='Bungee,Impact,Arial Black,sans-serif' font-weight='900' font-size='${word ? 30 : 72}'${fit} fill='${fill}' stroke='#000' stroke-width='${word ? 5 : 6}' paint-order='stroke' stroke-linejoin='round'>${esc(label)}</text></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

function onLoad(ev) {
  const el = ev.target;
  if (el && el.getAttribute && el.getAttribute('data-art') === 'gone') {
    el.removeAttribute('data-art');
    const face = el.closest && el.closest('.kb-iface[data-art-alt]');
    if (face) face.removeAttribute('data-art-alt');
  }
  if (!el || el.tagName !== 'IMG') return;
  if (!el.matches(ART_SLOTS) && !el.matches(FADE_ONLY)) return;
  el.setAttribute('data-art', 'in');
  if (reduceMotion()) return;
  if (networkMs(performance.getEntriesByName(el.src)) < FADE_MIN_MS) return;
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease-out' });
}

function onError(ev) {
  const el = ev.target;
  if (!el) return;
  if (el.tagName !== 'image' && el.tagName !== 'IMG') return;
  // a listed slot keeps its plate (shop art): the stand-ins are for the icons that a button or a number depends on
  const alt = !(el.tagName === 'IMG' && el.matches(ART_SLOTS)) && ART_ALT[artStem(el.tagName === 'IMG' ? el.currentSrc || el.src : (el.getAttribute('href') || el.getAttribute('xlink:href')))];
  const face = alt && alt[0].length > 1 && el.closest('.kb-iface');
  if (face) { el.setAttribute('data-art', 'gone'); face.setAttribute('data-art-alt', alt[0]); return; }
  if (alt && el.getAttribute('data-art') !== 'alt') {
    el.setAttribute('data-art', 'alt');
    if (el.tagName === 'image') el.setAttribute('href', altSvg(alt[0], alt[1]));
    else { el.removeAttribute('srcset'); el.src = altSvg(alt[0], alt[1]); }
    return;
  }
  // the menu's kit icons, gems and coins are SVG <image>s (lowercase tagName): they go the same way
  if (el.tagName === 'image') { el.setAttribute('data-art', 'gone'); return; }
  el.setAttribute('data-art', el.matches(ART_SLOTS) ? 'fail' : 'gone');
}

export function installArtLoad() {
  document.addEventListener('load', onLoad, true);
  document.addEventListener('error', onError, true);
}
