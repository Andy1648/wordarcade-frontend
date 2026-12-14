// scripts/gen-oddball.mjs — builds ODDBALL's lists (src/oddball/lists/*.json + src/oddball/deck.js) from the
// backend's Category Blitz lists and its rarity canon, plus the 60 ODDBALL-only topics in oddball-niche.json.
//
//   node scripts/gen-oddball.mjs [path/to/chain-reaction-backend] [--write-backend]
//
// --write-backend also writes the server's half (oddballNiche.json + oddballDeck.json) into that checkout, so a room
// judges and deals from the very same data. oddball-mix.json says which lists are kind of niche and how a game is dealt.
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
//   t     = the topic's own words, which an answer may end on ("mako shark" = "mako"); the 60 topics only
// The deck = MINER's vetted singular asks (minerPrompts.js) minus the NOT lists (those need the server's
// dictionary), plus DAILY BLITZ's pool lists (the daily keeps that pool so its 062 tallies + SEO pages line up).
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DAILY_POOL, RETIRED } from '../src/dailyBlitz/pool.js';
import { EXTRA_ASK, NICHE_NAME } from './oddball-asks.mjs';
import { listSlug, tidy } from '../src/oddball/slug.js';
import { displayName } from '../src/oddball/display.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const backend = path.resolve(args[0] || path.resolve(root, '../../chain-reaction-backend'));
const source = (f) => JSON.parse(readFileSync(path.join(here, f), 'utf8'));
const NICHE = source('oddball-niche.json');
const MIX = source('oddball-mix.json');
const require = createRequire(path.join(backend, 'package.json'));
const BL = require('./blitzLists.js');
const NOT = require('./blitzNot.js');
const CANON = require('./blitzCanon.json');
const { ASK } = require('./minerPrompts.js');


const daily = [...Object.values(DAILY_POOL).flat(), ...Object.values(RETIRED).map((r) => r.replacement)];
const endless = Object.keys(ASK).filter((n) => !NOT.isNotList(n));
// a RETIRED name stays out (Studio Ghibli Movies: "no one knows it", Andy oct24)
const names = [...new Set([...endless, ...daily])].filter((n) => !RETIRED[n]);

const outDir = path.join(root, 'src/oddball/lists');
mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) rmSync(path.join(outDir, f));

const deck = { slots: MIX.rule.slots, any: { known: 60, kind: 30, fan: 10 }, kind: [], fan: [], asks: {} };
let bytes = 0;
const answers = {}; // name -> the answers pages' short form (src/dailyBlitz/oddAnswers.json)
function save(row) {
  const json = JSON.stringify(row);
  bytes += json.length;
  const file = path.join(outDir, `${listSlug(row.name)}.json`);
  if (existsSync(file)) throw new Error(`two lists want ${file}`);
  writeFileSync(file, json);
  deck.asks[row.name] = row.ask;
  if (row.n < 6) throw new Error(`"${row.name}" ranks only ${row.n} answers`);
  // the 30 best known (what people say) and 8 from the rare end; prior 20..80 is DAILY BLITZ's scale
  const at = [...new Set([...Array(Math.min(30, row.n)).keys(), ...Array.from({ length: 8 }, (_, i) => Math.floor(row.n * (0.8 + i * 0.02)))])].filter((i) => i < row.n);
  answers[row.name] = { n: row.n, a: at.map((i) => [BL.answerKey(row.t ? tidy(row.d[i]) : row.d[i]), row.d[i], Math.round(20 + (60 * i) / row.n)]) };
}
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
  const d = members.map((m) => displayName(m.canon));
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
        d.push(displayName(a));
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
  save(row);
  if (MIX.existingKind.includes(listSlug(name))) deck.kind.push(name);
}
if (deck.kind.length !== MIX.existingKind.filter((s) => !Object.keys(RETIRED).some((n) => listSlug(n) === s)).length) throw new Error('oddball-mix.json names a list that is not here');

// ---- the 60 topics ----
// the ask's own words ("KIND OF SHARK" -> shark), folded: an answer may carry one at the end
const NOT_TOPIC = new Set(['kind', 'of', 'or', 'pro', 'famous', 'not', 'from', 'stand', 'up', 'the']);
const topicWords = (ask) => [...new Set(ask.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w && !NOT_TOPIC.has(w)).map(BL.foldKey))];
// the source has C++ as a nickname of C, and C# down at #156 (worth a LEGENDARY): both are household names, right after C
{
  const p = NICHE.programming.answers;
  const c = p.findIndex(([a]) => a === 'C');
  const [[, sharp]] = p.splice(p.findIndex(([a]) => a === 'C Sharp'), 1);
  p[c][1] = p[c][1].filter((x) => !/^(cpp|c plus plus)$/i.test(x));
  p.splice(c + 1, 0, ['C++', ['CPP', 'C Plus Plus']], ['C#', ['C Sharp', ...sharp]]);
}
const niche = {};
for (const [slug, src] of Object.entries(NICHE)) {
  const name = NICHE_NAME[slug];
  if (!name) throw new Error(`no NICHE_NAME for "${slug}" (add it to scripts/oddball-asks.mjs)`);
  const k = {};
  const put = (key, idx) => {
    if (key && !(key in k)) k[key] = idx;
  };
  const rows = src.answers.map(([a, al]) => [tidy(a), al.map(tidy)]);
  // a name beats a nickname, an exact spelling beats a loose one, the better known answer beats the rest
  rows.forEach(([a], i) => put(BL.answerKey(a), i));
  rows.forEach(([, al], i) => al.forEach((x) => BL.answerKey(x).length > 1 && put(BL.answerKey(x), i)));
  rows.forEach(([a, al], i) => [a, ...al].forEach((x) => BL.answerKey(x).length > 1 && put(BL.foldKey(BL.answerKey(x)), i)));
  rows.forEach(([a, al], i) => [a, ...al].forEach((x) => BL.phraseKeys(x).filter((pk) => pk.length > 1).forEach((pk) => put(pk, i))));
  const row = { name, ask: src.ask, n: src.answers.length, d: src.answers.map(([a]) => a), k, t: topicWords(src.ask) };
  save(row);
  niche[name] = row;
  if (src.level !== 'known') deck[src.level].push(name);
}
const note = '// Written by scripts/gen-oddball.mjs. Every ODDBALL prompt: what it asks, how niche it is, and how a game of six is dealt.\n';
writeFileSync(path.join(root, 'src/oddball/deck.js'), `${note}export default ${JSON.stringify(deck, null, 1)};\n`);
writeFileSync(path.join(root, 'src/dailyBlitz/oddAnswers.json'), JSON.stringify(answers));
if (process.argv.includes('--write-backend')) {
  writeFileSync(path.join(backend, 'oddballNiche.json'), JSON.stringify(niche));
  writeFileSync(path.join(backend, 'oddballDeck.json'), JSON.stringify(deck, null, 1));
  const blind = Object.fromEntries(Object.entries(source('oddball-blind.json')).map(([slug, g]) => [NICHE_NAME[slug], g]));
  writeFileSync(path.join(backend, 'tests/oddballBlind.json'), JSON.stringify(blind)); // its acceptance test
}
console.log(`gen-oddball: ${Object.keys(deck.asks).length} lists (${deck.kind.length} kind of niche, ${deck.fan.length} fan), ${(bytes / 1024).toFixed(0)} KB`);
