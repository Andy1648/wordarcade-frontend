-- 096_default_hero.sql - THE DEFAULT AVATAR ON THE BOARD (Andy dec10: "we should have a default avatar - like the black
-- standard one. i dont like how everyones got avatars and its unearned"). BOMB is what a new player wears now, so a
-- leaderboard bot that has barely played should wear it too.
--   * a bot seeded at 0 rebirths: BOMB
--   * a bot seeded at 1-2 rebirths: about 70% BOMB, the rest keep their hero (picked by the NAME, with the same sum the
--     game server uses - lobbyBots.js heroFor - so a bot wears the same face on the board and in a room)
--   * a bot at 3+ rebirths, and EVERY REAL PLAYER: untouched
-- Only the hero column of the bots' showcase rows changes: no names, levels, places or gems.
-- HOW: Supabase > SQL editor > New query > paste the WHOLE file > Run. Safe to re-run. Needs 041 and 053.

update public.profile_showcase s
   set hero = 'bomb'
  from public.profiles p
 where p.id = s.profile_id
   and p.is_bot
   and s.hero is distinct from 'bomb'
   and (p.rebirths <= 0
        or (p.rebirths <= 2 and ('x' || substr(md5(lower(p.username)), 1, 8))::bit(32)::bigint % 100 < 70));

-- what the bots wear now
select case when p.rebirths <= 0 then '0 rebirths' when p.rebirths <= 2 then '1-2 rebirths' else '3+ rebirths' end as bots,
       count(*) as total, count(*) filter (where s.hero = 'bomb') as wear_bomb
  from public.profile_showcase s join public.profiles p on p.id = s.profile_id
 where p.is_bot
 group by 1 order by 1;
