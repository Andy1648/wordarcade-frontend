// selectorCost.test.js — build-failing guard for two selector shapes that cost every frame (dec12 in-game frame audit).
//
// 1. A UNIVERSAL subject behind :has() — `.a:has(.b) .c > *`. Chrome cannot narrow what such a rule may restyle, so every
//    DOM insert/remove anywhere restyled the whole document. One SAT RUSH results-page rule did that DURING PLAY: removing
//    it alone took SAT typing from ~800 to ~47 elements restyled per key (4x CPU). Name the subject (a class) or key the
//    rule on an attribute instead of :has() (`.sr-respage[data-parade-ready]`).
// 2. A selector that is ONLY an `:is(...)` list (no ancestor): it cannot be class-bucketed and has no ancestor for the
//    bloom filter to reject on, so it is fully matched against every element on every recalc (RarityFin's was the
//    top selector in CHAIN and SAT). Write the plain list (`.a, .b`) — the same specificity. (`.x :is(.a, .b)` is
//    left alone: its ancestor lets Chrome reject most elements cheaply.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

function cssFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...cssFiles(p));
    else if (name.endsWith('.css')) out.push(p);
  }
  return out;
}

// every selector (the text before each `{`, comments stripped), split on top-level commas
function selectors(css) {
  const out = [];
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of noComments.matchAll(/([^{};]+)\{/g)) {
    const pre = m[1].trim();
    if (!pre || pre.startsWith('@')) continue;
    let depth = 0;
    let cur = '';
    for (const ch of pre) {
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
}

const FILES = cssFiles(SRC).map((p) => [relative(SRC, p).replace(/\\/g, '/'), readFileSync(p, 'utf8')]);

test('no :has() rule has a universal (*) subject (whole-document restyles on any DOM change)', () => {
  const bad = [];
  for (const [rel, css] of FILES) {
    for (const sel of selectors(css)) {
      if (sel.includes(':has(') && /(^|[\s>+~])\*(::?[\w-]+)?$/.test(sel)) bad.push(`${rel}: ${sel}`);
    }
  }
  assert.deepEqual(bad, [], 'name the subject, or key the rule on an attribute instead of :has()');
});

test('no selector is a bare :is() list with no ancestor (matched against every element)', () => {
  const bad = [];
  for (const [rel, css] of FILES) {
    for (const sel of selectors(css)) {
      if (/^:is\([^()]*\)$/.test(sel)) bad.push(`${rel}: ${sel}`);
    }
  }
  assert.deepEqual(bad, [], 'write the plain selector list instead of :is()');
});
