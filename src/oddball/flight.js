// oddball/flight.js — ODDBALL's flight maths (v3, dec9: the cannon launch). PURE: the solo game and the versus screen
// share it, and the backend keeps a verbatim copy of the gain / duration rules (oddballGame.js), so a flight lasts the
// same time on the server as it does on screen.
//
//   An answer worth P points (engine.js, 10..100) fires your hero P x 10 metres. NO CAP, no finish line: distance adds
//   up from wherever you stand. Every launch is in the air for the SAME time, however far it goes, so everybody gets an
//   equal window for the one BOUNCE: a second, unused, on-list answer that goes off as you land, for 40% of its distance.
//   BONK (versus): two players firing the SAME first answer collide mid-air and both get half.
export const METRES = 10;
export const BOUNCE_SHARE = 0.4;
export const AIR_MS = 4400;
export const BOUNCE_MS = 2000;
export const DUD_MS = 800; // 0 points just coughs out of the barrel

/** Metres an answer is worth. n = 0 the launch, 1 the bounce; bonk halves. */
export function gainFor(points, n = 0, bonk = false) {
  const p = Math.max(0, Number(points) || 0);
  return Math.round(p * METRES * (n > 0 ? BOUNCE_SHARE : 1) * (bonk ? 0.5 : 1));
}

/** How long that flight lasts, in ms. */
export function flightMs(points, n = 0) {
  if (!(Number(points) > 0)) return DUD_MS;
  return n > 0 ? BOUNCE_MS : AIR_MS;
}

/** The arc's height in world pixels. */
export function flightHeight(points, n = 0) {
  if (!(Number(points) > 0)) return 18;
  return n > 0 ? 46 : 96;
}

export const KICK = 30; // a launch leaves the barrel this high (world px) and falls off it as it flies

/**
 * How high a hero is (world px over its feet) at time share u, never above cap: the room under the words on top. The arc
 * and the launch kick are scaled TOGETHER so the peak is cap at most (dec25: the kick was added after the cap, so on a
 * laptop, where the room under the word is short, a first launch rose up to 16 px over it and BOMB flew through the word
 * under the distance). Scaled, not clipped: the arc stays an arc, it never slides flat along the word.
 */
export function heightAt(u, arc, cap, first = true) {
  const t = Math.min(1, Math.max(0, u));
  const kick = first ? KICK : 0;
  const at = (s) => Math.sin(Math.PI * s) * arc + (1 - s) * kick;
  let peak = 0;
  for (let i = 0; i <= 24; i++) peak = Math.max(peak, at(i / 24));
  const room = Math.max(0, cap);
  return peak > room ? Math.min(room, (at(t) * room) / peak) : at(t);
}

/** Share of the distance covered at time share u: quick off the barrel, easing into the landing. */
export function travelAt(u) {
  const t = Math.min(1, Math.max(0, u));
  return 0.72 * t + 0.28 * (1 - (1 - t) ** 2);
}

/** "4,120 m" needs whole metres. */
export const metres = (m) => Math.max(0, Math.round(Number(m) || 0));
