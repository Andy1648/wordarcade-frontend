// satFonts.js — SAT RUSH's own display faces, loaded with its chunk (dec12 cold load). Dela Gothic One (the
// headers) and Bangers (the impact SFX) used to ride the app-wide Google Fonts link in index.html, where Dela
// Gothic One alone — a CJK face, 123 unicode-range blocks — was ~107 KB of a 122 KB stylesheet that every first
// visit downloaded on its slow link before the app's JS. Importing this module (SatRushGame, FrenchRushGame,
// ClassRoom) adds the link once; display=swap, so the page paints in the fallback and swaps, as before.
const HREF = 'https://fonts.googleapis.com/css2?family=Bangers&family=Dela+Gothic+One&display=swap';

export function loadSatFonts() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.querySelector('link[data-sat-fonts]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = HREF;
  link.setAttribute('data-sat-fonts', '');
  document.head.appendChild(link);
}

loadSatFonts();
