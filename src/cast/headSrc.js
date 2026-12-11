// headSrc.js — the SMALL copy of a hero painting (public/cast/sm/, 160 px, ~9 KB) for the little heads on the leaderboard
// rows (dec10). Each row used to pull the 512 px painting (~50 KB) to draw a 40 px head: ~25 different heroes on a full
// board = 1 MB, about 5 s of a school Chromebook's wifi, queued ahead of the gear art when you tapped a player.
// Same framing as the big one, so faceBox.js's head box fits both. New hero: `python -I scripts/hero-heads.py`
// (headSrc.test.js fails until it has been run).
import { castSrc } from './cast.js';

/** The small head art of a hero id. An art file outside /cast (the bomb buddies) is already small: itself. */
export const headSrc = (id) => castSrc(id).replace(/^\/cast\/(?=[^/]+$)/, '/cast/sm/');
/** <img onError>: a hero whose small copy is missing shows the full painting (once — never an error loop). */
export const headFallback = (e) => {
  const el = e.currentTarget;
  const full = el.getAttribute('src').replace('/cast/sm/', '/cast/');
  if (full !== el.getAttribute('src')) el.src = full;
};
