-- 095_ascension.sql - ASCENSION goes live (Andy dec6 "Yes, build it"; design locked nov13 v2).
--
-- WHAT: public.lb_ascend stops refusing ('off', 029). At R >= 10 + 5 x stars on the STORED row a season-2 ascension
-- grants stars + 1, level 1, and rebirths = the HEAD START: 1 per 3 rebirths past the gate, at most 5 (a player already
-- far past R10 when this ships does not lose those rebirths). x2 XP and wins per star is the CLIENT's multiplier.
-- Mirrors src/leaderboard/rebirthRules.js decideAscend (ASCEND_ON, HEAD_START_PER 3, HEAD_START_MAX 5).
-- The anti-cheat guard (091 / 093, folded in with the anti-cheat session dec6):
--   * private.wpw_cap_log10(rebirths, stars) = 8 + 0.85 R + log10(2) x stars - the 1-arg form stays (stars 0) for any
--     caller outside these files; every 091 caller below moves to the 2-arg form. Rows WITH stars are judged now (091
--     skipped them because ascension was off). Honest rows sit 7+ orders under the ceiling at any R and stars.
--   * 4d: in the 7 days after an ascension a board write never RAISES rebirths (a tab opened before it still says R10+)
--     and the wins-per-word check clamps but never auto-hides (that tab's old-climb number). Logged 'rb_stale_ascend'.
--   * gem_budget counts rebirth gems up to the BEST R any climb reached (profiles.best_rebirths, set by lb_ascend) - the
--     client pays rebirth gems on a re-climb only past that best (v3/hooks.js gemsSwap.d), so the budget never drops.
--   * impossible_row is unchanged (current rebirths only; an ascension only lowers it).
-- NOT CHANGED: lb_rebirth (094), the board write (070), leaderboard_s2 (stars already rank first - 043 / 092).
-- ORDER: after 094. RE-RUNNABLE (create or replace / if not exists). ASCII only.
-- WRITE-ONLY: Claude never runs migrations. HOW: Supabase -> SQL editor -> paste the WHOLE file -> Run.

alter table public.profiles add column if not exists best_rebirths integer not null default 0;
alter table public.profiles add column if not exists ascended_at timestamptz;

-- ---- 1. lb_ascend (season 2) -------------------------------------------------------------------------------------------
-- CHECK ORDER: bad id -> profile + row lock -> REPLAY -> RATE -> SEASON (2, econ-13 row) -> GATE -> GRANT.
create or replace function public.lb_ascend(p_secret text, p_request_id uuid, p_season smallint default 0)
returns json language plpgsql security definer set search_path = public, private, pg_temp as $$
declare pid uuid; old public.profiles; prev public.rebirth_requests; res jsonb; recent integer; gate integer; st integer;
        head integer;
        RATE_PER_SEC constant integer := 2;
        LOG_KEEP_DAYS constant integer := 30;
        S2_ECON constant smallint := 13;          -- only a season-2 row can ascend
        ASCEND_AT constant integer := 10;         -- R >= 10 + 5 x stars ...
        ASCEND_STEP constant integer := 5;
        HEAD_START_PER constant integer := 3;     -- ... the new climb starts at 1 R per 3 past the gate ...
        HEAD_START_MAX constant integer := 5;     -- ... at most R5
begin
  if p_request_id is null then return json_build_object('ok', false, 'reason', 'bad_request'); end if;
  pid := private.profile_for_secret(p_secret);
  if pid is null then raise exception 'no_profile'; end if;
  select * into old from public.profiles where id = pid for update;
  select * into prev from public.rebirth_requests where profile_id = pid and request_id = p_request_id;
  if found then
    if prev.action <> 'ascend' then return json_build_object('ok', false, 'reason', 'bad_request'); end if;
    return (prev.result || jsonb_build_object('replay', true))::json;
  end if;
  select count(*) into recent from public.rebirth_requests
   where profile_id = pid and created_at > now() - interval '1 second';
  if recent >= RATE_PER_SEC then return json_build_object('ok', false, 'reason', 'rate'); end if;
  st := greatest(0, coalesce(old.stars, 0));
  gate := ASCEND_AT + ASCEND_STEP * st;
  if p_season is distinct from 2 or old.econ is distinct from S2_ECON then
    res := jsonb_build_object('ok', false, 'reason', 'season');
  elsif coalesce(old.rebirths, 0) < gate then
    res := jsonb_build_object('ok', false, 'reason', 'gate', 'need', gate, 'rebirths', coalesce(old.rebirths, 0));
  else
    head := least(HEAD_START_MAX, greatest(0, (old.rebirths - gate) / HEAD_START_PER));
    update public.profiles
       set stars = st + 1, rebirths = head, level = 1,
           best_rebirths = greatest(coalesce(best_rebirths, 0), old.rebirths),
           wins_per_word = 0,                       -- the next board write sends the new climb's number
           rb_words0 = coalesce(lifetime_words, 0),
           ascended_at = now(), updated_at = now()
     where id = pid;
    res := jsonb_build_object('ok', true, 'stars', st + 1, 'rebirths', head, 'level', 1);
  end if;
  insert into public.rebirth_requests (profile_id, request_id, action, result) values (pid, p_request_id, 'ascend', res);
  delete from public.rebirth_requests where profile_id = pid and created_at < now() - make_interval(days => LOG_KEEP_DAYS);
  return res::json;
end $$;
revoke all on function public.lb_ascend(text, uuid, smallint) from public;
grant execute on function public.lb_ascend(text, uuid, smallint) to anon, authenticated;

-- ---- 2. the ceiling, star-aware ------------------------------------------------------------------------------------------
create or replace function private.wpw_cap_log10(p_rebirths integer, p_stars integer)
returns numeric language sql immutable as $$
  select 8 + 0.85 * greatest(0, coalesce(p_rebirths, 0))::numeric + 0.30103 * greatest(0, coalesce(p_stars, 0))::numeric
$$;
revoke all on function private.wpw_cap_log10(integer, integer) from public;
revoke all on function private.wpw_cap_log10(integer, integer) from anon, authenticated;

-- ---- 3. the profiles guard (091's body: the 2-arg ceiling, stars judged, 4d stale-tab clamp, no hide in the grace week)
create or replace function private.econ_guard_profile()
returns trigger language plpgsql security definer set search_path = public, private, pg_temp as $$
declare caplog numeric; sentlog numeric; secs numeric; allow bigint; excess bigint; since bigint;
        day_rise integer; hour_rise integer; rise integer; lv_cap bigint;
        CATCHUP_PER_DAY constant integer := 20;     -- lb_rebirth's 24 h pace (094, Andy nov26; was 40)
        CATCHUP_PER_HOUR constant integer := 12;    -- lb_rebirth's hour pace (033)
        LEVEL_SECS constant integer := 10;          -- 4c: one level per 10 s since the last write (070 allowed 1 a second)
        LEVEL_BANK_SECS constant integer := 1200;   -- 070's 20-minute bank
        HIDE_ORDERS constant numeric := 4;          -- auto-hide past 10^4 x the ceiling
        WORDS_PER_SEC constant integer := 4;        -- 039's word pace
        WORDS_BANK_SECS constant integer := 7200;   -- the word bank stops at 2 hours
        FIRST_WORDS_MAX constant bigint := 100000;  -- a first season-2 write (the most played honest row has ~13,000)
        FEW_WORDS constant integer := 3;            -- a rebirth with fewer game words than this since the last is logged
        ASCEND_GRACE constant interval := interval '7 days'; -- 095: after an ascension, no catch-up raise and no auto-hide
        fresh_ascend boolean;
begin
  if coalesce(new.is_bot, false) or coalesce(new.is_tester, false) or new.econ is distinct from 13 then
    return new;
  end if;
  -- 095: lb_ascend stamps ascended_at; a board write in the week after it may come from a tab opened before it
  fresh_ascend := tg_op = 'UPDATE' and old.ascended_at is not null and old.ascended_at > now() - ASCEND_GRACE;

  -- 4. WORDS BANK: only on a board write (lb_board_write_s2 moves submitted_at)
  if tg_op = 'UPDATE' and new.submitted_at is distinct from old.submitted_at then
    if old.submitted_at is null or old.econ is distinct from 13 then
      allow := greatest(0, greatest(coalesce(old.lifetime_words, 0), FIRST_WORDS_MAX) - coalesce(old.lifetime_words, 0));
    else
      secs := greatest(1, extract(epoch from (now() - old.submitted_at)));
      allow := floor(WORDS_PER_SEC * least(secs, WORDS_BANK_SECS))::bigint;
    end if;
    excess := coalesce(new.lifetime_words, 0) - coalesce(old.lifetime_words, 0) - allow;
    if excess > 0 then
      perform private.econ_audit_add(new.id, 'words_bank', jsonb_build_object(
        'sent', new.lifetime_words, 'kept', coalesce(old.lifetime_words, 0) + allow, 'was', old.lifetime_words,
        'secs', round(coalesce(secs, 0))), interval '10 minutes');
      new.lifetime_words := coalesce(old.lifetime_words, 0) + allow;
      new.week_words := greatest(0, coalesce(new.week_words, 0) - excess);
    end if;

    -- 4b. REBIRTH CATCH-UP PACE: 070 lets a later write lift rebirths to the save's count (words / 10). That bypassed
    -- lb_rebirth's pace entirely (one write could add hundreds). A catch-up now shares that pace (Andy nov26): 12 an
    -- hour and 20 a rolling 24 h, ONE budget with lb_rebirth's grants, and words / 10 is re-checked on the CLAMPED words.
    -- A row behind its save still converges (daan's R2 -> R26 needed 24) - over a day or two instead of one write.
    -- 4d (095). STALE TAB AFTER AN ASCENSION: lb_ascend set rebirths to the head start; a write from a tab opened before
    -- it still carries the old climb's R (>= 10). Within the grace week a board write never raises rebirths - every
    -- rebirth of the new climb comes through lb_rebirth anyway (server mode). Logged once per 10 minutes.
    if fresh_ascend and old.submitted_at is not null and new.rebirths > old.rebirths then
      perform private.econ_audit_add(new.id, 'rb_stale_ascend', jsonb_build_object(
        'sent', new.rebirths, 'kept', old.rebirths, 'stars', new.stars, 'ascended_at', old.ascended_at), interval '10 minutes');
      new.rebirths := old.rebirths;
    end if;
    if old.submitted_at is not null and old.econ = 13 and new.rebirths > old.rebirths then
      -- one shared budget: earlier catch-ups + lb_rebirth's granted rebirths
      select coalesce(sum((a.detail->>'rise')::integer) filter (where a.created_at > now() - interval '24 hours'), 0),
             coalesce(sum((a.detail->>'rise')::integer) filter (where a.created_at > now() - interval '1 hour'), 0)
        into day_rise, hour_rise from private.econ_audit a
       where a.profile_id = new.id and a.kind = 'rb_catchup' and a.created_at > now() - interval '24 hours';
      select day_rise + count(*), hour_rise + count(*) filter (where r.created_at > now() - interval '1 hour')
        into day_rise, hour_rise from public.rebirth_requests r
       where r.profile_id = new.id and r.action = 'rebirth' and (r.result->>'ok')::boolean
         and r.created_at > now() - interval '24 hours';
      rise := least(new.rebirths - old.rebirths,
                    greatest(0, CATCHUP_PER_DAY - day_rise),
                    greatest(0, CATCHUP_PER_HOUR - hour_rise),
                    greatest(0, floor(coalesce(new.lifetime_words, 0) / 10.0)::integer - old.rebirths));
      if rise < new.rebirths - old.rebirths then
        perform private.econ_audit_add(new.id, 'rb_catchup_cap', jsonb_build_object(
          'sent', new.rebirths, 'kept', old.rebirths + rise, 'was', old.rebirths, 'day_rise', day_rise,
          'hour_rise', hour_rise, 'words', new.lifetime_words), interval '10 minutes');
        new.rebirths := old.rebirths + rise;
      end if;
      if rise > 0 then
        perform private.econ_audit_add(new.id, 'rb_catchup', jsonb_build_object('rise', rise, 'from', old.rebirths));
      end if;
    end if;

    -- 4c. LEVEL RATE: never below the next gate + 100 (070's headroom, on the KEPT rebirths), else 1 level a 10 s
    if old.submitted_at is not null and old.econ = 13 and new.level > old.level then
      lv_cap := greatest(15 + 18 * new.rebirths::bigint + 100,
                         old.level + floor(least(secs, LEVEL_BANK_SECS) / LEVEL_SECS)::bigint);
      if new.level > lv_cap then
        perform private.econ_audit_add(new.id, 'level_rate', jsonb_build_object(
          'sent', new.level, 'kept', lv_cap, 'was', old.level, 'rebirths', new.rebirths,
          'secs', round(secs)), interval '10 minutes');
        new.level := lv_cap::integer;
      end if;
    end if;
  end if;

  -- 2 + 3. WINS PER WORD CEILING + AUTO-HIDE
  -- judged only when the CLAIM changes (a client write). A rebirths change alone (lb_rebirth, a reset, an ascend) never
  -- re-judges a stored number. 095: a row with stars is judged too, on its star-aware ceiling (x2 a star).
  if coalesce(new.wins_per_word, 0) > 0
     and (tg_op = 'INSERT' or new.wins_per_word is distinct from old.wins_per_word) then
    caplog := private.wpw_cap_log10(new.rebirths, coalesce(new.stars, 0));
    sentlog := log(10::numeric, new.wins_per_word::numeric);
    if sentlog > caplog then
      perform private.econ_audit_add(new.id, 'wpw_clamp', jsonb_build_object(
        'sent_log10', round(sentlog, 1), 'cap_log10', round(caplog, 1), 'rebirths', new.rebirths, 'stars', new.stars,
        'level', new.level, 'words', new.lifetime_words), interval '10 minutes');
      -- 095: never auto-hide in the week after an ascension (a stale tab's old-climb number is clamped, not hidden)
      if sentlog > caplog + HIDE_ORDERS and not coalesce(new.lb_hidden, false) and not coalesce(fresh_ascend, false) then
        new.lb_hidden := true;
        new.lb_hidden_at := now();
        new.lb_hidden_why := 'wins_per_word';
        perform private.econ_audit_add(new.id, 'auto_hide', jsonb_build_object(
          'why', 'wins_per_word', 'sent_log10', round(sentlog, 1), 'cap_log10', round(caplog, 1),
          'rebirths', new.rebirths, 'level', new.level, 'words', new.lifetime_words));
        begin
          perform private.cheat_flag(new.id, 'clamped', jsonb_build_object('wpw_log10', round(sentlog, 1),
                                                                          'cap_log10', round(caplog, 1), 'hidden', true));
        exception when others then null; end;
      end if;
      new.wins_per_word := round(power(10::numeric, caplog), 1);
    end if;
  end if;

  -- 2b. an impossible words / letters shape on a board write hides the row (logged once)
  if tg_op = 'UPDATE' and new.submitted_at is distinct from old.submitted_at and not coalesce(new.lb_hidden, false)
     and private.impossible_row(new.lifetime_words, new.lifetime_letters, new.rebirths, new.created_at, false) is not null then
    new.lb_hidden := true;
    new.lb_hidden_at := now();
    new.lb_hidden_why := private.impossible_row(new.lifetime_words, new.lifetime_letters, new.rebirths, new.created_at, false);
    perform private.econ_audit_add(new.id, 'auto_hide', jsonb_build_object(
      'why', new.lb_hidden_why, 'rebirths', new.rebirths, 'level', new.level, 'words', new.lifetime_words,
      'letters', new.lifetime_letters));
  end if;

  -- 5. A REBIRTH WITH ALMOST NO TYPING (lb_rebirth: rebirths + 1, level 1): logged only
  if tg_op = 'UPDATE' and new.rebirths = old.rebirths + 1 and new.level = 1 then
    since := coalesce(new.lifetime_words, 0) - coalesce(old.rb_words0, 0);
    if since < FEW_WORDS then
      perform private.econ_audit_add(new.id, 'rebirth_few_words', jsonb_build_object(
        'rebirths', new.rebirths, 'words_since', since, 'words', new.lifetime_words));
    end if;
  end if;
  return new;
end $$;
revoke all on function private.econ_guard_profile() from public;
revoke all on function private.econ_guard_profile() from anon, authenticated;

drop trigger if exists lb_econ_guard on public.profiles;
create trigger lb_econ_guard before insert or update on public.profiles
  for each row execute function private.econ_guard_profile();

-- ---- 4. the profile card guard, star-aware ------------------------------------------------------------------------------
create or replace function private.econ_guard_showcase()
returns trigger language plpgsql security definer set search_path = public, private, pg_temp as $$
declare p record; caplog numeric; sentlog double precision;
begin
  if coalesce(new.wins_per_word, 0) <= 0 then return new; end if;
  select rebirths, stars, is_bot, is_tester, econ into p from public.profiles where id = new.profile_id;
  if not found or coalesce(p.is_bot, false) or coalesce(p.is_tester, false) or p.econ is distinct from 13 then
    return new;
  end if;
  caplog := private.wpw_cap_log10(p.rebirths, coalesce(p.stars, 0)); -- 095: star-aware, ascended rows judged too
  sentlog := log(new.wins_per_word);
  if sentlog > caplog then
    perform private.econ_audit_add(new.profile_id, 'show_wpw_clamp', jsonb_build_object(
      'sent_log10', round(sentlog::numeric, 1), 'cap_log10', round(caplog, 1), 'rebirths', p.rebirths,
      'power', new.power, 'base_wins', new.base_wins), interval '10 minutes');
    new.wins_per_word := power(10::double precision, least(caplog, 300)::double precision);
  end if;
  return new;
end $$;
revoke all on function private.econ_guard_showcase() from public;
revoke all on function private.econ_guard_showcase() from anon, authenticated;

-- ---- 5. the gem budget: rebirth gems up to the best R any climb reached (093's body, one line) --------------------------
create or replace function private.gem_budget(p_pid uuid)
returns bigint language plpgsql stable security definer set search_path = public, private, pg_temp as $$
declare p public.profiles; r bigint; days numeric; codes bigint := 0; weekly bigint := 0; dupes bigint := 0; paid bigint := 0;
        PER_WORD constant integer := 250;            -- drops + an 8-player winner's pot every ~10 words, x the +800% gem gear - never short for a real player
        DAILY_MAX constant integer := 3150;          -- the best daily drop (150) + WORD RACE speed gems (not in lifetime_words): 75 races x 40 a day
        ACH_TOTAL constant integer := 4130;          -- every v3 achievement tier (achievements.js)
        START_AND_GIFTS constant integer := 2000;    -- the starter grant + patch-note gifts
        SLACK constant numeric := 1.5;
begin
  select * into p from public.profiles where id = p_pid;
  if not found then return 0; end if;
  -- 095: the best R ANY climb reached - an ascension resets rebirths, and a re-climb pays gems only past the best
  r := greatest(0, coalesce(p.rebirths, 0), coalesce(p.best_rebirths, 0));
  days := greatest(1, ceil(extract(epoch from (now() - coalesce(p.created_at, now()))) / 86400.0) + 1);
  begin
    select coalesce(sum(c.gems), 0) into codes from private.redeem_claims rc join public.redeem_codes c on c.code = rc.code
     where rc.player = extensions.digest('taw-rc:p:' || p_pid::text, 'sha256') and c.kind = 'gems';
  exception when others then codes := 0; end;
  begin
    select coalesce(sum(gems), 0) into weekly from private.s2_week_prizes where profile_id = p_pid;
  exception when others then weekly := 0; end;
  select coalesce(sum(case l.tier when 'rare' then 5 when 'epic' then 25 when 'legendary' then 100 when 'mythic' then 500 when 'secret' then 2500 else 0 end), 0)
    into dupes
    from private.roll_log l
   where l.profile_id = p_pid and l.state = 'claimed'
     and exists (select 1 from private.roll_log e where e.profile_id = p_pid and e.mark_id = l.mark_id and e.state = 'claimed' and e.id < l.id);
  -- 082 / 089: the paid gems, net of refunds / disputes, never x SLACK and not floored at 0
  begin
    select coalesce(sum(delta), 0) into paid from private.pay_gem_ledger where profile_id = p_pid;
  exception when others then paid := 0; end;
  return floor(SLACK * (private.rebirth_gems_total(r) + PER_WORD * greatest(0, coalesce(p.lifetime_words, 0))
                        + DAILY_MAX * days + ACH_TOTAL + START_AND_GIFTS + codes + weekly + dupes))::bigint
         + paid;
end $$;
revoke all on function private.gem_budget(uuid) from public;
revoke all on function private.gem_budget(uuid) from anon, authenticated;

-- ---- 6. the review list on the star-aware ceiling -----------------------------------------------------------------------
drop view if exists private.econ_suspects;
create or replace view private.econ_suspects as
select p.username, p.lb_hidden, p.stars, p.rebirths, p.best_rebirths, p.level, p.lifetime_words,
       round(p.lifetime_words::numeric / greatest(1, p.rebirths), 1) as words_per_rb,
       case when p.wins_per_word > 0
            then round(log(10::numeric, p.wins_per_word::numeric) - private.wpw_cap_log10(p.rebirths, coalesce(p.stars, 0)), 1) end as wpw_over_cap,
       p.s2_roll_spent,
       round(p.s2_roll_spent::numeric / greatest(1, private.gem_budget(p.id)), 2) as spent_vs_budget,
       (select count(*) from private.econ_audit a where a.profile_id = p.id) as audit_rows,
       (select max(a.created_at) from private.econ_audit a where a.profile_id = p.id) as last_audit,
       (select count(*) from private.econ_audit a where a.profile_id = p.id and a.kind = 'rebirth_few_words') as few_word_rebirths,
       p.created_at, p.updated_at, p.id
  from public.profiles p
 where not p.is_bot and not coalesce(p.is_tester, false) and p.econ = 13
   and (p.lb_hidden
        or exists (select 1 from private.econ_audit a where a.profile_id = p.id)
        or (p.rebirths >= 5 and p.lifetime_words < 3 * p.rebirths))
 order by p.lb_hidden desc, audit_rows desc, p.rebirths desc;
revoke all on private.econ_suspects from public;
revoke all on private.econ_suspects from anon, authenticated;

notify pgrst, 'reload schema';
