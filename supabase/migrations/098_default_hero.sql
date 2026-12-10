-- 098_default_hero.sql - THE DEFAULT AVATAR ON THE BOARD (Andy dec10: "we should have a default avatar - like the black
-- standard one. i dont like how everyones got avatars and its unearned"). BOMB is what a new player wears now, so a
-- leaderboard bot that has barely played should wear it too.
--   * a bot seeded at 0 rebirths: BOMB
--   * a bot seeded at 1-2 rebirths: about 70% BOMB, the rest keep their hero (picked by the NAME, with the same sum the
--     game server uses - lobbyBots.js heroFor - so a bot wears the same face on the board and in a room)
--   * a bot at 3+ rebirths, and EVERY REAL PLAYER: untouched
--   * 096's new bots (2,000 more seeds) come with their own heroes, most of them BOMB already: those stay as planned. The
--     177 of them this rule would have changed are skipped by id below, so running 098 before or after 096 ends the same.
-- Only the hero column of is_bot showcase rows changes: no names, levels, places or gems.
-- HOW: Supabase > SQL editor > New query > paste the WHOLE file > Run. Safe to re-run (the second time changes 0 rows).
-- ORDER: after 041 and 053 (both live). Before or after 096, 090, 095 and 097: no difference.

update public.profile_showcase s
   set hero = 'bomb'
  from public.profiles p
 where p.id = s.profile_id
   and p.is_bot
   and s.hero <> 'bomb'  -- no hero at all already shows BOMB in the game
   and s.profile_id not in (  -- 096 rows whose hero was picked on purpose
    '00743f81-dd0b-4b4a-b679-7cbb8f404e03', '55139997-3bdc-4cb7-81d1-842b6dc1fae6', 'ddd195c4-9501-41a0-9598-a8046f723b67',
    '956e608b-c44a-4b0d-8344-4be96244d1ef', '6fb8d103-02a0-4374-bc16-803d907adf45', '189c9e7e-51d5-42bf-ad10-e23ac1bc3bcd',
    '4aa63364-21f6-4eb1-bc0b-bb46ee26e4ce', '45b378e7-64a2-431c-afb5-eb7b3092905e', 'c25aa10c-7ac7-4f7f-a34e-654ecc1d3185',
    '1536fffa-0b20-464e-96bc-d302606a4ba6', 'da437192-c8a1-4cbf-b028-59c4e4e77bb1', '4e61739b-86f1-4c40-ba05-756af27f3a2a',
    '96a3ce12-c805-4905-9fa8-e173b13a13b8', '8ac6fd71-5d26-4064-a188-a93d41755f5d', '27a06e93-a1f2-4770-9d2a-3272d6142e41',
    'd9069173-baaa-4e85-8ffc-e19d60a59116', '2b235727-b694-4bf1-8e5c-e01f7c683d79', 'c0c26d33-c3b7-4409-8465-0d64edc3c97c',
    '4cf3f2a6-c180-414a-b92d-ee33402c7f82', '84ab07c1-cb70-43a2-a0a1-1a2af62551e8', '252f28fb-f794-452f-9c86-c05eaa92da0c',
    '026223c5-23b5-41e4-9155-50887751f212', 'b6d9708b-dba9-4776-adc0-4943fce83243', '22d13699-11a2-418c-b14d-8cbc2f2dd26d',
    'e0c8ee70-0ecc-4c4f-b262-cbdc6218b22f', '8d4f399c-281e-4ea9-a108-7075f2619c37', 'ab4d31c8-3c07-4621-9781-09d88bc52d99',
    '119030ab-aad5-412f-ad7c-10e1c17f6cfb', '58434827-f951-4366-876a-27a49c2c397b', 'e64d1584-a42e-4fab-b6c5-b0a062472144',
    '0ba56c78-cf74-4151-a49c-923ea2ed1c08', '7edc4fe0-f1ed-47c2-971c-0e1a9f7b4dc4', '77d8afe3-07ee-43e6-aee2-ab0d4b5af6f9',
    '3adde3c6-d78e-4864-9ef9-8e9cdb90aa55', '92992eaf-82d5-4d48-9c32-ec9e9c997a88', 'c6ee610f-fc0b-4c7f-9a0a-7005c1f80c89',
    'a9271558-478b-4b2c-b4c4-6e30b3f63b21', '0af733b9-03f6-481e-b45e-7a5f2987539f', 'cd924ed5-59e2-4c00-abd0-b35857385381',
    '6aae6715-376d-427d-93ea-a10247933449', '3ea3c5de-289d-4c68-b4cd-d4886c0d9ab9', 'adc079f0-4170-451d-99cc-b77dbe558be4',
    '594bf87b-41a5-435a-9c73-e1bf2ad017b9', '20208416-a625-40f3-ab46-4ef64527d1f2', 'b6736dd9-1d95-484f-8b6d-b7eac3568eb0',
    '265db082-136d-4dcd-a3db-c7a0a8137fb0', 'd8f64d31-4c7e-41e3-8863-cd9ee120160a', '3fa401bd-42bc-4ef3-867d-102e99fb4a52',
    '0fca7152-9023-437c-856d-fe3abfa69a96', 'c39123ae-3a73-4ae7-947e-0abfcb3d0730', '7c3c4ebc-a7d9-4743-a9e2-033ccabcfc57',
    'c00b5ead-a253-401e-84ba-ac0d1463bb12', '207c7f71-90f7-4e9f-8304-c9d51182bef5', '839fb33d-0a60-4e30-bb2b-19d9295b7fb4',
    '8d229f77-a93a-4415-b22d-3658411073bf', '8ee1b77a-bf19-4bde-8dda-fc6bb31c7a1b', '9bb79e83-403c-43ec-98a6-f51303935378',
    '1dd6fde0-9d8c-45c6-9c48-26e6872bc000', 'a30fe3ea-407a-4fa6-9c97-6d0048f9c5f5', 'a86d50c1-f5d6-412b-8055-5bb0578820ca',
    'f3a6638f-41da-427d-9989-d0f2c6d8eef6', 'b0216c56-db56-46e9-9be1-9c0a5b796985', '04b09bc2-d000-4f08-81d1-11ec4f2511c9',
    'b264cefd-2d51-42fb-afb0-6c58ce138a48', '5e6b1329-1515-458e-94b7-cbedd1595fd0', 'eecc863c-43f3-42a1-835a-f6701149045b',
    '7517a409-8a0a-40ef-8c25-d857148cea57', 'ba849883-befa-4190-9bfe-21b2ca82c497', 'd2294887-414b-423c-b736-ef0ddc2ade17',
    '0007db7f-c978-4efd-93f7-814cb1f66249', '20d95e44-0fa5-401f-a223-a8dd66c14e99', 'fd76f186-a7a8-4b51-9f22-21e3abce4488',
    '1f6a24e0-c9cd-4877-b3c0-aeaf16c9f3c2', 'fb243f7f-22ea-4d42-b609-d8ba85fe14d0', '1a2d8472-a691-42f9-96ad-4193e26bc376',
    '50af569a-bdd4-437f-9423-5923a6115119', 'c7bd7959-f3fd-4486-b95e-894b71727d7f', '41acdda9-12aa-4fb2-97ba-62840dd19e12',
    '6d72b87a-7253-4e98-926b-0e1875b90cc0', 'c42cf4fd-daba-44a4-9416-43981096ec69', 'e9a3a926-38f6-415e-8ef0-14d27c827448',
    'fdd55952-c850-4810-8005-961b602f6617', '8f42a2cd-52c5-40ab-88d2-30ce6303a173', 'ace98a71-0144-47bb-9d8d-d10a6c7d3e55',
    'e747f1c4-c07c-40f6-b9e4-dfc3c9b1be96', '4c918e1b-c177-4275-9c23-85455f478a5d', '608e8ce0-1f2a-4893-9dad-3c4a5e79b205',
    'a8bc448f-9efe-49b3-a434-34931bbc643d', '427201f1-0ff0-44a6-8512-71000a040595', 'ddb248c4-832d-44c8-859e-b03c57c2e81b',
    '352e40a8-faa1-4651-9f61-e3f96f36a7eb', '1c1b7a18-59a5-48ac-b8fd-6c5be379ecfb', 'c5ee7f3c-5e7b-4e94-9f4a-ec5567dbbeef',
    '64c4da41-7488-4828-8c2e-f68edf94bc65', '609c0166-0e9c-4a8c-9136-cae3d02d8552', '76ebcb76-0dac-47b2-9dd6-4682c74bbd7e',
    'be658d6b-634d-47b6-ae2d-691c48515aa4', '19b12741-dd06-4827-9255-895da6697a1e', 'cfd2ac41-d0d5-4387-8c55-14cd1925e001',
    '90a6371b-cc51-4098-ab99-b13b9a7728fa', '297ff2ca-3e1f-470a-b755-a675ec930a40', 'b5c03202-0458-4c53-ae32-83bdd31e3860',
    'cdcd91e9-4953-4d3a-81df-ccc2f8af3631', '9850c019-b1be-46b3-811f-dc85962b1c4e', 'a33a3b25-3197-426b-a684-fee34eb6c206',
    'c42c12bf-94fd-4c92-b00c-84251cebc343', 'a1edae77-075f-442c-b1e1-13d466b41ec4', 'cd55900e-002d-411c-a69a-8c2fbb74b2fa',
    '52dd8159-be41-4101-b94c-47fb4ed6de15', '01ca8fff-a486-4cfa-979f-1b92cd7494ef', 'b2b60270-7c88-4248-b0b4-08b1da9d8900',
    '0db346df-2101-47a9-bb9e-ff0e93ffc4cf', 'b112b85e-ef51-4b82-8af2-c45647d29c1a', '70c54eb6-7020-48f4-95d9-aaba0e4612a8',
    '43fb6983-4826-4e07-802c-3939aa305e5c', 'ef727ec2-ac17-4ef4-82ce-4415d0e34b8f', '43b90db2-dae7-49ea-a1ba-b987a688a86a',
    '72155755-9c23-4663-bbf9-719a59cdca78', '149561f2-6848-4314-ae04-8c2e10ad3081', '807403fc-11c3-4e04-a2a5-5ddbaef0bb1c',
    '9687f405-11cc-474e-af62-d3ade065cc42', '76e2a1e2-19c3-4938-beed-61d6ca193285', '27fea5b5-aadf-4184-adab-b80e0c0d07b5',
    'bf20e1ac-8026-4d99-83de-1ddb01799c31', 'e5114fc8-421b-4d57-abc6-f83475600dda', '2f24e907-aebb-45d5-9dc6-594faee1947b',
    'a0126d5a-184d-4549-a197-c606aa026180', '26730918-cd00-4ee1-99e8-3f0652658b2f', '788857bd-0dee-4670-b7cf-154f0f302fc1',
    '0131b06c-11f3-4b75-bf39-2d922f614eda', '1e0e8f87-34a2-4057-89e8-711138c261e9', 'e254fc04-9b56-4173-be2c-efeef8ea123a',
    '7ebb129c-2f49-4976-a045-50bf0d2eef45', '43a9b432-c593-4863-babc-dccfe56546dc', 'f59edc3f-f6e9-4b13-bcce-ed1a1e0b993f',
    'afdc9f14-e30f-44c8-aae2-0c4ce3fa78b3', 'ca2d71e7-e535-4a1e-8f7c-ff4302f29d6f', '2e6a1510-2d56-4e34-b657-7fdefa247c3a',
    '2f854f6b-2538-495c-bd69-a649e76d8c9f', 'e6409565-7965-481e-8d01-a8e0f602acd7', 'e7056a64-f7c3-400a-a7e8-ad0490eeb900',
    'f6ab2302-57d3-46ea-a85e-82258b33e5fb', '4f36b232-1497-465e-b570-5f4e056dacb3', '801f5ffc-b372-4828-af29-b19d4d234f1e',
    '09c182d8-c966-4f87-9957-dcea0edc324c', '02535dff-5865-40c8-902a-4c7903bed22f', 'eddbb88b-9bae-465b-817b-74ebf0c00df7',
    'cfef3059-410c-46d7-9f49-ec4e8b3b07ba', '34986eb5-bd04-4ab1-a8e6-01ae91408a06', '61fda83c-0165-4182-991d-a327e3569644',
    'f3ac9c02-49f1-4c72-9e90-93e415d2caeb', '55f08d9e-ca1f-47a4-a516-fd0e113ab48c', '8ec23cb1-5169-4eb4-9b20-ea1255021520',
    '4748f3a7-007d-4e97-81d0-619fda8c2cce', '7a40ed38-5809-4040-848a-e659720c200a', '42df1fc2-dfee-46fa-8209-49c59fd95b58',
    '7853da9a-60f6-40bc-afd7-6bc08f7681a2', 'db39368c-8103-4b7b-80f9-d1c4851e7dec', 'c64deb10-3261-4c15-a2f6-ec77573bc365',
    '1900e423-2d34-4905-b506-1541686ca381', '43ca0863-2991-46d2-809f-c2dd51167e51', 'e709e589-4178-444f-a859-f31824a0ce6f',
    '8d99100c-6692-46b8-8053-7efc8082301a', '0b699681-d4ce-4575-9027-0d215f382a49', '851ddc6f-f789-4d90-b203-0d9907125432',
    'cb949b0a-9d49-4beb-89f1-014891a03823', '61897560-ca37-47d1-b2d0-fa290447e538', '1654af23-7d72-407c-ac15-f718e6872c26',
    'd52539d6-5b4e-49d4-8617-ea1405d8864b', '01c730e3-5f51-491c-ac0b-bb1a55b0bcc1', 'f2010682-835a-4bf5-8ab2-5c7a0aabd56d',
    '94b72869-ef68-4821-9761-87b01cc20705', '42b2b7c4-fdb2-4d10-b86b-e904c4068c9c', 'c3e230da-865f-4139-83a1-37b6c38d5b2b',
    'd9a131d8-a03a-4b03-be53-5374bf4dbdef', 'fdd72966-8248-4339-9de3-c56b313cc79b', '26e9705f-f088-40a3-9b5f-05d497dd2e9b'
   )
   and (p.rebirths <= 0
        or (p.rebirths <= 2 and ('x' || substr(md5(lower(p.username)), 1, 8))::bit(32)::bigint % 100 < 70));

-- what the bots wear now
select case when p.rebirths <= 0 then '0 rebirths' when p.rebirths <= 2 then '1-2 rebirths' else '3+ rebirths' end as bots,
       count(*) as total, count(*) filter (where coalesce(s.hero, 'bomb') = 'bomb') as show_bomb
  from public.profile_showcase s join public.profiles p on p.id = s.profile_id
 where p.is_bot
 group by 1 order by 1;
