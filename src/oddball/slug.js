// oddball/slug.js — a Blitz list name -> its file name under src/oddball/lists (gen-oddball.mjs writes them,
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
