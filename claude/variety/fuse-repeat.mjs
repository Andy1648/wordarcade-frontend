// FUSE repeat rate across a SESSION of runs (Andy nov4 "fuse feels repetitive"). node claude/variety/fuse-repeat.mjs [--recent=N]
// A player plays RUNS runs back to back; each run serves LEN fragments (median ~22). Reports, per run after the first:
//  seen%  share of the run's fragments already served earlier in the session
//  open%  share of the run's first 8 fragments (the easy opening, where every run lives) already served earlier
import { readFileSync } from 'node:fs';
import { createFuseEngine } from '../../src/solo/fuse.js';
const raw = JSON.parse(readFileSync(new URL('../../src/solo/fragmentPools.json', import.meta.url)));
const pools = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.split(' ')]));
const accept = new Set(readFileSync(new URL('../../src/solo/words.recall.txt', import.meta.url), 'utf8').split(/\s+/).filter(Boolean));
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const RUNS = +arg('runs', 10), SESSIONS = +arg('sessions', 200);
let seed = 7; const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const lens = [8, 12, 15, 18, 22, 22, 25, 30, 35, 45];
const { rollRecent } = await import(`../../src/solo/recentFrags.js`);
const pushRecent = arg("memory", "roll") === "last" ? (_p, s) => s.slice(-60) : rollRecent;
let seenSum = 0, openSum = 0, n = 0;
for (let s = 0; s < SESSIONS; s++) {
  const session = new Set();
  let store = null; // what recentFrags would hold
  for (let r = 0; r < RUNS; r++) {
    const recent = store ? new Set(store) : null;
    const e = createFuseEngine({ accept, pools, rng, recent, steerP: 0 });
    const L = lens[Math.floor(rng() * lens.length)];
    const served = [];
    for (let i = 0; i < L; i++) { const f = e.serve().fragment; served.push(f); e.state.wordsSolved = i + 1; }
    if (r > 0) {
      seenSum += served.filter((f) => session.has(f)).length / served.length;
      const op = served.slice(0, 8); openSum += op.filter((f) => session.has(f)).length / op.length; n++;
    }
    served.forEach((f) => session.add(f));
    store = pushRecent ? pushRecent(store || [], served) : served.slice(-60);
  }
}
const distinct = Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, new Set(v).size]));
console.log(`pools ${JSON.stringify(distinct)} · ${SESSIONS}x${RUNS}-run sessions`);
console.log(`seen-before ${(100 * seenSum / n).toFixed(1)}%   opening seen-before ${(100 * openSum / n).toFixed(1)}%`);
