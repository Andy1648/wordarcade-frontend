// worlds.js — ASCENSION WORLDS (Andy nov13 v2: "each ascension is a NEW WORLD — background + accents, its own music").
// The world is DERIVED from ★ (never bought, never stored): ★0 = the ARCADE (today's alley), ★1 NEON CITY, … A ★ past
// the last painted world keeps the newest one until the next is painted. EAGER and tiny (main.jsx paints it before the
// first frame); the music lives in the lazy src/audio/worldMusic.js.
//
// The DOM side: <html data-world="neon-city"> + --world-bg (the painted backdrop WallScene shows) + the world's accents.
// After an ascension, applyWorld() runs again and a 'taw:world' event tells the music player to switch tracks.

export const WORLDS = Object.freeze([
  Object.freeze({
    star: 1,
    id: 'neon-city',
    name: 'NEON CITY',
    bg: '/art/worlds/neon-city-v1.webp',
    // accents: the world's two signal colours (the title plate, the world chip, the ascend screen)
    vars: Object.freeze({ '--world-accent': '#2EFFE0', '--world-accent-d': '#13a593', '--world-hot': '#FF4FA3' }),
    music: 'neon',
  }),
]);

/** The world for `stars` ★ (null = the ARCADE, ★0). */
export function worldForStars(stars) {
  const n = Number.isFinite(stars) && stars > 0 ? Math.floor(stars) : 0;
  let w = null;
  for (const x of WORLDS) if (x.star <= n) w = x;
  return w;
}

/** The world the NEXT ascension opens (★ + 1) — the ascend screen names it. */
export function nextWorld(stars) {
  const n = Number.isFinite(stars) && stars > 0 ? Math.floor(stars) : 0;
  return WORLDS.find((x) => x.star === n + 1) || null;
}

const VAR_KEYS = ['--world-bg', ...new Set(WORLDS.flatMap((w) => Object.keys(w.vars)))];

/** Paint the world for `stars` on <html> (no-op without a DOM). Returns the world (or null). */
export function applyWorld(stars) {
  const w = worldForStars(stars);
  if (typeof document === 'undefined' || !document.documentElement) return w;
  const root = document.documentElement;
  for (const k of VAR_KEYS) root.style.removeProperty(k);
  if (!w) {
    delete root.dataset.world;
    return null;
  }
  root.dataset.world = w.id;
  root.style.setProperty('--world-bg', `url("${w.bg}")`);
  for (const [k, v] of Object.entries(w.vars)) root.style.setProperty(k, v);
  return w;
}

/** The world painted right now (from <html data-world>), or null. */
export function currentWorld() {
  if (typeof document === 'undefined' || !document.documentElement) return null;
  const id = document.documentElement.dataset.world;
  return WORLDS.find((w) => w.id === id) || null;
}

/** ★ of the season-2 save, read raw (main.jsx calls it only with SEASON2 on — the live season has no ★). */
export function readStarsRaw() {
  try {
    const v = Number(localStorage.getItem('taw.s2.stars'));
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  } catch {
    return 0;
  }
}

/** After an ascension: repaint and tell the music player (useMusicPlayer listens for 'taw:world'). */
export function announceWorld(stars) {
  const w = applyWorld(stars);
  try { window.dispatchEvent(new CustomEvent('taw:world', { detail: { id: w ? w.id : null } })); } catch { /* no window */ }
  return w;
}
