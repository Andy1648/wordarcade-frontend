// seedBoard2000.test.js — claude/096_seed_board_2000.sql (2,000 seeded board players): the rows themselves. Pure text, no
// database: count, unique, the live name / bio filter, length, the seeded marker, the rank spread and the hero rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nameVerdict, bioVerdict, NAME_SHAPE } from './nameFilter.js';
import { ROLL_MARKS } from '../progress/markRollsCore.js';
import { FRAMES } from '../cast/kit.js';
import { CAST, NEW_CREW, LEGEND, CHASE, ELITE, GOLD } from '../cast/cast.js';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SQL = read('claude/096_seed_board_2000.sql');
const S = `('(?:[^']|'')*'|null)`;
const N = '([-0-9.e+]+)';
const ROW = new RegExp(`^  [(]${[S, S, N, N, N, N, N, N, N, S, S, N, N, N, N, S, S, S].join(', ')}[)][,;]$`);
const KEYS = ['id', 'name', 'level', 'r', 'words', 'letters', 'wpw', 'born', 'seen', 'gear1', 'gear2', 'base', 'found', 'power', 'chain', 'hero', 'frame', 'bio'];
const str = (v) => (v === 'null' ? null : v.slice(1, -1).replace(/''/g, "'"));
const lines = SQL.split(/\r?\n/).filter((l) => l.startsWith("  ('"));
const rows = lines.map((l) => {
  const m = l.match(ROW);
  assert.ok(m, `unreadable row: ${l}`);
  return Object.fromEntries(KEYS.map((k, i) => [k, /^['n]/.test(m[i + 1]) ? str(m[i + 1]) : Number(m[i + 1])]));
});

test('2,000 rows, every id and every name once (any case)', () => {
  assert.equal(rows.length, 2000);
  assert.equal(new Set(rows.map((r) => r.id)).size, 2000);
  assert.equal(new Set(rows.map((r) => r.name.toLowerCase())).size, 2000);
});

test('every name and bio passes the live filter and fits', () => {
  for (const r of rows) {
    assert.match(r.name, NAME_SHAPE);
    assert.equal(nameVerdict(r.name), 'ok', r.name);
    if (r.bio != null) assert.equal(bioVerdict(r.bio), 'ok', r.bio);
  }
  const bios = rows.map((r) => r.bio).filter(Boolean);
  assert.equal(new Set(bios).size, bios.length);
});

test('no name from the earlier seeds in the repo', () => {
  const old = new Set();
  for (const f of ['041_board_bots.sql', '045_more_bots.sql']) {
    for (const m of read(`supabase/migrations/${f}`).matchAll(/'([A-Za-z0-9_]{3,16})'/g)) old.add(m[1].toLowerCase());
  }
  assert.ok(old.size > 200);
  assert.deepEqual(rows.filter((r) => old.has(r.name.toLowerCase())).map((r) => r.name), []);
});

test('every row is marked as a seed and never joins THIS WEEK; nothing is updated or deleted', () => {
  assert.match(SQL, /insert into public\.profiles \([^)]*is_bot[^)]*\)\s+select [\s\S]*?13, 0,\s+true,/);
  assert.doesNotMatch(SQL.replace(/^--.*$/gm, '').replace(/'(?:[^']|'')*'/g, "''"), /s2_week_key|\bdelete\b|\btruncate\b|\bupdate\b(?!d_at)/i);
});

test('the spread: at most 10 above the lowest real top-100 player (R36), the rest under', () => {
  const n = (a, b) => rows.filter((r) => r.r >= a && r.r <= b).length;
  assert.equal(n(36, 999), 10);
  assert.equal(n(23, 35), 116);
  assert.ok(n(0, 0) >= 1000);
  assert.ok(rows.slice(0, 126).every((r) => r.bio && r.r >= 23), 'the hand-written names lead and all have a bio');
  for (const r of rows) assert.ok(r.level >= 1 && r.level < 15 + 18 * r.r, `${r.name} is under its rebirth gate`);
  for (const r of rows) assert.ok(r.seen < r.born, r.name);
});

test('heroes, gears and frames are real; low rows wear the bomb or nothing, fancy heroes stay high', () => {
  const heroes = new Set(['bomb', ...[...CAST, ...NEW_CREW, ...LEGEND, ...CHASE, ...ELITE, ...GOLD].map((h) => h.id)]);
  const fancy = new Set([...LEGEND, ...CHASE, ...ELITE, ...GOLD].map((h) => h.id));
  const gears = new Set(ROLL_MARKS.filter((m) => !['mythic', 'secret'].includes(m.tier)).map((m) => m.id));
  const frames = new Set(FRAMES.map((f) => f.id));
  for (const r of rows) {
    if (r.hero) assert.ok(heroes.has(r.hero) && r.hero !== 'hollow', r.hero);
    if (fancy.has(r.hero)) assert.ok(r.r >= 15, `${r.name} R${r.r} ${r.hero}`);
    for (const g of [r.gear1, r.gear2]) if (g) assert.ok(gears.has(g), g);
    if (r.frame) assert.ok(frames.has(r.frame), r.frame);
  }
  const low = rows.filter((r) => r.r < 8);
  assert.ok(low.filter((r) => !r.hero || r.hero === 'bomb').length / low.length > 0.75);
});
