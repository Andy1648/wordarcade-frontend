// Each FUSE tier's difficulty band = how many of the 20k most common words contain the fragment. Lists the band (p10..p90) per
// tier and the candidate fragments (2-3 letters, not in any pool) that fall inside it. node claude/variety/fuse-band.mjs
import { readFileSync } from 'node:fs';
const raw = JSON.parse(readFileSync(new URL('../../src/solo/fragmentPools.json', import.meta.url)));
const pools = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.split(' ')]));
const recall = readFileSync(new URL('../../src/solo/words.recall.txt', import.meta.url), 'utf8').split(/\s+/).filter(Boolean).slice(0, 20000);
const hits = (f) => { let n = 0; for (const w of recall) if (w.includes(f)) n++; return n; };
const all = new Set(Object.values(pools).flat());
const q = (a, p) => a[Math.floor(p * (a.length - 1))];
const bands = {};
for (const [t, fs] of Object.entries(pools)) {
  const h = [...new Set(fs)].map(hits).sort((a, b) => a - b);
  bands[t] = [q(h, 0.1), q(h, 0.9)];
  console.log(t, 'n', new Set(fs).size, 'min', h[0], 'p10', q(h, 0.1), 'med', q(h, 0.5), 'p90', q(h, 0.9), 'max', h[h.length - 1]);
}
const grams = new Map();
for (const w of recall) for (const L of [2, 3]) for (let i = 0; i + L <= w.length; i++) grams.set(w.slice(i, i + L), 0);
const cand = [...grams.keys()].filter((g) => !all.has(g) && /^[a-z]+$/.test(g)).map((g) => [g, hits(g)]);
for (const [t, [lo, hi]] of Object.entries(bands)) {
  const c = cand.filter(([, h]) => h >= lo && h <= hi).sort((a, b) => b[1] - a[1]);
  console.log(`\n${t} [${lo}..${hi}] ${c.length} candidates:`, c.slice(0, 120).map(([g, h]) => `${g}:${h}`).join(' '));
}
