// oddball/judge.js — is a typed answer on the list, and WHERE in the rarity order is it? PURE (the list is passed
// in; lists.js does the lazy loading).
//
// The list files (gen-oddball.mjs) store every key the backend's blitzLists.js accepts for an answer — the exact
// answerKey, its plural fold and its phrase keys — computed by the backend's OWN code. So this file only has to
// compute the TYPED answer's keys the same way: answerKey (dailyBlitz/answerKey.js, already a verbatim port) plus a
// verbatim port of foldKey / phraseKeys below. judge.fixture.json pins the two against the server's onList.
import { answerKey } from '../dailyBlitz/answerKey.js';
import { tidy } from './slug.js';

// ---- verbatim ports of chain-reaction-backend/blitzLists.js (foldKey / wordForms / phraseKeys) ----
const NO_FOLD = new Set(['chaos', 'xboxones', 'gtavcs']);
export function foldKey(k) {
  if (NO_FOLD.has(k) || /\ds$/.test(k)) return k;
  if (k.length > 4 && k.endsWith('ies')) return k.slice(0, -3) + 'y';
  if (k.length > 4 && /(sses|xes|zes|ches|shes|oes)$/.test(k)) return k.slice(0, -2);
  if (k.length > 3 && k.endsWith('s') && !k.endsWith('ss')) return k.slice(0, -1);
  return k;
}
const STOP = new Set(['the', 'a', 'an', 'your', 'my', 'his', 'her', 'their', 'our', 'some', 'someone', 'someones', 'ur', 'yo']);
function wordForms(w) {
  if (NO_FOLD.has(w)) return [w];
  if (w.length > 4 && w.endsWith('ies')) return [w.slice(0, -3) + 'y', w.slice(0, -1)];
  if (w.length > 4 && w.endsWith('oes')) return [w.slice(0, -2), w.slice(0, -1)];
  if (w.length > 4 && w.endsWith('ves')) return [w.slice(0, -3) + 'f', w.slice(0, -3) + 'fe', w.slice(0, -1)];
  const m = w.length > 5 && /ing$/.test(w) ? w.slice(0, -3) : w.length > 4 && /ed$/.test(w) ? w.slice(0, -2) : null;
  if (m) {
    const out = [m, m + 'e'];
    if (/([b-df-hj-np-tv-z])\1$/.test(m)) out.push(m.slice(0, -1));
    return out;
  }
  if (w.length > 4 && /(sses|xes|zes|ches|shes|oes)$/.test(w)) return [w.slice(0, -2)];
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return [w.slice(0, -1)];
  return [w];
}
export function phraseKeys(s) {
  const words = String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w && !STOP.has(w));
  let keys = [''];
  let branched = 0;
  for (const w of words) {
    let f = wordForms(w);
    if (f.length > 1 && ++branched > 2) f = f.slice(0, 1);
    keys = keys.flatMap((k) => f.map((x) => k + x));
  }
  return keys.filter(Boolean);
}
// ---- end of the ports ----

/**
 * Judge `typed` against a list file ({ n, d, k, j?, w? }).
 * -> { ok: true, idx, display, pct } — pct = place in the rarity order, 0 = the best-known answer .. ~1 = the deepest;
 *    an on-list answer the canon doesn't rank gets pct null (scored as a mid-list deep cut)
 * -> { ok: false, reason: 'too_short' | 'not_on_list' }
 */
export function judge(list, raw) {
  const typed = list && list.t ? tidy(raw) : raw;
  const exact = answerKey(typed);
  // one letter is a typo, unless it is the answer (the programming languages C and R)
  if (exact.length < 2 && !(list && list.t && exact && list.k[exact] !== undefined)) return { ok: false, reason: 'too_short' };
  if (!list || !list.k) return { ok: false, reason: 'not_on_list' };
  const k = list.k;
  // a list's JUNK is refused by its exact key (blitzLists.js keeps junk keys that are not also answers)
  if (list.j && list.j.includes(exact)) return { ok: false, reason: 'not_on_list' };
  let idx = Object.prototype.hasOwnProperty.call(k, exact) ? k[exact] : undefined;
  if (idx === undefined && !list.w) {
    const f = foldKey(exact);
    if (Object.prototype.hasOwnProperty.call(k, f)) idx = k[f];
    if (idx === undefined) {
      for (const pk of phraseKeys(typed)) {
        if (Object.prototype.hasOwnProperty.call(k, pk)) {
          idx = k[pk];
          break;
        }
      }
    }
  }
  if (idx === undefined && list.t) { // "mako shark" on SHARKS is "mako": the topic's own word at the end is optional
    const m = /^(.*\S)\s+(\S+)$/.exec(String(typed).trim());
    if (m && list.t.includes(foldKey(answerKey(m[2])))) return judge({ ...list, t: [] }, m[1]);
  }
  if (idx === undefined) return { ok: false, reason: 'not_on_list' };
  const n = Math.max(1, list.n || 0);
  return { ok: true, idx, display: list.d[idx] || String(raw).trim(), pct: idx < list.n ? idx / n : null };
}

/** A deep cut from the list to show at the reveal ("YOU COULD'VE SAID …"): the recognisable end of the rare band. */
export function deepCut(list, rng = Math.random, skip = -1) {
  if (!list || !list.n) return null;
  const from = Math.ceil(list.n * 0.6);
  const to = Math.max(from + 1, Math.ceil(list.n * 0.85));
  const pool = [];
  for (let i = from; i < Math.min(to, list.n); i++) if (i !== skip && list.d[i] && list.d[i].length >= 3) pool.push(i);
  if (!pool.length) return null;
  return list.d[pool[Math.floor(rng() * pool.length)]];
}

/**
 * ONE letter off a real answer (a missed, extra, wrong or swapped letter; same first letter, 5+ letters) -> that answer,
 * else null. The screen OFFERS it ("Did you mean Pepperoni? Press Enter"): never a silent accept or a flat reject.
 */
export function nearMiss(list, typed) {
  const t = answerKey(list && list.t ? tidy(typed) : typed);
  if (!list || !list.k || t.length < 5) return null;
  for (const k of Object.keys(list.k)) {
    if (Math.abs(k.length - t.length) > 1 || k[0] !== t[0]) continue;
    let i = 0;
    while (i < k.length && k[i] === t[i]) i += 1;
    const a = k.slice(i);
    const b = t.slice(i);
    const swapped = a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2);
    if (a.slice(1) === b || a === b.slice(1) || a.slice(1) === b.slice(1) || swapped) return list.d[list.k[k]] || null;
  }
  return null;
}
