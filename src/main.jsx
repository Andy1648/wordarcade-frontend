// FIRST: translate a clean path (/sat-rush, /room/CODE, …) into the query the entry-param readers
// expect, BEFORE App and its config modules import (feat/router). Side-effect import — must precede
// './App.jsx' so LAUNCH_INTENT / solo / cg / satRush configs read the bridged search.
import './routerBoot'
// before anything writes a save key: an existing save keeps the heroes that used to be free
import './cast/starterBoot'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
// Blitz rival-juice off switch (?cbjuice=0, oct21): the router rewrites the URL before the lazy GameScreen loads, so keep it for the tab.
try {
  const q = new URLSearchParams(window.location.search).get('cbjuice')
  if (q) sessionStorage.setItem('taw.cbjuice', q)
  const sc = new URLSearchParams(window.location.search).get('cbshow') // break-showcase off switch (?cbshow=0)
  if (sc) sessionStorage.setItem('taw.cbshow', sc)
} catch { /* storage blocked */ }
// FRENCH RUSH's own root (see renderApp) — lazy, so '/' never downloads it. LANGUAGE RUSH (nov24): the other
// AP languages mount the same way; RushRoot picks the language's own lazy chunk, so this bundle names one chunk
const FrenchRushApp = React.lazy(() => import('./satRush/rushApps/RushRoot.jsx'))
// POWERS LAB (nov21 PROTOTYPE): /?powers=1 mounts a local Word Bomb round with ascension powers to feel.
// Its own lazy root - App, the socket and the economy never load on that link; '/' never downloads it.
const PowersLab = React.lazy(() => import('./powersLab/PowersLab.jsx'))
const PowersLab2 = React.lazy(() => import('./powersLab/PowersLab2.jsx')) // round 2: /?powers=2
const NotFound = React.lazy(() => import('./notFound/NotFound.jsx')) // an address no route owns (dec12)
import { shouldShowNotFound } from './notFound/knownPath.js'
import './index.css'
import './theme/type.css'
import './theme/values.css'
import './theme/themes.css'
// THE ARCANE PASS. Imported last so its facet/rim/halftone rules land after the
// component styles they decorate — this file only ever adds a treatment to a surface
// that already exists, so it must win the cascade on equal specificity.
import './theme/arcane.css'
import './theme/artSlots.css'
import { initTheme } from './theme/themes'
import { initReduceMotion } from './lib/reduceMotion'
import { initShadeCheck } from './lib/shadeCheck'
import { installArtLoad } from './lib/artLoad'
import { loadFocusManager } from './a11y/focusManagerLoad'
import { initAnalytics, initSentry, captureException } from './lib/analytics'
import ErrorBoundary from './components/ErrorBoundary.js'
import { installChunkReloadGuard, isStaleChunkError } from './lib/chunkReload'
import { installSwUpdateReload } from './lib/swUpdate'
import { registerSwWhenSettled } from './lib/swRegister'
import { firstVisit, refreshSessionProps } from './lib/events'
import { loadProgress, getRebirths, progressOf } from './progress/xp'
import { migrateEconomyV11 } from './progress/econMigrate'
import { forgeMigrateMomentum } from './progress/forge'
import { migrateGems } from './progress/gemsMigrate'
import { SEASON2 } from './progress/season'
import { migrateRollSave } from './progress/markRollsCore'
import { retireCosmetics } from './progress/cosmeticsRetire'

// PROGRESSION v11 (stamp 11): convert a legacy level save ONCE (by shape), before any UI reads XP. Keeps
// every level; a v10 save keeps its {lv, f} untouched (one fixed curve now — f keeps the bar position).
// v3 (SEASON2): a season-2 save is born on its own keys — nothing to convert, and the season-1 save is left as it is
if (!SEASON2) migrateEconomyV11()
// GEMS (Andy oct5): the one-time starting grant — wins held ÷ the old roll price, as rolls' worth of gems (capped);
// stamped per save, so it runs once (and again for a restored save that has no taw.gems). Never blocks startup.
try { migrateGems() } catch { /* never block startup */ }
// Read-only progress probe (e2e + support): PV10 stores the FRACTION into the level, so the XP number on
// the bar (intoLevel = frac × need) can no longer be read off taw.xp. Returns { level, intoLevel, cost, frac }.
try { window.__tawXp = () => progressOf(loadProgress()) } catch { /* no window */ }
// Andy oct2: MOMENTUM (capped at 200) became the uncapped LETTER FORGE — carry every buy over, once.
forgeMigrateMomentum()
import { getStreak } from './progress/streak'

// STALE CHUNK SELF-HEAL: installed FIRST, before anything can request a lazy route chunk.
// A tab left open across a deploy still names the previous build's hashed chunks, so the next
// lazy screen it opens rejects with "Failed to fetch dynamically imported module". One reload
// picks up the new index and fixes it; the guard inside caps that at one reload per tab.
try { installChunkReloadGuard() } catch { /* never block startup */ }
// Before the first render, so every art slot's load event is seen (lib/artLoad.js).
try { installArtLoad() } catch { /* never block startup */ }
try { loadFocusManager() } catch { /* never block startup */ } // popups: focus in, Tab stays, focus back (a11y; lazy chunk)
// The phone keyboard (lib/viewportKeyboardLoad.js): --vvh + data-kb while it is up, loaded on a touch screen's FIRST TOUCH (the
// splash tap) or first field focus, whichever comes first, so none of it is in the first paint. The boot height goes with it.
// FIRST TOUCH (dec16 phone first-30s film): loaded on the field focus alone, the ~1.3 KB chunk was a Slow 4G round trip behind
// the keyboard on a player's very first turn - the board painted squeezed under the keyboard, then snapped compact ~0.6 s later.
// The watcher only acts while a field has focus, so installing it a little early changes nothing else.
try {
  if (matchMedia('(pointer: coarse)').matches) {
    const vh = innerHeight
    let started = false
    const load = () => {
      if (started) return
      started = true
      removeEventListener('focusin', onFocus)
      removeEventListener('pointerdown', load, true)
      import('./lib/viewportKeyboardLoad').then((m) => m.default(vh), () => {})
    }
    const onFocus = (e) => { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) load() }
    addEventListener('focusin', onFocus)
    addEventListener('pointerdown', load, { capture: true, passive: true })
  }
} catch { /* never block startup */ }
// A service worker that just updated is still showing the previous deploy — reload onto the new one at once
// (anywhere that is not a round in progress), and ask for a new worker whenever the tab comes back. See lib/swUpdate.js.
try { installSwUpdateReload() } catch { /* never block startup */ }
// dec16: the worker registers here (vite-plugin-pwa injects nothing) - a first visit waits for the app to settle
if (import.meta.env.PROD) { try { registerSwWhenSettled() } catch { /* never block startup */ } }

// Apply the persisted menu theme BEFORE React mounts, so the first paint is already in the
// player's palette (no default-then-swap flash). Guarded internally; a blocked store → default.
try { initTheme() } catch { /* never block startup */ }
// REDUCE MOTION: the in-game toggle owns data-reduce-motion. index.html's one-line inline script sets it
// pre-paint (so a player who turned it on never sees a frame of motion); this is the fallback.
try { initReduceMotion() } catch { /* never block startup */ }
try { initShadeCheck() } catch { /* never block startup */ } // Google Fonts failed: the Shade extrude steps aside

// ---- Third-party boot (perf/first-load): NOTHING third-party runs on the critical path. ----
// Sentry's init and PostHog both start from ONE idle callback scheduled after the window 'load'
// event. Before that, a tiny error shim records uncaught errors / unhandled rejections so the gap
// between boot and Sentry.init loses nothing — they are replayed into Sentry once it is up.
// @sentry/react itself is NOT in the boot bundle: the root boundary below is a plain React class
// (components/ErrorBoundary.js) that reports through captureException(), which queues until the
// lazily-loaded Sentry is initialised. A render crash still shows the on-brand fallback.
// (perf/drop-ga4: Google Analytics was removed entirely — PostHog is the product-analytics sink,
// with Umami for pageviews. Do not reintroduce a third-party tag manager on this path.)

const earlyErrors = [];
const shimError = (e) => { earlyErrors.push(e && (e.error || e.message) ? (e.error || e.message) : e); };
const shimRejection = (e) => { earlyErrors.push(e && e.reason !== undefined ? e.reason : e); };
window.addEventListener('error', shimError);
window.addEventListener('unhandledrejection', shimRejection);

function bootSentry() {
  window.removeEventListener('error', shimError);
  window.removeEventListener('unhandledrejection', shimRejection);
  // Queue the early errors first (captureException buffers until Sentry is up), THEN init —
  // initSentry() lazy-loads @sentry/react and flushes the queue once initialised.
  for (const err of earlyErrors.splice(0)) captureException(err);
  initSentry();
}

const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1));
const afterLoad = (fn) => {
  if (document.readyState === 'complete') fn();
  else window.addEventListener('load', fn, { once: true });
};
afterLoad(() => idle(() => {
  try { bootSentry() } catch { /* never block startup */ }
  // Init analytics, THEN fire first_visit (once) + attach the progression session props, so the very
  // first events are already segmented. All guarded — analytics can never block or crash startup.
  Promise.resolve(initAnalytics())
    .then(() => {
      try {
        firstVisit();
        const prog = loadProgress();
        refreshSessionProps({ level: prog.level, rebirths: getRebirths(), streak: getStreak().count });
      } catch { /* analytics never blocks */ }
    })
    .catch(() => {});
}));

// On-brand crash screen shown by the root ErrorBoundary if a render throws, so a crash
// reports to Sentry (once it is up) AND shows this instead of a blank white page.
function CrashFallback({ error }) {
  // G1: a stale build is not a crash — say what it is (a new version is out) and offer the reload
  const stale = !!error && (error.name === 'StaleChunkError' || isStaleChunkError(error))
  return (
    <div
      style={{
        position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', gap: '20px',
        background: '#0d0618', color: '#ff4fa3', fontFamily: "'Bungee', cursive",
        textAlign: 'center', padding: '24px',
      }}
    >
      <div style={{ fontSize: '40px' }}>{stale ? 'NEW VERSION READY.' : 'SOMETHING BROKE.'}</div>
      <div style={{ color: '#2EFFE0', fontFamily: "'Space Mono', monospace", fontSize: '16px' }}>
        {stale ? 'TYPE A WORD just updated. Reload to get it — your progress is saved.' : 'The page hit a snag. A quick reload usually fixes it.'}
      </div>
      <button
        onClick={() => window.location.reload()}
        style={{
          fontFamily: "'Bungee', cursive", fontSize: '18px', color: '#0d0618',
          background: '#FFE94A', border: 'none', borderRadius: '8px',
          padding: '14px 28px', boxShadow: '5px 5px 0 #000', cursor: 'pointer',
          minHeight: '44px',
        }}
      >
        {stale ? 'RELOAD NOW' : 'RELOAD'}
      </button>
    </div>
  )
}

// Responsive scale anchor. On large monitors every screen's content card caps
// at a fixed width (~1400px) and its type is largely fixed-px, so the UI ends up
// in a small central band with tiny text and huge empty margins. We expose ONE
// factor, --app-scale, that the live screen zooms by (see .view-screen), so the
// whole UI grows proportionally with the viewport. The factor is fit-to-1400 (a
// scaled screen never exceeds ~95vw -> no horizontal scrollbar) and clamped to
// [1, 1.6] so phones / screens <=1400px are untouched and ultrawides don't
// balloon. The homepage cancels it (it's height-locked to one screen).
function applyAppScale() {
  const DESIGN_W = 1400;
  // Natural height of the tallest CORE screen (the in-game stage, ~960-980px +
  // padding). Used to cap the zoom by viewport HEIGHT so a wide screen can't zoom
  // content taller than the viewport and force a vertical scroll.
  const DESIGN_H = 1040;
  const w = window.innerWidth;
  const h = window.innerHeight;
  let scale;
  if (w <= 600) {
    // Phones: the dedicated mobile CSS owns the layout — never zoom it.
    scale = 1;
  } else {
    // Original behaviour: zoom UP to fill wide monitors (>=1, capped at 1.6), so
    // content never sits tiny in the fixed-width card. Screens <=1400px stay at 1.
    const widthZoom = Math.min(1.6, Math.max(1, (w * 0.95) / DESIGN_W));
    // NEW: fit-to-contain. Cap the zoom by viewport height so the scaled screen
    // always fits vertically; on short windows this pulls the scale below 1 so the
    // core screens shrink to fit instead of overflowing into a vertical scroll.
    const heightCap = h / DESIGN_H;
    scale = Math.max(0.6, Math.min(widthZoom, heightCap));
  }
  document.documentElement.style.setProperty('--app-scale', scale.toFixed(3));
}
applyAppScale();
window.addEventListener('resize', applyAppScale);

// DEV-ONLY v2 KIT GALLERY (/?kit=1): every kit component in every state, for screenshot comparison
// and e2e/kit.spec.js. __KIT_GALLERY__ is a build-time constant (vite.config.js define): true on the
// dev server and in a VITE_KIT_GALLERY=1 build (the e2e build), FALSE in the production build — so
// this branch, its lazy import and the whole kit chunk are compiled out of what ships. Not linked
// anywhere in the app.
/* global __KIT_GALLERY__ */
// E2E reward hook (dec12): same build-time gate — window.__TAW_REWARDS puts extreme numbers on a real end card
if (__KIT_GALLERY__) import('./e2e/rewardSeam.js')
if (__KIT_GALLERY__ && location.search.includes('kit=1')) {
  import('./components/kit/gallery/boot.jsx')
} else {
  // FRENCH RUSH (oct18) is a standalone study link, not an arcade mode: /french-rush mounts its own
  // root (a lazy chunk with the French words) in place of the arcade. Nothing else changes for '/'.
  // (nov24: /spanish-rush, /italian-rush, /latin-rush and /chinese-rush mount the same way)
  const isFrenchRush = /^\/(french|spanish|italian|latin|chinese)-rush\/?$/i.test(window.location.pathname)
  let isPowersLab = false
  let powersRound = null
  try { powersRound = new URLSearchParams(window.location.search).get('powers') } catch { /* no URL */ }
  isPowersLab = powersRound === '1' || powersRound === '2'
  // NOT FOUND (dec12 live sweep): an address no route owns used to boot the whole arcade at a 200 — a typo looked like
  // the home page. It now gets the house NOT FOUND view (PLAY / MENU). Default build only: the portal build loads from
  // whatever nested iframe URL a game portal gives it, so its path means nothing. Any ?query or #hash boots the App too.
  const isNotFound = !isFrenchRush && !isPowersLab && import.meta.env.VITE_PORTAL !== '1' && shouldShowNotFound(window.location)
  const lazyRoot = isFrenchRush || isPowersLab || isNotFound
  const Root = isPowersLab ? (powersRound === '2' ? PowersLab2 : PowersLab) : isFrenchRush ? FrenchRushApp : isNotFound ? NotFound : App
  const renderApp = () => ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <ErrorBoundary fallback={({ error }) => <CrashFallback error={error} />}>
        {lazyRoot ? (
          <React.Suspense fallback={null}>
            <Root />
          </React.Suspense>
        ) : (
          <Root />
        )}
      </ErrorBoundary>
    </React.StrictMode>,
  )
  // PROGRESSION v3 (SEASON2, default OFF): the v3 rules are their own lazy chunk (progress/season.js V3 holder) —
  // installed BEFORE the first render, so every season-2 read finds them. The live game never downloads it.
  // GEAR POOL v2 (Andy oct9): retire COMMON once per save — owned commons deleted + refunded in gems, a worn one taken
  // off — AFTER the season install (its gem key mapping) and BEFORE the first render reads a gear. Never blocks startup.
  // nov2 (Andy: "dont want win fx or sound"): WIN FX + SOUND PACKS retired once per save — paid ones refunded in gems
  const boot = () => { try { migrateRollSave() } catch { /* never block startup */ } try { retireCosmetics() } catch { /* never block startup */ } renderApp() }
  // FIRST PAINT (dec16): the entry stylesheet loads without blocking the boot shell (vite.config.js asyncEntryCssPlugin); React
  // waits for it so no screen mounts unstyled. Dev has no such promise and renders at once.
  const cssReady = window.__cssReady || Promise.resolve()
  if (SEASON2) Promise.all([import('./progress/v3/installUi.jsx'), cssReady]).then(boot, boot)
  else cssReady.then(boot, boot)
}
