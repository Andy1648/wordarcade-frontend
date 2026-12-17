// nameMash.js — KEYBOARD MASH for NEW board names (board review dec12: 55 live names like asdfghjkl, ooooooooooooooou,
// lsfkjfjfsjf, AAAAAA). Client-only and for names being CHOSEN (the claim prompt + rename); a name already on the board
// is never re-judged (live ticker, existing rows, the server's lb_claim are untouched). Built to miss rather than to
// misfire: on all 10,684 live board names it flags only names that read as a smash (nameMash.test.js holds the real-name
// set it must pass: Szczepan, Krzysztof, Nguyen, Xiao_Wei, trinityyyy, xxharveyxx ...). It does miss vowel-heavy mashes
// (DWEHFUIQWEGHFIUH) — a miss only means an ugly name, a misfire would refuse a real one.
//
// Three rules, any one is a mash:
//   1. ONE KEY HELD: a run of 6+ of the same letter that is >= 60% of the letters (AAAAAA, ooooooooooooooou).
//   2. A KEYBOARD ROW slid along: 5 keys in order on the home or bottom row (asdfg, lkjhg, zxcvb) or 7 on the top row
//      (qwertyu — "qwerty" alone is a word people pick on purpose).
//   3. CONSONANT SOUP: in a run of letters (split on digits / _), with doubled letters squashed and an xx…xx wrapper
//      dropped, at least 3 letter pairs that (almost) never occur in English and >= 30% of all its pairs.
//      RARE = the pairs below 0.002% of the 31k-word game list (src/solo/words.recall.txt), minus sz / cz / zc / zh
//      (Polish and pinyin names spell with them).

const RARE = new Set((
  'bf bk bq bx bz cb cd cf cg cj cm cn cp cv cw cx dk dq dx dz fb fc fd fh fj fk fm fn fp fq fv fw fx fz gc gf gj gk gq '
  + 'gv gx gz hg hj hk hq hv hx hz ii jb jc jd jf jg jh jj jk jl jm jn jp jq jr js jt jv jw jx jy jz kc kg kj kk kq kv kx '
  + 'kz lj lq lx lz md mg mh mj mk mq mv mx mz pj pq pv px pz qa qb qc qd qe qf qg qh qi qj qk ql qm qn qo qp qq qr qs qt '
  + 'qv qw qx qy qz rj rx sj sv sx tj tk tq tv tx uh uj uq uw vb vc vd vf vg vh vj vk vl vm vn vp vq vt vv vw vx vz wg wj '
  + 'wq wv ww wx wz xb xd xf xg xj xk xl xm xn xq xr xs xv xw xx xz yj yk yq yv yx yy zb zd zf zg zj zk zn zp zq zr zs zt '
  + 'zv zw zx'
).split(' '));

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const KEY_RUNS = [];
for (const row of ROWS) {
  const len = row === 'qwertyuiop' ? 7 : 5;
  for (const s of [row, [...row].reverse().join('')]) for (let i = 0; i + len <= s.length; i++) KEY_RUNS.push(s.slice(i, i + len));
}

/** PURE: the rule a name breaks ('held' | 'row' | 'soup'), or null for a name that does not read as a mash. */
export function mashReason(name) {
  const raw = String(name || '').toLowerCase();
  const letters = raw.replace(/[^a-z]/g, '');
  if (!letters) return null;
  const held = (letters.match(/(.)\1{5,}/g) || []).reduce((m, r) => Math.max(m, r.length), 0);
  if (held && held / letters.length >= 0.6) return 'held';
  if (KEY_RUNS.some((k) => letters.includes(k))) return 'row';
  for (const chunk of raw.split(/[^a-z]+/)) {
    const c = chunk.replace(/^x{2,}|x{2,}$/g, '').replace(/(.)\1+/g, '$1');
    const pairs = c.length - 1;
    if (pairs < 5) continue;
    let rare = 0;
    for (let i = 0; i < pairs; i++) if (RARE.has(c.slice(i, i + 2))) rare += 1;
    if (rare >= 3 && rare / pairs >= 0.3) return 'soup';
  }
  return null;
}

/** true when a NEW name reads as a keyboard mash. */
export function isNameMash(name) {
  return mashReason(name) !== null;
}
