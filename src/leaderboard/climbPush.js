// climbPush.js: THE CLIMB PUSH (dec12, board-oddities: TOASTER showed R78 / LV 1 on the board).
// lb_rebirth writes `level = 1`, and before this the client pushed only on a menu mount, a board open, the wheel and
// just BEFORE a rebirth. So a player who rebirthed and kept typing (or closed the tab) sat at "R+1 / LV 1" for everyone
// until their next visit. This pushes the climb:
//   * a 10 s check, VISIBLE TAB ONLY (a hidden tab never pushes on a timer), pushes when level or rebirths changed since
//     the last answered push and that push is ≥ 120 s old: at most 30 board writes an hour while playing (the row is at
//     most ~2 min stale), none while nothing changes.
//   * AFTER A REBIRTH (rebirths changed since the last push) the gap is 15 s instead: lb_rebirth already stored R+1 /
//     LV 1, so the first climb push lands 15-25 s after the rebirth and "LV 1" is true for seconds, not minutes. The
//     server allows ≤ 12 rebirths an hour, so this adds ≤ 12 pushes an hour.
//   * when the page is hidden (pagehide / visibilitychange → hidden: an EVENT, not a timer), one last push with
//     `keepalive`, so the number is right after the tab closes. It needs a push answered this page load (the B3 guard
//     has run and lb_caps is cached), so the request goes out inside the event; ≥ 5 s after the last push (the DB's
//     own throttle would drop it).
// Single-flight. Every push goes through submitStats, so the B3 guards (behindBoard / adoptRebirths, a pending rebirth
// request) and the server's 054 / 091 rules all still decide; this adds no new kind of write.
// climbPushDue is pure (unit-tested); installClimbPush takes its dependencies so the test drives it with fakes.

export const CLIMB_GAP_MS = 120 * 1000;
export const REBIRTH_GAP_MS = 15 * 1000; // the first push after a rebirth (≥ the DB's 5 s throttle after the pre-rebirth push)
export const CLIMB_CHECK_MS = 10 * 1000;
export const HIDE_GAP_MS = 5 * 1000; // the DB throttles a write < 5 s after the last one (lb_board_write_s2)

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * Should a climb push go now? `cur` = { level, rebirths } on this browser; `last` = pushMeta.last ({ at, level,
 * rebirths } of the last ANSWERED push, or null). No push before one was answered this page load: the menu's own
 * mount push comes first (it runs the B3 check), so this never races it.
 */
export function climbPushDue({ now, cur, last, hidden = false, gapMs = CLIMB_GAP_MS }) {
  if (hidden || !cur || !last) return false;
  const reborn = num(cur.rebirths) !== num(last.rebirths);
  const changed = reborn || num(cur.level) !== num(last.level);
  return changed && num(now) - num(last.at) >= (reborn ? Math.min(gapMs, REBIRTH_GAP_MS) : gapMs);
}

let installed = null;

/**
 * Install once per page (idempotent). `read()` → { level, rebirths } (cheap: no network); `push({ keepalive })` →
 * Promise<boolean> (submitStats); `meta` → the pushMeta object; `win` / `doc` → window / document (injected in tests).
 * Returns an uninstall function (tests only; the app keeps it for the page's life).
 */
export function installClimbPush({ read, push, meta, win = globalThis.window, doc = globalThis.document, now = () => Date.now() }) {
  if (installed) return installed;
  if (!win || !doc || typeof read !== 'function' || typeof push !== 'function' || !meta) return () => {};
  let inflight = null;
  const go = (opts) => {
    if (inflight) return inflight;
    inflight = Promise.resolve()
      .then(() => push(opts))
      .catch(() => false)
      .finally(() => { inflight = null; });
    return inflight;
  };
  const tick = () => {
    if (doc.hidden) return; // never push from a hidden tab on a timer
    let cur = null;
    try { cur = read(); } catch { return; }
    if (climbPushDue({ now: now(), cur, last: meta.last })) go({ keepalive: false });
  };
  const onHide = (e) => {
    if (e && e.type === 'visibilitychange' && !doc.hidden) return;
    let cur = null;
    try { cur = read(); } catch { return; }
    if (climbPushDue({ now: now(), cur, last: meta.last, gapMs: HIDE_GAP_MS })) go({ keepalive: true });
  };
  const timer = win.setInterval(tick, CLIMB_CHECK_MS);
  win.addEventListener('pagehide', onHide);
  doc.addEventListener('visibilitychange', onHide);
  installed = () => {
    win.clearInterval(timer);
    win.removeEventListener('pagehide', onHide);
    doc.removeEventListener('visibilitychange', onHide);
    installed = null;
  };
  return installed;
}
