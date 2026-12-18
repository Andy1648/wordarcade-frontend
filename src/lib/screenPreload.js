// screenPreload.js — A MENU SIDE SCREEN STARTS LOADING ON INTENT (dec16, mission control: "preload the chunk on hover/touchstart
// of its menu button"). Filmed at Fast 3G + 4x CPU on a cold profile, a first BOARD open was a waterfall: ~1 s of main thread
// before the press even rendered the screen and asked for its chunk, then the screen shell's chunk, then — only once that had
// evaluated — its v2 body's chunk (LeaderboardV2 / ShopV2 / StatsV2), then (the board) its first read: the skeleton held
// 3–4 s. Now the moment a pointer rests on a menu button (hover), presses it (pointerdown / touchstart) or focuses it, BOTH
// chunks start downloading side by side, and a press on the board also starts its first read (client.prefetchBoardOpen —
// the screen's first load takes that same request, so a press is still one read).
//
// ONE delegated listener set on the document (installNavPreload, Homepage's mount): no per-button handlers, no node per
// event, no layout reads — `closest('[data-nav]')` on the event target only. Each screen preloads once per page; failures
// are swallowed (the press then loads it the normal way, with its own error handling). App's gesture warm-up still runs;
// this only puts the screen the player is reaching for at the FRONT of it.
import { preloadersFor } from './chunkReload.js';
import { preloadScreenArt } from './screenArt.js';

// data-nav -> the lazyWithReload names to warm (their preloaders, so the FIRST open renders without a Suspense round-trip)
// + the inner body's module, imported directly so it downloads WITH the shell instead of after it evaluated.
const PLAN = {
  leaderboard: { names: ['LeaderboardScreen', 'LeaderboardV2'], body: () => import('../components/LeaderboardV2.jsx') },
  shop: { names: ['ShopScreen', 'ShopV2'], body: () => import('../components/ShopV2.jsx') },
  rebirth: { names: ['ShopScreen', 'RebirthV2'], body: () => import('../components/RebirthV2.jsx') },
  stats: { names: ['StatsScreen', 'StatsV2'], body: () => import('../components/StatsV2.jsx') },
  gears: { names: ['RollScreen'] },
  gear: { names: ['EquipScreen'] },
  gear2: { names: ['EquipScreen'] },
  achievements: { names: ['AchievementsV3'] },
  profile: { names: ['ProfilePopup'] },
  contracts: { body: () => import('../components/contracts/ContractsSheet.jsx') },
};

const started = new Set();
const quiet = (p) => Promise.resolve(p).catch(() => {});

/** Start loading the screen behind menu button `nav`. Idempotent; never throws; returns what it started (for tests). */
export function preloadScreen(nav) {
  const plan = PLAN[nav];
  if (!plan || started.has(nav)) return [];
  started.add(nav);
  const jobs = [];
  try {
    if (plan.body) jobs.push(quiet(Promise.resolve().then(plan.body)));
    const names = plan.names || [];
    // the shell's preloader is registered now (its module is in the menu's graph); the body's registers only once the shell
    // has evaluated, so its preloader is picked up after (by then its download, started above, is usually done)
    for (const p of preloadersFor(names)) jobs.push(quiet(p()));
    if (names.length > 1) jobs.push(Promise.all(jobs).then(() => Promise.all(preloadersFor(names.slice(1)).map((p) => quiet(p())))));
  } catch { /* a preload is only ever a head start */ }
  // ART ON INTENT (dec18, lib/screenArt.js): GEARS' fixed art starts beside its code, not after the code has rendered
  try { preloadScreenArt(nav); } catch { /* a head start only */ }
  return jobs;
}

let boardRead = null; // lazy: the board client stays out of the menu's boot bundle until a board press
const navOf = (e) => {
  const t = e.target;
  const el = t && typeof t.closest === 'function' ? t.closest('[data-nav]') : null;
  return el ? el.getAttribute('data-nav') : null;
};

/** Install the intent listeners. Returns the uninstall function. */
export function installNavPreload(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return () => {};
  const onIntent = (e) => { const nav = navOf(e); if (nav) preloadScreen(nav); };
  const onPress = (e) => {
    const nav = navOf(e);
    if (!nav) return;
    preloadScreen(nav);
    if (nav === 'leaderboard') {
      boardRead = boardRead || import('../leaderboard/client.js');
      boardRead.then((m) => m.prefetchBoardOpen()).catch(() => {});
    }
  };
  const opts = { capture: true, passive: true };
  doc.addEventListener('pointerover', onIntent, opts);
  doc.addEventListener('focusin', onIntent, opts);
  doc.addEventListener('pointerdown', onPress, opts);
  doc.addEventListener('touchstart', onPress, opts);
  return () => {
    doc.removeEventListener('pointerover', onIntent, opts);
    doc.removeEventListener('focusin', onIntent, opts);
    doc.removeEventListener('pointerdown', onPress, opts);
    doc.removeEventListener('touchstart', onPress, opts);
  };
}

export const __SCREEN_PRELOAD = { PLAN, started };
