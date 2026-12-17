// rarityIndex.js — the lazy, session-shared word→frequency-rank index that powers RARITY
// scoring in EVERY mode. The ranked corpus is words.recall.txt (index === rank); it is pulled
// as a ?raw string via a DYNAMIC import so it rides its own lazy chunk (shared with the solo
// word data, which imports the same asset) and never touches the menu's first paint.
//
// A game calls loadRarityIndex() on mount (idempotent, single-flight). Until it resolves,
// rarityOf() returns the COMMON/silent default — so a word accepted before the index lands
// simply pays ×1 and shows no rarity pop, never crashes or blocks. This module owns the loading;
// rarity.js stays pure (it only takes an already-built Map).
import { wordRarity } from './rarity.js';

let index = null; // Map<word, rank> once loaded
let loading = null; // in-flight promise (single-flight)

// Kick off the one-time load. Safe to call on every game mount. Resolves to the Map.
export function loadRarityIndex() {
  if (index) return Promise.resolve(index);
  if (loading) return loading;
  loading = import('../solo/words.recall.txt?raw')
    .then((m) => {
      return buildSliced(m.default || '').then((built) => { index = built; return index; });
    })
    .catch(() => {
      // Asset/network failure → an empty index means every word reads COMMON (×1). The economy
      // still works; only the rarity bonus is absent until a later successful load.
      index = new Map();
      return index;
    });
  return loading;
}

// dec16 (intro long tasks): the same Map buildRarityIndex(text.split(' ')) makes (rank = word position, first occurrence
// wins), read straight off the raw text in ~8 ms slices that yield between them. Split + built in one go it was one task of
// 150-600 ms at 4x CPU (a 40k-entry array, then its GC), landing just as Word Bomb's first turn went live.
const SLICE_MS = 8;
export function buildSliced(text) {
  const idx = new Map();
  let pos = 0;
  let rank = 0;
  return new Promise((resolve) => {
    const step = () => {
      const end = performance.now() + SLICE_MS;
      while (pos <= text.length && text.length) {
        let sp = text.indexOf(' ', pos);
        if (sp < 0) sp = text.length;
        const w = text.slice(pos, sp);
        if (w && !idx.has(w)) idx.set(w, rank);
        rank += 1;
        pos = sp + 1;
        if ((rank & 255) === 0 && performance.now() > end) { setTimeout(step, 0); return; }
      }
      resolve(idx);
    };
    step();
  });
}

// Whether the index has finished loading (mainly for diagnostics/tests).
// COLD LOAD (dec12): the boot-time WARM-UP. The index is a 240 KB chunk (100 KB on the wire) plus a Map build;
// fetched at mount it shared a slow link and a slow CPU with the menu's own first paint. Nothing on the menu needs
// it early (menu words only pop a cosmetic band), and a game word that lands before it routes through
// whenRarityReady, which starts the load itself. So the warm-up waits for the page's load event + an idle slot.
let preloadQueued = false;
export function preloadRarityIndex() {
  if (index || loading || preloadQueued) return;
  preloadQueued = true;
  // FIRST VISIT (dec14): not under the boot fuse / TYPE TO START splash / fight-card intro. A cold first visit's load +
  // idle lands exactly on the splash, and the 100 KB fetch + ~0.2 s Map build (4x CPU) sat between the player's first
  // keys and the gate. Nothing there needs it (a splash key's band is cosmetic); it waits for the menu, one check a second.
  const busy = () => typeof document !== 'undefined' && !!document.querySelector('.loading-wrap, .splash-screen, .intro-overlay');
  const go = () => {
    const idle = typeof requestIdleCallback === 'function' ? requestIdleCallback : (fn) => setTimeout(fn, 200);
    idle(() => { if (index || loading) return; if (busy()) setTimeout(go, 1000); else loadRarityIndex(); }, { timeout: 2500 });
  };
  if (typeof document === 'undefined' || document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}

export function isRarityIndexLoaded() {
  return index instanceof Map;
}

// Run `cb` with the rarity index guaranteed ready: SYNCHRONOUSLY (same tick) if it is already
// loaded, otherwise once the lazy load resolves. This is how a scorer avoids the RACE where a word
// accepted in the first ~100ms (before the ?raw chunk lands) is scored COMMON and underpaid: the
// caller does its instant feedback inline and routes the rarity-dependent scoring through here, so
// that scoring never runs before the index exists but input/feedback latency is untouched. Callers
// registered before the load resolves fire in registration order (FIFO), preserving word order.
export function whenRarityReady(cb) {
  if (index) { cb(); return; }
  loadRarityIndex().then(cb);
}

// Synchronous rarity verdict for a word using whatever is loaded. Before the index lands this
// returns the COMMON/silent default (mult 1, announce false) — never null, never throws.
export function rarityOf(word) {
  return wordRarity(word, index);
}

// Test/SSR hook: inject a prebuilt index (or reset with null) without the Vite ?raw loader.
export function __setRarityIndexForTest(map) {
  index = map instanceof Map ? map : null;
  loading = null;
}
