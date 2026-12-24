// e2e/lb-flows-fit.spec.js — THE LEADERBOARD'S SECOND SCREENS fit (dec12 fit sweep, round 7): a board of 60 with the
// longest names (16 of the widest letters) and CJK names, every top-50 row wearing its numbered league seal, the league
// dividers between them, YOUR climb INTO a new league since your last look (the NEW · CHAMPION tag and the seal slam), another
// player's profile popup (tap their name) and the CLAIM YOUR NAME form of a player with no name yet. At 1920x743, 1366x625,
// 390x844 and 360x640: nothing on top of anything, nothing cut, nothing tiny. SHOTS=<dir> saves the pictures.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';
import { fitProblems } from './support/fitProblems.js';

const OUT = process.env.SHOTS || '';
if (OUT) mkdirSync(OUT, { recursive: true });
const SECRET = 'f7'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const LONG = ['WWMMWWMMWWMMWWMM', 'MMMMWWWWMMMMWWWW', 'WIDESTWHALEEVER1', 'CHARLIEHORSES123', 'DELTAFORCEXXWWMM'];
const CJK = ['海王星の勇者たち', '김치볶음밥최고', '龍之谷傳說玩家', 'すごいタイピスト', '天下无敌打字王'];
const nameOf = (i) => (i % 3 === 0 ? LONG[(i / 3) % LONG.length] : i % 3 === 1 ? CJK[i % CJK.length] : `PLAYER_${String(i).padStart(2, '0')}_XYZ`)
  .slice(0, 16);
// 60 rows, ranked by rebirths then level; YOU land at #8 (CHAMPION) and were #15 (TITAN) at your last look
const ROWS = Array.from({ length: 60 }, (_, i) => ({
  id: `r${i}`, username: `${nameOf(i)}`.slice(0, 15) + String.fromCharCode(65 + (i % 26)), level: 900 - i * 10, rebirths: 9 - Math.floor(i / 10),
  stars: 0, lifetime_words: 5000 - i, lifetime_letters: 25000, wins_per_word: 10, econ: 13, submitted_at: FUTURE,
}));
const ME = { id: 'me', username: 'WWMMWWMMWWMMWWM9', level: 835, rebirths: 9, stars: 0, lifetime_words: 4000, lifetime_letters: 20000, wins_per_word: 10, econ: 13, submitted_at: FUTURE };

const SHOW = { gear1: 'mk-kraken', gear2: 'mk-hydra', base_wins: 1900000, wins_per_word: 51300000, gears_found: 99, gears_total: 127, power: 16, bio: 'typing since the flash days. word bomb main, blitz enjoyer, will out-type you at 3am no cap' };
const settle = (page) => page.waitForFunction(() => document.getAnimations().every((a) => {
  const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming();
  return a.playState !== 'running' || !t || t.iterations === Infinity;
}), null, { timeout: 8000 }).catch(() => {});
const snap = async (page, tag, rootSel, skip = []) => {
  await page.waitForTimeout(400);
  await settle(page);
  if (OUT) await page.screenshot({ path: `${OUT}/${tag}.png` });
  expect.soft(await page.evaluate(fitProblems, { rootSel, skip }), tag).toEqual([]);
};

async function boot(page, w, h, claimed) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  const rows = ROWS.map((r) => ({ ...r }));
  if (claimed) rows.push({ ...ME });
  await mockBoard(page, [], { caps: true, shared: { rows, secrets: new Map(claimed ? [[SECRET, 'me']] : []), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
  await page.addInitScript(({ secret, me, claimed: c }) => {
    if (sessionStorage.getItem('lbf.seeded')) return;
    sessionStorage.setItem('lbf.seeded', '1');
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.seen.patch', '2026-10-22');
    localStorage.setItem('taw.econ', '12');
    localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 835, f: 0.1, rc: 9, v: 10 }));
    localStorage.setItem('taw.s2.rebirths', '9');
    window.__TAW_NO_ACHIEVEMENT_GRANT = true;
    window.__TAW_NO_CONTRACTS = true;
    window.__TAW_NO_AUTONAME = true;
    if (c) {
      localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'me', username: me }));
      localStorage.setItem('taw.lb.secret', secret);
      // the last look: you were #15 (TITAN) — this look is a climb INTO CHAMPION
      localStorage.setItem('taw.s2.lbseen', JSON.stringify({ all: { me: 15 }, week: {} }));
    }
  }, { secret: SECRET, me: ME.username, claimed });
  // every player has a showcase (big numbers, a long bio) except r9, who has none yet (the card's "?" tiles)
  await page.route('**/rest/v1/profile_showcase*', (route) => {
    const q = decodeURIComponent(new URL(route.request().url()).search);
    const ids = (q.match(/profile_id=(?:eq\.([^&]+)|in\.\(([^)]*)\))/) || []).slice(1).filter(Boolean).join(',').split(',').filter((id) => id && id !== 'r9');
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ids.map((profile_id) => ({ profile_id, ...SHOW }))) });
  });
  await page.goto('/?portal=1&season2=1');
  await navControl(page, 'leaderboard').click();
  const lb = page.locator('.lb2');
  await lb.waitFor({ state: 'visible' });
  await expect(lb.locator('.lb2-col--1')).toHaveAttribute('data-id', /.+/, { timeout: 15_000 });
  return lb;
}

for (const [w, h] of [[1920, 743], [1366, 625], [390, 844], [360, 640]]) {
  const sz = `${w}x${h}`;
  test(`LEADERBOARD ${sz}: seals, league dividers, NEW tier, a profile popup — long + CJK names fit`, async ({ page }) => {
    test.setTimeout(90_000);
    const lb = await boot(page, w, h, true);
    await expect(lb.locator('.lb2-new-tier')).toContainText('NEW · CHAMPION', { timeout: 10_000 });
    await page.waitForTimeout(2600); // the seals stamp, then YOUR seal slams (1.7 s + the climb)
    await snap(page, `lb-${sz}-board`, '.lb2');
    // the dividers: scroll the list down to the TITAN line
    const sep = lb.locator('.lb2-sep.is-league').first();
    await expect(sep).toBeAttached();
    await sep.scrollIntoViewIfNeeded();
    // YOUR row is sticky: here it is pinned over the rows it scrolled past (on purpose) - the board shot checks it
    await snap(page, `lb-${sz}-dividers`, '.lb2', ['.lb2-row.is-me']);

    // another player's name → their profile: one with a full showcase (a CJK name), one with none yet (a long name)
    for (const [id, tag] of [['r4', 'profile'], ['r9', 'profile-empty']]) {
      const other = lb.locator(`.lb2-row[data-id="${id}"]`);
      await other.scrollIntoViewIfNeeded();
      await other.click();
      const pf = page.getByTestId('profile-card');
      await expect(pf).toBeVisible({ timeout: 10_000 });
      if (tag === 'profile') await expect(pf.locator('.pc-gear[data-slot="1"] .pc-gear-name')).toHaveText('KRAKEN', { timeout: 10_000 });
      await snap(page, `lb-${sz}-${tag}`, '[data-testid="profile-card"]');
      // dec24: at 390 the ✕ reached 4px into a long name's box (and its stroke 8px past it) - the name keeps clear of the ✕
      const gap = await pf.evaluate((el) => { const n = el.querySelector('.pc-name').getBoundingClientRect(); const x = el.querySelector('.pc-x').getBoundingClientRect(); return n.bottom <= x.top || n.top >= x.bottom ? 99 : Math.round(x.left - n.right); });
      expect(gap, `${tag}: the name box ends >= 8px left of the ✕`).toBeGreaterThanOrEqual(8);
      await pf.locator('.pc-x').click();
      await expect(pf).toBeHidden();
    }
  });

  test(`LEADERBOARD ${sz}: a player with no name — CLAIM YOUR NAME fits`, async ({ page }) => {
    test.setTimeout(90_000);
    const lb = await boot(page, w, h, false);
    const claim = lb.locator('.lb2-me-btn.is-claim');
    await expect(claim).toBeVisible({ timeout: 10_000 });
    await snap(page, `lb-${sz}-unclaimed`, '.lb2');
    // PC: YOUR CLIMB carries its own CLAIM button (the panel was one line in an empty box); a phone has the YOU pill only
    const panelClaim = lb.locator('.lb2-climb-claim');
    if (w >= 900) await panelClaim.click(); else await claim.click();
    await expect(lb.locator('.lb2-rename.is-claim')).toBeVisible();
    await lb.locator('.lb2-rename-input').fill('WWMMWWMMWWMMWWMM');
    // the form drops over the podium like a menu: the podium under it is covered, not overlapped
    await snap(page, `lb-${sz}-claim`, '.lb2', ['.lb2-top3', '.lb2-podium']);
  });
}
