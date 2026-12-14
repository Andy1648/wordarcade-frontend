// Adds the in-band candidates from fuse-band.mjs to the FUSE pools (dec6, Andy nov4 "fuse feels repetitive"). Generated text
// stays clean: a candidate that is, or sits inside, a blocked term is skipped. node claude/variety/fuse-add.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { SLURS } from '../../src/moderation/blockedTerms.js';
const P = new URL('../../src/solo/fragmentPools.json', import.meta.url);
const raw = JSON.parse(readFileSync(P));
const pools = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.split(' ')]));
const recall = readFileSync(new URL('../../src/solo/words.recall.txt', import.meta.url), 'utf8').split(/\s+/).filter(Boolean).slice(0, 20000);
const hits = (f) => { let n = 0; for (const w of recall) if (w.includes(f)) n++; return n; };
const all = new Set(Object.values(pools).flat());
const bad = (g) => [...SLURS, 'sex', 'cum', 'tit', 'ass', 'fag', 'nig', 'jew', 'gay', 'kkk', 'nazi', 'rape', 'die'].some((s) => s.includes(g) || g.includes(s));
const grams = new Set();
for (const w of recall) for (const L of [2, 3]) for (let i = 0; i + L <= w.length; i++) grams.add(w.slice(i, i + L));
const cand = [...grams].filter((g) => !all.has(g) && /^[a-z]+$/.test(g) && !bad(g)).map((g) => [g, hits(g)]);
// bands measured from the shipped pools (fuse-band.mjs): e p10..p90 = 211..857, m 113..177 (the easy half of m's band: its hard half
// is h's), h 37..88
const take = { e: cand.filter(([, h]) => h >= 211 && h <= 857), m: cand.filter(([, h]) => h >= 113 && h <= 177), h: cand.filter(([, h]) => h >= 40 && h <= 88).sort((a, b) => b[1] - a[1]).slice(0, 80) };
for (const [t, c] of Object.entries(take)) {
  const add = c.map(([g]) => g).filter((g) => !all.has(g));
  add.forEach((g) => all.add(g));
  pools[t].push(...add);
  console.log(t, '+' + add.length, add.join(' '));
}
writeFileSync(P, JSON.stringify(Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, v.join(' ')]))));
