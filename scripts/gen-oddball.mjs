// scripts/gen-oddball.mjs — builds ODDBALL's lists (src/oddball/lists/*.json + src/oddball/deck.json) from the
// backend's Category Blitz lists and its rarity canon.
//
//   node scripts/gen-oddball.mjs [path/to/chain-reaction-backend]
//
// ODDBALL judges on the CLIENT (instant start, no socket) against the SAME curated lists the server's Blitz uses,
// and ranks an answer by its place in blitzCanon.json (members are ordered best-known first — the order MINER
// dug by). Every key is computed with the backend's OWN blitzLists.js (required from the backend checkout), so
// the client judge (src/oddball/judge.js) only has to compute the typed answer's keys the same way.
//
// One file per list (lazy chunks: a round loads one ~5-30 KB list, never the 3 MB set):
//   { name, ask, n, d: [display, ...], k: { key: idx }, j?: [junk keys], w?: 1 }
//   d     = display spellings: canon members first (idx < n, best-known first), then on-list answers the canon
//           does not rank (idx >= n — scored as a mid-list deep cut)
//   k     = every accepted key -> its idx: the exact answerKey, plus its foldKey (plural fold) and phrase
//           key where the list allows them (blitzLists.js onList)
//   j     = the list's junk keys (refused even when a fold/phrase would match)
//   w     = a wordplay list (no fold, no phrase)
// The deck = MINER's vetted singular asks (minerPrompts.js) minus the NOT lists (those need the server's
// dictionary), plus DAILY BLITZ's pool lists (the daily keeps that pool so its 062 tallies + SEO pages line up).
import { writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DAILY_POOL, RETIRED } from '../src/dailyBlitz/pool.js';
import { EXTRA_ASK } from './oddball-asks.mjs';
import { listSlug } from '../src/oddball/slug.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const backend = process.argv[2] || path.resolve(root, '../../chain-reaction-backend');
const require = createRequire(path.join(backend, 'package.json'));
const BL = require('./blitzLists.js');
const NOT = require('./blitzNot.js');
const CANON = require('./blitzCanon.json');
const { ASK } = require('./minerPrompts.js');

const titleCase = (s) => String(s).replace(/(^|[\s\-(/.'])([a-z])/g, (m, a, b) => a + b.toUpperCase());

const daily = [...Object.values(DAILY_POOL).flat(), ...Object.values(RETIRED).map((r) => r.replacement)];
const endless = Object.keys(ASK).filter((n) => !NOT.isNotList(n));
const names = [...new Set([...endless, ...daily])];

const outDir = path.join(root, 'src/oddball/lists');
mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) rmSync(path.join(outDir, f));

const deck = { endless: [], asks: {} };
let bytes = 0;
for (const name of names) {
  const l = BL.listFor(name);
  if (!l) throw new Error(`no Blitz list "${name}"`);
  const ask = ASK[name] || EXTRA_ASK[name];
  if (!ask) throw new Error(`no ASK for "${name}" (add it to scripts/oddball-asks.mjs)`);
  const members = CANON[name] || [];
  // sameAnswerKey -> canon idx (miner.js rankIndex)
  const byKey = new Map();
  members.forEach((m, i) => {
    for (const form of [m.canon, ...(m.aliases || [])]) {
      const k = BL.sameAnswerKey(name, form);
      if (k && !byKey.has(k)) byKey.set(k, i);
    }
  });
  const d = members.map((m) => titleCase(m.canon));
  const extra = new Map(); // sameAnswerKey -> idx for on-list answers the canon misses
  const k = {};
  const put = (key, idx) => {
    if (key && !(key in k)) k[key] = idx;
  };
  const wordplay = l.pack === 'wordplay';
  for (const a of l.answers) {
    const sk = BL.sameAnswerKey(name, a);
    let idx = byKey.get(sk);
    if (idx === undefined) {
      idx = extra.get(sk);
      if (idx === undefined) {
        idx = d.length;
        d.push(titleCase(a));
        extra.set(sk, idx);
      }
    }
    put(BL.answerKey(a), idx);
    if (!wordplay) {
      put(BL.foldKey(BL.answerKey(a)), idx);
      for (const pk of BL.phraseKeys(a)) put(pk, idx);
    }
  }
  // canon aliases the list spells differently still count as that member
  members.forEach((m, i) => {
    for (const form of [m.canon, ...(m.aliases || [])]) {
      if (BL.onList(name, form)) put(BL.answerKey(form), i);
    }
  });
  const junk = [...(l.junkKeys || [])];
  const row = { name, ask, n: members.length, d, k };
  if (junk.length) row.j = junk;
  if (wordplay) row.w = 1;
  const json = JSON.stringify(row);
  bytes += json.length;
  writeFileSync(path.join(outDir, `${listSlug(name)}.json`), json);
  deck.asks[name] = ask;
  if (endless.includes(name)) deck.endless.push(name);
}
writeFileSync(path.join(root, 'src/oddball/deck.json'), JSON.stringify(deck));
console.log(`gen-oddball: ${names.length} lists (${deck.endless.length} endless), ${(bytes / 1024).toFixed(0)} KB`);
