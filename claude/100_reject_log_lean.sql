-- 100_reject_log_lean.sql - the REJECT LOG stops slowing down as it grows. SAME WORDS COUNTED, nothing lost.
--
-- WHY (dec15 query stats: log_rejects mean 92 ms, max 653-742 ms, for a handful of tiny inserts):
--   * every call starts with   select count(*) from reject_log where day = current_date   (087's daily ceiling). The
--     table's only index is its primary key (word, mode, ctx, day) - day is LAST, so this is a SEQ SCAN OF THE WHOLE
--     TABLE, every call.
--   * nothing ever deletes a row: one row per (word, mode, category, day) since nov4, so that scan gets longer every day.
--   * then up to 20 single-row upserts, one statement each.
-- WHAT:
--   1. the daily ceiling reads a ONE-ROW counter (private.reject_log_days) instead of counting the table.
--   2. RETENTION WITHOUT LOSS: rows older than 14 days are ROLLED UP into public.reject_log_total (one row per word, mode,
--      category - the sum Andy reads) and deleted from the daily table. It runs once a day, from the first log_rejects
--      call of the day (no cron needed), and once now for the backlog. The daily table stays at ~14 days.
--   3. one insert statement for the whole batch (unnest), not a loop.
--   4. an index on day (the roll-up's range).
--   Still ANONYMOUS, still RLS on with no policies (the anon key reads nothing); only log_rejects writes.
-- READ IT (dashboard / service role) - every day ever, the same numbers the old query gave:
--   select word, mode, ctx, sum(n) as n from public.reject_log_all group by 1, 2, 3 order by n desc limit 200;
-- ORDER: after 087. RE-RUNNABLE. ASCII only. WRITE-ONLY: Claude never runs migrations.
-- HOW: Supabase -> SQL editor -> paste the WHOLE file -> Run. (The first run rolls up the backlog: a few seconds.)

create index if not exists reject_log_day on public.reject_log (day);

create table if not exists public.reject_log_total (
  word text not null,
  mode text not null,
  ctx  text not null default '',
  n    bigint not null default 0,
  first_day date not null,
  last_day  date not null,
  primary key (word, mode, ctx)
);
alter table public.reject_log_total enable row level security;
revoke all on public.reject_log_total from anon, authenticated;

create table if not exists private.reject_log_days (day date primary key, n integer not null default 0);
revoke all on private.reject_log_days from public, anon, authenticated;

-- every day ever: the rolled-up totals + the recent daily rows (for reading only; the anon key can not see it)
create or replace view public.reject_log_all with (security_invoker = true) as
  select word, mode, ctx, n, last_day as day from public.reject_log_total
  union all
  select word, mode, ctx, n::bigint, day from public.reject_log;
revoke all on public.reject_log_all from anon, authenticated;

-- moves every daily row older than 14 days into the totals, then deletes them (one statement: nothing counted twice)
create or replace function private.reject_log_rollup() returns void
language sql security definer set search_path = '' as $$
  with old as (
    delete from public.reject_log where day < current_date - 14
    returning word, mode, ctx, day, n
  )
  insert into public.reject_log_total as t (word, mode, ctx, n, first_day, last_day)
  select word, mode, ctx, sum(n), min(day), max(day) from old group by word, mode, ctx
  on conflict (word, mode, ctx) do update set
    n = t.n + excluded.n,
    first_day = least(t.first_day, excluded.first_day),
    last_day = greatest(t.last_day, excluded.last_day);
$$;
revoke all on function private.reject_log_rollup() from public, anon, authenticated;

-- the backlog, now; and today's counter from what is already logged today
select private.reject_log_rollup();
insert into private.reject_log_days (day, n)
  select current_date, coalesce(sum(n), 0) from public.reject_log where day = current_date
on conflict (day) do update set n = greatest(private.reject_log_days.n, excluded.n);

-- 087's function, same arguments, same checks, same 20-word / 20,000-a-day caps
create or replace function public.log_rejects(p_mode text, p_words text[], p_ctx text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c text := case when p_mode = 'blitz' then left(coalesce(p_ctx, ''), 80) else '' end;
  k integer;
  first_today boolean;
begin
  if p_mode is null or p_mode not in ('fuse', 'chain', 'word-bomb', 'blitz') or p_words is null then
    return;
  end if;
  if p_mode = 'blitz' and c = '' then
    return;
  end if;
  -- the daily ceiling: one counter row, never a count of the table
  if coalesce((select n from private.reject_log_days where day = current_date), 0) >= 20000 then
    return;
  end if;
  with w as (
    select distinct lower(trim(x)) as word
      from unnest(p_words[1:20]) as x
     where x is not null
  ), ok as (
    select word from w
     where (p_mode = 'blitz' and word ~ '^[a-z]{2,15}( [a-z]{1,15}){0,2}$') or (p_mode <> 'blitz' and word ~ '^[a-z]{2,15}$')
  ), ins as (
    insert into reject_log (word, mode, ctx, day, n)
    select word, p_mode, c, current_date, 1 from ok
    on conflict (word, mode, ctx, day) do update set n = reject_log.n + 1
    returning 1
  )
  select count(*) into k from ins;
  if k = 0 then return; end if;
  insert into private.reject_log_days as d (day, n) values (current_date, k)
  on conflict (day) do update set n = d.n + excluded.n
  returning (xmax = 0) into first_today; -- true = this call made today's row: the day's first call
  if first_today then
    begin
      perform private.reject_log_rollup();
      delete from private.reject_log_days where day < current_date - 14;
    exception when others then
      raise warning 'reject_log rollup skipped (%)', sqlerrm; -- never fails a player's call
    end;
  end if;
end;
$$;
revoke all on function public.log_rejects(text, text[], text) from public;
grant execute on function public.log_rejects(text, text[], text) to anon, authenticated;

-- CHECK:
-- select count(*), min(day) from public.reject_log;                 -- min(day) is within the last 15 days
-- select count(*) from public.reject_log_total;                      -- the backlog, rolled up
-- select n from private.reject_log_days where day = current_date;  -- today's count, read with no scan
