// liveMenu.js — open a mode's CREATE ROOM on whichever menu a LIVE build shows (dec12).
// A season-2 save with no progress gets the FIRST-RUN TITLE (progress/reveal.js stage 0, PR 500): the hero, one PLAY
// and the open modes as a row of plain buttons ("WORD BOMB"). Any progress — e.g. the 300-gem welcome a real backend
// grants (v3/season2Boot.js) — opens the full card grid, where each card is role="button" named "WORD BOMB - …".
// revealMode() waits for the grid's cards only, so a live build without the welcome (no Supabase env) hung there.
// This clicks the mode by its accessible name, which both menus share.
const LABEL = {
  'word-bomb': 'WORD BOMB',
  'category-blitz': 'CATEGORY BLITZ',
  'word-race': 'WORD RACE',
  longshot: 'LONG ?SHOT',
  'sat-rush': 'SAT RUSH',
};

export function modeButton(page, id) {
  const label = LABEL[id];
  if (!label) throw new Error(`liveMenu: no label for mode "${id}"`);
  // the title row's "WORD BOMB", or the card's "WORD BOMB - BASE 10 / WORD" — never "Play Word Bomb against a bot"
  return page.getByRole('button', { name: new RegExp(`^${label}(\\s[-—]\\s.*)?$`) }).first();
}

/** Click the mode, then CREATE ROOM in its dialog. */
export async function openCreateRoom(page, id) {
  await modeButton(page, id).click();
  await page.locator('.mode-dialog-btn-create:visible').first().click();
}
