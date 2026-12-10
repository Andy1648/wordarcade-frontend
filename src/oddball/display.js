// oddball/display.js — how an answer is SPELLED on screen. The lists and the server keep answers in lower case; this
// gives them capitals. A letter after an apostrophe is a capital in a NAME (O'Neal, D'Angelo) and never in a word's
// tail (It's, Rita's, Don't): 795 answers read "It'S A Small World" before dec9.
const TAIL = /([A-Za-zÀ-ÿ0-9])(['’])(S|T|M|D|N|Re|Ve|Ll|Er|Em|Am|All|O|E|A|Un|More|Mores|Rent|Easter|Ever|Pea|Clock|Atar|Ak|Az|Uda|Oeuvres|Etich)(?![A-Za-zÀ-ÿ])/g;
export function displayName(s) {
  return String(s == null ? '' : s)
    .replace(/(^|[\s\-(/.'’])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase())
    .replace(TAIL, (m, a, q, t) => a + q + t.toLowerCase());
}
