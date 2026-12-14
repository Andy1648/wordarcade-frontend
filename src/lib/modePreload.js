// modePreload.js — GAME-START COLD PATH (dec13). A mode's code and first-round data start loading the moment its
// MODE DIALOG opens (Homepage handleOpenDialog), so the second or two a player spends reading CREATE ROOM / PLAY /
// LINEUP hides the fetch + parse that used to start only after the press. Measured at 4x CPU + Fast 3G from a cold
// profile: CHAIN PLAY -> typeable 10.1 s, FUSE 13.4 s (the 221 KB word list behind the press).
//
// Only what the FIRST ROUND needs: the screen's lazy chunk (through its lazyWithReload preloader, so the screen then
// renders without a Suspense round-trip) and, for CHAIN / FUSE, the raw word module. Never the big extras (the solo
// accept extension, results screens, music): those load after the first frame, as before. Each mode preloads once
// per page; failures are swallowed (the press then loads it the normal way, with its own error handling).
import { preloadersFor } from './chunkReload';
import { holdMusicFor } from './musicGate';

const SCREENS = {
  'word-bomb': ['RoomScreen', 'GameScreen'],
  'category-blitz': ['RoomScreen', 'GameScreen'],
  'word-race': ['WordRaceLobby', 'WordRaceScreen'],
  chain: ['ChainGame'],
  fuse: ['FuseGame'],
  'sat-rush': ['SatRushGame'],
};
const DATA = {
  chain: () => import('../solo/wordsData.js'),
  fuse: () => import('../solo/wordsData.js'),
};

const started = new Set();

/** Start loading `gameId`'s first-round code + data. Idempotent; never throws; returns what it started (for tests). */
export function preloadMode(gameId) {
  if (!gameId || started.has(gameId)) return [];
  started.add(gameId);
  const jobs = [];
  try {
    for (const p of preloadersFor(SCREENS[gameId] || [])) jobs.push(Promise.resolve().then(p).catch(() => {}));
    if (DATA[gameId]) jobs.push(Promise.resolve().then(DATA[gameId]).catch(() => {}));
  } catch { /* a preload is only ever a head start */ }
  // the menu music (1.6 MB) waits for these: on a slow link it would otherwise share the line with them
  if (jobs.length) holdMusicFor(Promise.all(jobs));
  return jobs;
}

export const __MODE_PRELOAD = { SCREENS, DATA };
