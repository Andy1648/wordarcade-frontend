// oddball/launch.js — how this page load arrived, read ONCE at import (before App's URL sync canonicalises the address
// bar and drops the query). Eager and tiny: App imports it for the launch intent; the lazy screen reads SHARE_ARRIVAL
// to count a share-driven visit (the `?s=share` tag on every ODDBALL share link).
//   /longshot, /oddball (its first name), and the retired /miner + /daily paths -> router bridges to ?longshot=1
function params() {
  try {
    return new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  } catch {
    return new URLSearchParams('');
  }
}
const P = params();

/** This load is an ODDBALL deep link (open the game, skip the splash). */
export const ODDBALL_LAUNCH = P.get('longshot') === '1';

/** This load came from a shared ODDBALL result (`?s=share`). */
export const SHARE_ARRIVAL = P.get('s') === 'share';

export const ODDBALL_ID = 'oddball';
export const ODDBALL_VIEW = 'oddball';
