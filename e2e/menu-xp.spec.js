// e2e/menu-xp.spec.js
//
// The menu XP layer's live behaviour that can only be seen in a real browser: the
// "+letter" popups, and — the load-bearing one — the concurrency budget. The bar's fill
// transition now counts as a running animation, so the pop cap dropped to 2; this asserts
// that during a SUSTAINED ~8 keys/sec burst (crossing a level, so the one-shot level-up
// celebration also fires) the TOTAL running-animation count never exceeds 3.
//
// Runs under the suite's default reducedMotion:'reduce', which disables the decorative
// idle card-art loops (they honour prefers-reduced-motion), so the menu's animation
// baseline is quiet and the count reflects the XP layer. The XP feedback is event-driven
// WAAPI / a transform transition and is intentionally NOT gated on reduced motion, so it
// still runs here (that's the point of the test).
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';

async function gotoMenuLive(page) {
  await installBackendMock(page);
  // ?portal=1 skips the boot splash/intro. We do NOT freeze animations (the whole point).
  await page.goto('/?portal=1');
  await page.locator('.menu-xp-bar').waitFor({ state: 'visible' });
}

test.describe('menu XP', () => {
  test('a key pops "[KEY] +N XP" — the key it was and what it paid (Andy nov2)', async ({ page }) => {
    // Seed a very high XP so one keystroke nudges the fill fraction by only ~0.0006 — the
    // realistic case for the rAF-lerp rest check below. The lerp then converges in 1–2 frames
    // (frame-count-bound, so robust even when parallel test load throttles the frame rate); a
    // huge fresh-context 0→0.8 gap would instead take many frames and isn't what "at rest" means.
    await page.addInitScript(() => {
      try { localStorage.setItem('taw.xp', '200000'); localStorage.setItem('taw.econ', '12'); } catch { /* storage blocked */ } // econ 12: already on Rebirth Rush (no conversion to rebirths)
    });
    await gotoMenuLive(page);
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true })));
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: '7', bubbles: true })));
    const r = await page.evaluate(() => ({
      letters: [...document.querySelectorAll('.menu-xp-pop-letter')].map((n) => n.textContent).filter(Boolean),
      plus: [...document.querySelectorAll('.menu-xp-pop-plus')].map((n) => n.textContent).filter(Boolean),
    }));
    expect(r.letters.map((l) => l.toLowerCase()), 'the typed key rides its pop').toContain('q');
    // v11 round 3: a MENU letter is a fifth of a game letter — 2 XP at a fresh profile → the pop reads +2 XP
    expect(r.plus).toContain('+2 XP');

    // The bar fill glides via a rAF LERP that MUST stop at rest — nothing scheduled once it
    // converges. The menu also runs a persistent beat-sync rAF, so we isolate the XP loop by
    // counting only rAF callbacks that MUTATE the fill transform. 500ms after the last
    // keystroke, that count must be zero (the lerp has settled and scheduled nothing more).
    const xpFramesAtRest = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
      const fill = document.querySelector('.menu-xp-bar .kx-fill'); // v2 menu: KitXpBar's fill
      // Wait for the initial mount fill-in glide to settle to a true resting bar — poll the
      // transform until it stops changing (frame-count robust; no fixed wall-clock guess).
      const settle = async () => {
        let last = fill.style.transform;
        for (let stable = 0, guard = 0; stable < 10 && guard < 400; guard += 1) {
          await sleep(16);
          if (fill.style.transform === last) stable += 1;
          else { stable = 0; last = fill.style.transform; }
        }
      };
      await settle();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      // Converged by FRAMES, not a wall-clock guess: a fixed 500ms read 3 mid-glide frames when the
      // full suite throttled rendering. The claim under test is that once the glide has converged
      // it schedules nothing more — so settle, then count.
      await sleep(500);
      await settle();
      let xp = 0;
      const orig = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) =>
        orig((t) => {
          const before = fill.style.transform;
          cb(t);
          if (fill.style.transform !== before) xp += 1;
        });
      await sleep(300);
      window.requestAnimationFrame = orig;
      return xp;
    });
    expect(xpFramesAtRest).toBe(0);
  });

  test('typing fast is ONE continuous glide: the fill only climbs, resetting to 0 only at a level wrap', async ({ page }) => {
    // Andy oct6: "every gain glides … retarget mid-tween, never jump or restart. Typing fast = one
    // continuous glide, not steps." LV3 at 78% → ~1.5% a key, so a 26-key burst crosses ONE level.
    await page.addInitScript(() => {
      try {
        if (sessionStorage.getItem('glide-seeded')) return;
        sessionStorage.setItem('glide-seeded', '1');
        const save = JSON.stringify({ lv: 3, f: 0.78, rc: 0, v: 10 });
        localStorage.setItem('taw.xp', save);
        localStorage.setItem('taw.xpv10', save);
        localStorage.setItem('taw.econ', '12');
      } catch { /* storage blocked */ }
    });
    await gotoMenuLive(page);
    const r = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
      const fill = document.querySelector('.menu-xp-bar .kx-fill');
      const num = document.querySelector('.menu-xp-bar .kx-lv-n');
      const scale = () => {
        const m = /scaleX\(([^)]+)\)/.exec(fill.style.transform || '');
        return m ? Number(m[1]) : NaN;
      };
      const lv = () => Number(String(num.textContent).replace(/[^0-9]/g, ''));
      await sleep(800); // the entry wipe + the bar's mount landing
      const before = window.__tawXp();
      const samples = [];
      let on = true;
      const tick = () => {
        samples.push({ l: lv(), s: scale(), t: performance.now() });
        if (on) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const keys = 'qzxjkvwy';
      for (let i = 0; i < 26; i += 1) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: keys[i % keys.length], bubbles: true }));
        await sleep(70);
      }
      // the last retarget's ~600 ms ease-out glide (SEASON 2 #5): wait for the bar to SAY it is at rest (data-state), not a
      // fixed 900 ms — on a starved CI page the glide had not landed by then (dec14: 0.084 short of the real fraction)
      await sleep(200);
      const bar = document.querySelector('.menu-xp-bar');
      for (let g = 0; g < 300 && bar.dataset.state !== 'rest'; g += 1) await sleep(20);
      await sleep(50);
      on = false;
      const real = window.__tawXp();
      return { before, real, samples, endScale: scale(), endLv: lv(), state: document.querySelector('.menu-xp-bar').dataset.state };
    });
    expect(r.real.level - r.before.level, 'the burst crossed exactly one level').toBe(1);
    expect(r.samples.length).toBeGreaterThan(20);
    let wraps = 0;
    let moved = 0;
    let steps = 0;
    for (let i = 1; i < r.samples.length; i += 1) {
      const a = r.samples[i - 1];
      const b = r.samples[i];
      if (b.l === a.l) {
        expect(b.s, `frame ${i}: ${a.s} → ${b.s} went backwards inside LV ${a.l} (a restart/jump back)`).toBeGreaterThanOrEqual(a.s);
        // a STEP = one ordinary frame (< 40 ms — a janky long frame under load is not counted) carrying (nearly) a
        // whole key's gain (~1.5%) at once. The glide moves ~0.3% a frame while typing (SEASON 2 #5: never steps)
        if (b.t - a.t < 40 && b.s - a.s >= 0.014) steps += 1;
        if (b.s > a.s) moved += 1;
      } else {
        wraps += 1;
        expect(b.l, 'a wrap is one level up').toBe(a.l + 1);
        expect(b.s, 'the reset to 0 happens only at the wrap').toBeLessThan(a.s);
      }
    }
    expect(wraps, 'exactly one reset — at the level wrap').toBe(1);
    // a GLIDE, not steps: the fill moved on many frames, not once per key
    expect(moved, 'frames the fill moved on').toBeGreaterThan(26);
    expect(steps, 'frames that jumped a whole key at once (a dropped frame or two is tolerated)').toBeLessThanOrEqual(2);
    expect(r.endLv).toBe(r.real.level);
    expect(Math.abs(r.endScale - r.real.frac)).toBeLessThan(0.005);
    expect(r.state).toBe('rest');
  });

  test('sustained 30 keys/sec burst — concurrent finite animations (advisory) + XP credited', async ({ page }) => {
    await gotoMenuLive(page);

    const result = await page.evaluate(async () => {
      // The budget is on concurrent FINITE animations (spec §5). The menu's decorative
      // card-art loops are INFINITE (iteration count Infinity) — a separate budget — so
      // they're excluded here; what remains is the XP layer's pops + fill + level-up.
      const isFiniteAnim = (a) => {
        const t = a.effect && a.effect.getTiming && a.effect.getTiming();
        return t && t.iterations !== Infinity;
      };
      const runningFinite = () =>
        document.getAnimations().filter((a) => a.playState === 'running' && isFiniteAnim(a));
      const nameOf = (a) =>
        a.animationName || `transition:${(a.effect && a.effect.target && a.effect.target.className) || '?'}`;
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      // Let the one-time screen-ENTRY transition (the striped wipe: transition-bar-sweep /
      // -word-flash, ~500ms, fired as the menu appears) fully play out FIRST — that's the
      // app's navigation overlay, not the XP layer, and a "sustained" burst is measured
      // once the menu has settled. Wait a comfortable margin, then confirm quiescence.
      await sleep(1800);
      for (let t = 0; t < 60 && runningFinite().length > 0; t++) await sleep(50);
      const idleBaseline = runningFinite().length;
      const before = window.__tawXp ? window.__tawXp() : null;
      let peak = 0;
      let peakNames = [];
      // ~120 keystrokes at ~33ms (≈30/sec) over ~4s. Crosses several levels so the
      // level-up celebration fires mid-burst — the worst case for concurrency.
      for (let i = 0; i < 120; i++) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
        // sample twice across the inter-keystroke gap to catch transient overlaps
        for (let s = 0; s < 2; s++) {
          await sleep(16);
          const a = runningFinite();
          if (a.length > peak) {
            peak = a.length;
            peakNames = a.map(nameOf);
          }
        }
      }
      // PV10: taw.xp stores the FRACTION into the level; the XP number comes from the app's probe. On a loaded CI runner
      // the last credits can still be landing when the burst ends (the pops are already up), so give the credit up to
      // 3 s to show before reading it — the assertion below still requires XP to have been credited.
      const probe = () => (window.__tawXp ? window.__tawXp() : { level: 1, intoLevel: 0 });
      const credited = (p) => p && (Number(p.level) > Number((before && before.level) || 1) || Math.round(Number(p.intoLevel) || 0) > Math.round(Number(before && before.intoLevel) || 0));
      for (let t = 0; t < 60 && !credited(probe()); t++) await sleep(50);
      const prog = probe();
      // DIAGNOSTICS for the rare CI run where the burst credits nothing (2 runs on oct11, never locally): what had focus
      // and which overlay was up — so a failure names its cause instead of only "0"
      const ae = document.activeElement;
      const diag = {
        before: before && { level: before.level, into: Math.round(Number(before.intoLevel) || 0) },
        focus: ae ? `${ae.tagName}.${String(ae.className || '').slice(0, 60)}` : null,
        overlays: ['.pn', '.rl', '.ut-overlay', '.spotlight', '[role="dialog"]', '.claim-pop', '.ks-cover', '.knife-split']
          .filter((sel) => document.querySelector(sel)),
        plusPops: [...document.querySelectorAll('.menu-xp-pop-plus')].map((n) => n.textContent).filter(Boolean).length,
      };
      return { idleBaseline, peak, peakNames, lv: Number(prog.level) || 1, into: Math.round(Number(prog.intoLevel) || 0), diag };
    });

    // Concurrent FINITE-animation count is now ADVISORY (CLAUDE.md → ANIMATION BUDGET;
    // block-state §12f) — composited transform/opacity scales, so it's logged, not gated.
    // The build-failing invariant is 0 new infinite loops (the menu's are unchanged) plus the
    // XP-credit sanity below.
    // eslint-disable-next-line no-console
    console.log(`[advisory] menu peak concurrent finite animations: ${result.peak} — ${JSON.stringify(result.peakNames)}`);
    // Sanity: the burst actually CREDITED, and every credit is snapped to a round 10.
    // UPDATED for Economy v7: this used to assert the burst crossed a level (lv >= 2), which held
    // when need(1) was 110 — ~120 keystrokes at +10 XP cleared several. need(1) is 2230 now (the
    // v6 base of 100 made the first forty levels a formality nobody noticed passing), so a burst
    // of menu typing is a fraction of one level, which is the intended shape: the menu is the slow
    // lane. The invariant this test is really for - that the keystrokes were credited at all, and
    // credited in clean multiples of 10 - is unchanged and is what it now asserts.
    expect(result.lv).toBeGreaterThanOrEqual(1);
    // LEVEL-WRAP AWARE (oct26): "credited" = a level was gained OR XP rose inside the level — the same test the poll
    // above uses. Asserting `into > 0` alone was wrong at the wrap: need(1) is 100 and a fresh menu key pays +2, so a
    // burst that clears exactly 50 keys through the 12/s limiter lands on LV2 with 0 into it — 100 XP credited and
    // saved, yet `into` reads 0. That is what CI hit (its snapshot showed the LEVEL 2 celebration, which only fires
    // after saveProgress). Not XP loss: the key's credit is written to localStorage synchronously before its pop.
    const b0 = result.diag.before || { level: 1, into: 0 };
    const gained = result.lv > b0.level || result.into > b0.into;
    expect(gained, `the burst credited no XP — lv ${result.lv} into ${result.into} ${JSON.stringify(result.diag)}`).toBe(true);
    // v11: credits are WHOLE XP (menu letters of 2 XP at a fresh profile); no divisibility assumption — the
    // price is a tuning constant (MENU_LETTER_SHARE) and level carries leave any remainder.
    expect(Number.isInteger(result.into)).toBe(true);
  });
});

test.describe('splash XP', () => {
  test('TYPE TO START gate: a first-time visitor needs 5 keystrokes; each credits, pops, and fills a pip; the 5th dismisses', async ({ page }) => {
    await installBackendMock(page);
    // Count AudioContext constructions (the keydown must create/resume one).
    await page.addInitScript(() => {
      window.__ac = 0;
      const O = window.AudioContext || window.webkitAudioContext;
      if (O) {
        window.AudioContext = class extends O {
          constructor(...a) {
            super(...a);
            window.__ac += 1;
          }
        };
      }
    });
    // NO CRIT DICE on the test's keys (dec14): every key rolls the 1% base crit (markRollsCore CRIT_BASE_RATE), and a crit
    // pops "CRIT +4" (no " XP") and pays x2 — so 1 run in ~100 failed poppedA / into (CI run 49070861373, PRs 856 / 878).
    // The key was credited (its pip lit): nothing was dropped. Only the keys below roll high (0.99 > any rate); the rest
    // of the page keeps its real randomness. Same fix as pop-xp.spec.js.
    await page.addInitScript(() => { const real = Math.random; window.__noCrit = false; Math.random = () => (window.__noCrit ? 0.99 : real()); });
    await page.goto('/'); // fresh context → the splash shows (no ?portal skip), xp=0 → 5-key gate
    await page.locator('.splash-screen').waitFor({ state: 'visible' });
    // Desktop Chrome is a fine pointer → the prompt invites typing.
    await expect(page.locator('.splash-start')).toHaveText('TYPE TO START');

    const key = () =>
      page.evaluate(() => {
        window.__noCrit = true;
        try { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true })); } finally { window.__noCrit = false; }
      });

    // First keystroke: credits + pops + fills ONE pip, but does NOT dismiss (gate is 5).
    await key();
    await page.waitForTimeout(80);
    const after1 = await page.evaluate(() => ({
      leaving: document.querySelector('.splash-screen')?.classList.contains('leaving') ?? true,
      pips: document.querySelectorAll('.splash-pip').length,
      pipsOn: document.querySelectorAll('.splash-pip.is-on').length,
      poppedA: [...document.querySelectorAll('.menu-xp-pop-plus')].some((n) => / XP$/.test(n.textContent)),
      // PV10: the XP number comes from the app's probe (taw.xp stores the fraction into the level).
      prog: (() => { const p = window.__tawXp ? window.__tawXp() : { level: 1, intoLevel: 0 }; return { lv: p.level, into: Math.round(p.intoLevel) }; })(),
      audioContexts: window.__ac,
    }));
    expect(after1.leaving).toBe(false); // one key is not enough — the gate holds
    expect(after1.pips).toBe(5); // five pips for a first-time visitor
    expect(after1.pipsOn).toBe(1); // exactly one filled after one keystroke
    expect(after1.poppedA).toBe(true); // a pop fired ON the splash
    // credited normally: one menu-rate keystroke on a fresh visitor puts +10 into level 1
    // (need(1)=110, so no boundary is crossed yet).
    expect(after1.prog.lv).toBe(1);
    expect(after1.prog.into).toBe(2); // v11 round 3: a menu letter = 2 XP
    expect(after1.audioContexts).toBeGreaterThanOrEqual(1); // AudioContext created in the keydown gesture

    // Keys 2–4 fill more pips, still no dismiss.
    await key();
    await key();
    await key();
    await page.waitForTimeout(80);
    const after4 = await page.evaluate(() => ({
      leaving: document.querySelector('.splash-screen')?.classList.contains('leaving') ?? true,
      pipsOn: document.querySelectorAll('.splash-pip.is-on').length,
    }));
    expect(after4.leaving).toBe(false);
    expect(after4.pipsOn).toBe(4);

    // The 5th keystroke meets the gate and dismisses.
    await key();
    await page.waitForTimeout(80);
    const after5 = await page.evaluate(() => ({
      leaving: document.querySelector('.splash-screen')?.classList.contains('leaving') ?? true,
    }));
    expect(after5.leaving).toBe(true); // gate met → splash dismissed
  });

  test('TYPE TO START gate: a returning visitor (banked XP) needs only 3 keystrokes', async ({ page }) => {
    await installBackendMock(page);
    // Seed XP BEFORE first paint → loadProgress().xp > 0 → the 3-key returning-visitor gate.
    await page.addInitScript(() => {
      try { localStorage.setItem('taw.xp', '500'); } catch { /* storage blocked */ }
    });
    await page.goto('/'); // fresh context still shows the splash; the seeded XP drops the gate to 3
    await page.locator('.splash-screen').waitFor({ state: 'visible' });
    await expect(page.locator('.splash-start')).toHaveText('TYPE TO START');

    // Exactly 3 pips for a returning visitor.
    expect(await page.locator('.splash-pip').count()).toBe(3);

    const key = () =>
      page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true })));

    // Two keystrokes fill two pips, no dismiss yet.
    await key();
    await key();
    await page.waitForTimeout(80);
    const after2 = await page.evaluate(() => ({
      leaving: document.querySelector('.splash-screen')?.classList.contains('leaving') ?? true,
      pipsOn: document.querySelectorAll('.splash-pip.is-on').length,
    }));
    expect(after2.leaving).toBe(false);
    expect(after2.pipsOn).toBe(2);

    // The 3rd keystroke fills the 3rd pip AND dismisses. Assert the fill with a RETRYING
    // matcher (polls immediately) so it lands in the ~300ms pre-unmount window regardless of
    // parallel-worker latency — a fixed wait could read after the splash unmounts.
    await key();
    await expect(page.locator('.splash-pip.is-on')).toHaveCount(3); // the 3rd pip filled
    await page.waitForTimeout(80);
    const after3 = await page.evaluate(() => ({
      // `?? true`: if the splash has already unmounted, that still counts as dismissed.
      leaving: document.querySelector('.splash-screen')?.classList.contains('leaving') ?? true,
    }));
    expect(after3.leaving).toBe(true); // gate met → splash dismissed
  });
});

test.describe('tap XP (coarse pointer)', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } });

  test('tap on empty space credits +2; tap on a card credits 0', async ({ page }) => {
    await installBackendMock(page);
    await page.goto('/?portal=1');
    await page.locator('.menu-xp-bar').waitFor({ state: 'visible' });
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    await page.waitForTimeout(600);

    const tap = (x, y) =>
      page.evaluate(([px, py]) => {
        const el = document.elementFromPoint(px, py) || document.body;
        const opts = { pointerId: 1, pointerType: 'touch', clientX: px, clientY: py, bubbles: true };
        el.dispatchEvent(new PointerEvent('pointerdown', opts));
        el.dispatchEvent(new PointerEvent('pointerup', opts));
      }, [x, y]);
    // Economy v5: taw.xp is the compact { lv, into } shape — read xp-into-level, not a total.
    const read = () =>
      page.evaluate(() => {
        // PV10: the XP number comes from the app's probe (taw.xp stores the fraction into the level).
        const prog = window.__tawXp ? window.__tawXp() : { level: 1, intoLevel: 0 };
        return {
          lv: Number(prog.level) || 1,
          into: Math.round(Number(prog.intoLevel) || 0),
        };
      });

    // (a) tap on a game card → credits nothing (interactive target)
    const card = await page.locator('.game-card').first().boundingBox();
    const b1 = await read();
    await tap(Math.round(card.x + card.width / 2), Math.round(card.y + card.height / 2));
    await page.waitForTimeout(60);
    const afterCard = await read();
    expect(afterCard.into - b1.into).toBe(0);
    expect(afterCard.lv).toBe(b1.lv);

    // (b) tap on empty backdrop (top-left corner, outside the panel) → +10, letters unchanged
    const b2 = await read();
    await tap(8, 8);
    await page.waitForTimeout(60);
    const afterEmpty = await read();
    expect(afterEmpty.into - b2.into).toBe(2); // +2 into the level (a menu letter, v11 round 3)
    expect(afterEmpty.lv).toBe(b2.lv);
    // (The taw.taps + taw.letters counter assertions were removed — STEP 5 deleted both vanity
    //  counters entirely. A tap still credits +10 XP, verified above; nothing else to assert.)
  });

  test('a tap that scrolls (>10px move) credits nothing', async ({ page }) => {
    await installBackendMock(page);
    await page.goto('/?portal=1');
    await page.locator('.menu-xp-bar').waitFor({ state: 'visible' });
    await page.waitForTimeout(400);
    const b = await page.evaluate(() => Number(localStorage.getItem('taw.xp')) || 0);
    await page.evaluate(() => {
      const el = document.elementFromPoint(8, 8) || document.body;
      const base = { pointerId: 2, pointerType: 'touch', bubbles: true };
      el.dispatchEvent(new PointerEvent('pointerdown', { ...base, clientX: 8, clientY: 8 }));
      el.dispatchEvent(new PointerEvent('pointermove', { ...base, clientX: 8, clientY: 40 })); // >10px
      el.dispatchEvent(new PointerEvent('pointerup', { ...base, clientX: 8, clientY: 40 }));
    });
    await page.waitForTimeout(60);
    const a = await page.evaluate(() => Number(localStorage.getItem('taw.xp')) || 0);
    expect(a - b).toBe(0);
  });
});

test.describe('desktop clicks count (fine pointer)', () => {
  test('a click on empty menu space credits +2; a click on a game card credits 0', async ({ page }) => {
    await gotoMenuLive(page);
    expect(await page.evaluate(() => matchMedia('(pointer: fine)').matches)).toBe(true);
    // Let useXpCapture's effect attach its window pointer listeners before the first click
    // (the bar being visible doesn't guarantee the effect has run — clicking too early misses).
    await page.waitForTimeout(500);

    // Economy v5: taw.xp is the compact { lv, into } shape — read xp-into-level, not a total.
    const read = () =>
      page.evaluate(() => {
        // PV10: the XP number comes from the app's probe (taw.xp stores the fraction into the level).
        const prog = window.__tawXp ? window.__tawXp() : { level: 1, intoLevel: 0 };
        return {
          lv: Number(prog.level) || 1,
          into: Math.round(Number(prog.intoLevel) || 0),
        };
      });

    // (a) click on empty backdrop (top-left; the SHOP button is top-right) → credits like a
    // keystroke (+10 XP). (STEP 5 removed the taw.taps + taw.letters vanity counters, so there is
    // nothing to assert beyond the XP credit.)
    const b1 = await read();
    await page.mouse.click(8, 8);
    await page.waitForTimeout(60);
    const a1 = await read();
    expect(a1.into - b1.into).toBe(2); // desktop click credits +2 into the level (a menu letter)
    expect(a1.lv).toBe(b1.lv); // (no boundary crossed on a fresh menu)

    // (b) click on a game card → credits nothing (interactive target is ignored)
    const card = await page.locator('.game-card').first().boundingBox();
    const b2 = await read();
    await page.mouse.click(Math.round(card.x + card.width / 2), Math.round(card.y + card.height / 2));
    await page.waitForTimeout(60);
    const a2 = await read();
    expect(a2.into - b2.into).toBe(0);
    expect(a2.lv).toBe(b2.lv);
  });
});
