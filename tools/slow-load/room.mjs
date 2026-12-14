// room.mjs — how long the OTHER player's name and hero take to show in a room, and what it costs in requests.
//   node tools/slow-load/room.mjs [--url=https://typeaword.com] [--profile=laptop|chromebook] [--runs=3]
// It opens a real (short-lived, two-tab) room on the site's own server. Every Supabase write is answered inside the page.
import { chromium } from '@playwright/test';
import { menuReady, revealMode } from '../../e2e/support/menu.js';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const BASE = arg('url', 'https://typeaword.com');
const SLOW = arg('profile', 'laptop') === 'chromebook';
const browser = await chromium.launch();

async function open(hero, slow) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' });
  await ctx.addInitScript((h) => {
    localStorage.setItem('taw.seenMenu', '1');
    localStorage.setItem('taw.seenMenuSpotlight', '1');
    localStorage.setItem('taw.seenGameSpotlight', '1');
    localStorage.setItem('taw.reveal', 'all');
    localStorage.setItem('taw.s2.heroes', JSON.stringify([h]));
    localStorage.setItem('taw.main', h);
    window.__TAW_NO_AUTONAME = true;
    const m = (window.__R = {}); // when each thing was first on screen, ms after the page began
    const tick = () => {
      const now = Math.round(performance.now());
      if (m.room == null && document.querySelector('.room-wrap')) m.room = now;
      const other = document.querySelector('.room-player-chip:not(:has(.room-you-badge))');
      if (other && m.name == null) m.name = now;
      const img = other && other.querySelector('.rh-btn img');
      if (img && m.hero == null && img.complete && img.naturalWidth) { m.hero = now; m.src = img.getAttribute('src'); }
      if (m.hero == null) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const real = window.fetch;
    window.fetch = (u, o) => (/\/rest\/v1\/rpc\//.test(String((u && u.url) || u)) && !/lb_caps/.test(String((u && u.url) || u)) ? Promise.resolve(new Response('{"ok":true}', { status: 200 })) : real(u, o));
  }, hero);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs', { urls: ['*posthog*', '*umami*', '*sentry.io*', '*accounts.google*', '*googlesyndication*', '*/rpc/lb_claim*', '*/rpc/lb_submit*', '*/rpc/lb_save*', '*/rpc/lb_showcase_set*', '*/rpc/lb_season2*', '*/rpc/lb_week*'] });
  if (slow) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  }
  return { ctx, page };
}
const into = async (page, name) => {
  const field = page.getByRole('textbox', { name: 'YOUR NAME' });
  const room = page.locator('.room-wrap');
  await Promise.race([field.waitFor({ timeout: 120000 }), room.waitFor({ timeout: 120000 })]);
  if (await field.isVisible()) { await field.fill(name); await page.getByRole('button', { name: 'CONTINUE' }).click(); }
};

for (let run = 1; run <= Number(arg('runs', 3)); run++) {
  const host = await open('mecha', false);
  await host.page.goto('/?portal=1');
  await menuReady(host.page, 120000);
  await host.page.waitForTimeout(4000); // the live page can reload itself once, right after it opens
  await (await revealMode(host.page, 'word-bomb')).click();
  await host.page.locator('.mode-dialog-btn-create:visible').first().click();
  await into(host.page, 'SLOWHOST');
  const code = (await host.page.locator('.room-code').getAttribute('aria-label')).replace('Room code ', '').trim();
  const guest = await open('hex', SLOW);
  const rest = [];
  guest.page.on('request', (r) => { if (/rest\/v1/.test(r.url())) rest.push(r.url().replace(/^.*rest\/v1/, '').slice(0, 60)); });
  await guest.page.goto(`/room/${code}`);
  await into(guest.page, 'SLOWGUEST');
  const t = await guest.page.waitForFunction(() => window.__R.hero != null && window.__R, null, { timeout: 60000 }).then((h) => h.jsonValue());
  console.log(`run ${run}: the room ${t.room} ms after the page began · then the other player's name +${t.name - t.room} ms · their hero's picture +${t.hero - t.room} ms (${t.src}) · Supabase reads ${rest.length}`);
  if (process.env.SHOT) await guest.page.screenshot({ path: process.env.SHOT });
  await guest.ctx.close();
  await host.ctx.close();
}
await browser.close();
