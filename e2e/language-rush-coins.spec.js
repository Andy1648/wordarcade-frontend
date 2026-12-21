// e2e/language-rush-coins.spec.js — THE RUN'S COINS (dec20, Andy picked "every answer pays, faster pays more"). On a phone
// in REAL FONTS: a fast right answer pops +N (near the max) and the HUD balance (labelled in the language) climbs; every
// 5 answers the 4-item shop opens over the card, fits, and one tap buys and moves straight on (the loop never waits
// on a choice); ×2 doubles the next pay, a SHIELD keeps the streak through a miss, 50/50 crosses out two wrong choices.
// The results carry the run's coin total. Coins never leave the run (no wins / gems / XP lines on the page).
// RUSH_SHOTS=<dir> saves a frame strip (the pop, the shop, the ×2 pop, the shield, the 50/50, the results).
import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { installBackendMock } from './support/backendMock.js';
import { noClip } from './support/noClip.js';

const LANGS = [
  { id: 'fr', name: 'french', dir: 'frenchRush', coins: 'pièces' },
  { id: 'es', name: 'spanish', dir: 'spanishRush', coins: 'monedas' },
  { id: 'it', name: 'italian', dir: 'italianRush', coins: 'monete' },
  { id: 'la', name: 'latin', dir: 'latinRush', coins: 'nummī' },
  { id: 'zh', name: 'chinese', dir: 'chineseRush', coins: '金币' },
];
const SHOTS = process.env.RUSH_SHOTS || '';

async function setup(browser, L, [w, h], pace, n) {
  const phone = w < 900;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  await installBackendMock(page);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
  await page.goto(`/${L.name}-rush?tap=1&mode=lineup&level=hard&n=${n}&pace=${pace}`);
  await page.locator('.fr-setup-foot .fr-go').click();
  await page.evaluate(() => document.fonts.ready);
  const WORDS = JSON.parse(readFileSync(new URL(`../src/data/${L.dir}/words.json`, import.meta.url), 'utf8'));
  const byGloss = new Map(WORDS.map((r) => [r.gloss, r.word]));
  const shot = async (name) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/${L.id}-${pace}-${w}-${name}.png` });
  };
  // answer the word on the board: right (the answer) or wrong (any other open choice). Returns { answer, standing }.
  const answer = async (right = true) => {
    for (let i = 0; i < 200; i += 1) {
      const cont = page.locator('.sr-continue');
      if (await cont.isVisible().catch(() => false)) {
        await cont.click();
        await page.waitForTimeout(120);
        continue;
      }
      const g = page.locator('.sr-field--gloss.in .sr-gloss');
      const open = await page.locator('.sr-suspect-btn:not(:disabled)').count();
      if ((await g.count()) && open && !(await page.locator('.fr-shop').count())) {
        const ans = byGloss.get((await g.first().textContent()).trim());
        if (ans) {
          const r = await page.evaluate(
            ([a, ok]) => {
              const lab = (b) => (b.getAttribute('aria-label') || '').replace(/^\d+: /, '');
              const bs = [...document.querySelectorAll('.sr-suspect-btn:not(:disabled)')];
              const b = ok ? bs.find((x) => lab(x) === a) : bs.find((x) => lab(x) !== a);
              if (!b) return null;
              const standing = bs.length;
              b.click();
              return { standing };
            },
            [ans, right]
          );
          if (r) return { answer: ans, ...r };
        }
      }
      await page.waitForTimeout(100);
    }
    throw new Error('no word to answer');
  };
  const hudCoins = async () => Number((await page.locator('.sr-hud .sr-hcell').first().locator('.sr-hval').evaluate((e) => e.firstChild.textContent)).replace(/\D/g, ''));
  const streak = async () => Number((await page.locator('.sr-hcell-streak .sr-hval').innerText()).replace(/\D/g, ''));
  const pop = async () => (await page.locator('[data-testid="fr-coinpop"]').evaluate((e) => e.firstChild ? e.firstChild.textContent : '')).trim();
  return { ctx, page, answer, hudCoins, streak, pop, shot };
}

// the shop, in every language: it opens after 5 answers, fits on a 360 phone, and one tap buys + moves on
for (const L of LANGS) {
  test(`${L.id} at 360x640: every answer pays, the shop opens after 5 and one tap moves on`, async ({ browser }) => {
    test.setTimeout(180_000);
    const t = await setup(browser, L, [360, 640], 'timed', 10);
    const { page } = t;
    const coinCell = page.locator('.sr-hud .sr-hcell').first();
    await expect(coinCell.locator('.sr-hlabel')).toHaveText(L.coins);
    await expect(coinCell, `${L.id}: the balance is on the phone HUD`).toBeVisible();
    // the HUD speaks the language too (it said STREAK / WORDS / HOME in every rush)
    const hudText = await page.locator('.sr-hud .sr-hlabel, .sr-hud-exit').allInnerTexts();
    expect(hudText.join(' '), `${L.id}: no English on the HUD`).not.toMatch(/\b(streak|words|home|score)\b/i);
    // its cells never overlap (a long label or a coin balance used to run into the next one)
    const cells = await page.locator('.sr-hud .sr-hcell').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); const v = e.querySelector('.sr-hval').getBoundingClientRect(); return { right: r.right, valRight: v.right }; }));
    for (const c of cells) expect(c.valRight, `${L.id}: a HUD number stays in its cell`).toBeLessThanOrEqual(c.right + 1);
    await t.answer(true);
    await expect.poll(t.pop).toMatch(/^\+\d+$/);
    const first = Number((await t.pop()).replace(/\D/g, ''));
    expect(first, `${L.id}: a fast first answer pays near the max`).toBeGreaterThanOrEqual(80);
    expect(first).toBeLessThanOrEqual(100);
    await expect.poll(t.hudCoins).toBe(first);
    for (let i = 0; i < 4; i += 1) await t.answer(true);
    const shop = page.locator('.fr-shop');
    await expect(shop, `${L.id}: the shop opens after 5 answers`).toBeVisible();
    await expect(shop.locator('.fr-shop-item')).toHaveCount(4);
    await page.waitForTimeout(260); // its one rise
    // the streak stamp breaks the panel edge on purpose (a one-shot event, unchanged here): not part of the shop's fit
    await page.evaluate(() => document.querySelectorAll('.sr-stamp').forEach((e) => (e.style.visibility = 'hidden')));
    await noClip(page, `${L.id} shop 360`, { soft: true });
    // the shop is a modal moment: readable on a phone (item names >= 16px, prices / subtitles / balance >= 13px)
    const sizes = await shop.evaluate((root) => [...root.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => [String(e.className), e.textContent.trim().slice(0, 14), parseFloat(getComputedStyle(e).fontSize)]));
    console.log(L.id, JSON.stringify(sizes));
    for (const [cls, txt, px] of sizes) expect(px, `${L.id}: shop text "${txt}" (${cls})`).toBeGreaterThanOrEqual(/fr-shop-name|fr-shop-title/.test(cls) ? 16 : 13);
    for (const b of await shop.locator('.fr-shop-item').all()) {
      const box = await b.boundingBox();
      expect(box.height, `${L.id}: a shop button is a 44px target`).toBeGreaterThanOrEqual(44);
    }
    // the most expensive item this run can pay for (×2 after 5 fast answers)
    const buyable = shop.locator('.fr-shop-item:not(:disabled)');
    expect(await buyable.count(), `${L.id}: 5 fast answers can buy something`).toBeGreaterThan(0);
    const t0 = Date.now();
    await buyable.first().click();
    await expect(shop).toHaveCount(0, { timeout: 600 });
    await expect(page.locator('.sr-suspect-btn:not(:disabled)').first()).toBeVisible({ timeout: 1500 });
    expect(Date.now() - t0, `${L.id}: a purchase moves straight on`).toBeLessThan(1500);
    await t.ctx.close();
  });
}

// the whole loop on one run: ×2, SHIELD, 50/50, the frame strip, the results
test('es at 360x640: ×2 doubles, a SHIELD keeps the streak, 50/50 crosses out two, the results carry the coins', async ({ browser }) => {
  test.setTimeout(240_000);
  const L = LANGS[1];
  const t = await setup(browser, L, [360, 640], 'timed', 20);
  const { page } = t;
  await page.waitForTimeout(1200); // the press transition lifts (the frame strip starts on a clean board)
  await t.answer(true);
  await page.waitForTimeout(120);
  await t.shot('1-pop');
  for (let i = 0; i < 4; i += 1) await t.answer(true);
  const shop = page.locator('.fr-shop');
  await expect(shop).toBeVisible();
  await page.waitForTimeout(300);
  await t.shot('2-shop');
  await shop.locator('[data-item="double"]').click();
  await t.answer(true);
  await expect(page.locator('.fr-coinpop.doubled')).toHaveCount(1);
  const doubled = Number((await t.pop()).replace(/\D/g, ''));
  expect(doubled % 2, 'a ×2 pay is even').toBe(0);
  await page.waitForTimeout(100);
  await t.shot('3-double');
  for (let i = 0; i < 4; i += 1) await t.answer(true);
  await expect(shop).toBeVisible();
  await shop.locator('[data-item="shield"]').click();
  const before = await t.streak();
  expect(before).toBeGreaterThan(0);
  await t.answer(false); // a miss with a shield
  await expect.poll(t.pop).not.toMatch(/^\+/);
  await page.waitForTimeout(200);
  await t.shot('4-shield');
  await expect.poll(t.streak, 'the SHIELD kept the streak').toBe(before);
  for (let i = 0; i < 4; i += 1) await t.answer(true);
  await expect(shop).toBeVisible();
  await shop.locator('[data-item="fifty"]').click();
  // the next word opens with two choices already crossed out
  await expect.poll(async () => page.locator('.sr-suspect.cleared').count(), { timeout: 3000 }).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(300);
  await t.shot('5-fifty');
  for (let i = 0; i < 60 && !(await page.locator('.sr-results').count()); i += 1) await t.answer(true).catch(() => null);
  await expect(page.locator('.sr-results')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1800);
  await t.shot('6-results');
  const line = page.locator('[data-testid="sr-coinsline"]');
  await expect(line).toContainText(L.coins);
  await expect(page.locator('.sr-winsline, .sr-gemsline, .sr-xpline'), 'coins never become arcade wins / gems / XP').toHaveCount(0);
  await noClip(page, 'es coins results 360', { soft: true });
  await t.ctx.close();
});

// NO TIMER on a laptop: the shop rides the review card and a purchase leaves CONTINUE in place
test('fr NO TIMER at 1366x768: the shop fits on a laptop and its CONTINUE moves on without buying', async ({ browser }) => {
  test.setTimeout(180_000);
  const t = await setup(browser, LANGS[0], [1366, 768], 'self', 10);
  const { page } = t;
  for (let i = 0; i < 5; i += 1) await t.answer(true);
  const shop = page.locator('.fr-shop');
  await expect(shop).toBeVisible();
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelectorAll('.sr-stamp').forEach((e) => (e.style.visibility = 'hidden')));
  await noClip(page, 'fr shop 1366', { soft: true });
  await t.shot('shop');
  // ONE way on: the card's CONTINUE steps back while the shop is open; the shop's button reads as skip (Passer)
  await expect(page.locator('.sr-continue:visible')).toHaveCount(0);
  await expect(page.getByTestId('fr-shop-skip')).toContainText('Passer');
  // not buying: the shop's own CONTINUE moves on (the shop never stands between the player and the next word)
  await page.getByTestId('fr-shop-skip').click();
  await expect(shop).toHaveCount(0);
  await expect(page.locator('.sr-suspect-btn:not(:disabled)').first()).toBeVisible({ timeout: 1500 });
  await t.answer(true);
  await expect.poll(t.pop).toMatch(/^\+\d+$/);
  await t.ctx.close();
});
