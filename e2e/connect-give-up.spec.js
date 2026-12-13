// e2e/connect-give-up.spec.js — CREATE / JOIN GIVE UP on a server that never answers (dec12). Before, the button sat
// on WAKING THE SERVER… forever and the whole menu stayed disabled. Now (Homepage CONNECT_GIVE_UP_MS = 75 s, past the
// 30–60 s Render cold start) the dialog shows SERVER ASLEEP with TRY AGAIN + PLAY SOLO, and TRY AGAIN re-arms the
// same intent. The socket mock never writes anywhere; the clock is Playwright's fake clock (page.clock).
//   • refused socket → SERVER ASLEEP at 75 s (not before), readable, inside the dialog, over nothing
//   • TRY AGAIN → lands once the socket comes up (the JOIN flow's list_public_rooms frame reaches the boundary)
//   • a normal cold JOIN (socket opens after 20 s) still lands — never gives up early
//   • offline → NO INTERNET at once; PLAY SOLO goes to a mode that needs no server
import { test, expect } from '@playwright/test';
import { installBackendMock, freezeAnimations } from './support/backendMock.js';
import { menuReady, revealMode } from './support/menu.js';
import { layoutDefects } from './support/overlap.js';

const WS = /onrender\.com/;
const SHOTS = process.env.GIVEUP_SHOTS || '';

/** A backend we can switch: `down` refuses every socket (closes it at once); up answers like the real server. */
async function switchableBackend(page) {
  const state = { down: true, sent: [] };
  await page.routeWebSocket(WS, (ws) => {
    if (state.down) { ws.close({ code: 1006, reason: 'down' }); return; }
    ws.onMessage((m) => { try { state.sent.push(JSON.parse(m).type); } catch { state.sent.push(String(m)); } });
    ws.send(JSON.stringify({ type: 'connected', payload: { id: 'e2e-player' } }));
  });
  return state;
}

async function openWordBomb(page, query = '') {
  await page.goto(`/?portal=1${query}`);
  await menuReady(page);
  await freezeAnimations(page);
  await (await revealMode(page, 'word-bomb')).click();
  await page.locator('.mode-dialog-btn-join').waitFor();
}

async function readableInDialog(page) {
  const bad = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="connect-gave-up"]');
    const box = root.closest('.mode-dialog-content') || root.parentElement;
    const q = box.getBoundingClientRect();
    const out = [];
    for (const el of root.querySelectorAll('*')) {
      if (!el.childElementCount && el.textContent.trim()) {
        const r = el.getBoundingClientRect();
        const k = el.offsetHeight ? r.height / el.offsetHeight : 1;
        const px = parseFloat(getComputedStyle(el).fontSize) * Math.min(1, k);
        if (px < 12.9) out.push(`${el.textContent.trim().slice(0, 20)} ${px.toFixed(1)}px`);
        if (r.left < q.left - 1 || r.right > q.right + 1) out.push(`${el.textContent.trim().slice(0, 20)} out of the dialog`);
      }
    }
    return out;
  });
  expect(bad).toEqual([]);
  const { overlaps } = await layoutDefects(page);
  expect(overlaps.filter((o) => /SERVER ASLEEP|NO INTERNET|TRY AGAIN|PLAY SOLO/.test(o))).toEqual([]);
}

for (const [W, H] of [[1920, 743], [1366, 625], [390, 844]]) {
  test(`${W}x${H}: a refused socket gives up at 75 s — SERVER ASLEEP, then TRY AGAIN lands once the server is up`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await installBackendMock(page);
    const be = await switchableBackend(page);
    await page.clock.install();
    await openWordBomb(page, '&coldstart=300');
    await page.locator('.mode-dialog-btn-join').click();
    await expect(page.locator('.mode-dialog-btn-join .connecting-main')).toHaveText(/WAKING THE SERVER/, { timeout: 8000 });

    // honest about a cold start: still waiting at 60 s
    await page.clock.fastForward('01:00');
    await expect(page.getByTestId('connect-gave-up')).toHaveCount(0);
    // …and gives up by 75 s
    await page.clock.fastForward('00:16');
    const gave = page.getByTestId('connect-gave-up');
    await expect(gave).toBeVisible();
    await expect(gave.locator('.mdg-title')).toHaveText('SERVER ASLEEP');
    await expect(page.locator('.connecting')).toHaveCount(0); // no spinner left behind
    await readableInDialog(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/server-asleep-${W}x${H}.png` });

    // the server wakes; TRY AGAIN re-arms the same JOIN and it lands (the socket's backoff is ≤ 8 s)
    be.down = false;
    await page.getByTestId('connect-retry').click();
    await page.clock.fastForward('00:10');
    await expect.poll(() => be.sent.includes('list_public_rooms'), { timeout: 10000 }).toBe(true);
    await expect(gave).toHaveCount(0);
  });
}

test('a normal cold JOIN (socket opens after 20 s) still lands — no early give-up', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1366, height: 625 });
  const mock = await installBackendMock(page, { openDelayMs: 20000 });
  await openWordBomb(page, '&coldstart=300');
  await page.locator('.mode-dialog-btn-join').click();
  await expect(page.locator('.mode-dialog-btn-join .connecting-main')).toHaveText(/WAKING THE SERVER/);
  await mock.waitForSent('list_public_rooms', 30000);
  await expect(page.getByTestId('connect-gave-up')).toHaveCount(0);
});

test('offline: CREATE gives up at once with NO INTERNET; ✕ hands the menu back', async ({ page, context }) => {
  await page.setViewportSize({ width: 1366, height: 625 });
  await installBackendMock(page, { openDelayMs: 60000 });
  await openWordBomb(page);
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.locator('.mode-dialog-btn-create').click();
  const gave = page.getByTestId('connect-gave-up');
  await expect(gave).toBeVisible({ timeout: 3000 });
  await expect(gave.locator('.mdg-title')).toHaveText('NO INTERNET');
  await readableInDialog(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/no-internet-1366x625.png` });
  // ✕ hands the menu back
  await page.locator('.mode-dialog-close, .kb--close').first().click();
  await expect(gave).toHaveCount(0);
});

test('✕ during a wait cancels it and the menu is usable again', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 625 });
  await installBackendMock(page, { openDelayMs: 60000 });
  await openWordBomb(page);
  await page.locator('.mode-dialog-btn-create').click();
  await expect(page.locator('.mode-dialog-btn-create .connecting')).toBeVisible();
  await page.locator('.mode-dialog-close, .kb--close').first().click();
  await expect(page.locator('.mode-dialog-btn-create')).toHaveCount(0);
  // the menu is live again: a card opens its dialog
  await (await revealMode(page, 'word-bomb')).click();
  await expect(page.locator('.mode-dialog-btn-create')).toBeVisible();
  await expect(page.locator('.mode-dialog-btn-create .connecting')).toHaveCount(0);
});

test('PLAY SOLO from SERVER ASLEEP goes to a mode that needs no server (SAT RUSH on a fresh save)', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 625 });
  await installBackendMock(page);
  await switchableBackend(page);
  await page.clock.install();
  await openWordBomb(page);
  await page.locator('.mode-dialog-btn-create').click();
  await page.clock.fastForward('01:16');
  await expect(page.getByTestId('connect-gave-up')).toBeVisible();
  await page.getByTestId('connect-play-solo').click();
  // (the precache that makes it play OFFLINE is the service worker's; a fresh test context has none, so this runs online)
  await expect(page.locator('.sat-app').first()).toBeVisible({ timeout: 15000 });
});
