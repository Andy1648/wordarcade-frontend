// a11y/useRunAnnouncer.js — the solo-mode side of the screen-reader announcer (dec12): CHAIN, FUSE, WORD RACE, the RUSHes,
// LONGSHOT. Each mode hands over values its screen ALREADY shows; this hook diffs them against the last values it saw
// (refs only — no state, no game logic) and speaks each change into the ONE pooled live node (a11y/announce.js):
//   runKey      changes on every new run → `startText` is read (and every other diff resets)
//   prompt      the current letter / fragment / clue line → read when it changes
//   accepted    { count, word } → "<word> accepted." when count climbs
//   rejectKey   bumps per reject → "Rejected: <rejectText>."
//   lives       a number → "Lost a life. N left." when it drops
//   low         true while the clock is in its red zone → `lowText`, at most once per LOW_GAP_MS
//   over        true once the run ended → `endText`
// Pass derived booleans (`low`), never a per-frame number: the effects then rerun only when something changed.
import { useEffect, useRef } from 'react';
import { announce } from './announce.js';

export const LOW_GAP_MS = 5000;

export function useRunAnnouncer({
  runKey = 0, startText = '', prompt = '', accepted = null, rejectKey = 0, rejectText = '',
  lives = null, low = false, lowText = 'Hurry.', over = false, endText = '',
}) {
  const r = useRef({ run: undefined, prompt: '', count: 0, reject: 0, lives: null, low: false, lowAt: -Infinity, over: false });

  // a new run: read the start line, forget the last run's values
  useEffect(() => {
    if (r.current.run === runKey) return;
    r.current = { run: runKey, prompt, count: accepted ? accepted.count : 0, reject: rejectKey, lives, low: false, lowAt: -Infinity, over };
    if (startText) announce(startText);
    if (prompt) announce(prompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runKey, startText]);

  const count = accepted ? accepted.count : 0;
  useEffect(() => {
    if (count > r.current.count && accepted) announce(accepted.word ? `${String(accepted.word).toLowerCase()} accepted.` : 'Accepted.');
    r.current.count = count;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  useEffect(() => {
    if (rejectKey !== r.current.reject && rejectKey) announce(`Rejected${rejectText ? `: ${String(rejectText).toLowerCase()}` : ''}.`);
    r.current.reject = rejectKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rejectKey]);

  useEffect(() => {
    const before = r.current.lives;
    r.current.lives = lives;
    if (typeof before === 'number' && typeof lives === 'number' && lives < before && lives > 0) {
      announce(`Lost a life. ${lives} ${lives === 1 ? 'life' : 'lives'} left.`);
    }
  }, [lives]);

  useEffect(() => {
    if (prompt && prompt !== r.current.prompt && !over) announce(prompt);
    r.current.prompt = prompt;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompt]);

  useEffect(() => {
    const was = r.current.low;
    r.current.low = low;
    if (!low || was || over) return;
    const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (t - r.current.lowAt < LOW_GAP_MS) return;
    r.current.lowAt = t;
    announce(lowText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [low]);

  useEffect(() => {
    if (over && !r.current.over && endText) announce(endText);
    r.current.over = over;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
}
