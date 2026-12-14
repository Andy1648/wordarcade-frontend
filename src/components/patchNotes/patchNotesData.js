// patchNotesData.js — THE PATCH NOTES (Andy oct11): what the popup says, as data. One release at a time: bump
// PATCH_ID and the popup shows once more to every returning player. Every number here is what actually pays
// (DUPE_GEMS, the per-gear substats, JACKPOT's gemsPct — markRollsCore.js); the gift (PATCH_GIFT_ROLLS × the live roll price) is credited by grantGems on COLLECT.
export { PATCH_ID } from './patchSeen.js';
// dec13 (the Dec 10–13 polish run). PATCH_ID is NOT bumped here — that pops the notes for everyone, Andy's call. Until
// it is, this is what the UPDATE LOG (NEWS) replays, and what a player who never saw 2026-10-22 meets.
export const PATCH_LABEL = 'DEC 13';
/** The gift, in ROLLS: the gems are rolls × the live roll price (ROLL_PRICE_GEMS is swapped to 75 in season 2), so
 *  the "= N FREE ROLLS" line is always exactly what the gems buy. */
export const PATCH_GIFT_ROLLS = 2;
/** The showcase cards: the two rarest of the GEAR EXPANSION (#478) — FIREBIRD (MYTHIC) and PARADOX (SECRET). */
export const PATCH_CARDS = [
  { id: 'mk-firebird', tier: 'mythic', name: 'FIREBIRD' },
  { id: 'mk-paradox', tier: 'secret', name: 'PARADOX' },
];
/** The strip shows a release's new gears; this one has none (the cards stay: still the two rarest you can pull). */
export const PATCH_STRIP = [];
/** tag: NEW | BUFF | TWEAK | GIFT. `num` renders big (numbers ≥ 18px), the rest is the line. Every number is what pays:
 *  LEVEL CHESTS every 5th level (v3 levelChest), LEGENDARY 1 in 130 + hard pity 60 (markRollsCore, 063). */
export const PATCH_ITEMS = [
  { tag: 'NEW', pre: 'THE BOARD GOT', num: '2,000', post: 'RIVALS' },
  { tag: 'NEW', pre: 'LONGSHOT · SAME CANNON, NEW NAME' },
  { tag: 'BUFF', pre: 'FASTER GEARS, BOARD + CHROMEBOOKS' },
  { tag: 'TWEAK', pre: 'BIGGER PC MENU · SAME HUD EVERYWHERE' },
  { tag: 'NEW', pre: 'REAL SCREENS FOR LINKS, 404S + OFFLINE' },
  { tag: 'NEW', pre: 'ESC, TAB + SCREEN READERS ALL WORK' },
];
