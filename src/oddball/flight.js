// oddball/flight.js — ODDBALL's flight maths (v2, dec9: the cannon launch). PURE: the solo game and the versus screen
// share it, and the backend keeps a verbatim copy of the gain / duration rules (oddballGame.js), so a flight lasts the
// same time on the server as it does on screen.
//
//   An answer worth P points (engine.js, 10..100) fires your hero P x 10 metres. NO CAP, no finish line: distance adds
//   up from wherever you stand. While you are in the air a second, unused, on-list answer BOUNCES you when you land: 40%
//   of its own distance. Every flight in a chain is 0.8x as long, so the window closes by itself.
//   BONK (versus): two players firing the SAME first answer collide mid-air and both get half.
export const METRES = 10;
export const BOUNCE_SHARE = 0.4;
export const BOUNCE_SHRINK = 0.8;

/** Metres an answer is worth. n = 0 the launch, 1.. the nth bounce; bonk halves. */
export function gainFor(points, n = 0, bonk = false) {
  const p = Math.max(0, Number(points) || 0);
  return Math.round(p * METRES * (n > 0 ? BOUNCE_SHARE : 1) * (bonk ? 0.5 : 1));
}

/** How long that flight lasts, in ms. A dud (0 points) just coughs out of the barrel. */
export function flightMs(points, n = 0) {
  const p = Math.max(0, Number(points) || 0);
  return Math.round(1000 * (p ? 2.1 + p * 0.017 : 0.7) * BOUNCE_SHRINK ** n);
}

/** The arc's height in world pixels. */
export function flightHeight(points, n = 0) {
  const p = Math.max(0, Number(points) || 0);
  return p ? (46 + p * 0.5) * 0.85 ** n : 18;
}

/** Share of the distance covered at time share u: quick off the barrel, easing into the landing. */
export function travelAt(u) {
  const t = Math.min(1, Math.max(0, u));
  return 0.72 * t + 0.28 * (1 - (1 - t) ** 2);
}

/** "4,120 m" needs whole metres. */
export const metres = (m) => Math.max(0, Math.round(Number(m) || 0));
