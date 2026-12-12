// e2e/pc-fill.spec.js — GEARS, STATS, REBIRTH and PROFILE FILL A PC SCREEN (Andy dec12: every PC screen as clean and full
// as the dec10 menu). At Andy's real Chrome (1920x743), the Chromebook sizes and the usual laptops, with a heavy save
// (R12, 6-digit balances, a 16-char name):
//   - STATS / REBIRTH: the page spans the window (a short-wide window used to frame it in 220–340px empty margins), and the
//     CRIT + ALL TIME rows end flush with the multiplier chain above them;
//   - GEARS: the reel's cards fill the panel's height (1920x743 sat 187px cards in a 500px panel), and after a roll the
//     result line sits inside the panel, clear of the cards;
//   - PROFILE: a big desktop gets a big card;
//   - on every one: the main blocks never overlap and nothing runs off the screen. 390x844 checks the phone is untouched.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { holdRoll } from './support/roll.js';

const SIZES = [[1920, 743], [1366, 625], [1280, 650], [1366, 768], [1920, 1080], [390, 844]];
const OWN = ['mk-hydra', 'mk-origin', 'mk-chronos', 'mk-singularity', 'mk-kraken', 'mk-monsoon', 'mk-headmaster', 'mk-blaze'];

async function open(page, w, h, nav, { level = 87 } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  await page.route('**/umami.is/**', (r) => r.abort());
  const marks = {};
  OWN.forEach((id, i) => { marks[id] = { n: 99, first: 1 + i }; });
  await page.addInitScript(({ marks, level }) => {
    if (sessionStorage.getItem('pcfill.seeded')) return;
    sessionStorage.setItem('pcfill.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    for (const [k, v] of Object.entries({
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.xp': JSON.stringify({ lv: 60, into: 0 }), 'taw.s2.xp': JSON.stringify({ lv: level, f: 0.6, rc: 12, v: 10 }),
      'taw.s2.rebirths': '12', 'taw.s2.wins': '948250',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: 184250, peak: 60, streak: 3, mig: 1 }),
      'taw.markRolls': JSON.stringify({ v: 3, rolls: 999, sinceEpic: 0, sinceLegendary: 0, everEpic: true, starter: true, marks, milestones: [] }),
      'taw.permanentMarks': JSON.stringify(Object.keys(marks)),
      'taw.mark': 'mk-hydra', 'taw.s2.mark2': 'mk-origin',
      'taw.lb.profile': JSON.stringify({ id: 'e2e-pcfill', username: 'BETTERTHANANDYXX' }),
    })) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  }, { marks, level });
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.evaluate(() => document.fonts.ready);
  await page.locator(`[data-nav="${nav}"]:visible`).first().click();
  await page.locator('.ovsk-overlay').waitFor({ state: 'detached', timeout: 20_000 }).catch(() => {});
}

/** Boxes of the visible `sels`: overlapping pairs (> 2px both ways) and any box past the viewport. */
const layout = (page, sels) => page.evaluate((sels) => {
  // a full-width text block (the centred STATS title) is measured by its INK, not its box
  const inkOf = (e) => { if (!e.matches('.st2-title')) return e.getBoundingClientRect(); const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
  const box = sels.flatMap((sel) => [...document.querySelectorAll(sel)].map((e) => ({ sel, e, r: inkOf(e) })))
    .filter(({ e, r }) => r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden');
  const overlaps = [];
  for (let i = 0; i < box.length; i += 1) for (let j = i + 1; j < box.length; j += 1) {
    const a = box[i]; const b = box[j];
    if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (x > 2 && y > 2) overlaps.push(`${a.sel} × ${b.sel}`);
  }
  const off = box.filter(({ r }) => r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
    .map(({ sel, r }) => `${sel} [${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)}]`);
  return { overlaps, off };
}, sels);
const rectOf = (page, sel) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; });

for (const [w, h] of SIZES) {
  const pc = w > 480;

  test(`${w}x${h} STATS: the page spans the window, the rows line up, nothing overlaps or runs off`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, w, h, 'stats');
    await page.locator('.st2-chain').waitFor();
    await page.waitForTimeout(1600); // the entrance slams
    const m = await layout(page, ['.st2-back', '.st2-title', '.st2-tab', '.st2-hero', '.st2-chip', '.st2-crit', '.st2-life']);
    expect(m.overlaps, 'overlapping blocks').toEqual([]);
    expect(m.off, 'off the screen').toEqual([]);
    if (w >= 1100) {
      const chain = await rectOf(page, '.st2-chain');
      const life = await rectOf(page, '.st2-life');
      const chips = await page.locator('.st2-chip').evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().right)));
      expect(chain.w / w, 'the chain spans the window').toBeGreaterThan(0.9);
      expect(Math.abs(chips - chain.r), 'the last chip reaches the row end').toBeLessThan(4);
      expect(Math.abs(life.r - chain.r), 'ALL TIME ends flush with the chain').toBeLessThan(3);
    }
  });

  for (const level of [87, 240]) test(`${w}x${h} REBIRTH (LV ${level}): the stage spans the window, nothing overlaps or runs off`, async ({ page }) => {
    test.setTimeout(90_000);
    {
      await open(page, w, h, 'rebirth', { level });
      await page.locator('.rb2-get').waitFor();
      await page.waitForTimeout(900);
      const m = await layout(page, ['.rb2-head > *', '.rb2-now-after', '.rb2-actions', '.rb2-get', '.rb2-track-head', '.rb2-ms']);
      expect(m.overlaps, `overlapping blocks (LV ${level})`).toEqual([]);
      if (pc) expect(m.off, `off the screen (LV ${level})`).toEqual([]);
      if (pc && w >= 1280) {
        const get = await rectOf(page, '.rb2-get');
        const head = await rectOf(page, '.rb2-head');
        expect(head.w / w, 'the page spans the window').toBeGreaterThan(0.88);
        expect(w - get.r, 'YOU GET reaches the right side').toBeLessThan(w * 0.08);
      }
    }
  });

  test(`${w}x${h} GEARS: the cards fill the panel; after a roll the result line sits clear inside it`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, w, h, 'gears');
    await page.locator('.rs-roll').waitFor();
    await page.waitForTimeout(600);
    const card = () => rectOf(page, '.rs-cell.is-land');
    const stage = await rectOf(page, '.rs-stage');
    const rest = await card();
    if (pc) {
      // the landing card holds ≥ 55% of the panel's height (the FOUND row + THE CHASE share a 1080-tall panel)
      expect(rest.h / stage.h, `card ${Math.round(rest.h)}px in a ${Math.round(stage.h)}px panel`).toBeGreaterThan(0.55);
      expect(rest.t, 'the card clears the top frame').toBeGreaterThan(stage.t + 6);
      expect(rest.b, 'the card clears the bottom frame').toBeLessThan(stage.b - 6);
    }
    await holdRoll(page);
    await page.locator('.rs-result').first().waitFor({ timeout: 20_000 }).catch(() => {});
    // dismiss whatever reveal covers the reel, then measure the landed state
    for (let i = 0; i < 6 && await page.locator('.rs-cut.is-on').count(); i += 1) { await page.mouse.click(8, h / 2); await page.waitForTimeout(600); }
    await page.waitForTimeout(800);
    const landed = await card();
    expect(Math.abs(landed.h - rest.h), 'a roll never resizes the cards').toBeLessThan(1);
    const res = page.locator('.rs-result').first();
    if (pc && await res.count()) {
      const r = await rectOf(page, '.rs-result');
      const st = await rectOf(page, '.rs-stage');
      expect(r.t, 'the result line is under the card').toBeGreaterThanOrEqual(landed.b - 2);
      expect(r.b, 'the result line stays inside the panel').toBeLessThanOrEqual(st.b);
    }
    const m = await layout(page, ['.rs-top > *', '.rs-stage', '.rs-pity', '.rs-rollcol', '.rs-auto-btn', '.rs-rates-btn']);
    expect(m.overlaps, 'overlapping blocks').toEqual([]);
    if (pc) expect(m.off, 'off the screen').toEqual([]);
  });

  test(`${w}x${h} PROFILE: a big card on a big screen, nothing overlaps or runs off`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, w, h, 'profile');
    const pf = page.getByTestId('profile-popup');
    await pf.waitFor({ state: 'visible' });
    await page.waitForTimeout(500);
    const m = await layout(page, ['.pf-head > *', '.pf-left .hs', '.pf-hero', '.pf-kit', '.pf-nameline > *', '.pf-medal', '.pf .pc-bio']);
    expect(m.overlaps, 'overlapping blocks').toEqual([]);
    expect(m.off, 'off the screen').toEqual([]);
    const card = await rectOf(page, '[data-testid="profile-popup"]');
    if (w >= 1500 && h > 900) expect(card.w, 'a big desktop gets the big card').toBeGreaterThan(1200);
    if (pc) expect(card.w / w, 'the card is the main thing on screen').toBeGreaterThan(0.5);
  });
}
