// ScreenBoundary.jsx — a PER-SCREEN error boundary (fix/error-boundaries). One global boundary means
// a single screen's crash blanks the whole app (exactly what the Stats ReferenceError and React #310
// did). Wrapping the menu, each game screen, and each overlay in its own boundary keeps a crash LOCAL:
// the broken screen shows an inline "THIS SCREEN BROKE — GO BACK" panel (with a working back action)
// and reports to Sentry, while the rest of the app stays mounted and interactive.
//
// Built on the plain ErrorBoundary (perf/first-load — Sentry is no longer a boot import). It catches
// + renders the fallback regardless of Sentry; the report goes through captureException, which
// queues until Sentry is lazily initialised (the DSN only decides whether it is actually SENT).
import ErrorBoundary from './ErrorBoundary.js';
import { isStaleChunkError } from '../lib/chunkReload';
import './ScreenBoundary.css';

// TEST SEAM (same family as ?soloms= / ?coldstart= / window.__TAW_*): `?boom=<name>` makes the
// boundary whose name matches throw during render, so an e2e can force a crash in a specific screen
// and assert the panel shows + the rest of the app still works. Self-inflicted + recoverable (it only
// crashes the current viewer's own screen), never a real hazard.
function boomActive(name) {
  try {
    if (typeof window !== 'undefined' && window.__TAW_BOOM === name) return true;
    return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('boom') === name;
  } catch {
    return false;
  }
}
function Boom({ name }) {
  throw new Error(`forced crash (test seam) in screen "${name}"`);
}

// dec14: Chrome keeps a chunk that failed to download (offline) failed for the page's life, so back online the screen
// fails like a STALE BUILD. If this tab went offline since it loaded, that's what happened: say the connection is back
// (the reload is the same). A tab that never went offline keeps the real NEW VERSION READY.
let wentOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
if (typeof window !== 'undefined') window.addEventListener('offline', () => { wentOffline = true; });

export default function ScreenBoundary({ name = 'screen', onBack = null, children }) {
  return (
    <ErrorBoundary
      // Tag the report with which screen broke, so Sentry groups per-screen.
      captureContext={{ tags: { screen: name } }}
      fallback={({ error, resetError }) => {
        // G1 (Andy oct3): a screen whose chunk is gone after a deploy is not broken — a new version is out.
        // dec12: with NO INTERNET a screen whose chunk can't download is not broken either — say OFFLINE.
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        const stale = !offline && !!error && (error.name === 'StaleChunkError' || isStaleChunkError(error));
        // a download that failed offline (the chunk itself, or Vite's 'Unable to preload CSS'), not a deploy
        const back = !offline && wentOffline && (stale || /preload CSS/i.test(String(error && error.message)));
        return (
          <div className="screen-boundary" role="alert" aria-live="assertive">
            <div className="sb-panel">
              <div className="sb-emoji" aria-hidden="true">{offline ? '📡' : back ? '📶' : stale ? '✨' : '🧨'}</div>
              <div className="sb-title">{offline ? 'YOU’RE OFFLINE' : back ? 'CONNECTION BACK' : stale ? 'NEW VERSION READY' : 'THIS SCREEN BROKE'}</div>
              <div className="sb-sub">{offline ? 'This screen needs the internet. Try again once you’re back — your progress is safe.' : back ? 'It didn’t download while you were offline. Reload — your progress is saved.' : stale ? 'TYPE A WORD just updated. Reload to get it — your progress is saved.' : 'A quick step back usually fixes it. Your progress is safe.'}</div>
              <button
                type="button"
                className="sb-back"
                onClick={() => {
                  if (stale || back) { try { window.location.reload(); } catch { /* noop */ } return; }
                  try { resetError && resetError(); } catch { /* noop */ }
                  // Offline, a reload only swaps the game for the browser's own error page: re-render in place instead.
                  if (onBack) onBack(); else if (!offline) { try { window.location.reload(); } catch { /* noop */ } }
                }}
              >
                {stale || back ? 'RELOAD NOW' : offline && !onBack ? 'TRY AGAIN' : '← GO BACK'}
              </button>
            </div>
          </div>
        );
      }}
    >
      {boomActive(name) ? <Boom name={name} /> : null}
      {children}
    </ErrorBoundary>
  );
}
