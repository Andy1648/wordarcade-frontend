// playHold.js — HOLD THE CONTRACT TOASTS WHILE A RUN IS LIVE (dec25: at 1366x768 the toast slid in over SAT RUSH's
// SUSPECTS right after a capture; CHAIN / FUSE's typing field sits under it too). A mode whose play surface reaches
// the toast's right-edge spot calls this with on=true while its run is live: a finished contract waits (live.js holds
// it, a progress tick is dropped — it is stale by then) and plays when the run ends. `parade` = the end card shows the
// PROGRESS PARADE (its CONTRACT row says it in the flow), so the held toasts are dropped instead of played on top.
// Same contract as CATEGORY BLITZ's data-blitz-live / 'taw:blitz-break' (GameScreen), for any mode.
export const PLAY_END = 'taw:play-end';

export function holdContractToasts(on, { parade = false } = {}) {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  if (on) {
    html.dataset.playLive = '1';
    return;
  }
  if (!('playLive' in html.dataset)) return;
  delete html.dataset.playLive;
  window.dispatchEvent(new CustomEvent(PLAY_END, { detail: { parade } }));
}
