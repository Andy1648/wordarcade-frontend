// e2e/flipbook-composite.spec.js — a hero flipbook (CastArt) is ONE transform animation per hero, and every frame is the same
// picture it was (dec12). It was 12 finite opacity animations, one per stacked frame layer: composited, but each time the page
// drew a frame for anything else Blink brought all 12 nodes' style up to date (board-names: 1,144 "Animation" invalidations in
// 3 s on the board). Now the frames sit side by side on one strip that steps by a window per frame.
//  - while it plays: one running animation, on .cast-strip, transform only, finite; none on a frame image;
//  - the same picture: each frame, held on the strip, matches the old rendering (that frame alone, stacked on the box) to within
//    anti-aliasing (frame 0 exactly);
// e2e/lb-flows-fit.spec.js — THE LEADERBOARD'S SECOND SCREENS fit (dec12 fit sweep, round 7): a board of 60 with the
// longest names (16 of the widest letters) and CJK names, every top-50 row wearing its numbered league seal, the league
// dividers between them, YOUR climb INTO a new league since your last look (the NEW · CHAMPION tag and the seal slam), another
// player's profile popup (tap their name) and the CLAIM YOUR NAME form of a player with no name yet. At 1920x743, 1366x625,
// 390x844 and 360x640: nothing on top of anything, nothing cut, nothing tiny. SHOTS=<dir> saves the pictures.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';

const SECRET = 'f7'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const LONG = ['WWMMWWMMWWMMWWMM', 'MMMMWWWWMMMMWWWW', 'WIDESTWHALEEVER1', 'CHARLIEHORSES123', 'DELTAFORCEXXWWMM'];
const CJK = ['海王星の勇者たち', '김치볶음밥최고', '龍之谷傳說玩家', 'すごいタイピスト', '天下无敌打字王'];
const nameOf = (i) => (i % 3 === 0 ? LONG[(i / 3) % LONG.length] : i % 3 === 1 ? CJK[i % CJK.length] : `PLAYER_${String(i).padStart(2, '0')}_XYZ`)
  .slice(0, 16);
// 60 rows, ranked by rebirths then level; YOU land at #8 (CHAMPION) and were #15 (TITAN) at your last look
const ROWS = Array.from({ length: 60 }, (_, i) => ({
  id: `r${i}`, username: `${nameOf(i)}`.slice(0, 25) + String.fromCharCode(65 + (i % 26)), level: 900 - i * 10, rebirths: 9 - Math.floor(i / 10),
  stars: 0, lifetime_words: 5000 - i, lifetime_letters: 25000, wins_per_word: 10, econ: 13, submitted_at: FUTURE,
}));
const ME = { id: 'me', username: 'WWMMWWMMWWMMWWM9', level: 835, rebirths: 9, stars: 0, lifetime_words: 4000, lifetime_letters: 20000, wins_per_word: 10, econ: 13, submitted_at: FUTURE };

const SHOW = { hero: 'riot', gear1: 'mk-kraken', gear2: 'mk-hydra', base_wins: 1900000, wins_per_word: 51300000, gears_found: 99, gears_total: 127, power: 16, bio: 'typing since the flash days. word bomb main, blitz enjoyer, will out-type you at 3am no cap' };

async function boot(page, w, h, claimed) {
  await page.setViewportSize({ width: w, height: h });
  await installBackendMock(page);
  const rows = ROWS.map((r) => ({ ...r }));
  if (claimed) rows.push({ ...ME });
  await mockBoard(page, [], { caps: true, shared: { rows, secrets: new Map(claimed ? [[SECRET, 'me']] : []), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
  await page.addInitScript(({ secret, me, claimed: c }) => {
    if (sessionStorage.getItem('lbf.seeded')) return;
    sessionStorage.setItem('lbf.seeded', '1');
    localStorage.setItem('taw.seenMenu', '1'); localStorage.setItem('taw.cast.main', 'riot');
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



test('the climb hero flipbook: one transform animation, every frame the same picture', async ({ page }) => {
  test.setTimeout(120000);
  const lb = await boot(page, 1366, 625, true);
  const host = lb.locator('.lb2-climb-cast.cast-flip').first();
  await expect(host.locator('.cast-frame')).toHaveCount(12, { timeout: 15000 });
  await expect.poll(() => host.evaluate((h) => h.querySelector('.cast-strip').getAnimations().length), { timeout: 8000 }).toBe(1);
  const r = await page.evaluate(() => {
    const running = document.getAnimations().filter((a) => a.playState === 'running');
    return running.map((a) => {
      const t = a.effect.target; const kf = a.effect.getKeyframes();
      return { cls: String(t.className), props: [...new Set(kf.flatMap((k) => Object.keys(k).filter((x) => !['offset', 'easing', 'composite', 'computedOffset'].includes(x))))].join(','), inf: a.effect.getComputedTiming().iterations === Infinity };
    });
  });
  expect(r.filter((a) => /cast-/.test(a.cls)), 'one finite transform animation on the strip').toEqual([{ cls: 'cast-strip', props: 'transform', inf: false }]);
  // hold the strip on each frame, then draw that frame the OLD way (alone, stacked on the box) and compare the pixels
  await host.evaluate((h) => Promise.all([...h.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))));
  // HOLD THE STRIP (dec14): the flipbook re-arms its own play every cycle (CastArt Flipbook: setTimeout(play, total + rest)).
  // A replay landing between the hand-set frame k and the screenshot started a fresh strip animation, which
  // `animations: 'disabled'` finished at its end state (frame 0) — so frame k compared against frame 0 (differed by 249). Not
  // a flicker a player sees: the play itself was never wrong. kitPlay catches a throwing animate() and plays nothing.
  await host.evaluate((h) => { h.querySelector('.cast-strip').animate = () => { throw new Error('held by the test'); }; });
  for (let k = 0; k < 12; k++) {
    await host.evaluate((h, k) => {
      const s = h.querySelector('.cast-strip');
      for (const a of s.getAnimations()) a.cancel();
      s.style.transform = `translateX(${-k * parseFloat(s.style.getPropertyValue('--pitch'))}px)`;
      h.querySelector('.cast-window').style.visibility = '';
      h.querySelector('.zz-ref')?.remove();
    }, k);
    await page.waitForTimeout(80);
    const now = await host.screenshot({ animations: 'disabled' });
    await host.evaluate(async (h, k) => {
      const ref = document.createElement('img');
      ref.className = 'zz-ref'; ref.src = `/cast/anim/${h.querySelector('.cast-frame').src.match(/anim\/(.+)-0\.webp/)[1]}-${k}.webp`;
      Object.assign(ref.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'contain' });
      h.querySelector('.cast-window').style.visibility = 'hidden';
      h.append(ref);
      await ref.decode().catch(() => {});
    }, k);
    await page.waitForTimeout(80);
    const old = await host.screenshot({ animations: 'disabled' });
    // the same picture: drawn the old way and the new way, at most a few anti-aliased edge pixels differ by a hair
    // (≤ 16/255 on ≤ 1 % of the box; measured: ≤ 11/255 on ~30 of 20,736 px at 1366x625)
    const d = await page.evaluate(async ([a, b]) => {
      const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
      const [A, B] = await Promise.all([load(a), load(b)]);
      const px = (i) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
      const p = px(A), q = px(B);
      let n = 0, max = 0;
      for (let j = 0; j < p.length; j += 4) { const m = Math.max(Math.abs(p[j] - q[j]), Math.abs(p[j + 1] - q[j + 1]), Math.abs(p[j + 2] - q[j + 2])); if (m) n++; if (m > max) max = m; }
      return { share: n / (p.length / 4), max, same: A.width === B.width && A.height === B.height };
    }, [`data:image/png;base64,${now.toString('base64')}`, `data:image/png;base64,${old.toString('base64')}`]);
    expect(d.same, `frame ${k}: the same box`).toBe(true);
    expect(d.max, `frame ${k}: no pixel differs by more than 16/255 (it differed by ${d.max})`).toBeLessThanOrEqual(16);
    expect(d.share, `frame ${k}: at most 1 % of pixels differ at all`).toBeLessThanOrEqual(0.01);
  }
});
