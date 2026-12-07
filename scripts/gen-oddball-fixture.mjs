// scripts/gen-oddball-fixture.mjs — pins src/oddball/judge.js to the server: for a seeded sample of lists it records
// what the backend's blitzLists.onList says about real answers, their plurals / phrasings, junk and near-misses,
// into src/oddball/judge.fixture.json (src/oddball/judge.test.js replays it with no backend checkout).
//   node scripts/gen-oddball-fixture.mjs [path/to/chain-reaction-backend]
import { writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { listSlug } from '../src/oddball/slug.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backend = process.argv[2] || path.resolve(root, '../../chain-reaction-backend');
const require = createRequire(path.join(backend, 'package.json'));
const BL = require('./blitzLists.js');
const deck = JSON.parse(readFileSync(path.join(root, 'src/oddball/deck.json'), 'utf8'));
let s = 7;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const names = Object.keys(deck.asks).filter((_, i) => i % 6 === 0);
const cases = [];
for (const name of names) {
  const l = BL.listFor(name);
  const pick = () => l.answers[Math.floor(rnd() * l.answers.length)];
  const typed = [];
  for (let i = 0; i < 6; i++) {
    const a = pick();
    typed.push(a, a + 's', 'the ' + a, a.toUpperCase(), a.slice(0, -1), a + 'x');
  }
  for (const j of (l.junk || []).slice(0, 4)) typed.push(j, j + 's');
  typed.push('banana', 'xyzzy', 'zebra');
  for (const t of typed) cases.push([listSlug(name), t, BL.onList(name, t)]);
}
writeFileSync(path.join(root, 'src/oddball/judge.fixture.json'), JSON.stringify(cases));
console.log(`fixture: ${cases.length} cases over ${names.length} lists`);
