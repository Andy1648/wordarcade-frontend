-- 097_fast_board.sql - the leaderboard answers fast again. SAME NUMBERS, SAME RANKS, nothing moves on the board.
--
-- WHY: public.leaderboard_s2 works out every bot's level from the clock by replaying it day by day since 2026-10-14
-- (043, public.lb_bot_drift). Every read of the board - even for one row - replays all of them, and the replay gets one
-- day longer every day. Measured dec10: about 1 s a read (2 s for the player count), where other tables take 0.06 s.
-- It is also called once for every REAL player and that answer thrown away (Postgres runs the lateral, then filters).
-- WHAT: each bot's day-by-day sums never change once its id is known, so they are worked out ONCE here and kept in
-- private.lb_bot_days; the board view looks its day up with a join and does the same arithmetic 043 does, for bots only.
--   * NOTHING TO REFRESH: the sums come from the bot's id alone, never from its level or the date. A bot seeded later (096,
--     in either order) gets its row from a trigger as it is inserted. If that ever fails the bot is still added, and the
--     view asks 043's function for it: the right number, only slower. The board can not go empty or stale over this.
--   * real players are read live from public.profiles, as before.
--   * works before or after 092 (it fixes whichever view holds the real board, hidden names stay hidden). If 090 (living
--     bots) is on, its board is left exactly as it is: it has no day replay to speed up.
-- HOW: Supabase > SQL editor > New query > paste the WHOLE file > Run. Safe to re-run. ASCII only.
-- UNDO: drop trigger lb_bot_days_new on public.profiles, then re-run 043, then 092.

-- one row a bot: its fixed traits (043's own hashes) and, for each day since 2026-10-14, the play units BEFORE that day
-- (in half days: 043's mood is 0 / 0.5 / 1 / 1.5 of a day, so 0..3 here). sums[1] = 0, sums[k + 1] = units of days 1..k.
create table if not exists private.lb_bot_days (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  pace integer not null, hesitate integer not null, goal_add integer not null, park integer not null,
  active integer not null, sums integer[] not null
);
revoke all on private.lb_bot_days from public;
revoke all on private.lb_bot_days from anon, authenticated;

-- works out the missing rows: one bot's, or (no argument) every bot's
create or replace function private.lb_bot_days_fill(one uuid default null) returns void
language sql security definer set search_path = '' as $$
insert into private.lb_bot_days (profile_id, pace, hesitate, goal_add, park, active, sums)
select t.id, t.pace, t.hesitate, t.goal_add, t.park, t.active,
       array[0] || array(
         select (sum(abs(hashtext(t.id::text || ':' || (date '2026-10-14' + g)::text)) % 4) over (order by g))::integer
           from generate_series(0, t.active - 1) g order by g)
  from (
    select p.id,
           2 + abs(hashtext(p.id::text || ':pace')) % 6 as pace,
           2 + abs(hashtext(p.id::text || ':wait')) % 10 as hesitate,
           1 + abs(hashtext(p.id::text || ':goal')) % 4 as goal_add,
           1 + abs(hashtext(p.id::text || ':park')) % 25 as park,
           14 + abs(hashtext(p.id::text || ':quit')) % 61 as active
      from public.profiles p where p.is_bot and (one is null or p.id = one)
  ) t
on conflict (profile_id) do nothing;
$$;
revoke all on function private.lb_bot_days_fill(uuid) from public;
select private.lb_bot_days_fill();

-- a bot seeded from now on gets its row by itself. A real player's insert never fires this, and a failure here never
-- stops a row from being added.
create or replace function private.lb_bot_days_new() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.lb_bot_days_fill(new.id);
  return null;
exception when others then
  raise warning 'lb_bot_days: % not worked out (%), the board uses lb_bot_drift for it', new.id, sqlerrm;
  return null;
end $$;
revoke all on function private.lb_bot_days_new() from public;
drop trigger if exists lb_bot_days_new on public.profiles;
create trigger lb_bot_days_new after insert or update of is_bot on public.profiles
  for each row when (new.is_bot) execute function private.lb_bot_days_new();
analyze private.lb_bot_days;

-- The board: 043's view, column for column, with the drift worked out in place. The real board is private.leaderboard_s2_all
-- once 092 has run, public.leaderboard_s2 before.
do $$
declare target text := case when to_regclass('private.leaderboard_s2_all') is not null then 'private.leaderboard_s2_all' else 'public.leaderboard_s2' end;
begin
  if to_regprocedure('public.lb_bot_live(uuid,integer,integer,timestamp with time zone,timestamp with time zone)') is not null then
    raise notice '090 (living bots) is on: its board is left as it is';
    return;
  end if;
  if to_regprocedure('public.lb_bot_drift(uuid,integer,integer)') is null then raise exception 'this needs 043 (public.lb_bot_drift)'; end if;
  execute format($view$
create or replace view %s with (security_invoker = false) as
  with s1 as (
    select s.profile_id,
           row_number() over (order by s.rebirths desc, s.level desc, s.lifetime_words desc, p.created_at asc) as s1_rank
      from public.season1_snapshot s
      join public.profiles p on p.id = s.profile_id
  ),
  -- (materialized: each step is worked out once a row; folded together, Postgres repeats the arithmetic a dozen times)
  clock as materialized (
    select (now() at time zone 'America/New_York')::date - date '2026-10-14' as day,
           extract(epoch from ((now() at time zone 'America/New_York') - ((now() at time zone 'America/New_York')::date)::timestamp)) / 86400.0 as hour_frac
  ),
  -- every row once, with its bot's sums beside it (a real player, or a bot this file has not seen, has none): how far the
  -- bot has climbed = the whole days it has played, then today so far
  climb as materialized (
    select p.*, k.profile_id as kid, k.hesitate, k.park, least(7, p.rebirths + k.goal_add) as goal, c.day,
           p.level + k.pace * k.sums[greatest(0, least(c.day, k.active)) + 1] / 2.0
             + case when c.day >= 0 and c.day < k.active
                    then k.pace * (k.sums[c.day + 2] - k.sums[c.day + 1]) / 2.0 * c.hour_frac else 0 end as lv
      from public.profiles p
      left join private.lb_bot_days k on k.profile_id = p.id and p.is_bot
      cross join clock c
     where p.econ = 13
  ),
  -- its rebirths. The level only climbs and a gate (LV 15 + 18 x R + its hesitation) depends only on the rebirth count, so
  -- the gates 043 passed day by day are the gates passed now; the first one is never under its starting level
  reb as materialized (
    select q.*,
           case when q.day < 0 or q.rebirths >= q.goal or q.lv < greatest(15 + 18 * q.rebirths, q.level) + q.hesitate then q.rebirths
                else least(q.goal, greatest(q.rebirths + 1, floor((q.lv - 15 - q.hesitate) / 18.0)::int + 1)) end as rb
      from climb q
  ),
  b as (
    select r.id, r.username, r.lifetime_words, r.lifetime_letters, r.wins_per_word, r.econ, r.stars, r.created_at,
           case when r.kid is not null then greatest(r.level, floor(case when r.rb >= r.goal then least(r.lv, 15 + 18 * r.rb - r.park) else r.lv end)::int)
                -- a bot whose row could not be made: 043's own replay. In a CASE, so it never runs for anybody else
                when r.is_bot then (select f.level from public.lb_bot_drift(r.id, r.level, r.rebirths) f) else r.level end as level,
           case when r.kid is not null then greatest(r.rebirths, r.rb)
                when r.is_bot then (select f.rebirths from public.lb_bot_drift(r.id, r.level, r.rebirths) f) else r.rebirths end as rebirths
      from reb r
  )
  select row_number() over (order by b.stars desc, b.rebirths desc, b.level desc, b.lifetime_words desc,
                                     s1.s1_rank asc nulls last, b.created_at asc) as rank,
         b.id, b.username, b.level, b.rebirths, b.lifetime_words, b.lifetime_letters, b.wins_per_word, b.econ, b.stars,
         (b.rebirths > 0 or b.level > 1 or b.lifetime_words > 0 or b.stars > 0) as earned,
         s1.s1_rank
    from b
    left join s1 on s1.profile_id = b.id
  $view$, target);
end $$;

-- CHECK (the Execution Time was about 1,000 ms):
-- explain analyze select * from public.leaderboard_s2 order by rank limit 100;
