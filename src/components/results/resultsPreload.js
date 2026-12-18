// resultsPreload.js — THE RESULTS CARD LOADS BEFORE THE GAME ENDS (dec18 perf/results-preload, Andy "load what's necessary
// first"). Measured on Fast 3G + 4x CPU with an empty cache: Word Bomb's end card asked for its parade chunk (+ quests,
// league badge, sign-in prompt), the winner popup and ~20 images only at game_over, and finished painting 3.0–3.7 s after it
// appeared. The game screen calls this once the END IS NEAR (Word Bomb: two players left and one of them on a last life),
// so those bytes travel during the last turns instead of after them.
//
// Once per `key` (one game): the code jobs first (the card's own lazy chunks; a job may resolve to more image URLs — the
// parade's quest art lives in its own small chunk), then the images in the order given (the biggest on screen first), each a
// detached Image at low priority — no DOM node, no layout read. Failures are swallowed: a preload is only a head start, and
// the card loads what it needs the normal way.

let doneKey = null;
let held = []; // the in-flight Images, kept referenced until they settle

/** Start loading the end card's code + art once for `key`. Returns false when it already ran for that key. */
export function preloadResults(key, { jobs = [], art = [] } = {}) {
  if (key == null || key === doneKey) return false;
  doneKey = key;
  held = [];
  for (const job of jobs) {
    try { Promise.resolve().then(job).then((more) => { if (Array.isArray(more)) more.forEach(loadImage); }).catch(() => {}); } catch { /* a head start only */ }
  }
  art.forEach(loadImage);
  return true;
}

function loadImage(src) {
  if (typeof Image === 'undefined' || typeof src !== 'string' || !src) return;
  try {
    const img = new Image();
    img.decoding = 'async';
    if ('fetchPriority' in img) img.fetchPriority = 'low';
    const settle = () => { held = held.filter((h) => h !== img); };
    img.onload = settle;
    img.onerror = settle;
    img.src = src;
    held.push(img);
  } catch { /* a head start only */ }
}

/**
 * Word Bomb: is the end near? Two players or fewer still alive and one of them on their last life — the next lost life
 * ends the game. `players` is the turn state's list ({ lives }); a missing list is never near.
 */
export function wbEndNear(players) {
  if (!Array.isArray(players) || players.length < 2) return false;
  const alive = players.filter((p) => p && Number(p.lives) > 0);
  if (alive.length === 0) return false;
  return alive.length <= 2 && alive.some((p) => Number(p.lives) <= 1);
}

export function __resetResultsPreload() { doneKey = null; held = []; }
