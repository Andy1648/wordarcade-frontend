// e2e/sat-first-run.spec.js — THE GENTLE FIRST RUN prototype (dec26, ?satfirst=1, src/satRush/satFirst.js). A fresh save's first
// SAT RUSH run opens on 3 TRAINING cards: a card that gets away costs no life, a wrong key is only a shake, and the poster's
// message line says one short thing. The hint must fit on ONE line and print over nothing (other text, the HUD, the settings
// gear, the wins pill), and the poster's fields must not scroll for it. Without the flag nothing changes.
import { test, expect } from '@playwright/test';
import { installBackendMock } from './support/backendMock.js';
import { revealMode, satSetupGo } from './support/menu.js';

async function boot(page, flag, vp) {
  await page.setViewportSize(vp);
  await installBackendMock(page);
  await page.goto(`/?satRush=1&portal=1&season2=1&satfirst=${flag}`);
  await (await revealMode(page, 'sat-rush')).click();
  await page.getByRole('button', { name: /BRIEFING/ }).click();
  await satSetupGo(page);
  await page.getByRole('button', { name: 'Start the run' }).click();
  await page.locator('.sr-slots').waitFor({ state: 'visible', timeout: 30000 });
  await expect(page.locator('.sr-count[aria-hidden="true"][data-state="idle"]')).toBeAttached({ timeout: 10000 }); // the 3-2-1 has pulled away
}
const lives = (page) => page.locator('.sr-lives').first().getAttribute('aria-label').then((s) => Number(s.split(' ')[0]));

// the hint's printed line box vs every other visible text run and control on the page
const clash = (page) => page.evaluate(() => {
  const msg = document.querySelector('.sr-msg.train');
  if (!msg) return { missing: true };
  const r = document.createRange();
  r.selectNodeContents(msg);
  const rects = [...r.getClientRects()].filter((x) => x.width > 0);
  const lines = new Set(rects.map((x) => Math.round(x.top))).size;
  // the PRINTED line (its text rects), not the full-width block
  const box = { left: Math.min(...rects.map((x) => x.left)), right: Math.max(...rects.map((x) => x.right)), top: Math.min(...rects.map((x) => x.top)), bottom: Math.max(...rects.map((x) => x.bottom)) };
  const hit = (a) => a.width > 0 && a.height > 0 && a.left < box.right - 1 && a.right > box.left + 1 && a.top < box.bottom - 1 && a.bottom > box.top + 1;
  // only text that is really ON TOP at the overlap counts (the wall graffiti behind the poster does not)
  const onTop = (a, el) => {
    const x = (Math.max(a.left, box.left) + Math.min(a.right, box.right)) / 2;
    const y = (Math.max(a.top, box.top) + Math.min(a.bottom, box.bottom)) / 2;
    const t = document.elementFromPoint(x, y);
    return !!t && (el.contains(t) || t.contains(el));
  };
  const bad = [];
  const walk = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent.trim() || msg.contains(n)) continue;
    const el = n.parentElement;
    if (!el.checkVisibility || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const rr = document.createRange();
    rr.selectNodeContents(n);
    for (const q of rr.getClientRects()) if (hit(q) && onTop(q, el)) { bad.push(`${n.textContent.trim().slice(0, 30)} (.${el.className})`); break; }
  }
  // a control must sit clear by a margin: CI's fonts print a little wider than a dev box's (a 10px near miss became a hit)
  const grow = (b, m) => ({ left: b.left - m, right: b.right + m, top: b.top, bottom: b.bottom, width: b.width + 2 * m, height: b.height }); // sideways only: the choices sit just above the line
  for (const el of document.querySelectorAll('button, [role="button"]')) if (hit(grow(el.getBoundingClientRect(), 12)) && !msg.contains(el)) bad.push(`button:${el.getAttribute('aria-label') || el.textContent.trim().slice(0, 20)}`);
  const f = document.querySelector('.sr-fields');
  return { lines, bad, scrolls: f ? f.scrollHeight > f.clientHeight + 1 : false, text: msg.textContent };
});

for (const vp of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]) {
  test(`training card at ${vp.width}x${vp.height}: one-line hint over nothing; a miss costs no life`, async ({ page }) => {
    test.setTimeout(120000);
    await boot(page, 1, vp);
    await expect(page.locator('.sr-msg.train')).toHaveText('TRAINING 1/3 · NO RISK');
    let c = await clash(page);
    expect(c, JSON.stringify(c)).toMatchObject({ lines: 1, bad: [], scrolls: false });
    // a wrong guess is only a shake: mash far past the spam-miss line and the card is still live
    await page.keyboard.type('qqqqqqqqq', { delay: 40 });
    await expect(page.locator('.sr-stamp')).toHaveCount(0);
    // the letters start filling in: the line says the one rule, and still fits
    await expect(page.locator('.sr-msg.train')).toHaveText('TYPE THE LAST LETTERS', { timeout: 60000 });
    c = await clash(page);
    expect(c, JSON.stringify(c)).toMatchObject({ lines: 1, bad: [], scrolls: false });
    // walk away: the word escapes, the life stays
    await expect(page.locator('.sr-stamp.escape')).toBeAttached({ timeout: 60000 });
    expect(await lives(page)).toBe(3);
  });
}

test('without the flag a first run is unchanged: no hint, a wrong-key mash is a miss that costs a life', async ({ page }) => {
  test.setTimeout(60000);
  await boot(page, 0, { width: 1366, height: 768 });
  await expect(page.locator('.sr-msg.train')).toHaveCount(0);
  await page.keyboard.type('qqqqqq', { delay: 40 });
  await expect(page.locator('.sr-stamp.escape')).toBeAttached({ timeout: 10000 });
  await expect.poll(() => lives(page)).toBe(2);
});
