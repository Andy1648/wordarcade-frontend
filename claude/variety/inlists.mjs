// Which of the given words each solo list holds. node claude/variety/inlists.mjs word word ...
import { readFileSync } from 'node:fs';
const rd = (f) => new Set(readFileSync(new URL(`../../src/solo/${f}`, import.meta.url), 'utf8').split(/\s+/).filter(Boolean).map((w) => w.toLowerCase()));
const L = { recall: rd('words.recall.txt'), accept: rd('words.accept.txt'), ext: rd('words.accept-ext.txt'), common: rd('words.common.txt'), famous: rd('words.famous.txt') };
for (const w of process.argv.slice(2)) console.log(w.padEnd(14), Object.entries(L).filter(([, s]) => s.has(w)).map(([k]) => k).join(',') || '— NONE');
