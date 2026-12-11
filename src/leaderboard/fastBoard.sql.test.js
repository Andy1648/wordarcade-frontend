// fastBoard.sql.test.js — the fast-board migration against 043's real function, in an in-process Postgres (PGlite): the
// board must read EXACTLY the same, on every kind of day, for seeded and late bots, and stop replaying the days.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// the clock is a setting here, so one database can be asked what it would show on any day
const CLOCK = `create or replace function public.t_now() returns timestamptz language sql stable as $$ select current_setting('t.now')::timestamptz $$;`;
const read = (f) => fs.readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8').replace(/\bnow\(\)/g, 'public.t_now()');
const FILE = fs.readdirSync(new URL('../../supabase/migrations/', import.meta.url)).find((f) => f.endsWith('_fast_board.sql'));

let PGlite = null;
try { ({ PGlite } = await import(process.env.PGLITE_PATH || '@electric-sql/pglite')); } catch { /* not installed here: CI has it */ }

// 092's first part only: the board minus hidden names, wrapped round the real one (the rest of it needs 091's tables)
const HIDE = () => read('092_board_hide.sql').split('-- ---- 2. THIS WEEK')[0];

for (const hides of [false, true]) test(`the board reads the same before and after, and fast${hides ? ' (with 092 hiding names)' : ''}`, { skip: !PGlite && 'PGlite not installed', timeout: 240_000 }, async () => {
  const big = process.env.BOARD_BENCH === '1'; // the live board's size once 096's 2,000 are in (10.4k rows, 4.8k bots), for the numbers in the PR
  const [bots, people] = big ? [4848, 5581] : [300, 100];
  const db = new PGlite();
  await db.exec(`
    create schema private;
    do $$ begin create role anon; exception when others then null; end $$;
    do $$ begin create role authenticated; exception when others then null; end $$;
    set t.now = '2026-12-10 17:00+00';
    ${CLOCK}
    create table public.profiles (id uuid primary key, username text, level integer, rebirths integer, lifetime_words bigint,
      lifetime_letters bigint default 0, wins_per_word numeric default 0, econ smallint default 13, stars integer default 0,
      is_bot boolean default false, lb_hidden boolean not null default false, created_at timestamptz);
    create table public.season1_snapshot (profile_id uuid, rebirths integer, level integer, lifetime_words bigint);
    insert into public.profiles (id, username, level, rebirths, lifetime_words, is_bot, created_at)
      select md5('r' || g)::uuid, 'P' || g, 1 + g * 7 % 140, g * 13 % 8, g * 31 % 900, g <= ${bots}, timestamptz '2026-10-01' + g * interval '1 minute'
        from generate_series(1, ${bots + people}) g;`);
  await db.exec(read('043_drifting_bots.sql'));
  if (hides) {
    await db.exec(HIDE());
    await db.exec(`update public.profiles set lb_hidden = true where username in ('P3', 'P50', 'P${bots + 9}')`);
  }
  // the OLD board, timed, kept for every day asked
  const days = big ? ['2026-12-10 17:00+00'] : ['2026-10-13 12:00+00', '2026-10-14 04:00+00', '2026-10-14 20:00+00', '2026-10-28 03:59:59+00', '2026-11-05 11:11:11+00', '2026-12-10 17:00+00', '2026-12-27 05:00+00', '2027-03-01 00:00+00'];
  const board = async (at) => { await db.exec(`set t.now = '${at}'`); const t = performance.now(); const r = (await db.query('select * from public.leaderboard_s2 order by rank')).rows; return { r, ms: performance.now() - t }; };
  const old = [];
  for (const d of days) old.push(await board(d));
  const sql = read(FILE);
  await db.exec(sql);
  await db.exec(sql); // safe to re-run
  // a bot with no precomputed row still gets its answer
  await db.exec(`delete from private.lb_bot_days where profile_id in (select id from public.profiles where is_bot order by id limit 5)`);
  for (let i = 0; i < days.length; i++) {
    const now = await board(days[i]);
    assert.deepEqual(now.r, old[i].r, `the board on ${days[i]}`);
    if (big) console.log(`board read: ${Math.round(old[i].ms)} ms → ${Math.round(now.ms)} ms`);
  }
  assert.ok(old[5 % old.length].r.some((r) => r.rebirths > 0), 'the bots did drift');
  // what makes it fast: with every bot's sums in place, a read never replays anybody's days
  await db.exec(sql);
  const plan = (await db.query('explain (analyze, costs off, timing off) select * from public.leaderboard_s2 order by rank limit 100')).rows.map((x) => x['QUERY PLAN']);
  const replays = plan.filter((l) => l.includes('lb_bot_drift'));
  assert.ok(replays.length > 0 && replays.every((l) => l.includes('never executed')), replays.join(' | '));
  // the board's readers can call it, and cannot read the table behind it
  await db.exec('set role anon');
  assert.equal((await db.query('select count(*)::int as n from public.leaderboard_s2')).rows[0].n, bots + people - (hides ? 3 : 0));
  await assert.rejects(db.query('select * from private.lb_bot_days'));
  await db.exec('reset role');

  // bots seeded later (096) are worked out as they are inserted; a real player costs nothing
  const add = (k, bot) => db.exec(`insert into public.profiles (id, username, level, rebirths, lifetime_words, is_bot, created_at)
    select md5('${k}' || g)::uuid, '${k}' || g, 20 + g, g % 5, g, ${bot}, public.t_now() from generate_series(1, 20) g`);
  const made = async (k) => (await db.query(`select count(*)::int as n from private.lb_bot_days d join public.profiles p on p.id = d.profile_id where p.username ~ '^${k}[0-9]+$'`)).rows[0].n;
  const right = async (k) => (await db.query(`select count(*)::int as n from public.profiles p cross join lateral public.lb_bot_drift(p.id, p.level, p.rebirths) f
    join public.leaderboard_s2 b on b.id = p.id and b.level = f.level and b.rebirths = f.rebirths where p.username ~ '^${k}[0-9]+$'`)).rows[0].n;
  await add('LATE', true);
  await add('REAL', false);
  assert.equal(await made('LATE'), 20);
  assert.equal(await right('LATE'), 20);
  assert.equal(await made('REAL'), 0);
  // and if working one out ever fails, the bot is still added and the board still has its right number
  await db.exec('alter table private.lb_bot_days add constraint broken check (pace < 0) not valid');
  await add('ODD', true);
  assert.equal(await made('ODD'), 0);
  assert.equal(await right('ODD'), 20);

  // 090 on (its function exists): its board is left alone
  const def = async () => (await db.query(`select pg_get_viewdef('public.leaderboard_s2'::regclass) as d`)).rows[0].d;
  await db.exec(`alter table private.lb_bot_days drop constraint broken;
    drop view public.leaderboard_s2 cascade; create view public.leaderboard_s2 as select id, 1 as living from public.profiles;
    create function public.lb_bot_live(uuid, integer, integer, timestamptz, timestamptz) returns integer language sql as 'select 1'`);
  const living = await def();
  await db.exec(sql);
  assert.equal(await def(), living);
});
