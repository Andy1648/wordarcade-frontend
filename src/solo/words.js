// words.js — lazy loader + accessor for the solo word data.
//
// Both solo modes (CHAIN, FUSE) call loadSoloWords() once when they start. It pulls
// the raw assets from wordsData.js via a DYNAMIC import, so the big strings land in
// their own lazy chunk (off the menu bundle) and are parsed exactly once, then cached
// for the rest of the session.
//
// The engines are PURE and never import this file — they take word data as arguments,
// so they stay testable under node without Vite's ?raw loader. This module is the
// bridge between the committed .txt assets and the running app only.
//
// Shape returned:
//   recall       string[]  — the ~31.5k RECALL words, FREQUENCY-ORDERED (index === rank)
//   accept       Set<string> — RECALL ∪ the accept increment (~88k words); membership set
//   topCommon    string[]  — recall.slice(0, TOP_COMMON) — CHAIN's "common words" set
//   maxAcceptLen number    — the longest word length in the built ACCEPT union. Derived
//                            from the list itself (one pass at load), never hardcoded, so
//                            the input maxlength can never lag the shipped word data.
//
// ACCEPT is built as RECALL ∪ increment because words.accept.txt stores only the
// increment (see scripts/build-words.mjs), which keeps the shipped assets inside the
// gzip budget instead of shipping every RECALL word twice.

// {maxLen} — the longest word in the full accept set, written by
// scripts/clean-accept-artifacts.mjs (tiny; static so it is known before any chunk loads).
import acceptMaxLen from './acceptMaxLen.json';
import { SLURS } from '../moderation/blockedTerms.js';
import { AcceptSet } from './acceptSet.js';

// CHAIN reads the top-N most frequent RECALL words as its "common" continuations
// (dead-end rescue + the live supply readout). 3000 per the spec.
export const TOP_COMMON = 3000;

let cache = null;

export async function loadSoloWords() {
  if (cache) return cache;
  const { recallRaw, acceptExtraRaw, famousRaw, commonRaw, modernRaw } = await import('./wordsData.js');
  const recall = recallRaw.split(' ');
  const accept = new Set(recall);
  for (const w of acceptExtraRaw.split(' ')) accept.add(w);
  // The hand-curated famous long words (antidisestablishmentarianism & co. — see wordsData.js).
  for (const w of famousRaw.split(/\s+/)) if (w) accept.add(w.toLowerCase());
  // STEP 55: common proper-noun words (october, london, france…) + mild insults — see wordsData.js.
  for (const w of (commonRaw || '').split(/\s+/)) if (w) accept.add(w.toLowerCase());
  // dec6: modern slang / internet / brand words from the reject log — see wordsData.js.
  for (const w of (modernRaw || '').split(/\s+/)) if (w) accept.add(w.toLowerCase());
  // NO WORD CENSORSHIP (Andy oct15 "remove all restrictions and all words should work"): the build dropped slurs from
  // the accept lists; they are ACCEPTED again when typed (the game never generates or displays them — generation reads
  // RECALL, which stays clean). Mirrors the backend's Word Bomb validator (dictionary.js).
  for (const w of SLURS) if (/^[a-z]+$/.test(w)) accept.add(w);
  // Floor at the generated whole-set length (base + the lazy extension), so a long ext word
  // can be TYPED on the first run too, before the extension chunk lands.
  let maxAcceptLen = acceptMaxLen.maxLen;
  for (const w of accept) if (w.length > maxAcceptLen) maxAcceptLen = w.length;
  cache = { recall, accept: new AcceptSet(accept), topCommon: recall.slice(0, TOP_COMMON), maxAcceptLen };
  return cache;
}

// ---- Acceptance extension (lazy, AFTER the first run) --------------------------------
// The shipped accept set (RECALL ∪ words.accept.txt ≈ 88k) is FREQUENCY-filtered, so many
// real English words are wrongly rejected as "NOT IN OUR WORD LIST". loadSoloAcceptExt()
// pulls the ~182k-word extension (its own ~423KB-brotli lazy chunk) and ADDS it, in place,
// to the SAME live `cache.accept` Set the running engines already reference — so the current
// run and every later run instantly accept the bigger vocabulary. It is called only AFTER a
// run ENDS (never on mount), so the extension never delays the first game; until it lands the
// 88k set applies. Idempotent + single-flight: the fetch/merge happens exactly once.
let extState = 'idle'; // 'idle' | 'loading' | 'done'
let extPromise = null;

export function loadSoloAcceptExt() {
  if (extState === 'done') return Promise.resolve(cache);
  if (extPromise) return extPromise;
  extState = 'loading';
  extPromise = (async () => {
    if (!cache) await loadSoloWords(); // base must exist to merge into
    let mod = null;
    try {
      mod = await import('./wordsAcceptExt.js');
    } catch {
      mod = null;
    }
    if (!mod || typeof mod.acceptExtRaw !== 'string') {
      // Offline / failed fetch: keep the base set, and let the NEXT run-end try again.
      extState = 'idle';
      extPromise = null;
      return cache;
    }
    const { acceptExtRaw } = mod;
    // IN SLICES (STEP 59): 182k words added in one loop was a single ~150 ms task (620 ms at 4x CPU
    // throttle) that froze the run-over card's entrance on every CHAIN / FUSE death. Each slice is
    // a few ms; the set only ever grows, so a lookup mid-merge is at worst the old (smaller) answer.
    // dec16 (Chromebook feel): WALKED in slices too, never split(' ') up front — splitting the ~1.7 MB string into 182k
    // strings was itself one 230-330 ms task at 6x CPU, landing mid-typing on a fresh CHAIN / FUSE run.
    const raw = acceptExtRaw;
    // A slice is a TIME budget, not a word count: 6000 words was 5 ms on a dev box but 100-350 ms at 6x CPU.
    const BUDGET_MS = 6;
    const clock = typeof performance !== 'undefined' ? performance : Date;
    let at = 0;
    const accept = cache.accept;
    const merge = accept instanceof AcceptSet; // a test may inject a plain Set (__setSoloWordsForTest)
    const PART = 6000; // a part stays open across slices until it holds this many (few parts = a cheap has())
    let part = null;
    while (at < raw.length) {
      const t0 = clock.now();
      for (let k = 1; at < raw.length; k++) {
        if ((k & 255) === 0 && clock.now() - t0 > BUDGET_MS) break;
        let sp = raw.indexOf(' ', at);
        if (sp < 0) sp = raw.length;
        if (sp > at) {
          const w = raw.slice(at, sp);
          if (!merge) accept.add(w);
          else if (!accept.has(w)) {
            if (!part || part.size >= PART) accept.addPart((part = new Set()));
            part.add(w);
          }
          if (w.length > cache.maxAcceptLen) cache.maxAcceptLen = w.length;
        }
        at = sp + 1;
      }
      if (at < raw.length) await new Promise((r) => setTimeout(r, 0));
    }
    extState = 'done';
    return cache;
  })();
  return extPromise;
}

// Whether the extension has finished merging (mainly for tests / diagnostics).
export function isSoloAcceptExtLoaded() {
  return extState === 'done';
}

// Test/SSR hook: lets a caller inject already-parsed data (e.g. a node test that read
// the .txt files with fs) so the rest of the app can call loadSoloWords() without the
// Vite ?raw loader. Never used in the browser. Also resets the extension latch.
export function __setSoloWordsForTest(data) {
  cache = data;
  extState = 'idle';
  extPromise = null;
}
