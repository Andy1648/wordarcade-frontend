// nameFilter.js — leaderboard USERNAME filter (STEP 24, Andy A13: "block bad names").
//
// This is the CLIENT half; the DB enforces the identical rule (supabase/migrations/001_leaderboard.sql,
// public.username_is_clean, run by a BEFORE INSERT/UPDATE trigger and inside lb_claim). The client
// check only gives instant feedback; the DB is what actually refuses a name. The DB's term table is
// SEEDED FROM THIS FILE (scripts/gen-lb-blocklist.mjs → supabase/migrations/002_blocked_terms.sql),
// so the two can never drift; nameFilter.test.js pins the behaviour both sides share.
//
// A name is BLOCKED iff
//   (a) EXACT: its letters (plain, or leet-decoded) equal any term in the game's full content blocklist
//       (src/moderation/blockedTerms.js ALL_TERMS — slurs + profanity), or
//   (b) ROOT: one of ROOTS occurs ANYWHERE in its leet-decoded or run-squashed form, which catches
//       "xXfuckerXx", "sh1tlord", "fuuuuck".
// Leet map: 0→o 1→i 3→e 4→a 5→s 7→t 8→b @→a $→s !→i 9→g. Squash collapses letter runs, and is used
// for ROOTS only: applied to whole names it collides innocent names with blocked ones.
//
// ROOTS are deliberately few and unambiguous. Each one was checked against innocent words it would
// sit inside; these were LEFT OUT for that reason: cock (peacock, Hancock), dick (Dickens), anal
// (canal, analyst), sex (Essex, Sussex), cum (document), rape (grape, drape), spic (spicy), tit
// (title, petite), pedo (torpedo), ass (class, pass), hoe (shoe), nig (night). Their WHOLE-name forms
// are still blocked by (a).
import { ALL_TERMS } from '../moderation/blockedTerms.js';
import { isNameMash } from './nameMash.js';

export const ROOTS = [
  'fuck', 'fuk', 'shit', 'cunt', 'nigg', 'fagg', 'faggot', 'bitch', 'whore', 'slut', 'pussy',
  'porn', 'penis', 'vagina', 'dildo', 'rapist', 'nazi', 'hitler', 'retard', 'tranny', 'kike',
  'wank', 'twat', 'jizz', 'asshole', 'motherf', 'pedophile', 'molest', 'kkk', 'heilh',
  // STRICTER (Andy oct15: "dick gets flagged but bigdick doesnt"): the roots once left out because innocent words contain
  // them are now IN, and those innocent words are carved out by ALLOW (below) instead.
  'dick', 'cock', 'cum', 'sex', 'anal', 'rape', 'tits', 'boob', 'horny', 'nude', 'semen', 'clit', 'milf', 'hentai',
  'orgasm', 'boner', 'nutsack', 'ballsack', 'scrotum', 'butthole', 'nsfw',
];

// ALLOW: innocent words that CONTAIN a root. Each one is cut out of the leet-decoded name before the root check, so
// "Dickens", "Peacock" and "therapist" stay clean while "BigDick" and "DickensDick" don't. Keep entries lowercase a-z.
export const ALLOW = [
  'dickens', 'dickinson', 'dickson', 'benedick',
  'peacock', 'hancock', 'cockpit', 'cocktail', 'cockatoo', 'cockroach', 'cockney', 'cocky', 'cockle', 'hitchcock',
  'woodcock', 'shuttlecock', 'babcock', 'gamecock',
  'document', 'cucumber', 'circumstance', 'accumulat', 'cumulus', 'cumbria', 'cumberland', 'incumbent', 'succumb',
  'essex', 'sussex', 'wessex', 'middlesex', 'sextant', 'sextet', 'sexton', 'unisex',
  'canal', 'banal', 'analy', 'analog',
  'grape', 'drape', 'scrape', 'trapeze', 'rapeseed', 'parapet', 'therapist',
  'thorny',
];
const ALLOW_SORTED = [...ALLOW].sort();
function stripAllowed(t) {
  let out = t;
  for (const a of ALLOW_SORTED) out = out.split(a).join(''); // alphabetical — the DB cuts in the same order
  return out;
}

const LEET_FROM = '0134578@$!9';
const LEET_TO = 'oieastbasig';

export function nameLeet(name) {
  let out = '';
  for (const ch of String(name || '').toLowerCase()) {
    const i = LEET_FROM.indexOf(ch);
    out += i >= 0 ? LEET_TO[i] : ch;
  }
  return out.replace(/[^a-z]/g, '');
}

export function nameSquash(name) {
  return nameLeet(name).replace(/(.)\1+/g, '$1');
}

export const NAME_SHAPE = /^[A-Za-z0-9_]{3,16}$/;
// STEP 51 (Andy oct2): Chinese names. A name with any CJK ideograph may be 2-12 chars of CJK + ASCII.
// Mirrors supabase/migrations/005_letters_cjk.sql; only offered once the DB reports it (lb_caps).
const CJK_CHAR = /[㐀-䶿一-鿿]/;
export const NAME_SHAPE_CJK = /^[A-Za-z0-9_㐀-䶿一-鿿]{2,12}$/;
// Chinese profanity / slurs, matched as SUBSTRINGS of the raw name (no leet applies to ideographs).
// The DB's private.blocked_terms kind 'cjk' is seeded with the same list (005_letters_cjk.sql).
export const CJK_TERMS = [
  '操你', '肏', '傻逼', '傻屄', '煞笔', '沙比', '妈的', '他妈', '你妈', '尼玛', '草泥马', '日你',
  '屌', '鸡巴', '几把', '屄', '逼', '婊子', '贱人', '贱货', '王八蛋', '狗日', '狗娘', '杂种',
  '混蛋', '滚蛋', '去死', '死全家', '脑残', '弱智', '妓女', '卖淫', '色情', '淫', '强奸', '轮奸',
  '阴茎', '阴道', '做爱', '性交', '黑鬼', '支那', '小日本', '鬼子', '棒子', '阿三', '基佬', '死基',
  '纳粹', '希特勒', '恐怖分子', '自杀', '毒品', '冰毒',
];
export function hasCjk(name) {
  return CJK_CHAR.test(String(name || ''));
}
const EXACT = new Set(ALL_TERMS.map((t) => String(t).toLowerCase().replace(/[^a-z]/g, '')).filter(Boolean));

export function isNameBlocked(name) {
  const raw = String(name || '');
  if (CJK_TERMS.some((t) => raw.includes(t))) return true;
  const plain = String(name || '').toLowerCase().replace(/[^a-z]/g, '');
  const leet = nameLeet(name);
  if (EXACT.has(plain) || EXACT.has(leet)) return true;
  // roots: on the leet form with the ALLOW words cut out, and on that form's squash
  const cut = stripAllowed(leet);
  const cutSquash = cut.replace(/(.)\1+/g, '$1');
  return ROOTS.some((r) => cut.includes(r) || cutSquash.includes(r));
}

/** 'ok' | 'shape' | 'blocked' | 'mash' — the client's instant verdict (the DB adds 'taken'). `fresh`: a name being
 *  CHOSEN (claim / rename) is also refused when it reads as a keyboard mash (nameMash.js); names already on the board
 *  (the live ticker) are never judged for that. */
export function nameVerdict(name, { cjk = false, fresh = false } = {}) {
  const n = String(name || '');
  const shapeOk = NAME_SHAPE.test(n) || (cjk && hasCjk(n) && NAME_SHAPE_CJK.test(n));
  if (!shapeOk) return 'shape';
  if (isNameBlocked(name)) return 'blocked';
  if (fresh && isNameMash(n)) return 'mash';
  return 'ok';
}

// PROFILE DESCRIPTION (Andy oct15 "a profile description that the user can type in but censorship is needed there").
// Free text, so the NAME rule runs per WORD — on the whole run of letters it would read "this exam" as "sex". Single
// letters in a row are joined back into one word first ("f u c k"). Links are refused outright (spam). The DB mirror is
// public.bio_is_clean (supabase/migrations/051_profile_bio.sql) — same split, same per-word username_is_clean.
export const BIO_MAX = 100;
// whole WORDS refused only in a description (inside a name they are innocent: class, shoe, title, spicy, torpedo)
export const BIO_EXACT = ['ass', 'asses', 'arse', 'hoe', 'hoes', 'tit', 'titty', 'titties', 'nig', 'spic', 'pedo', 'thot', 'stfu', 'gtfo', 'kys'];
const BIO_LINK = /(https?:|www\.|\.(com|net|org|gg|io|tv|ly|xyz|co)\b|discord\s*\.?\s*gg)/i;
export function bioWords(text) {
  const toks = String(text || '').toLowerCase().split(/[^a-z0-9@$!]+/).filter(Boolean);
  const out = [];
  let run = '';
  for (const t of toks) {
    if (t.length === 1) { run += t; continue; }
    if (run) { out.push(run); run = ''; }
    out.push(t);
  }
  if (run) out.push(run);
  return out;
}
/** 'ok' | 'empty' | 'long' | 'link' | 'blocked' */
export function bioVerdict(text) {
  const t = String(text || '').trim();
  if (!t) return 'empty';
  if (t.length > BIO_MAX) return 'long';
  if (BIO_LINK.test(t)) return 'link';
  if (CJK_TERMS.some((x) => t.includes(x))) return 'blocked';
  return bioWords(t).some((w) => BIO_EXACT.includes(nameLeet(w)) || isNameBlocked(w)) ? 'blocked' : 'ok';
}
