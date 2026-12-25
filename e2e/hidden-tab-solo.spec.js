// e2e/hidden-tab-solo.spec.js — the HIDDEN-TAB audit of the solo modes (dec14). Each mode is started, the
// tab is hidden mid-round (e2e/support/hiddenTab.js: hidden visibility, rAF held, timers throttled to 1 s)
// for 10 s and for 60 s, then shown again. Logged per run: the round's own state before / after (clock,
// lives, prompt), music playing while hidden, SFX started while hidden, and the burst of animations / SFX
// in the first 300 ms back against the busiest 300 ms before hiding. ASSERTED: no music while hidden (it resumes on
// return), no burst of animations / sounds on return, no page error. The game clocks are LOGGED, not asserted: every
// solo clock keeps running while the tab is hidden (by design — see the PR for the table and the proposal).
// (the 60 s cases: e2e/visibility-60s-solo.spec.js; the body: e2e/support/hiddenTabSolo.js)
import { test } from '@playwright/test';
import { MODES, hiddenTabRun } from './support/hiddenTabSolo.js';

test.use({ reducedMotion: 'no-preference' });

for (const [name, m] of Object.entries(MODES)) {
  test(`hidden tab: ${name}, 10 s away`, async ({ page }) => {
    test.setTimeout(100000);
    await hiddenTabRun(page, name, m, 10);
  });
}
