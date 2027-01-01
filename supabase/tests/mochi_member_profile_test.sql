begin;
select plan(38);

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
select * from finish();
rollback;
