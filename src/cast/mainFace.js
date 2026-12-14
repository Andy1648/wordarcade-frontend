// mainFace.js — the menu's PROFILE face without pulling the cast data into the homepage's first paint (payload
// ratchet): your MAIN's HERO image path from storage, shape-checked only. cast.js readMain() (ownership, fallbacks)
// stays the authority everywhere a hero is actually drawn big.
const ID = /^(bomb|(riot|glitch|hype|brawl|hex)(-elite|-gold)?|dud|lexi|boo|shh|sizzle|mecha|quill|jinx|hollow|salty|buzz|zip|nova|drake|magma|facet)$/;
/** A hero id this file can draw a face for (shape check only) — the menu's OPEN ROOMS rows (host's hero from the server). */
export const isHeroId = (v) => typeof v === 'string' && ID.test(v);
export function mainFaceSrc(id) {
  let v = id;
  if (!v) { try { v = localStorage.getItem('taw.main'); } catch { v = null; } }
  return `/cast/${ID.test(v || '') ? v : 'bomb'}-hero.webp`;
}
/** The TITLE's hero (splash + the fresh menu, feat/first-run-reveal): your MAIN, big. A fresh save's main is BOMB (dec10;
 *  RIOT before), whose title cut is a 384px webp (~22 KB, first-load payload) instead of the 512px cast art; RIOT keeps its
 *  own title cut and any other main uses its hero art. */
export function titleHeroSrc(id) {
  const src = mainFaceSrc(id);
  return /\/(bomb|riot)-hero\.webp$/.test(src) ? src.replace('-hero.', '-title.') : src;
}
