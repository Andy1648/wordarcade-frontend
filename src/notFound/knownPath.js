// knownPath.js — is this address one the app (or the host) actually serves? An unknown path used to fall through the
// SPA rewrite to the full menu with a 200, so a typo or a dead link looked like the home page (dec12 live sweep #12).
// main.jsx mounts the NOT FOUND view for anything this says no to. Pure: no window reads.
import { MENU_PATHS, PLAY_PATHS, LANDING_MODES, APP_PATHS } from '../router.js';
import { MODE_PATHS } from '../oddball/name.js';

const norm = (p) => {
  let s = p || '/';
  try { s = decodeURIComponent(s); } catch { /* keep it raw */ }
  s = s.replace(/\/{2,}/g, '/');
  return s.length > 1 && s.endsWith('/') ? s.slice(0, -1) : s;
};

// The static pages the host serves from public/ (or the server renders) — listed so a dev / preview server that hands
// the SPA every address still never calls them unknown.
const STATIC = ['/privacy', '/terms', '/daily/answers', '/index.html'];

const KNOWN = new Set([
  '/', ...MENU_PATHS, ...PLAY_PATHS, ...APP_PATHS, ...MODE_PATHS, ...STATIC,
  ...LANDING_MODES.map((m) => `/${m}`),
].map((p) => p.toLowerCase()));

export function isKnownAppPath(pathname) {
  const p = norm(pathname).toLowerCase();
  if (KNOWN.has(p)) return true;
  if (/^\/room\/[^/]+$/.test(p)) return true; // a room invite
  if (/^\/(french|spanish|italian|latin|chinese)-rush$/.test(p)) return true; // the language rushes (main.jsx)
  if (/^\/daily\/\d{1,5}$/.test(p)) return true; // server-rendered daily answers
  return false;
}
