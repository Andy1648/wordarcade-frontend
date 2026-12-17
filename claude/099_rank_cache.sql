-- 099_rank_cache.sql - the board is READ FROM A CACHE. SAME COLUMNS, SAME ORDER, SAME RANKS (at most a minute behind).
-- BUILT ON 097_fast_board.sql (the last change to the board read path): 097 rewrote private.leaderboard_s2_all (092's
-- real board); this file caches whatever that view says, so it is right whichever board 097 / 090 left.
--
-- WHY (dec15 outage: free NANO swapped ~800 MB, ~95% IOwait, Disk IO budget gone): the top query by time is
--   GET leaderboard_s2?select=rank&id=eq.X   - 144 calls in 45 min of NIGHT traffic, mean 97 ms, MIN 85 ms.
-- A one-row lookup cannot cost 85 ms unless it computes the whole board, and it does. Reading the view bottom-up
-- (097 + 092 as they stand in supabase/migrations):
--   public.leaderboard_s2 (092)        row_number() OVER (ORDER BY a.rank)            <- window #2, no PARTITION BY
--     join public.profiles (lb_hidden)
--     private.leaderboard_s2_all (097) row_number() OVER (ORDER BY stars, rebirths, level, words, s1_rank, created_at)
--       s1  = row_number() OVER (...) over ALL of public.season1_snapshot               <- window #0, a sort of season 1
--       climb/reb (MATERIALIZED) = every econ-13 profile (~2.3k: 250 seeded + 2000 (096) bots + real players)
--                                  left join private.lb_bot_days, bot arithmetic per row
-- Postgres can push a WHERE through a window function only when it filters on the window's PARTITION BY columns. These
-- windows have no PARTITION BY, so `id = X` (and `rank > X`, `rank between`) is applied ABOVE both WindowAggs:
--   EXPLAIN shape today:  Subquery Scan (Filter: id = X) -> WindowAgg -> Sort -> Hash Join(profiles) -> Subquery Scan ->
--                         WindowAgg -> Sort -> Hash Left Join(s1: WindowAgg -> Sort -> Seq Scan season1_snapshot) ->
--                         CTE climb/reb (Seq Scan profiles, Hash Join lb_bot_days)
--   = 3 sorts + 2 seq scans of profiles + 1 of season1_snapshot + ~2.3k rows of arithmetic, for ONE row. Every caller
--   (my rank, the board guard's `select=id,level,...&id=eq`, the climb's `rank=gt.X limit 2`) pays the full board.
-- WHAT: the board is computed AT MOST ONCE A MINUTE into an UNLOGGED table (no WAL = no disk IO for a cache; after a
-- crash it comes back empty and the view answers from the live board until the next refresh), indexed on id and rank.
--   EXPLAIN shape after:  Index Scan using lb_board_cache_id on lb_board_cache (id = X)          (~0.05 ms)
--                         Index Scan using lb_board_cache_rank (rank > X) Limit 2                (~0.05 ms)
--   * WHEN: a STATEMENT trigger on public.profiles (every submit / rebirth / claim / delete is an update of profiles)
--     refreshes the cache when it is older than 60 s, under a try-lock so two players never refresh at once. A failed
--     refresh is a WARNING: it can never fail the player's submit. pg_cron (if this project has it) also refreshes it
--     every minute, so bots keep drifting on a quiet board.
--   * ONLY CHANGED ROWS ARE WRITTEN (IS DISTINCT FROM), gone rows deleted: a quiet minute writes almost nothing.
--   * public.lb_my_rank(p_id): MY rank NOW - my live profile counted against the cached board (one pass over ~2.3k cached
--     rows in memory, no window, no bot arithmetic) - so the end screen's climb sees the push it just made. The client
--     (perf/lb-read-budget) uses it when it exists and falls back to the view when it does not.
-- NUMBERS: identical to the live view at refresh time (it IS the live view's output); between refreshes a rank can be up
-- to a minute behind. The ranks stay gapless (one refresh writes them all).
-- ORDER: after 092 + 097. IF 092 IS EVER RE-RUN, RUN THIS FILE AGAIN AFTER IT (092 puts its own wrapper back - slow but
-- correct, never wrong). RE-RUNNABLE. ASCII only. WRITE-ONLY: Claude never runs migrations.
-- HOW: Supabase -> SQL editor -> paste the WHOLE file -> Run.
-- UNDO (back to 092's live view): re-run 092_board_hide.sql.

do $$
begin
  if to_regclass('private.leaderboard_s2_all') is null then raise exception '099 needs 092 (private.leaderboard_s2_all)'; end if;
end $$;

-- 1. THE LIVE BOARD, kept under a private name: exactly 092's public view (hidden rows out, ranked again with no gap).
--    The name keeps "leaderboard_s2_all" in it so a re-run of 092 recognises the board as already wrapped.
create or replace view private.leaderboard_s2_all_visible with (security_invoker = false) as
  select row_number() over (order by a.rank) as rank,
         a.id, a.username, a.level, a.rebirths, a.lifetime_words, a.lifetime_letters, a.wins_per_word, a.econ, a.stars,
         a.earned, a.s1_rank
    from private.leaderboard_s2_all a
    join public.profiles p on p.id = a.id
   where not p.lb_hidden;
revoke all on private.leaderboard_s2_all_visible from public, anon, authenticated;

-- 2. THE CACHE: the live board's columns + created_at (lb_my_rank's last tie-break). Unlogged: a cache needs no WAL.
do $$
begin
  if to_regclass('private.lb_board_cache') is null then
    create unlogged table private.lb_board_cache as
      select v.*, p.created_at from private.leaderboard_s2_all_visible v join public.profiles p on p.id = v.id with no data;
    alter table private.lb_board_cache add primary key (id);
  end if;
end $$;
create index if not exists lb_board_cache_rank on private.lb_board_cache (rank);
create table if not exists private.lb_board_cache_meta (one boolean primary key default true check (one), at timestamptz not null);
revoke all on private.lb_board_cache, private.lb_board_cache_meta from public, anon, authenticated;

-- 3. THE REFRESH: one computation of the live board, only the rows that changed are written.
create or replace function private.lb_board_refresh() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not pg_try_advisory_xact_lock(hashtext('lb_board_refresh')) then return; end if; -- someone is refreshing it now
  with l as materialized (
    select v.rank, v.id, v.username, v.level, v.rebirths, v.lifetime_words, v.lifetime_letters, v.wins_per_word, v.econ,
           v.stars, v.earned, v.s1_rank, p.created_at
      from private.leaderboard_s2_all_visible v join public.profiles p on p.id = v.id
  ),
  gone as (
    delete from private.lb_board_cache c where not exists (select 1 from l where l.id = c.id)
  )
  insert into private.lb_board_cache as c
    select * from l
  on conflict (id) do update set
    rank = excluded.rank, username = excluded.username, level = excluded.level, rebirths = excluded.rebirths,
    lifetime_words = excluded.lifetime_words, lifetime_letters = excluded.lifetime_letters,
    wins_per_word = excluded.wins_per_word, econ = excluded.econ, stars = excluded.stars, earned = excluded.earned,
    s1_rank = excluded.s1_rank, created_at = excluded.created_at
  where (c.rank, c.username, c.level, c.rebirths, c.lifetime_words, c.lifetime_letters, c.wins_per_word, c.econ, c.stars,
         c.earned, c.s1_rank) is distinct from
        (excluded.rank, excluded.username, excluded.level, excluded.rebirths, excluded.lifetime_words,
         excluded.lifetime_letters, excluded.wins_per_word, excluded.econ, excluded.stars, excluded.earned,
         excluded.s1_rank);
  insert into private.lb_board_cache_meta (one, at) values (true, now())
  on conflict (one) do update set at = excluded.at;
end $$;
revoke all on function private.lb_board_refresh() from public, anon, authenticated;

-- refresh when older than a minute; NEVER raises (a player's submit must not fail over the board cache)
create or replace function private.lb_board_refresh_stale() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.lb_board_cache_meta where at > now() - interval '60 seconds') then return; end if;
  perform private.lb_board_refresh();
exception when others then
  raise warning 'lb_board_cache: refresh skipped (%)', sqlerrm;
end $$;
revoke all on function private.lb_board_refresh_stale() from public, anon, authenticated;

create or replace function private.lb_board_cache_tick() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.lb_board_refresh_stale();
  return null;
end $$;
revoke all on function private.lb_board_cache_tick() from public, anon, authenticated;
drop trigger if exists lb_board_cache_tick on public.profiles;
create trigger lb_board_cache_tick after insert or update or delete on public.profiles
  for each statement execute function private.lb_board_cache_tick();

-- a quiet board still drifts (bots): pg_cron, when this project has it, refreshes every minute too. Without it the
-- trigger above is enough (the cache refreshes on the next write after a quiet spell).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule('lb-board-cache') where exists (select 1 from cron.job where jobname = 'lb-board-cache');
    perform cron.schedule('lb-board-cache', '* * * * *', 'select private.lb_board_refresh_stale()');
  else
    raise notice 'no pg_cron here: the board cache refreshes on writes only';
  end if;
exception when others then
  raise notice 'pg_cron not scheduled (%): the board cache refreshes on writes only', sqlerrm;
end $$;

select private.lb_board_refresh(); -- fill it now

-- 4. THE PUBLIC BOARD: the cache; the live board only while the cache is empty (after a crash, before its first refresh).
--    Same columns, names, types and order as 092's view, so `create or replace` keeps every grant and the client.
create or replace view public.leaderboard_s2 with (security_invoker = false) as
  select c.rank, c.id, c.username, c.level, c.rebirths, c.lifetime_words, c.lifetime_letters, c.wins_per_word, c.econ,
         c.stars, c.earned, c.s1_rank
    from private.lb_board_cache c
  union all
  select v.rank, v.id, v.username, v.level, v.rebirths, v.lifetime_words, v.lifetime_letters, v.wins_per_word, v.econ,
         v.stars, v.earned, v.s1_rank
    from private.leaderboard_s2_all_visible v
   where not exists (select 1 from private.lb_board_cache);
grant select on public.leaderboard_s2 to anon, authenticated;

-- 5. MY RANK, NOW: my live row counted against the cached board, in the board's own order (stars, rebirths, level,
--    words, then season-1 rank, then the older row). null for a hidden / not-season-2 row. A bot (or a row the cache does
--    not hold yet) gets the board's answer.
create or replace function public.lb_my_rank(p_id uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  with me as (
    select p.id, p.stars, p.rebirths, p.level, p.lifetime_words, p.created_at, p.lb_hidden, p.econ, p.is_bot,
           (select c.s1_rank from private.lb_board_cache c where c.id = p.id) as s1_rank
      from public.profiles p where p.id = p_id
  )
  select case
    when m.id is null or m.lb_hidden or m.econ <> 13 then null
    when m.is_bot then (select b.rank from public.leaderboard_s2 b where b.id = m.id)
    else 1 + (select count(*) from private.lb_board_cache c
               where c.id <> m.id
                 and ((c.stars, c.rebirths, c.level, c.lifetime_words) > (m.stars, m.rebirths, m.level, m.lifetime_words)
                      or ((c.stars, c.rebirths, c.level, c.lifetime_words) = (m.stars, m.rebirths, m.level, m.lifetime_words)
                          and (coalesce(c.s1_rank, 9223372036854775807), c.created_at)
                            < (coalesce(m.s1_rank, 9223372036854775807), m.created_at))))
  end
  from me m;
$$;
revoke all on function public.lb_my_rank(uuid) from public;
grant execute on function public.lb_my_rank(uuid) to anon, authenticated;

-- CHECK (each should say well under 5 ms; the old view said ~85-100):
-- explain analyze select rank from public.leaderboard_s2 where id = (select id from public.profiles where not is_bot limit 1);
-- explain analyze select public.lb_my_rank((select id from public.profiles where not is_bot limit 1));
-- select at from private.lb_board_cache_meta;   -- moves at most once a minute while anyone plays
-- (the two must agree right after a refresh:)
-- select c.id, c.rank, public.lb_my_rank(c.id) from private.lb_board_cache c join public.profiles p on p.id = c.id
--  where not p.is_bot and c.rank <> public.lb_my_rank(c.id) limit 5;   -- 0 rows
