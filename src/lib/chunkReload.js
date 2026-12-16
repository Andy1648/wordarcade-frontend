// chunkReload.js — self-healing for the "stale chunk after deploy" crash.
//
// THE FAILURE: every screen below the menu is a lazy() route (GameScreen, RoomScreen,
// StatsScreen, SatRushGame, …), so its code arrives as a hashed chunk fetched on demand.
// A tab opened BEFORE a deploy is holding the OLD index bundle, which names the OLD
// chunk hashes. Once the new build lands those files are gone, so the next route the
// player opens rejects with `TypeError: Failed to fetch dynamically imported module`
// — Sentry's #2 production error. Nothing is actually broken: the tab is simply
// pointing at a build that no longer exists, and ONE reload fixes it permanently.
//
// THE GUARD: a reload driven by a failing fetch is a reload loop waiting to happen —
// if the chunk is genuinely missing (a bad deploy, an offline device), reload-on-error
// would spin forever, and App.jsx idle-prefetches GameScreen/RoomScreen on every boot,
// so the error re-fires unprompted on each pass. So the reload is fired AT MOST ONCE
// PER TAB SESSION, gated on a sessionStorage flag written BEFORE location.reload().
// The flag is never cleared: a second failure in the same tab falls through to the
// normal error path (the Sentry boundary's crash screen with its own RELOAD button)
// rather than reloading again. sessionStorage — not localStorage — so closing the tab
// resets it, and a blocked/absent store means we never reload at all (we cannot prove
// we haven't already tried, and an unguarded reload is worse than the error).

import { createElement, forwardRef, lazy, useState } from 'react';

// Bumping this key would re-arm the reload for every open tab — treat it as permanent.
const RELOAD_FLAG_KEY = 'taw.chunkReload';

// Every phrasing the browsers use for "that dynamic import didn't load". Chrome/Edge and
// Firefox and Safari each word it differently, and the Vite preload helper adds its own,
// so match on the family rather than one string. Kept deliberately narrow: a generic
// network TypeError ("Failed to fetch") must NOT trigger a reload — only a MODULE fetch.
const STALE_CHUNK_RE =
  /(failed|error)\s+(to\s+)?(fetch|load)(ing)?\s+(the\s+)?dynamic(ally)?\s+imported\s+module|importing a module script failed|error loading dynamically imported module/i;

/**
 * True if `err` is the stale-chunk failure (and not some other rejection). Accepts an
 * Error, a string, or an event-ish object — unhandledrejection reasons are not typed.
 */
export function isStaleChunkError(err) {
  if (!err) return false;
  const text = typeof err === 'string' ? err : `${err.message || ''} ${err.name || ''}`;
  return STALE_CHUNK_RE.test(text);
}

/**
 * True if the chunk that failed is one the game can live without. An ad blocker or a school filter stops `sentry-*.js` by name on
 * every visit, and initSentry already swallows the failure: treating it as a stale build reloaded the page and played the
 * loading screen twice for those players (nov6). Never a reason to reload.
 */
export function isOptionalChunkError(err) {
  if (!err) return false;
  const text = typeof err === 'string' ? err : `${err.message || ''}`;
  return /\/assets\/sentry[^/\s]*\.js/i.test(text);
}

/**
 * Fire the one allowed reload. Returns true if a reload was actually started, false if
 * it was suppressed (already used this session, or no usable sessionStorage).
 * The flag is written BEFORE reload() so the next boot sees it even if reload is
 * synchronous — a write that lands after navigation begins would never persist.
 */
export function reloadOnceForStaleChunk() {
  // OFFLINE IS NOT A STALE BUILD (Batch A failure states, Andy oct2). With the network off, App's idle
  // prefetch of a route chunk fails exactly like a stale chunk, and the reload it triggered landed the
  // player on the browser's offline error page mid-run. Offline: don't reload, and don't spend the
  // tab's one retry — the next failed import after the network returns can still use it.
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  } catch {
    /* no navigator: fall through */
  }
  try {
    if (sessionStorage.getItem(RELOAD_FLAG_KEY)) return false; // already spent this tab's one retry
    sessionStorage.setItem(RELOAD_FLAG_KEY, '1');
  } catch {
    return false; // storage blocked → we can't guard the loop, so we don't reload
  }
  reloading = true;
  // G1 (Andy oct3): a reload alone can land on the SAME stale build — the service worker answers the
  // navigation from its precache. Ask it to fetch the new deploy first (bounded: never wait > 1.5s).
  const go = () => {
    try { window.location.reload(); } catch { /* nothing more we can do */ }
  };
  try {
    const sw = typeof navigator !== 'undefined' && navigator.serviceWorker;
    if (sw && typeof sw.getRegistration === 'function') {
      const timer = setTimeout(go, 1500);
      sw.getRegistration()
        .then((r) => (r && typeof r.update === 'function' ? r.update() : null))
        .catch(() => null)
        .then(() => { clearTimeout(timer); go(); });
      return true;
    }
  } catch {
    /* fall through to a plain reload */
  }
  go();
  return true;
}

let reloading = false;
/** True once the one stale-chunk reload has started in this page (it is on its way). */
export function isReloadingForStaleChunk() {
  return reloading;
}

/** The error a lazy screen throws when its chunk is stale and no reload is left — the crash fallback
 *  reads `name` to say "NEW VERSION" instead of "SOMETHING BROKE". */
export class StaleChunkError extends Error {
  constructor(what) {
    super(`Failed to fetch dynamically imported module: ${what} (stale build)`);
    this.name = 'StaleChunkError';
  }
}

/**
 * React.lazy for a route/overlay chunk, hardened for deploys (G1, Andy oct3 — Sentry JAVASCRIPT-REACT
 * H/J/K: "Failed to fetch dynamically imported module", "reading 'default'", "destructure …").
 * React.lazy hands a rejected import to the ERROR BOUNDARY, not to `unhandledrejection`, so the guard
 * below never saw it; and when vite:preloadError DID start a reload it resolved the import to
 * undefined, so React crashed reading `.default` before the reload landed. Here a failed OR empty
 * chunk is treated as stale: while the one guarded reload runs the screen stays SUSPENDED (its loading
 * fallback, never a broken screen); with the retry spent it throws StaleChunkError, which the root
 * fallback shows as "NEW VERSION — RELOAD".
 */
export function lazyWithReload(factory, what = 'screen') {
  // PRELOADABLE (Andy oct16 "IT CANT DELAY"): React.lazy suspends on its FIRST render even when the module is already
  // downloaded, and React 18 then holds the fallback ~300 ms before it commits the content — so GEARS / settings /
  // achievements sat ~400 ms on the menu after a press, code warm or not. `load` keeps the resolved component; a
  // mount that starts after it resolved renders it DIRECTLY (no Suspense round-trip). Each mount keeps the type it
  // started with, so a screen opened while still loading is never remounted when the module lands.
  let Loaded = null;
  let pending = null;
  const load = () => {
    if (!pending) {
      const before = loadingSheets();
      pending = Promise.resolve()
        .then(factory)
        .then((m) => { const css = cssSettled(before); return css ? css.then(() => m) : m; })
        .then((m) => {
          if (!m || m.default === undefined) throw new StaleChunkError(what);
          Loaded = m.default;
          return m;
        })
        .catch((err) => {
          pending = null; // a later open (or warm) may retry
          const stale = err instanceof StaleChunkError || isStaleChunkError(err);
          if (stale && (isReloadingForStaleChunk() || reloadOnceForStaleChunk())) return new Promise(() => {});
          throw stale && !(err instanceof StaleChunkError) ? new StaleChunkError(what) : err;
        });
    }
    return pending;
  };
  const Lazy = lazy(load);
  const Preloadable = forwardRef(function Preloadable(props, ref) {
    const [Comp] = useState(() => Loaded || Lazy); // fixed for this mount's life
    return createElement(Comp, { ...props, ref });
  });
  Preloadable.preload = () => load().then(() => {}, () => {});
  PRELOADERS.set(what, Preloadable.preload);
  return Preloadable;
}

// every lazyWithReload component's preload, by name — App's idle warm runs the NAMED overlay ones so the first open
// of a menu screen skips Suspense. Never "all": that would parse the game modes' word lists mid-typing.
const PRELOADERS = new Map();

// NEVER A SCREEN WITHOUT ITS STYLESHEET (dec14 fix/css-race). Vite's preload helper waits for a chunk's CSS only on the
// import() that inserts the <link>; a second import() of the same module (App's idle warm + the parent's lazy() here)
// resolves as soon as the JS is in. Opened mid-warm, the leaderboard mounted UNSTYLED for ~3.6 s on a slow sheet
// (browser-default buttons, a full-size mascot, the page scrolling). So before a lazy screen renders, any stylesheet
// still loading is waited for: capped (CSS_WAIT_CAP_MS), and a sheet that fails releases it at once (its `error`).
// Nothing loading (the usual case) = no wait at all: one synchronous query per screen load, never per frame/key.
// Only sheets ALREADY in flight when the load starts count (see cssSettled), so the warm's later CSS never slows a screen.
const CSS_WAIT_CAP_MS = 3000;
// a sheet that already FAILED keeps `sheet === null` for good and will never fire again: remember it (resource errors
// don't bubble, so a capture listener on the document), or every later screen would sit out the whole cap
const failedSheets = new WeakSet();
if (typeof document !== 'undefined') {
  document.addEventListener('error', (e) => { const t = e.target; if (t && t.tagName === 'LINK') failedSheets.add(t); }, true);
}
const loadingSheets = () => (typeof document === 'undefined' ? [] : [...document.querySelectorAll('link[rel="stylesheet"]')].filter((l) => !l.sheet && !failedSheets.has(l)));
// `before`: the sheets already in flight when this screen's load STARTED. A sheet of this screen that another import()
// inserted is one of them; a sheet the warm adds while this one loads is not, and is never waited for.
function cssSettled(before) {
  const pending = before.filter((l) => !l.sheet && !failedSheets.has(l));
  if (!pending.length) return null;
  const settle = (l) => new Promise((r) => { l.addEventListener('load', r, { once: true }); l.addEventListener('error', r, { once: true }); });
  return Promise.race([Promise.all(pending.map(settle)), new Promise((r) => setTimeout(r, CSS_WAIT_CAP_MS))]);
}
/** The registered preloads for these screen names (only those whose parent module has evaluated). */
export function preloadersFor(names) {
  return names.map((n) => PRELOADERS.get(n)).filter(Boolean);
}

/**
 * Wire the two ways a stale chunk surfaces:
 *   - `vite:preloadError` — Vite's own hook, dispatched on window when its preload helper
 *     can't fetch a chunk. preventDefault() stops Vite from re-throwing, since we're
 *     handling it. This fires for route chunks loaded through the generated helper.
 *   - `unhandledrejection` — the raw `import()` rejection for anything the helper didn't
 *     cover (React.lazy retries, a bare dynamic import). Filtered by isStaleChunkError so
 *     ordinary rejected promises are left alone and still reach Sentry.
 * Idempotent-ish and fully guarded: this must never be the thing that breaks startup.
 */
export function installChunkReloadGuard() {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (e) => {
    // preventDefault() makes Vite's helper RESOLVE the import to undefined instead of rejecting — only
    // do that when a reload is really happening. Otherwise (offline, or the retry already spent) let it
    // reject, so the caller's own error handling runs instead of destructuring `undefined`.
    if (e && isOptionalChunkError(e.payload)) return; // rejects to its own catch (initSentry)
    if (reloadOnceForStaleChunk() && e && typeof e.preventDefault === 'function') e.preventDefault();
  });
  window.addEventListener('unhandledrejection', (e) => {
    if (isStaleChunkError(e && e.reason) && !isOptionalChunkError(e.reason)) reloadOnceForStaleChunk();
  });
}
