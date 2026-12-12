// e2e/phone-tiny-text.spec.js — the dec12 phone pass found three spots on a 360x640 phone that predate the PC work:
//   1. the Blitz round-break moment titles (IN THE LEAD / THINK ALIKE) and the final card's award titles (MVP …) were
//      ~10px, and the break's answer chips stepped down to ~9.5px on the fit ladder;
//   2. the gear reveal's perk caption (WINS ON A WIN STREAK) scaled with the card to ~9px;
//   3. on CONTRACTS a task that wrapped to three lines ran 4px into its 0 / 5 counter.
// Every one is held to the 13px --fs-label floor (font-size × any transform scale), and nothing touched may overlap.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { menuReady } from './support/menu.js';
import { holdRoll } from './support/roll.js';

const ME = 'e2e-player';
const FLOOR = 12.9; // 13px, less sub-pixel rounding
const SIZES = [[360, 640], [390, 844], [412, 915]];
const NAMES = ['YOU', 'BETTERTHANANDYXX', '龍之谷の王様プレイヤー', 'MIA', 'SUPERCALIFRAGILI', '김민준최고수'];
const OWN = ['mk-hydra', 'mk-origin', 'mk-chronos', 'mk-singularity'];

async function boot(page, [w, h]) {
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/umami.is/**', (r) => r.abort());
  const mock = await installBackendMock(page);
  const marks = {};
  OWN.forEach((id, i) => { marks[id] = { n: 99, first: 1 + i }; });
  await page.addInitScript((marks) => {
    if (sessionStorage.getItem('ptt.seeded')) return;
    sessionStorage.setItem('ptt.seeded', '1');
    for (const k of ['init', 'gems', 'power', 'gears', 'markRolls', 'rebirth', 'board', 'keyTier']) localStorage.setItem('taw.tut.' + k, '1');
    for (const [k, v] of Object.entries({
      'taw.seenMenu': '1', 'taw.seenMenuSpotlight': '1', 'taw.seenGameSpotlight': '1', 'taw.rollsOn': '1', 'taw.marksRevealed': '1',
      'taw.s2.xp': JSON.stringify({ lv: 87, f: 0.6, rc: 12, v: 10 }), 'taw.s2.rebirths': '12',
      'taw.s2.gems': JSON.stringify({ v: 1, bal: 184250, peak: 60, streak: 3, mig: 1 }),
      'taw.markRolls': JSON.stringify({ v: 3, rolls: 999, sinceEpic: 0, sinceLegendary: 0, everEpic: true, starter: true, marks, milestones: [] }),
      'taw.permanentMarks': JSON.stringify(Object.keys(marks)), 'taw.mark': 'mk-hydra',
    })) localStorage.setItem(k, v);
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
  }, marks);
  await page.goto('/?portal=1&season2=1');
  await menuReady(page);
  await page.evaluate(() => document.fonts.ready);
  return mock;
}

/** Every finite animation has ended (the entrance slams scale the text mid-flight). */
const settled = (page) => page.evaluate(() => Promise.all(document.getAnimations()
  .filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && t.endTime !== Infinity; })
  .map((a) => a.finished.catch(() => {}))));

/** Rendered text px of every visible match (font-size × the element's transform scale), smallest first. */
const sizes = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => {
  const r = e.getBoundingClientRect();
  if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') return null;
  // the float layout width (offsetWidth rounds to a whole px: ±2% on a 25px "+2" chip)
  const cs = getComputedStyle(e);
  const px = (k) => parseFloat(cs[k]) || 0;
  let w = parseFloat(cs.width);
  if (w > 0 && cs.boxSizing !== 'border-box') w += px('paddingLeft') + px('paddingRight') + px('borderLeftWidth') + px('borderRightWidth');
  const scale = w > 0 ? r.width / w : e.offsetWidth ? r.width / e.offsetWidth : 1;
  return { t: e.textContent.trim().slice(0, 24), px: +(parseFloat(getComputedStyle(e).fontSize) * scale).toFixed(1) };
}).filter(Boolean).sort((a, b) => a.px - b.px), sel);

/** Pairs of sibling boxes (not nested) that overlap by more than 1px both ways. */
const overlaps = (page, sel) => page.evaluate((sel) => {
  const els = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 1);
  const out = [];
  for (let i = 0; i < els.length; i += 1) for (let j = i + 1; j < els.length; j += 1) {
    const a = els[i]; const b = els[j];
    if (a.contains(b) || b.contains(a)) continue;
    const p = a.getBoundingClientRect(); const q = b.getBoundingClientRect();
    const x = Math.min(p.right, q.right) - Math.max(p.left, q.left);
    const y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (x > 1 && y > 1) out.push(`${a.className} "${a.textContent.trim().slice(0, 16)}" × ${b.className} "${b.textContent.trim().slice(0, 16)}"`);
  }
  return out;
}, sel);

async function blitz(page, size) {
  const m = await boot(page, size);
  const players = NAMES.map((name, i) => ({ id: i ? `p${i}` : ME, name, isHost: i === 0 }));
  m.pushToClient({ type: 'room_update', payload: { code: 'ABCD', hostId: ME, players, gameType: 'category-blitz', status: 'waiting' } });
  m.pushToClient({ type: 'game_started', payload: { gameType: 'category-blitz' } });
  m.pushToClient({ type: 'round_start', payload: { round: 1, totalRounds: 2, timerSeconds: 60, category: 'Pizza toppings', categoryId: 'x', rerollsRemaining: 1, topN: 376 } });
  await page.locator('.cb-category-display').waitFor();
  const answers = ['pepperoni and pineapple', 'buffalo chicken with ranch', 'olives', 'ham', 'anchovies', 'sun dried tomatoes'];
  const res = players.map((p, i) => ({ id: p.id, name: p.name, answers: answers.slice(0, 2 + (i % 5)), roundScore: 2 + (i % 5) }));
  m.pushToClient({ type: 'round_end', payload: { round: 1, totalRounds: 2, category: 'Pizza toppings', nextInMs: 30000, sampleAnswers: ['figs', 'clams'], playerResults: res } });
  await page.locator('.sc-show').waitFor();
  return { m, res };
}

for (const size of SIZES) {
  const tag = `${size[0]}x${size[1]}`;

  test(`${tag} Blitz: break moment titles, answer chips and the final's award titles stay ≥ 13px, nothing overlaps`, async ({ page }) => {
    test.setTimeout(90_000);
    const { m, res } = await blitz(page, size);
    await page.waitForTimeout(1500); // the board's fit ladder measures again after the reveal lands
    await settled(page);
    for (const sel of ['.sc-moment-title', '.sc-chips .cb-answer-chip']) {
      const s = await sizes(page, sel);
      expect(s.length, `${sel} rendered`).toBeGreaterThan(0);
      // the chips carry headroom over the floor (CI's fonts measured a 13px "+2" chip at 12.8)
      expect(s[0].px, `${sel} smallest: ${JSON.stringify(s[0])}`).toBeGreaterThanOrEqual(sel.includes('chip') ? 13.5 : FLOOR);
    }
    expect(await overlaps(page, '.sc-moment, .sc-card'), 'break: moments / cards overlap').toEqual([]);

    m.pushToClient({ type: 'game_over', payload: { winnerId: ME, finalScores: res.map((r) => ({ id: r.id, name: r.name, score: r.roundScore * 2 })) } });
    await page.locator('.game-over-overlay .sc-award').first().waitFor();
    await settled(page);
    const t = await sizes(page, '.sc-award-title, .sc-award-who');
    expect(t.length).toBeGreaterThan(0);
    expect(t[0].px, `award text smallest: ${JSON.stringify(t[0])}`).toBeGreaterThanOrEqual(FLOOR);
    expect(await overlaps(page, '.sc-award'), 'award tiles overlap').toEqual([]);
    // each award's title and name stay inside their tile
    const spill = await page.evaluate(() => [...document.querySelectorAll('.sc-award')].flatMap((a) => {
      const r = a.getBoundingClientRect();
      return [...a.querySelectorAll('.sc-award-title, .sc-award-who')].filter((e) => { const q = e.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1 || q.bottom > r.bottom + 1; }).map((e) => e.textContent);
    }));
    expect(spill, 'award text spills its tile').toEqual([]);
    // the final card still fits the phone without a scrollbar on the card
    const card = await page.locator('.game-over-card').evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight, b: e.getBoundingClientRect().bottom }));
    expect(card.sh - card.ch, 'the final card does not scroll').toBeLessThanOrEqual(1);
  });

  test(`${tag} gear reveal: the perk caption under the big number stays ≥ 13px and inside the card`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => { const real = Math.random; Math.random = () => (window.__rollRng ? 0.9996 : real()); });
    await boot(page, size);
    await page.locator('[data-nav="gears"]:visible').first().click();
    await page.locator('.rs-roll').waitFor({ timeout: 40_000 });
    await page.evaluate(() => { window.__rollRng = true; });
    await holdRoll(page);
    await expect(page.getByTestId('roll-cutscene')).toHaveClass(/is-on/, { timeout: 12_000 });
    await page.evaluate(() => { window.__rollRng = false; });
    await page.locator('.rs-cut-keep').waitFor({ timeout: 15_000 });
    await page.waitForTimeout(4000);
    const s = await sizes(page, '.rs-cut-card .mc-kind');
    expect(s.length).toBeGreaterThan(0);
    expect(s[0].px, `caption: ${JSON.stringify(s[0])}`).toBeGreaterThanOrEqual(FLOOR);
    const fit = await page.locator('.rs-cut-card .mc-kind').first().evaluate((e) => {
      const card = e.closest('.rs-cut-card').getBoundingClientRect(); const r = e.getBoundingClientRect();
      const num = e.parentElement.querySelector('.mc-num'); const n = num && num.getBoundingClientRect();
      return { inside: r.left >= card.left - 1 && r.right <= card.right + 1, clipped: e.scrollWidth > e.clientWidth + 1, underNum: !n || r.top >= n.bottom - 2 };
    });
    expect(fit, 'caption sits inside the card, unclipped, under the number').toEqual({ inside: true, clipped: false, underNum: true });
  });

  test(`${tag} CONTRACTS: a wrapped task line never runs into its counter`, async ({ page }) => {
    test.setTimeout(90_000);
    await boot(page, size);
    await page.locator('[data-nav="contracts"]:visible').first().click();
    await page.locator('.cx3-task').first().waitFor();
    await settled(page);
    const bad = await page.evaluate(() => [...document.querySelectorAll('.cx3-body')].map((b) => {
      const t = b.querySelector('.cx3-task'); const n = b.querySelector('.cx3-nums');
      if (!t || !n) return null;
      const tr = t.getBoundingClientRect(); const nr = n.getBoundingClientRect();
      return tr.bottom > nr.top + 1 ? `"${t.textContent.trim()}" ends at ${Math.round(tr.bottom)}, counter starts at ${Math.round(nr.top)}` : null;
    }).filter(Boolean));
    expect(bad, 'task line × counter').toEqual([]);
    // and every card's content still sits inside its card
    const out = await page.evaluate(() => [...document.querySelectorAll('.cx3-card .kstc-card')].flatMap((c) => {
      const r = c.getBoundingClientRect();
      return [...c.querySelectorAll('.cx3-task, .cx3-nums, .cx3-foot')].filter((e) => e.getBoundingClientRect().bottom > r.bottom + 1).map((e) => e.className);
    }));
    expect(out, 'contract content below its card').toEqual([]);
  });
}
