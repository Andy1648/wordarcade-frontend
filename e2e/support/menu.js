// e2e/support/menu.js — THE MENU HAS TWO TREES. This module is the one place that knows it.
//
// WHAT BROKE. PR #47 (feat/mobile-first-screen, f92e464) made `(max-width: 480px)` a RENDER
// branch, not a CSS one: Homepage.jsx reads it through useMediaQuery and, when it matches,
// renders <MobileMenu> INSTEAD OF the desktop tree. At or below 480px the corner nav, the
// wordmark, the XP cluster, the five-card grid, the bottom bar and the footer link do not
// exist in the DOM at all — that is the entire point of the change (the card region alone is
// ~390 nodes).
//
// Every spec that reached the menu did so by waiting on the DESKTOP wordmark
// (`getByRole('img', { name: 'Type a Word' })`) and then clicking a DESKTOP card
// (`.game-card-magnet[data-game=…] .game-card`). Neither exists on a phone, so at <=480px
// those specs sat in a 30s locator timeout and died before asserting anything. They were not
// finding bugs; they were describing a menu that no longer ships at that width.
//
// THE RULE THIS MODULE ENFORCES: a spec says WHAT it wants ("the menu is up", "open Word
// Bomb"), never WHICH tree it is in. The width decides, here, once. A spec that hardcodes a
// desktop selector and then runs at 390px is a spec that will rot again the next time the
// phone screen changes.
//
// EVERYTHING IS REACHABLE ON A PHONE (fix/phone-menu-nav). The first phone menu rendered three
// sections and nothing else, so SHOP / STATS / REBIRTH (desktop corner nav), CREDITS (desktop
// footer) and the CHAIN / FUSE cards (their mode dialog and locked-preview panel) had no phone
// entry point, and the specs that visit them were gated to >480px. MobileMenu.jsx now carries:
//   - a split CHAIN | FUSE band          .hp-m-solo-btn--chain / --fuse  (modeEntry below)
//   - a SHOP / STATS / REBIRTH strip     .hp-m-navbtn.is-shop / is-stats / is-rebirth
//   - CREDITS in the foot, next to JOIN  .hp-m-credits
// Each calls the SAME Homepage handler as its desktop twin. Since SEASON 2 #5 every rail button (UPGRADES /
// ROLL / INDEX / REBIRTH) shows from the start (a gated one LOCKED), so navControl() resolves at either width.

export const PHONE_MENU_MAX = 480; // Homepage.jsx PHONE_MENU_QUERY = '(max-width: 480px)'

/** The three modes the phone menu gives a full row to (MobileMenu.jsx MODE_IDS). */
export const PHONE_MODE_IDS = ['word-bomb', 'category-blitz', 'oddball', 'sat-rush', 'word-race'];

/** The two modes that share the phone menu's split solo band (MobileMenu.jsx SOLO_IDS). */
export const PHONE_SOLO_IDS = ['chain', 'fuse'];

/**
 * Does THIS page render the phone menu? Read from the live viewport, so a spec that calls
 * setViewportSize() mid-test gets the right answer without being told.
 */
export function isPhoneMenu(page) {
  const vp = page.viewportSize();
  return !!vp && vp.width <= PHONE_MENU_MAX;
}

/**
 * The menu's landmark AT EITHER WIDTH: the desktop wordmark or the phone title. Both are
 * menu-only (the splash has its own `.splash-logo`), so this can never resolve on the wrong
 * screen — it is exactly as strict a "the menu has painted" signal as the old wordmark wait.
 */
export function menuMark(page) {
  return page.locator('.homepage-logo, .hp-m-title').first();
}

/**
 * The same union WITHOUT `.first()`, for presence/absence assertions — `toHaveCount(0)` on a
 * `.first()` locator does not mean what it looks like it means.
 */
export function menuMarkAll(page) {
  return page.locator('.homepage-logo, .hp-m-title');
}

/** Wait until the menu has painted, whichever tree this width renders. */
export async function menuReady(page, timeout = 15000) {
  await menuMark(page).waitFor({ state: 'visible', timeout });
}

/**
 * The tappable thing that opens `id`, at either width: the desktop card, the phone row, or the
 * phone solo half (CHAIN / FUSE). All of them call the SAME Homepage handler (handleOpenDialog,
 * or handleLockedSelect for a level-gated mode), so what happens after the click is identical —
 * only the object you press differs.
 *
 * THROWS for an unknown id on a phone rather than returning an empty locator: a silent
 * never-resolving locator is a 30s timeout with no explanation, which is the failure mode this
 * whole module exists to delete.
 */
export function modeEntry(page, id) {
  if (isPhoneMenu(page)) {
    if (PHONE_MODE_IDS.includes(id)) return page.locator(`.hp-m-row--${id}`);
    if (PHONE_SOLO_IDS.includes(id)) return page.locator(`.hp-m-solo-btn--${id}`);
    throw new Error(
      `modeEntry("${id}") at phone width: the phone menu has no ${id} entry (MobileMenu.jsx ` +
      `MODE_IDS = ${PHONE_MODE_IDS.join(', ')}; SOLO_IDS = ${PHONE_SOLO_IDS.join(', ')}).`
    );
  }
  return page.locator(`.game-card-magnet[data-game="${id}"] .game-card`);
}

/**
 * THE SCROLLING CARD GRID (feat/menu-six-grid, Andy nov25): the desktop menu has no pages and no arrows. On the
 * short-wide stage (isPagedMenu — the name is historical) the cards are one 3-across grid inside a vertically
 * scrolling area (.homepage-cards-scroll): two rows (the six modes this browser opens most — src/progress/menuModes.js)
 * fill the first screen, the third row peeks in under them, and only the cards area scrolls (the wordmark and menu
 * chrome never move). revealMode scrolls a card into view; a click would too, but a spec that MEASURES wants it in view.
 */
export const PAGED_MENU_MIN_W = 761;
export const PAGED_MENU_MIN_ASPECT = 5 / 4;
export function isPagedMenu(page) {
  const vp = page.viewportSize();
  return !!vp && vp.width >= PAGED_MENU_MIN_W && vp.width / vp.height >= PAGED_MENU_MIN_ASPECT;
}
/** Every card on the menu grid. */
export function gridCards(page) {
  return page.locator('.homepage-cards-grid > .game-card-magnet');
}
/** Scroll the cards area to its top ('top') or its end ('end'); a no-op where it does not scroll. */
export async function scrollCards(page, where) {
  await page.evaluate((w) => {
    const s = document.querySelector('.homepage-cards-scroll');
    if (s) s.scrollTop = w === 'end' ? s.scrollHeight : 0;
  }, where);
  await page.waitForTimeout(150);
}
/** The cards whose whole box is inside the cards area's scrollport right now (every rendered card if it does not scroll). */
export function cardsInView(page) {
  return page.evaluate(() => {
    const s = document.querySelector('.homepage-cards-scroll');
    const port = s && /^(auto|scroll)$/.test(getComputedStyle(s).overflowY) ? s.getBoundingClientRect() : null;
    return [...document.querySelectorAll('.homepage-cards-grid > .game-card-magnet')]
      .filter((m) => m.getClientRects().length)
      .filter((m) => {
        if (!port) return true;
        const r = m.querySelector('.game-card').getBoundingClientRect();
        return r.top >= port.top - 0.5 && r.bottom <= port.bottom + 0.5;
      })
      .map((m) => m.getAttribute('data-game'));
  });
}
/**
 * Run `measure(page)` (an array of per-card rows keyed by `key`) at the top of the cards area and, where it scrolls,
 * at its end — keeping each card's row from a screen where the card is fully in view. Returns the union.
 */
export async function measureEveryCard(page, measure, key = 'game') {
  const seen = new Map();
  for (const where of ['top', 'end']) {
    await scrollCards(page, where);
    const ids = new Set(await cardsInView(page));
    for (const row of await measure(page)) if (ids.has(row[key]) && !seen.has(row[key])) seen.set(row[key], row);
  }
  await scrollCards(page, 'top');
  return [...seen.values()];
}
export async function revealMode(page, id) {
  const entry = modeEntry(page, id);
  if (!isPhoneMenu(page)) await entry.first().scrollIntoViewIfNeeded();
  await entry.first().waitFor({ state: 'visible' });
  return entry;
}

/** Can the phone menu open this mode? Since fix/phone-menu-nav, every mode. */
export const phoneCanOpen = (id) => PHONE_MODE_IDS.includes(id) || PHONE_SOLO_IDS.includes(id);

/**
 * The menu's non-mode controls, at either width. v2 MENU (claude/mockups/v2/Menu.dc.html): both trees
 * render the SAME kit chrome (MenuNav.jsx) — the rail's UPGRADES / GEARS / REBIRTH / STATS and the top-right
 * LEADERBOARD / ACHIEVEMENTS tiles — each a real <button> carrying data-nav="<id>". CREDITS is
 * the desktop's link under the tiles and the phone's link in the rail row.
 */
export function navControl(page, which) {
  switch (which) {
    case 'shop':
    case 'stats':
    case 'rebirth':
    case 'gears':
    case 'achievements':
    case 'leaderboard':
      return page.locator(`[data-nav="${which}"]`);
    case 'credits': return page.locator(isPhoneMenu(page) ? '.hp-m-credits' : '.homepage-credits-link');
    default: throw new Error(`navControl: unknown control "${which}"`);
  }
}

/** The to-do dot on a rail button (SHOP affordable, ROLL affordable, REBIRTH ready …). */
export function navDot(page, which) {
  return page.locator(`.hp-nav.is-${which} .kb-rdot`);
}

/**
 * JOIN BY CODE. The v2 menu has no JOIN ROOM button: joining is the multiplayer mode dialog's
 * JOIN WITH CODE (Word Bomb's, here). Opens the dialog and returns its JOIN button, at either width.
 */
export async function joinControl(page) {
  await (await revealMode(page, 'word-bomb')).click();
  const join = page.locator('.mode-dialog-btn-join');
  await join.waitFor({ state: 'visible' });
  return join;
}

/**
 * The shipped deep-link query for a solo mode (router.js PATH_TO_QUERY). `/chain/play` bridges
 * to `?chain=1`, which every entry-param reader already understands — the real production path
 * a player arriving from a shared link lands on, not a test-only hook.
 */
export function soloEntryQuery(id) {
  const Q = { chain: 'chain=1', fuse: 'fuse=1', 'sat-rush': 'satRush=1&satrush=1' };
  const q = Q[id];
  if (!q) throw new Error(`soloEntryQuery: no deep link for "${id}"`);
  return q;
}

/**
 * Open the STATS screen. Claims ride the STATS button (Andy oct2 A4): while any claim waits, STATS
 * opens the claims panel first, and its OPEN STATS → link goes on to Stats.
 */
export async function openStats(page) {
  await navControl(page, 'stats').click();
  const which = await Promise.race([
    page.locator('.stats-overlay, .stats-panel').first().waitFor({ state: 'visible' }).then(() => 'stats'),
    page.locator('.claims-panel').waitFor({ state: 'visible' }).then(() => 'claims'),
  ]);
  if (which === 'claims') await page.locator('.claims-to-stats').click();
  await page.locator('.stats-panel').waitFor({ state: 'visible' });
}

/**
 * SAT RUSH CASE SETUP (oct17, finite runs): picking BRIEFING / LINEUP in the SAT dialog now opens
 * CASE SETUP (difficulty + how many words) before the briefing / the run. Press its go button with
 * the preselected choices (STANDARD; 5 words to study / a 10-word case on a fresh profile).
 */
export async function satSetupGo(page) {
  const go = page.locator('.sr-setup .sr-btn');
  await go.waitFor({ state: 'visible', timeout: 10000 });
  await go.click();
}
