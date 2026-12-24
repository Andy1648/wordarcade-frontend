// e2e/lb-names-fit.spec.js — NAMES ARE NEVER CUT (Andy oct21: "you have to let them shrink the name … find room"). On the
// season-2 LEADERBOARD every name — YOUR pill in the header, the podium, the rows — is drawn WHOLE: never an ellipsis,
// never past its slot (YOUR pill scales to its slot; since the oct29 audit the podium + rows keep a readable floor and
// WRAP instead of shrinking to 6.5px), and YOUR pill never reaches the centred LEADERBOARD title. The names here
// are the 16-character maximum (the widest letters too), at the Chromebook sizes and on phones.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { mockBoard } from './support/boardMock.js';
import { navControl } from './support/menu.js';

const SECRET = 'd5'.repeat(24);
const FUTURE = Date.now() + 3_600_000;
const row = (id, username, o) => ({ id, username, level: 10, rebirths: 0, stars: 0, lifetime_words: 500, lifetime_letters: 2500, wins_per_word: 10, econ: 13, submitted_at: FUTURE, ...o });
const ME = 'WWMMWWMMWWMMWWMM'; // 16 — the longest legal name, in the widest letters

for (const [w, h] of [[1280, 720], [1366, 768], [1280, 551], [1920, 1080], [390, 844], [360, 640]]) {
  test(`every leaderboard name is whole at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; });
    const rows = [
      row('a', 'MMMMWWWWMMMMWWWW', { stars: 1, level: 5 }),
      row('b', 'CHARLIEHORSES123', { rebirths: 9, level: 900 }),
      row('c', 'WIDESTWHALEEVER1', { rebirths: 9, level: 100 }),
      row('d', 'DELTAFORCEXXWWMM', { rebirths: 2, level: 9999 }),
      row('e', 'ECHO', { rebirths: 1, level: 50 }),
      row('me', ME, { level: 60, rebirths: 1 }),
    ];
    await mockBoard(page, [], { caps: true, shared: { rows, secrets: new Map([[SECRET, 'me']]), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
    await page.addInitScript(({ secret, me }) => {
      if (sessionStorage.getItem('lbn.seeded')) return;
      sessionStorage.setItem('lbn.seeded', '1');
      localStorage.setItem('taw.seenMenu', '1');
      localStorage.setItem('taw.seenMenuSpotlight', '1');
      localStorage.setItem('taw.lb.profile', JSON.stringify({ id: 'me', username: me }));
      localStorage.setItem('taw.lb.secret', secret);
      localStorage.setItem('taw.econ', '12');
      localStorage.setItem('taw.s2.xp', JSON.stringify({ lv: 60, f: 0.1, rc: 1, v: 10 }));
      localStorage.setItem('taw.s2.rebirths', '1');
    }, { secret: SECRET, me: ME });
    await page.goto('/?portal=1&season2=1');
    await navControl(page, 'leaderboard').click();
    const lb = page.locator('.lb2');
    await lb.waitFor({ state: 'visible' });
    await expect(lb.locator('.lb2-col--1')).toHaveAttribute('data-id', /.+/, { timeout: 10_000 });
    await page.waitForTimeout(1200); // the podium rise / list slide land; FitText re-measures once the font is in
    const r = await page.evaluate(() => {
      const bad = [];
      const names = [...document.querySelectorAll('.lb2 .lb2-me-v, .lb2 .lb2-pod-name-t, .lb2 .lb2-name')];
      for (const el of names) {
        const b = el.getBoundingClientRect();
        if (b.width === 0) continue;
        const cs = getComputedStyle(el);
        if (cs.textOverflow === 'ellipsis' || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none')) { bad.push(`${el.textContent}: cut (ellipsis / clamp)`); continue; }
        const inner = el.querySelector('.fit-in');
        if (inner) {
          // YOUR pill: a FitText scaled down to its slot
          const v = inner.getBoundingClientRect();
          if (v.left < b.left - 1.5 || v.right > b.right + 1.5) bad.push(`${el.textContent}: drawn past its slot (${Math.round(v.left)}..${Math.round(v.right)} in ${Math.round(b.left)}..${Math.round(b.right)})`);
          continue;
        }
        // the podium + the rows (oct29 audit): never shrunk under a readable floor - they WRAP instead. Whole = every
        // letter drawn inside the name's box, nothing hidden by an overflow clip, at >= 13px (16px on a phone)
        const rg = document.createRange(); rg.selectNodeContents(el);
        const v = rg.getBoundingClientRect();
        if (v.left < b.left - 1.5 || v.right > b.right + 1.5) bad.push(`${el.textContent}: drawn past its slot (${Math.round(v.left)}..${Math.round(v.right)} in ${Math.round(b.left)}..${Math.round(b.right)})`);
        if (cs.overflow !== 'visible' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 3)) bad.push(`${el.textContent}: clipped`);
        const floor = document.querySelector('.lb2--narrow') ? 16 : 13;
        if (parseFloat(cs.fontSize) < floor - 0.5) bad.push(`${el.textContent}: ${cs.fontSize} (under ${floor}px)`);
      }
      const me = document.querySelector('.lb2-me-btn');
      const title = document.querySelector('.lb2-title');
      let hit = false;
      if (me && title) {
        const a = me.getBoundingClientRect();
        const rg = document.createRange(); rg.selectNodeContents(title);
        const t = rg.getBoundingClientRect(); // the title's LETTERS — its box spans the whole header
        hit = Math.min(a.right, t.right) - Math.max(a.left, t.left) > 2 && Math.min(a.bottom, t.bottom) - Math.max(a.top, t.top) > 2;
      }
      return { bad, hit, n: names.length, me: me ? me.textContent : '' };
    });
    expect(r.n).toBeGreaterThan(3);
    expect(r.me).toContain(ME);
    expect(r.bad, 'every name whole, inside its slot').toEqual([]);
    expect(r.hit, 'YOUR pill never reaches the LEADERBOARD title').toBe(false);
  });
}

// dec20 live sweep 2: on a 390 phone a fixed 34px ▲▼ column sat empty on every still row and a comma'd level ("1,935")
// ran out of its column into REBIRTHS ("R941,695"), while the name column broke CYBERPSYCHO in half. An 11-letter name now
// stays on ONE line at 390, and the R and LV numbers never touch.
for (const [w, h] of [[390, 844], [360, 640]]) {
  test(`phone rows: names get the room, R and LV never touch at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await installBackendMock(page);
    await page.addInitScript(() => { window.__TAW_NO_ACHIEVEMENT_GRANT = true; localStorage.setItem('taw.seenMenu', '1'); localStorage.setItem('taw.seenMenuSpotlight', '1'); });
    const names = ['TOM_PEARL', 'ETHAN3411', 'YAOGUANGZAI', 'CYBERPSYCHO', 'MADXONOFPS', 'JAYDENKIRK', 'BELAC82', 'TOASTER'];
    const rows = names.map((u, i) => row(`r${i}`, u, { level: 1935 - i * 60, rebirths: 108 - i * 3 }));
    await mockBoard(page, [], { caps: true, shared: { rows, secrets: new Map(), saves: new Map() }, econ: true, boardEcon: true, weekly: true, season2: true });
    await page.goto('/?portal=1&season2=1');
    await navControl(page, 'leaderboard').click();
    await page.locator('.lb2-row').nth(4).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    const m = await page.evaluate(() => [...document.querySelectorAll('.lb2-row')].map((r) => {
      const n = r.querySelector('.lb2-name'); const rr = r.querySelector('.lb2-r').getBoundingClientRect();
      const lv = r.querySelector('.lb2-lv'); const range = document.createRange(); range.selectNodeContents(lv); const t = range.getBoundingClientRect();
      return { name: n.textContent.replace(/\u200b/g, ''), lines: Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).fontSize)), gap: Math.round(t.left - rr.right) };
    }));
    // dec21: at 360 the PODIUM's name column was 5px short of an 11-letter name at 16px (YAOGUANGZAI broke in two) - it gets the room
    const pod = await page.evaluate(() => [...document.querySelectorAll('.lb2-top3 .lb2-pod-name-t')].map((n) => {
      const g = document.createRange(); g.selectNodeContents(n);
      return { name: n.textContent.replace(/\u200b/g, ''), fs: parseFloat(getComputedStyle(n).fontSize), lines: new Set([...g.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top))).size };
    }));
    expect(pod.length).toBe(3);
    for (const p of pod) {
      expect(p.lines, `podium ${p.name}: one line at ${w}`).toBe(1);
      expect(p.fs, `podium ${p.name}: the phone's 16px name floor`).toBeGreaterThanOrEqual(16);
    }
    for (const x of m) {
      expect(x.gap, `${x.name}: the level's digits clear REBIRTHS`).toBeGreaterThanOrEqual(2);
      if (w >= 390 && x.name.length <= 11) expect(x.lines, `${x.name}: one line at ${w}`).toBeLessThanOrEqual(1);
    }
  });
}
