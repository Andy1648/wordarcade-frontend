// econGuard.sql.test.js — 091 (economy guard) + 092 (hidden rows off the boards) + 093 (real gem budget), run against
// the REAL migration files (and 043's real board view) in an in-process Postgres (PGlite, a dev dependency; skipped where
// it isn't installed — PGLITE_PATH can point at a copy). The rows are shaped like the live board on nov21: honest players
// on the wins-per-word line, and the three rows 20–45 orders of magnitude above it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8');
const SQL_043 = read('043_drifting_bots.sql');
const SQL_091 = read('091_econ_guard.sql');
const SQL_092 = read('092_board_hide.sql');
const SQL_093 = read('093_gem_budget_real.sql');
const SQL_095 = read('095_ascension.sql');

let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_PATH || '@electric-sql/pglite'));
} catch { /* not installed here: CI has it */ }
const skip = !PGlite && 'PGlite not installed';

const STUBS = `
  create schema if not exists private;
  create schema if not exists extensions;
  do $$ begin create role anon; exception when others then null; end $$;
  do $$ begin create role authenticated; exception when others then null; end $$;
  create table public.profiles (
    id uuid primary key default gen_random_uuid(), username text, level integer not null default 1,
    rebirths integer not null default 0, lifetime_words bigint not null default 0, lifetime_letters bigint not null default 0,
    wins_per_word numeric not null default 0, econ smallint not null default 13, stars integer not null default 0,
    is_bot boolean not null default false, is_tester boolean not null default false,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    submitted_at timestamptz, rb_words0 bigint, week_key date, week_words bigint not null default 0,
    s2_week_key date, s2_week_stars0 integer not null default 0, s2_week_rb0 integer not null default 0,
    s2_week_lv0 integer not null default 1, s2_roll_spent bigint not null default 0);
  create table public.profile_showcase (profile_id uuid primary key references public.profiles (id),
    wins_per_word double precision, base_wins numeric, power integer, updated_at timestamptz not null default now());
  create table public.season1_snapshot (profile_id uuid, rebirths integer, level integer, lifetime_words bigint);
  create table private.cheat_flags (id bigserial primary key, profile_id uuid, reason text, detail jsonb,
    created_at timestamptz not null default now());
  create function private.cheat_flag(p_pid uuid, p_reason text, p_detail jsonb) returns void language sql as
    $$ insert into private.cheat_flags (profile_id, reason, detail) values (p_pid, p_reason, p_detail) $$;
  create table public.rebirth_requests (profile_id uuid not null, request_id uuid not null default gen_random_uuid(),
    action text not null, result jsonb not null, created_at timestamptz not null default now(),
    primary key (profile_id, request_id));
  create table private.roll_log (id bigserial primary key, profile_id uuid, mark_id text, tier text, state text);
  create table private.s2_week_final (wk date, profile_id uuid, week_stars integer, week_rebirths integer,
    week_levels integer, week_words bigint);
`;

const WK = `(date_trunc('week', now() at time zone 'America/New_York'))::date`;

async function database() {
  const db = new PGlite();
  await db.exec(STUBS);
  await db.exec(SQL_043);
  await db.exec(`
    insert into public.profiles (username, level, rebirths, lifetime_words, lifetime_letters, wins_per_word, submitted_at,
                                 s2_week_key, s2_week_rb0, week_key, week_words, s2_roll_spent, is_bot, is_tester)
    values
      ('CHEAT110', 2207, 110, 384, 4597, 9.4e125, now() - interval '1 hour', ${WK}, 74, ${WK}, 76, 124850, false, false),
      ('CHEAT7', 283, 7, 517, 4449, 6.7e33, now() - interval '40 days', ${WK}, 0, ${WK}, 10, 0, false, false),
      ('HONEST102', 1838, 102, 5343, 29667, 1.9e77, now() - interval '1 hour', ${WK}, 81, ${WK}, 400, 259800, false, false),
      ('HONEST43', 788, 43, 1454, 8189, 5.6e35, now() - interval '1 hour', ${WK}, 0, ${WK}, 1454, 232850, false, false),
      ('HONEST5', 100, 5, 900, 5000, 2.5e4, now() - interval '1 hour', ${WK}, 4, ${WK}, 50, 900, false, false),
      ('NEAR', 200, 10, 900, 5000, 1e20, now() - interval '1 hour', ${WK}, 10, ${WK}, 5, 0, false, false),
      ('BOTBIG', 300, 7, 0, 0, 1e60, null, null, 0, null, 0, 0, true, false),
      ('TESTER', 100, 8, 0, 0, 1e90, now() - interval '1 hour', ${WK}, 8, ${WK}, 0, 0, false, true);
    insert into public.profile_showcase (profile_id, wins_per_word, base_wins, power)
      select id, wins_per_word::double precision, 10, 50 from public.profiles;
  `);
  return db;
}
const all = async (db, q, p) => (await db.query(q, p)).rows;
const one = async (db, q, p) => (await all(db, q, p))[0];
const row = (db, name) => one(db, 'select * from public.profiles where username = $1', [name]);
const log10 = (v) => Math.log10(Number(v));

test('091 backfill: the three far-out rows are hidden + clamped, evidence first; honest rows, bots and testers untouched', { skip }, async () => {
  const db = await database();
  await db.exec(SQL_093);
  await db.exec(SQL_091);
  const c = await row(db, 'CHEAT110');
  assert.equal(c.lb_hidden, true);
  assert.equal(c.lb_hidden_why, 'wins_per_word');
  assert.ok(Math.abs(log10(c.wins_per_word) - (8 + 0.85 * 110)) < 0.01, 'clamped to the ceiling');
  assert.equal((await row(db, 'CHEAT7')).lb_hidden, true);
  // NEAR: 10^20 at R10 is past the 10^16.5 ceiling but not by 10^4: clamped, NOT hidden
  const n = await row(db, 'NEAR');
  assert.equal(n.lb_hidden, false);
  assert.ok(log10(n.wins_per_word) < 16.6);
  for (const h of ['HONEST102', 'HONEST43', 'HONEST5']) {
    const r = await row(db, h);
    assert.equal(r.lb_hidden, false, h);
  }
  assert.equal(Number((await row(db, 'HONEST102')).wins_per_word), 1.9e77);
  assert.equal(Number((await row(db, 'BOTBIG')).wins_per_word), 1e60);
  assert.equal(Number((await row(db, 'TESTER')).wins_per_word), 1e90);
  const ev = await one(db, `select a.detail from private.econ_audit a join public.profiles p on p.id = a.profile_id
                             where p.username = 'CHEAT110' and a.kind = 'backfill'`);
  assert.equal(Number(ev.detail.sent_log10), 126, 'the old number is kept as evidence');
  // the card was clamped too (and logged)
  const s = await one(db, `select s.wins_per_word from public.profile_showcase s join public.profiles p on p.id = s.profile_id where p.username = 'CHEAT7'`);
  assert.ok(Math.log10(s.wins_per_word) <= 8 + 0.85 * 7 + 1e-6);
  const sb = await one(db, `select s.wins_per_word from public.profile_showcase s join public.profiles p on p.id = s.profile_id where p.username = 'BOTBIG'`);
  assert.equal(sb.wins_per_word, 1e60);
  // a re-run changes nothing and logs no second backfill
  const before = await all(db, 'select username, level, rebirths, wins_per_word::text, lb_hidden from public.profiles order by username');
  await db.exec(SQL_091);
  assert.deepEqual(await all(db, 'select username, level, rebirths, wins_per_word::text, lb_hidden from public.profiles order by username'), before);
  assert.equal(Number((await one(db, `select count(*) n from private.econ_audit where kind = 'backfill'`)).n), 3);
  // the review list reads
  const sus = await all(db, 'select username, lb_hidden from private.econ_suspects');
  assert.ok(sus.some((r) => r.username === 'CHEAT110' && r.lb_hidden));
  assert.ok(!sus.some((r) => r.username === 'TESTER' || r.username === 'BOTBIG'));
});

test('091 trigger: a later write past the hide line hides; an honest write passes untouched', { skip }, async () => {
  const db = await database();
  await db.exec(SQL_093);
  await db.exec(SQL_091);
  await db.exec(`update public.profiles set wins_per_word = 2.0e78, level = level + 5, submitted_at = now() where username = 'HONEST102'`);
  const h = await row(db, 'HONEST102');
  assert.equal(Number(h.wins_per_word), 2.0e78);
  assert.equal(h.lb_hidden, false);
  await db.exec(`update public.profiles set wins_per_word = 1e40, submitted_at = now() where username = 'HONEST5'`);
  const c = await row(db, 'HONEST5');
  assert.equal(c.lb_hidden, true, '10^40 at R5 is a hacked save');
  assert.ok(log10(c.wins_per_word) <= 8 + 0.85 * 5 + 1e-6);
  assert.ok(Number((await one(db, `select count(*) n from private.cheat_flags where reason = 'clamped'`)).n) >= 1);
  // the showcase write path (lb_showcase_set's upsert) is clamped by its own trigger
  await db.exec(`update public.profile_showcase s set wins_per_word = 1e200 from public.profiles p where p.id = s.profile_id and p.username = 'HONEST43'`);
  const s = await one(db, `select s.wins_per_word from public.profile_showcase s join public.profiles p on p.id = s.profile_id where p.username = 'HONEST43'`);
  assert.ok(Math.log10(s.wins_per_word) <= 8 + 0.85 * 43 + 1e-6);
});

test('091 words bank: idling a day no longer banks a day of words; a first write is capped; honest pace passes', { skip }, async () => {
  const db = await database();
  await db.exec(SQL_093);
  await db.exec(SQL_091);
  await db.exec(`update public.profiles set submitted_at = now() - interval '1 day' where username = 'HONEST5'`);
  await db.exec(`update public.profiles set lifetime_words = lifetime_words + 345600, week_words = week_words + 345600,
                        submitted_at = now() where username = 'HONEST5'`);
  const r = await row(db, 'HONEST5');
  assert.equal(Number(r.lifetime_words), 900 + 4 * 7200, 'the bank stops at 2 hours');
  assert.equal(Number(r.week_words), 50 + 4 * 7200);
  // honest pace (300 words over 10 min) lands whole
  await db.exec(`update public.profiles set submitted_at = now() - interval '10 minutes' where username = 'HONEST43'`);
  await db.exec(`update public.profiles set lifetime_words = lifetime_words + 300, submitted_at = now() where username = 'HONEST43'`);
  assert.equal(Number((await row(db, 'HONEST43')).lifetime_words), 1754);
  // a first season-2 write
  await db.exec(`insert into public.profiles (username) values ('FRESH')`);
  await db.exec(`update public.profiles set lifetime_words = 5000000, submitted_at = now() where username = 'FRESH'`);
  assert.equal(Number((await row(db, 'FRESH')).lifetime_words), 100000);
});

test('091 catch-up pace (Andy nov26): 12 an hour, 20 a day, shared with lb_rebirth; the level follows the kept rebirths', { skip }, async () => {
  const db = await database();
  await db.exec(SQL_093);
  await db.exec(SQL_091);
  const ageCatchups = (name, h) => db.exec(`update private.econ_audit a set created_at = now() - interval '${h} hours'
    from public.profiles p where p.id = a.profile_id and p.username = '${name}' and a.kind = 'rb_catchup'`);
  const write = async (name, sets) => {
    await db.exec(`update public.profiles set submitted_at = now() - interval '1 hour' where username = '${name}'`);
    await db.exec(`update public.profiles set ${sets}, submitted_at = now() where username = '${name}'`);
    return row(db, name);
  };
  // setup: words first (no submitted_at move = not a board write)
  await db.exec(`update public.profiles set lifetime_words = 50000 where username = 'HONEST5'`);
  let r = await write('HONEST5', 'rebirths = 500, level = 15 + 18 * 500 + 100');
  assert.equal(r.rebirths, 5 + 12, '+12 (the hour), not +495');
  // 4c on the KEPT rebirths: gate + 100, or +1 level a 10 s since the last write (20 min bank) - not R500's gate
  assert.equal(r.level, Math.max(15 + 18 * 17 + 100, 100 + 120));
  r = await write('HONEST5', 'rebirths = 500');
  assert.equal(r.rebirths, 17, 'the hour is spent');
  await ageCatchups('HONEST5', 2);
  r = await write('HONEST5', 'rebirths = 500');
  assert.equal(r.rebirths, 25, 'the next hour: +8, the rest of the 20 a day');
  await ageCatchups('HONEST5', 2);
  r = await write('HONEST5', 'rebirths = 500');
  assert.equal(r.rebirths, 25, 'the day is spent');
  // lb_rebirth's grants spend the same budget: 20 granted today -> no catch-up at all
  await db.exec(`insert into public.rebirth_requests (profile_id, action, result, created_at)
    select id, 'rebirth', '{"ok": true}'::jsonb, now() - interval '3 hours' from public.profiles, generate_series(1, 20)
     where username = 'HONEST43'`);
  r = await write('HONEST43', 'rebirths = 60');
  assert.equal(r.rebirths, 43, 'lb_rebirth already used the day');
  // daan's real case: R2 row, R26 save, enough words -> converges at the pace (12, then the day's last 8, then the
  // next day's 4), never stuck
  await db.exec(`update public.profiles set rebirths = 2, level = 40, lifetime_words = 1842 where username = 'NEAR'`);
  assert.equal((await write('NEAR', 'rebirths = 26, level = 100')).rebirths, 14);
  await ageCatchups('NEAR', 2);
  assert.equal((await write('NEAR', 'rebirths = 26, level = 100')).rebirths, 22);
  await ageCatchups('NEAR', 25);
  assert.equal((await write('NEAR', 'rebirths = 26, level = 100')).rebirths, 26);
  // lb_rebirth's own +1 (no submitted_at move) is not a catch-up; one with no typing is logged, never refused
  await db.exec(`update public.profiles set rebirths = rebirths + 1, level = 1, rb_words0 = lifetime_words where username = 'NEAR'`);
  assert.equal((await row(db, 'NEAR')).rebirths, 27);
  await db.exec(`update public.profiles set rebirths = rebirths + 1, level = 1, rb_words0 = lifetime_words where username = 'NEAR'`);
  assert.equal((await row(db, 'NEAR')).rebirths, 28);
  const few = await one(db, `select count(*) n from private.econ_audit a join public.profiles p on p.id = a.profile_id
                              where p.username = 'NEAR' and a.kind = 'rebirth_few_words'`);
  assert.equal(Number(few.n), 1, 'the second one had 0 words since the first');
});

test('091 level rate (Andy nov26): +1 level a 10 s past the gate; an honest climb to the gate is untouched', { skip }, async () => {
  const db = await database();
  await db.exec(SQL_093);
  await db.exec(SQL_091);
  // HONEST102: R102 LV1838, gate + 100 = 1951. A write an hour later asking LV5000 keeps max(1951, 1838 + 120)
  await db.exec(`update public.profiles set submitted_at = now() - interval '1 hour' where username = 'HONEST102'`);
  await db.exec(`update public.profiles set level = 5000, submitted_at = now() where username = 'HONEST102'`);
  assert.equal((await row(db, 'HONEST102')).level, 1958);
  assert.ok(Number((await one(db, `select count(*) n from private.econ_audit where kind = 'level_rate'`)).n) >= 1);
  // a fresh rebirth climbing straight to its gate (R5 LV1 -> LV105 in 10 s) is never clipped
  await db.exec(`update public.profiles set level = 1, submitted_at = now() - interval '10 seconds' where username = 'HONEST5'`);
  await db.exec(`update public.profiles set level = 15 + 18 * 5, submitted_at = now() where username = 'HONEST5'`);
  assert.equal((await row(db, 'HONEST5')).level, 105);
});

test('092: hidden rows leave ALL TIME (ranked again, no gap), THIS WEEK and the weekly prizes; re-runnable; survives a rewritten board', { skip }, async () => {
  const db = await database();
  await db.exec(SQL_093);
  const cols043 = (await all(db, 'select * from public.leaderboard_s2 limit 0'));
  const colNames = async () => (await db.query('select * from public.leaderboard_s2 limit 1')).fields.map((f) => f.name);
  const before = await colNames();
  await db.exec(SQL_091);
  await db.exec(SQL_092);
  assert.deepEqual(await colNames(), before, 'same columns, same order');
  assert.equal(cols043.length, 0);
  const board = await all(db, 'select rank, username from public.leaderboard_s2 order by rank');
  assert.ok(!board.some((r) => r.username === 'CHEAT110' || r.username === 'CHEAT7'));
  assert.deepEqual(board.map((r) => Number(r.rank)), board.map((_, i) => i + 1), 'ranked 1..n with no gap');
  assert.equal(board[0].username, 'HONEST102', 'the honest #2 is now #1');
  const week = await all(db, 'select username from public.leaderboard_s2_weekly');
  assert.ok(week.length > 0 && !week.some((r) => r.username === 'CHEAT110'));
  const prize = await all(db, `select p.username from private.s2_week_top(${WK}) t join public.profiles p on p.id = t.profile_id`);
  assert.ok(prize.length > 0 && !prize.some((r) => r.username === 'CHEAT110'));
  // anon can't read the raw copy
  const priv = await one(db, `select has_table_privilege('anon', 'private.leaderboard_s2_all', 'select') as ok`);
  assert.equal(priv.ok, false);
  // re-run: unchanged
  await db.exec(SQL_092);
  assert.deepEqual(await all(db, 'select rank, username from public.leaderboard_s2 order by rank'), board);
  // a later file rewrites the board (043 / 090 style): running 092 again wraps the new one
  await db.exec(SQL_043);
  assert.ok((await all(db, 'select username from public.leaderboard_s2')).some((r) => r.username === 'CHEAT110'));
  await db.exec(SQL_092);
  assert.deepEqual(await all(db, 'select rank, username from public.leaderboard_s2 order by rank'), board);
});

test('093: the rebirth term pays what a rebirth really pays; every other term is unchanged', { skip }, async () => {
  const db = await database();
  await db.exec(SQL_093);
  const t = async (r) => Number((await one(db, 'select private.rebirth_gems_total($1) v', [r])).v);
  assert.equal(await t(0), 0);
  assert.equal(await t(3), 150, 'R1-R3 = 25 + 50 + 75, as before');
  assert.equal(await t(4), 250);
  assert.equal(await t(5), 350 + 150, 'R5 jackpot');
  assert.equal(await t(110), 150 + 100 * 107 + 150 * 22);
  const b = async (name) => Number((await one(db, 'select private.gem_budget(id) v from public.profiles where username = $1', [name])).v);
  // CHEAT110: 1.5 x (14,150 + 250 x 384 + 3,150 x 2 days + 4,130 + 2,000) — was 1.5 x 152,625 for the rebirths alone
  assert.equal(await b('CHEAT110'), Math.floor(1.5 * (14150 + 250 * 384 + 3150 * 2 + 4130 + 2000)));
  // an honest top row keeps a budget far above what it spent
  const spent = Number((await row(db, 'HONEST43')).s2_roll_spent);
  assert.ok(spent < 0.5 * (await b('HONEST43')));
});

test('091 impossible rows (nov30): R1000 four days after the name with 0.63 letters a word is hidden; an honest big save on a new name is not', { skip }, async () => {
  const db = await database();
  await db.exec(`
    insert into public.profiles (username, level, rebirths, lifetime_words, lifetime_letters, wins_per_word, created_at, submitted_at)
    values ('ALMOST1000', 4909, 1000, 22424, 14092, 1e10, now() - interval '3 days 6 hours', now() - interval '1 hour'),
           ('NEWNAME100', 1800, 100, 9000, 52000, 1e70, now() - interval '2 hours', now() - interval '1 hour'),
           ('SHORTWORDS', 50, 2, 400, 1100, 100, now() - interval '20 days', now() - interval '1 hour');`);
  await db.exec(SQL_093);
  await db.exec(SQL_091);
  const a = await row(db, 'ALMOST1000');
  assert.equal(a.lb_hidden, true);
  assert.equal(a.lb_hidden_why, 'letters');
  assert.equal(a.rebirths, 1000, 'hidden, never reset');
  assert.equal((await row(db, 'NEWNAME100')).lb_hidden, false, 'R100 on a 2-hour-old name is inside 40 a day + 150');
  assert.equal((await row(db, 'SHORTWORDS')).lb_hidden, false, '2.75 letters a word is short words, not impossible');
  assert.equal(Number((await one(db, `select count(*) n from private.econ_audit a join public.profiles p on p.id = a.profile_id
                                       where p.username = 'ALMOST1000' and a.kind = 'backfill'`)).n), 1, 'evidence logged first');
  // pace alone (letters fine) still hides on the backfill
  const db2 = await database();
  await db2.exec(`insert into public.profiles (username, level, rebirths, lifetime_words, lifetime_letters, created_at)
                  values ('PACE', 4000, 900, 30000, 180000, now() - interval '4 days')`);
  await db2.exec(SQL_093);
  await db2.exec(SQL_091);
  assert.equal((await row(db2, 'PACE')).lb_hidden_why, 'rebirth_pace');
  // going forward, a board write with an impossible letters shape hides the row
  await db.exec(`update public.profiles set lifetime_words = lifetime_words + 2000, submitted_at = now() where username = 'SHORTWORDS'`);
  assert.equal((await row(db, 'SHORTWORDS')).lb_hidden, true);
});

// 095 ASCENSION (Andy dec6): lb_ascend grants ★ + 1 at R >= 10 + 5·★ with a head start; the guard is ★-aware.
// The honest line (nov21 fit): log10(wins/word) = 0.68 + 0.728·R, ×2 a ★ (+0.30103).
const honest = (r, st = 0) => 10 ** (0.68 + 0.728 * r + 0.30103 * st);
async function ascendDb() {
  const db = await database();
  await db.exec(SQL_093);
  await db.exec(SQL_091);
  await db.exec(`
    create or replace function private.profile_for_secret(p_secret text) returns uuid language sql stable as
      $$ select id from public.profiles where username = p_secret $$;
    insert into public.profiles (username, level, rebirths, lifetime_words, lifetime_letters, wins_per_word, submitted_at)
    values ('ASC20', 400, 20, 2500, 14000, ${honest(20)}, now() - interval '1 hour'),
           ('ASC9', 160, 9, 900, 5000, ${honest(9)}, now() - interval '1 hour');`);
  await db.exec(SQL_095);
  return db;
}
const ascend = async (db, who, rid = null) =>
  (await one(db, `select public.lb_ascend($1, coalesce($2::uuid, gen_random_uuid()), 2::smallint) as r`, [who, rid])).r;

test('095 lb_ascend: below the gate refused; at R20 → ★1, LV1, head start R3, best R20, wins/word reset; replay changes nothing', { skip }, async () => {
  const db = await ascendDb();
  assert.deepEqual(await ascend(db, 'ASC9'), { ok: false, reason: 'gate', need: 10, rebirths: 9 });
  const budget0 = Number((await one(db, `select private.gem_budget(id) b from public.profiles where username = 'ASC20'`)).b);
  const rid = '00000000-0000-4000-8000-000000000095';
  assert.deepEqual(await ascend(db, 'ASC20', rid), { ok: true, stars: 1, rebirths: 3, level: 1 });
  const a = await row(db, 'ASC20');
  assert.deepEqual([a.stars, a.rebirths, a.level, a.best_rebirths, Number(a.wins_per_word), a.lb_hidden], [1, 3, 1, 20, 0, false]);
  assert.ok(a.ascended_at, 'stamped');
  assert.deepEqual(await ascend(db, 'ASC20', rid), { ok: true, stars: 1, rebirths: 3, level: 1, replay: true });
  assert.equal((await row(db, 'ASC20')).stars, 1, 'a replay grants nothing');
  assert.deepEqual(await ascend(db, 'ASC20'), { ok: false, reason: 'gate', need: 15, rebirths: 3 });
  // the gem budget keeps the best climb's rebirth term
  const budget1 = Number((await one(db, `select private.gem_budget(id) b from public.profiles where username = 'ASC20'`)).b);
  assert.ok(budget1 >= budget0, `budget ${budget1} >= ${budget0}`);
  // the ceiling is ★-aware
  assert.ok(Math.abs(Number((await one(db, `select private.wpw_cap_log10(3, 2) c`)).c) - (8 + 0.85 * 3 + 0.60206)) < 1e-9);
  assert.equal(Number((await one(db, `select private.wpw_cap_log10(3) c`)).c), 8 + 0.85 * 3, 'the 1-arg form is kept');
});

test('095 guard: a stale tab after an ascension cannot raise R and is clamped, never hidden; the new climb passes; after the grace week a far-out claim hides', { skip }, async () => {
  const db = await ascendDb();
  await ascend(db, 'ASC20');
  // a tab opened before the ascension writes the old climb (R20, its wins / word)
  await db.exec(`update public.profiles set rebirths = 20, level = 400, wins_per_word = ${honest(20)}, lifetime_words = lifetime_words + 5,
                   submitted_at = now() where username = 'ASC20'`);
  let a = await row(db, 'ASC20');
  assert.equal(a.rebirths, 3, 'no catch-up raise in the grace week');
  assert.equal(a.lb_hidden, false, 'clamped, never hidden in the grace week');
  assert.ok(log10(a.wins_per_word) <= 8 + 0.85 * 3 + 0.30103 + 1e-6, 'clamped to the ★1 R3 ceiling');
  assert.equal(Number((await one(db, `select count(*) n from private.econ_audit where kind = 'rb_stale_ascend'`)).n), 1);
  // the new climb's honest number passes untouched
  await db.exec(`update public.profiles set level = 30, wins_per_word = ${honest(3, 1)}, submitted_at = now() + interval '1 minute'
                  where username = 'ASC20'`);
  a = await row(db, 'ASC20');
  assert.ok(Math.abs(log10(a.wins_per_word) - log10(honest(3, 1))) < 1e-6);
  // a week later, an impossible claim on the ascended row hides it (091 skipped every starred row)
  await db.exec(`update public.profiles set ascended_at = now() - interval '8 days' where username = 'ASC20'`);
  await db.exec(`update public.profiles set wins_per_word = 1e40, submitted_at = now() + interval '2 minutes' where username = 'ASC20'`);
  a = await row(db, 'ASC20');
  assert.equal(a.lb_hidden, true);
  // the card is ★-aware too, and the review list reads
  await db.exec(`insert into public.profile_showcase (profile_id, wins_per_word, base_wins, power)
                  select id, 1e30, 10, 50 from public.profiles where username = 'ASC20'`);
  const sc = await one(db, `select s.wins_per_word w from public.profile_showcase s join public.profiles p on p.id = s.profile_id where p.username = 'ASC20'`);
  assert.ok(Math.log10(sc.w) <= 8 + 0.85 * 3 + 0.30103 + 1e-6);
  assert.ok((await all(db, 'select username, stars, best_rebirths from private.econ_suspects')).some((r) => r.username === 'ASC20' && r.stars === 1 && r.best_rebirths === 20));
  // re-runnable
  await db.exec(SQL_095);
});
