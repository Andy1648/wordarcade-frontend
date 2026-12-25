// e2e/visibility-60s-solo.spec.js — the HIDDEN-TAB audit of the solo modes, 60 s away (the 10 s half and what is
// asserted: e2e/hidden-tab-solo.spec.js). Named to sort into the last CI shard, away from the heavy middle one.
import { test } from '@playwright/test';
import { MODES, hiddenTabRun } from './support/hiddenTabSolo.js';

test.use({ reducedMotion: 'no-preference' });

for (const [name, m] of Object.entries(MODES)) {
  test(`hidden tab: ${name}, 60 s away`, async ({ page }) => {
    test.setTimeout(150000);
    await hiddenTabRun(page, name, m, 60);
  });
}
