// oddball/name.js — THE MODE'S NAME, in one place (dec10, Andy: "i dont like the name oddball, change the name"). Every
// word a player reads (card, title, rooms, shares, link cards, answers pages) and the address come from here, so another
// rename is this file plus public/og-*.png. The id stays 'oddball' everywhere else: the wire, saved progress, file names.
// The server's copy is oddballMode.js MODE_NAME (chain-reaction-backend).
export const MODE_NAME = 'LONGSHOT';
/** The card's two lines: eight letters clip its bar on one. */
export const MODE_NAME_CARD = 'LONG\nSHOT';
export const MODE_PATH = '/longshot';
/** Every address that opens the game: the old names keep working (shared links) and land on MODE_PATH. */
export const MODE_PATHS = [MODE_PATH, '/oddball', '/miner', '/daily'].flatMap((p) => [p, `${p}/play`]);
