// oddball/slug.js — two spellings the generator and the judge must agree on. tidy: below. listSlug: a Blitz list name -> its file name under src/oddball/lists (gen-oddball.mjs writes them,
// judge.js loads them). Pure, shared by both so they can't drift.
export function listSlug(name) {
  const base = String(name || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'list';
}

// The 60 ODDBALL-only topics (lists with `t`) hold signs and letters answerKey drops: C / C++ / C# would all be "c", and
// "Øresund" or "Ranma ½" could not be typed on a plain keyboard. Spelled out first, on both sides.
const LETTERS = { 'ø': 'o', 'Ø': 'O', 'æ': 'ae', 'Æ': 'Ae', 'œ': 'oe', 'Œ': 'Oe', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ð': 'd', 'Ð': 'D', 'þ': 'th', 'Þ': 'Th', 'ß': 'ss', 'ı': 'i', '½': ' 1/2', '+': ' plus ', '#': ' sharp ' };
const ODD_LETTER = new RegExp(`[${Object.keys(LETTERS).join('')}]`, 'g');
export const tidy = (s) => String(s == null ? '' : s).replace(ODD_LETTER, (c) => LETTERS[c]);
