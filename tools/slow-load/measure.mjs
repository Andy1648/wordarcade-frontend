// measure.mjs — how long a LEADERBOARD PROFILE takes, click → name → description → gear (dec10, Andy: "ppls descriptions
// and gear taking a long time to load"). READ-ONLY against the real site: every write RPC is answered inside the page and
// blocked at the network layer too, and no analytics is sent.
//   node tools/slow-load/measure.mjs [--url=https://typeaword.com] [--profile=laptop|chromebook] [--idle=0|15000]
// ME_ID / ME_RANK / ME_HERO in the environment: the board row this browser plays as.
//                                    [--runs=3] [--rank=6] [--shots=<dir>] [--out=<file.json>]
// idle 0 = straight from the menu to the board to a player (nothing warmed); 15000 = a menu that sat 15 s first.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const URL0 = arg('url', 'https://typeaword.com');
const PROFILE = arg('profile', 'laptop');
const IDLE = Number(arg('idle', 0));
const RUNS = Number(arg('runs', 3));
const RANK = Number(arg('rank', 6));
const SHOTS = arg('shots', '');
const OUT = arg('out', '');
// a school Chromebook: 4x slower CPU than this machine, a busy classroom's wifi (Lighthouse's "slow 4G")
const SLOW = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

const browser = await chromium.launch();
const all = [];
for (let run = 0; run < RUNS; run++) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' }); // a fresh context: cold cache
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs', { urls: ['*posthog*', '*umami*', '*sentry.io*', '*accounts.google*', '*/rpc/lb_claim*', '*/rpc/lb_submit*', '*/rpc/lb_save*', '*/rpc/lb_showcase_set*', '*/rpc/lb_bio_set*', '*/rpc/lb_rebirth*', '*/rpc/lb_roll*', '*/rpc/lb_season2*', '*/rpc/lb_week*'] });
  if (PROFILE === 'chromebook') {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.emulateNetworkConditions', SLOW);
  }
  const reqs = [];
  const open = new Map();
  cdp.on('Network.requestWillBeSent', (e) => { open.set(e.requestId, { url: e.request.url, method: e.request.method, t: e.timestamp }); });
  cdp.on('Network.responseReceived', (e) => { const r = open.get(e.requestId); if (r) { r.status = e.response.status; r.cf = e.response.headers['cf-cache-status'] || e.response.headers['CF-Cache-Status']; r.cached = e.response.fromDiskCache; } });
  cdp.on('Network.loadingFinished', (e) => { const r = open.get(e.requestId); if (r) reqs.push({ ...r, ms: Math.round((e.timestamp - r.t) * 1000), kb: +(e.encodedDataLength / 1024).toFixed(1) }); });
  await page.addInitScript({ content: `window.__ME=${JSON.stringify({ id: process.env.ME_ID || '', username: 'SLOWLOAD', rank: Number(process.env.ME_RANK) || 0, hero: process.env.ME_HERO || '' })};if(!window.__ME.id)window.__ME=null;` });
  await page.addInitScript(() => {
    // a returning player with a name far down the board (the common case), no popups in the way
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('wa_has_played', '1');
    localStorage.setItem('taw.seen.patch', '2026-10-22');
    localStorage.setItem('taw.reveal', 'all');
    localStorage.setItem('taw.lb.secret', 'ab'.repeat(24));
    if (window.__ME) localStorage.setItem('taw.lb.profile', JSON.stringify(window.__ME));
    if (window.__ME && window.__ME.hero) { localStorage.setItem('taw.s2.heroes', JSON.stringify([window.__ME.hero])); localStorage.setItem('taw.main', window.__ME.hero); }
    if (window.__ME && window.__ME.rank) localStorage.setItem('taw.lb.lastRank', String(window.__ME.rank)); // what a returning player's browser has
    const real = window.fetch;
    window.fetch = (u, o) => {
      const s = String((u && u.url) || u);
      if (/\/rest\/v1\/rpc\//.test(s) && !/lb_caps/.test(s)) return new Promise((r) => setTimeout(() => r(new Response('{"ok":true}', { status: 200 })), 60)); // a write costs ~60 ms for real
      return real(u, o);
    };
    // the marks: first time each thing is on screen after the last click
    const M = { marks: {}, t0: 0 };
    window.__M = M;
    const on = (k, ok) => { if (M.t0 && M.marks[k] == null && ok) M.marks[k] = Math.round(performance.now() - M.t0); };
    document.addEventListener('click', (e) => { M.t0 = e.timeStamp; M.marks = {}; }, true);
    document.addEventListener('load', (e) => {
      const el = e.target;
      const c = el.closest && el.closest('[data-testid="profile-gears"] > *');
      if (c) on(`gear${[...c.parentNode.children].indexOf(c) + 1}Art`, true);
    }, true);
    const tick = () => {
      if (M.t0) {
        const q = (s) => document.querySelector(s);
        on('board', q('.lb2'));
        on('rows', q('.lb2-row'));
        const f = M.marks.face == null && [...document.querySelectorAll('.lb2-row .lb2-face img')].find((i) => i.complete && i.naturalWidth); // the list opens on your own row, so not simply the first
        on('face', f);
        on('card', q('[data-testid="profile-card"] .pc-name'));
        on('bio', q('[data-testid="profile-card"] .pc-bio-t'));
        on('gearName', q('[data-testid="profile-gear-1"] .pc-gear-name'));
        on('gearGlyph', q('[data-testid="profile-gear-1"] .mb-glyph, [data-testid="profile-gear-1"] img'));
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await page.goto(URL0, { waitUntil: 'commit' });
  const nav = page.locator('[data-nav="leaderboard"]');
  await nav.waitFor({ state: 'visible', timeout: 180000 }).catch(async () => { await page.screenshot({ path: `${process.env.TEMP || '.'}/stuck.png` }); throw new Error('no menu'); });
  const menuMs = Date.now() - t0;
  if (IDLE) { await page.mouse.move(400, 500); await page.mouse.move(420, 520); await page.waitForTimeout(IDLE); }
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(close|skip|got it|✕)/i.test(x.textContent.trim()) && x.closest('[role=dialog]')); if (b) b.click(); });
  const since = () => reqs.length;
  const names = (a) => reqs.slice(a).map((r) => ({ ms: r.ms, kb: r.kb, cf: r.cf, u: r.url.replace(/^https?:\/\/[^/]+/, '').replace(/\?select=.*?(&|$)/, '?…$1').slice(0, 90), m: r.method }));
  const step = async (act, until, wait = 40000) => {
    const a = since();
    await page.evaluate(() => { window.__M.t0 = 0; });
    await act();
    const ok = await page.waitForFunction((u) => u.every((k) => window.__M.marks[k] != null), until, { timeout: wait, polling: 50 }).then(() => true, () => false);
    const marks = await page.evaluate(() => window.__M.marks);
    return { ok, marks, reqs: names(a) };
  };
  const out = { run, menuMs };
  out.board = await step(() => nav.click({ force: true, noWaitAfter: true }), ['rows', 'face']);
  if (IDLE) await page.waitForTimeout(1500);
  const row = (n) => page.locator(`.lb2-row[data-rank="${n}"]`);
  if (SHOTS && run === 0) { mkdirSync(SHOTS, { recursive: true }); }
  const shoot = SHOTS && run === 0 ? (async () => { for (let i = 0; i < 8; i++) { await page.waitForTimeout(150); await page.screenshot({ path: `${SHOTS}/${PROFILE}-${IDLE ? 'warm' : 'cold'}-${i}.png` }).catch(() => {}); } }) : null;
  const want = ['card', 'bio', 'gearName', 'gear1Art', 'gear2Art'];
  let s;
  out.first = await step(async () => { await row(RANK).click({ noWaitAfter: true }); if (shoot) s = shoot(); }, want);
  await s;
  await page.locator('.pc-x').click();
  out.second = await step(() => row(RANK + 1).click({ noWaitAfter: true }), want);
  await page.locator('.pc-x').click();
  out.again = await step(() => row(RANK).click({ noWaitAfter: true }), ['card', 'bio', 'gearName', 'gearGlyph'], 15000);
  all.push(out);
  const f = (x) => Object.entries(x.marks).map(([k, v]) => `${k} ${v}`).join(' · ') + (x.ok ? '' : '  (INCOMPLETE)');
  console.log(`\n[${PROFILE} idle ${IDLE}] run ${run + 1}: menu ${menuMs}ms`);
  for (const k of ['board', 'first', 'second', 'again']) {
    console.log(`  ${k}: ${f(out[k])}`);
    if (run === 0) for (const r of out[k].reqs) if (/rest\/v1|assets\/|\/gear\/|unlisted/.test(r.u)) console.log(`      ${r.m} ${r.ms}ms ${r.kb}KB ${r.cf || ''} ${r.u}`);
  }
  await ctx.close();
}
await browser.close();
const med = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const sum = {};
for (const k of ['board', 'first', 'second', 'again']) { sum[k] = {}; for (const m of new Set(all.flatMap((r) => Object.keys(r[k].marks)))) sum[k][m] = med(all.map((r) => r[k].marks[m])); sum[k].rest = med(all.map((r) => r[k].reqs.filter((x) => /rest\/v1/.test(x.u)).length)); }
console.log('\nMEDIAN', JSON.stringify({ url: URL0, profile: PROFILE, idle: IDLE, runs: RUNS, ...sum }, null, 1));
if (OUT) writeFileSync(OUT, JSON.stringify({ url: URL0, profile: PROFILE, idle: IDLE, median: sum, all }, null, 1));
