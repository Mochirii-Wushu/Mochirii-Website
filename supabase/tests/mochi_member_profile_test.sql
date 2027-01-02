begin;
select plan(82);

-- Synthetic member identities. Existing wallet authority must succeed for
-- both members before the profile reader returns anything.
insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('7a530000-0000-4000-8000-000000000001','authenticated','authenticated','owner@example.invalid','',now(),now(),now()),
  ('7a530000-0000-4000-8000-000000000002','authenticated','authenticated','viewer@example.invalid','',now(),now(),now()),
  ('7a530000-0000-4000-8000-000000000003','authenticated','authenticated','outsider@example.invalid','',now(),now(),now());

update public.member_profiles set member_status = 'active', display_name = 'Private name',
  game_uid = '123456789', discord_handle = 'private_handle', region = 'Private region',
  timezone = 'Asia/Singapore', bio = 'Private source biography'
where id = '7a530000-0000-4000-8000-000000000001';
update public.member_profiles set member_status = 'active' where id = '7a530000-0000-4000-8000-000000000002';
insert into public.member_verifications (user_id, gallery_access_status, gallery_access_verified_at)
values ('7a530000-0000-4000-8000-000000000001','approved', now()),
       ('7a530000-0000-4000-8000-000000000002','approved', now());
insert into public.member_social_links (user_id, provider, display_label, profile_url, is_visible, sort_order)
values ('7a530000-0000-4000-8000-000000000001','twitch','Twitch','https://twitch.tv/riverlantern',true,0),
       ('7a530000-0000-4000-8000-000000000001','youtube','YouTube','https://youtube.com/@private',false,1),
       ('7a530000-0000-4000-8000-000000000002','instagram','Instagram','https://instagram.com/other',true,0);

select ok((select relrowsecurity from pg_class where oid = 'private.mochi_member_profiles'::regclass),
  'Profile drafts have RLS');
select ok(not exists (
  select 1 from unnest(array['anon','authenticated','service_role']) as role_name
  where has_table_privilege(role_name,'private.mochi_member_profiles','select,insert,update,delete')
), 'No direct reader or writer has access to profile drafts');
select ok(
  not has_function_privilege('anon','public.mochi_profile_v1(uuid,text,uuid,text,text,text[],boolean,text)','execute')
  and not has_function_privilege('authenticated','public.mochi_profile_v1(uuid,text,uuid,text,text,text[],boolean,text)','execute')
  and has_function_privilege('service_role','public.mochi_profile_v1(uuid,text,uuid,text,text,text[],boolean,text)','execute'),
  'Only the verified service can run the profile RPC');

set local "request.jwt.claim.role" = 'authenticated';
select throws_ok($$select public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')$$,
  '42501',null,'Direct authenticated calls cannot select a different actor');
set local "request.jwt.claim.role" = 'service_role';

select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read') - 'revision',
  '{"status":"ok","profile":{"verified":true,"alias":"","bio":"","equipped":{},"links":[{"label":"Twitch","url":"https://twitch.tv/riverlantern"}],"achievements":[]},"sharing":false,"fields":[]}'::jsonb,
  'No alias or sharing is inferred from an existing member profile');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000003','read')->>'status',
  'session-required','Pending users cannot read even their own profile');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','save',null,'','',array[]::text[],true)->>'status',
  'invalid','An alias must be chosen explicitly');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','save',null,'River','<script>',array['bio'],true)->>'status',
  'invalid','Markup is rejected');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','save',null,'River','mail@example.invalid',array['bio'],true)->>'status',
  'invalid','Email addresses are rejected');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','save',null,'River','',array['bio','bio'],true)->>'status',
  'invalid','Duplicate field selections are rejected');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','save',null,'River','',array['game_uid'],true)->>'status',
  'invalid','Private account fields cannot be opted in');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','save',null,'River','Guide editor',array['bio'],false,(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')->>'revision'))->>'sharing',
  'false','A saved profile remains private');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')->'fields',
  '[]'::jsonb,'Private drafts do not preselect fields for later disclosure');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','view','7a530000-0000-4000-8000-000000000001')->>'status',
  'unavailable','A user UUID cannot stand in for a sharing link');
select is(public.mochi_cakes_v1('7a530000-0000-4000-8000-000000000001','redeem',gen_random_uuid(),'tea-toast')->>'status',
  'ok','The free reward is redeemed through the existing wallet');
select is(public.mochi_cakes_v1('7a530000-0000-4000-8000-000000000001','equip',gen_random_uuid(),'tea-toast','sticker')->>'status',
  'ok','An owned sticker is equipped');

create temp table profile_links (label text primary key, link uuid not null);
insert into profile_links values ('first', (public.mochi_profile_v1(
  '7a530000-0000-4000-8000-000000000001','save',null,'River','Guide editor',array['bio'],true,(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')->>'revision'))->>'link')::uuid);
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='first')),
  '{"status":"ok","profile":{"alias":"River","bio":"Guide editor","verified":true}}'::jsonb,
  'Shared data contains only the explicitly selected biography and alias');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000003','view',(select link from profile_links where label='first'))->>'status',
  'session-required','Unverified viewers cannot read a valid shared link');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','revoke',(select link from profile_links where label='first'))->>'status',
  'invalid','A viewer cannot revoke another owner through a link');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','revoke')->>'sharing','false',
  'A viewer can withdraw only their own sharing');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='first'))->>'status',
  'ok','Another member cannot change the owner’s draft');

insert into profile_links values ('second',(public.mochi_profile_v1(
  '7a530000-0000-4000-8000-000000000001','save',null,'River','Guide editor',array['equipped','links','achievements'],true,(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')->>'revision'))->>'link')::uuid);
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='first'))->>'status',
  'unavailable','Changing disclosure rotates the link');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='second')),
  '{"status":"ok","profile":{"alias":"River","verified":true,"equipped":{"sticker":"tea-toast"},"links":[{"label":"Twitch","url":"https://twitch.tv/riverlantern"}],"achievements":["First reward redeemed"]}}'::jsonb,
  'The projection excludes bio, private links, wallet, guild identity and owner record fields');
update public.member_social_links set is_visible = false where provider = 'twitch' and user_id = '7a530000-0000-4000-8000-000000000001';
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='second'))->'profile'->'links',
  '[]'::jsonb,'A hidden link is withdrawn on the next read');
select is(public.mochi_cakes_v1('7a530000-0000-4000-8000-000000000001','equip',gen_random_uuid(),null,'sticker')->>'status',
  'ok','The owner can remove equipment');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='second'))->'profile'->'equipped',
  '{}'::jsonb,'Unequipped art disappears from shared profiles');

update public.member_profiles set member_status = 'suspended' where id = '7a530000-0000-4000-8000-000000000002';
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='second'))->>'status',
  'session-required','Suspended viewers cannot see a previously valid link');
update public.member_profiles set member_status = 'active' where id = '7a530000-0000-4000-8000-000000000002';
update public.member_profiles set member_status = 'suspended' where id = '7a530000-0000-4000-8000-000000000001';
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='second'))->>'status',
  'unavailable','Suspension blocks the owner’s shared profile');
update public.member_profiles set member_status = 'active' where id = '7a530000-0000-4000-8000-000000000001';
update public.member_verifications set gallery_access_status = 'revoked' where user_id = '7a530000-0000-4000-8000-000000000001';
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='second'))->>'status',
  'unavailable','Revoked verification blocks the shared profile');
update public.member_verifications set gallery_access_status = 'approved' where user_id = '7a530000-0000-4000-8000-000000000001';
update auth.users set banned_until = now() + interval '1 hour' where id = '7a530000-0000-4000-8000-000000000002';
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='second'))->>'status',
  'unavailable','A blocked account cannot bypass the active-member gate');
update auth.users set banned_until = null where id = '7a530000-0000-4000-8000-000000000002';
create temp table editor_revision as select (public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')->>'revision') as revision;
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','revoke')->>'sharing',
  'false','The owner can withdraw sharing');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')->'fields',
  '[]'::jsonb,'Sharing again after withdrawal requires fresh field choices');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','save',null,'River','Guide editor',array['bio'],true,
  (select revision from editor_revision))->>'status','conflict','A stale editor cannot undo withdrawal');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','save',null,'River','Guide editor',array['bio'],true)->>'status',
  'conflict','A missing revision cannot authorize a save');
update editor_revision set revision = (public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')->>'revision');
update public.member_social_links set is_visible = true where provider = 'twitch' and user_id = '7a530000-0000-4000-8000-000000000001';
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','save',null,'River','Guide editor',array['links'],true,
  (select revision from editor_revision))->>'status','conflict','New links require a fresh preview before sharing');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')->>'sharing','false','Rejected saves leave the profile private');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000002','view',(select link from profile_links where label='second'))->>'status',
  'unavailable','The old link fails immediately after withdrawal');
select is(public.mochi_profile_v1('7a530000-0000-4000-8000-000000000001','read')->'profile'->>'bio',
  'Guide editor','The private draft survives withdrawal');
-- Synthetic authenticated sessions. The Edge actor and session are both mandatory.
insert into auth.sessions(id,user_id,created_at,updated_at)
  select ('7a540000-0000-4000-8000-00000000000'||i)::uuid,
    ('7a530000-0000-4000-8000-00000000000'||i)::uuid, now(), now() from generate_series(1,3) i;
insert into private.mochi_controls(member,role) values
  ('7a530000-0000-4000-8000-000000000001','member'), ('7a530000-0000-4000-8000-000000000002','moderator');
create function pg_temp.address(i int, op text, handle text default null, stamp text default null)
returns jsonb language sql as $$
  select public.mochi_profile_v2(
    ('7a530000-0000-4000-8000-00000000000'||i)::uuid, ('7a540000-0000-4000-8000-00000000000'||i)::uuid, op,
    p_alias => case when op='save' then 'River' end, p_bio => case when op='save' then 'Private draft' end,
    p_fields => case when op='save' then '{}'::text[] end, p_sharing => case when op='save' then true end,
    p_revision => stamp, p_handle => handle);
$$;
select ok((select relrowsecurity from pg_class where oid='private.mochi_handle_reservations'::regclass) and
  not exists(select from unnest(array['anon','authenticated','service_role']) r
    where has_table_privilege(r,'private.mochi_handle_reservations','select,insert,update,delete')
       or has_function_privilege(r,'private.mochi_lookup_link(text)','execute')
       or has_function_privilege(r,'private.mochi_member_v1(uuid,uuid,text,jsonb)','execute')),
  'Handle reservations, resolvers and internal session checks have no direct grants');
select ok(not exists(select from unnest(array['anon','authenticated']) r
  where has_function_privilege(r,'public.mochi_profile_v2(uuid,uuid,text,uuid,text,text,text[],boolean,text,text)','execute')),
  'No anonymous or direct member lookup');
select is(public.mochi_profile_v2('7a530000-0000-4000-8000-000000000001',
  '7a540000-0000-4000-8000-000000000002','read')->>'status','session-required','A different session cannot read a draft');
select ok(not exists(select from unnest(array['a','x--y','Ábc','abc/','a b','a123456','-ab','abc-','aA1',
  'admin','guild-leader','twills','support0','mochirii','a-b-c-d-e-f-g-h-i-j-k-l-m']) h
  where private.mochi_valid_handle(h)), 'Unsafe, reserved, overlong and identity-like handles are rejected');
select is(pg_temp.address(2,'view','river-jade')->>'status','unavailable','No alias lookup without consent');
select is(pg_temp.address(1,'save','admin',pg_temp.address(1,'read')->>'revision')->>'status','invalid',
  'Reserved handles rejected before mutation');
update editor_revision set revision = pg_temp.address(1,'read')->>'revision';
select is(pg_temp.address(1,'save','river-jade',(select revision from editor_revision))->>'handle','river-jade',
  'Verified owner may opt in with an exact handle');
insert into public.discord_resources(kind,label,discord_id,discord_parent_id,metadata)
  values ('role','Young Bamboo','700010000000000002','1078630751077142608',
    '{"managedBy":"reaper-rank-sync","vanityOnly":true,"rankOrder":10}');
insert into public.member_auth_identities(user_id, provider, provider_subject)
  values ('7a530000-0000-4000-8000-000000000001','discord','700010000000000001');
update public.member_profiles set has_required_discord_roles=true, discord_user_id='700010000000000001',
  discord_roles=array['700010000000000002'],discord_verified_at=now()
  where id='7a530000-0000-4000-8000-000000000001';
select is(pg_temp.address(1,'read')->'profile'->>'rank','Young Bamboo','Fresh registered rank appears for its owner');
select is(pg_temp.address(1,'save','changed',(select revision from editor_revision))->>'status','conflict',
  'Concurrent stale save cannot change a handle');
select is(pg_temp.address(2,'view','river-jade'),'{"status":"ok","profile":{"alias":"River","verified":true}}'::jsonb,
  'Moderator sees only selected fields, with no link, UID, draft, receipts, progress or identifier');
update public.member_profiles set discord_verified_at=now()-interval '8 days'
  where id='7a530000-0000-4000-8000-000000000001';
select ok(not (pg_temp.address(1,'read')->'profile' ? 'rank'),'Stale rank cannot survive manual membership verification');
update public.member_profiles set discord_roles='{}', discord_verified_at=now()
  where id='7a530000-0000-4000-8000-000000000001';
select ok(not (pg_temp.address(1,'read')->'profile' ? 'rank'),'Removed rank disappears');
select is(pg_temp.address(3,'view','river-jade')->>'status','session-required','Unverified lookup fails');
select is(pg_temp.address(2,'view','river')->>'status','unavailable','No partial or directory search');
select is(pg_temp.address(2,'save','river-jade',pg_temp.address(2,'read')->>'revision')->>'status','handle-unavailable',
  'Only one account can own a handle');
select is(pg_temp.address(2,'read')->>'sharing','false','A collision rolls back the entire save');
select is(pg_temp.address(1,'save','river-jade',pg_temp.address(1,'read')->>'revision')->>'handle','river-jade',
  'Handle stays stable across explicit consent changes');
select is(pg_temp.address(1,'save','river-lantern',pg_temp.address(1,'read')->>'revision')->>'handle','river-lantern',
  'Owner may rename');
select is(pg_temp.address(2,'view','river-jade')->>'status','unavailable','Retired links never redirect');
select is(pg_temp.address(2,'save','river-jade',pg_temp.address(2,'read')->>'revision')->>'status','handle-unavailable',
  'Retired handles cannot be claimed by another account');
select is(pg_temp.address(1,'revoke')->>'sharing','false','Owner can revoke both lookup and link');
select is(pg_temp.address(2,'view','river-lantern')->>'status','unavailable','Lookup immediately fails after withdrawal');
select ok(not (pg_temp.address(1,'save',null,pg_temp.address(1,'read')->>'revision') ? 'handle'),
  'Later link-only consent does not revive an old handle');
-- Owner-only edits use the active session and cannot alter the shared projection.
select ok(not exists(select from unnest(array['anon','authenticated']) r
  where has_function_privilege(r,'public.mochi_profile_v3(uuid,uuid,text,uuid,text,text,text[],boolean,text,text,jsonb)','execute'))
  and has_function_privilege('service_role','public.mochi_profile_v3(uuid,uuid,text,uuid,text,text,text[],boolean,text,text,jsonb)','execute'),
  'Only the verified service can call the owner editor');
create function pg_temp.edit_profile(i int, op text, patch jsonb default null, stamp text default null)
returns jsonb language sql as $$
  select public.mochi_profile_v3(
    ('7a530000-0000-4000-8000-00000000000'||i)::uuid, ('7a540000-0000-4000-8000-00000000000'||i)::uuid, op,
    p_alias => case when op='save' then 'Lantern' end, p_bio => case when op='save' then 'Guide' end,
    p_fields => case when op='save' then array['bio'] end, p_sharing => case when op='save' then true end,
    p_revision => stamp, p_private => patch);
$$;
create temp table owner_check as select pg_temp.edit_profile(1,'read') as original;
select is((select original#>>'{privateDetails,discordHandle}' from owner_check),'private_handle',
  'Fresh owner handle comes from verification');
select is(pg_temp.edit_profile(1,'view')->>'status','invalid','Owner editor never resolves a viewer');
select is(pg_temp.edit_profile(3,'read')->>'status','session-required','Unverified member has no private editor');
select is(public.mochi_profile_v3('7a530000-0000-4000-8000-000000000001',
  '7a540000-0000-4000-8000-000000000002','read')->>'status','session-required','Other account session rejected');
select is(pg_temp.edit_profile(1,'details',jsonb_build_object('stamp',repeat('1',64),'discordHandle','fake'))->>'status',
  'invalid','Identity is read-only');
select is(pg_temp.edit_profile(1,'details',jsonb_build_object('stamp',repeat('1',64),'gameUid','x'))->>'status',
  'invalid','UID can contain digits only');
select is(pg_temp.edit_profile(1,'save',jsonb_build_object('stamp',repeat('1',64),'region','South'),
  (select original->>'revision' from owner_check))->>'status','conflict','A stale account detail edit fails');
select is(pg_temp.edit_profile(1,'read'),(select original from owner_check),
  'Private conflict rolls back alias, biography, consent and sharing link together');
create temp table owner_saved as select pg_temp.edit_profile(1,'save',
  jsonb_build_object('stamp',original#>>'{privateDetails,stamp}','gameUid','００１２３','region','East'),
  original->>'revision') as item from owner_check;
select is((select item#>>'{privateDetails,gameUid}' from owner_saved),'00123','One save normalizes UID and retains zeroes');
select is((select item#>>'{privateDetails,region}' from owner_saved),'East','Private region saved');
select is((select item#>>'{privateDetails,privateBio}' from owner_saved),'Private source biography',
  'Shared edits do not overwrite historical private fields');
select is(public.mochi_profile_v2('7a530000-0000-4000-8000-000000000002',
  '7a540000-0000-4000-8000-000000000002','view',(select (item->>'link')::uuid from owner_saved)),
  '{"status":"ok","profile":{"alias":"Lantern","verified":true,"bio":"Guide"}}'::jsonb,
  'Shared projection never contains private fields or revision');
select is(pg_temp.edit_profile(1,'details',jsonb_build_object('stamp',
  (select item#>>'{privateDetails,stamp}' from owner_saved),'gameUid',''))->>'link',
  (select item->>'link' from owner_saved),'A details-only edit leaves the sharing link intact');
select is(pg_temp.edit_profile(1,'read')#>>'{privateDetails,gameUid}','','The owner may clear the UID');
select is(pg_temp.edit_profile(1,'revoke')->>'sharing','false','Withdrawal remains independent of the editor');
update auth.sessions set not_after=now()-interval '1 minute' where id='7a540000-0000-4000-8000-000000000002';
select is(pg_temp.address(2,'view','river-lantern')->>'status','session-required','Expired session rejected');
set local "request.jwt.claim.sub" = '7a530000-0000-4000-8000-000000000001';
set local "request.jwt.claim.role" = 'authenticated';
set local role authenticated;
select throws_ok($$update public.member_profiles set game_uid='001' where id=auth.uid()$$,
  '42501',null,'A previous token without a current session cannot edit a private UID');
set local "request.jwt.claims"='{"sub":"7a530000-0000-4000-8000-000000000001","role":"authenticated","session_id":"7a540000-0000-4000-8000-000000000001"}';
update public.member_profiles set game_uid=' ００１２３４５６７８ ' where id=auth.uid();
select is((select game_uid from public.member_profiles where id=auth.uid()),'0012345678','UID normalizes digits and keeps leading zeros');
select throws_ok($$update public.member_profiles set game_uid='uid/123' where id=auth.uid()$$,
  '23514',null,'Invalid UID rejected by database even without client validation');
select is((select count(*) from public.member_profiles where id='7a530000-0000-4000-8000-000000000002'),0::bigint,
  'UID is visible only to its owner under member RLS');
reset role;
select * from finish();
rollback;
