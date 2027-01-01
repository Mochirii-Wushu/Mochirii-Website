begin;
select plan(18);

insert into auth.users(id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('7b530000-0000-4000-8000-000000000001','authenticated','authenticated','owner@example.invalid','',now(),now(),now()),
  ('7b530000-0000-4000-8000-000000000002','authenticated','authenticated','viewer@example.invalid','',now(),now(),now());

update public.member_profiles set member_status='active', has_required_discord_roles=true,
  discord_verified_at=now(), profile_public_enabled=true
where id in ('7b530000-0000-4000-8000-000000000001','7b530000-0000-4000-8000-000000000002');

insert into public.member_social_links(user_id,provider,display_label,profile_url,sort_order,is_visible)
values
  ('7b530000-0000-4000-8000-000000000001','twitch','Twitch','https://twitch.tv/synthetic',0,true),
  ('7b530000-0000-4000-8000-000000000001','youtube','YouTube','https://youtube.com/@synthetic',1,false);
insert into public.member_profile_media(user_id,storage_bucket,storage_path,media_kind,mime_type,size_bytes,status)
values ('7b530000-0000-4000-8000-000000000001','member-profile-media',
  '7b530000-0000-4000-8000-000000000001/sample.webp','avatar','image/webp',123,'approved');
insert into storage.objects(bucket_id,name)
values ('member-profile-media','7b530000-0000-4000-8000-000000000001/sample.webp');

select is((select public from storage.buckets where id='member-profile-media'),false,'The legacy bucket is private');
select ok(not has_table_privilege('anon','public.member_profiles','select')
  and not has_table_privilege('anon','public.member_profile_media','select')
  and not has_table_privilege('anon','public.member_social_links','select'),
  'Anonymous callers cannot query legacy member rows, media or links');
select ok(not has_function_privilege('anon','private.member_can_share_account_links(uuid)','execute')
  and not has_function_privilege('authenticated','private.check_account_link_visibility()','execute'),
  'Private checks do not expose an anonymous or trigger execution path');

set local role authenticated;
set local "request.jwt.claim.sub"='7b530000-0000-4000-8000-000000000002';
select is((select count(*) from public.member_profiles),1::bigint,'Only the viewer can read their own profile');
select is((select count(*) from public.member_profile_media),0::bigint,'An approved avatar remains owner-only');
select is((select count(*) from storage.objects where bucket_id='member-profile-media'),0::bigint,'No other-owner object read');
select is((select count(*) from public.member_social_links),1::bigint,'Only explicitly visible account links are shared');

reset role;
update auth.users set banned_until=now()+interval '1 hour' where id='7b530000-0000-4000-8000-000000000002';
set local role authenticated;
select is((select count(*) from public.member_social_links),0::bigint,'A blocked viewer cannot read links');
select throws_ok(
  $$select * from public.create_member_social_link('twitch','Twitch','https://twitch.tv/blocked',true)$$,
  '42501',null,'A blocked user cannot bypass visibility checks through the bounded create RPC');

reset role;
update auth.users set banned_until=null where id='7b530000-0000-4000-8000-000000000002';
update public.member_profiles set discord_verified_at=now()+interval '1 hour' where id='7b530000-0000-4000-8000-000000000002';
set local role authenticated;
select is((select count(*) from public.member_social_links),0::bigint,'Future verification is invalid');

reset role;
update public.member_profiles set discord_verified_at=now() where id='7b530000-0000-4000-8000-000000000002';
insert into public.member_verifications(user_id,gallery_access_status)
values ('7b530000-0000-4000-8000-000000000001','revoked');
set local role authenticated;
select is((select count(*) from public.member_social_links),0::bigint,'Revocation overrides cached Discord verification');
set local "request.jwt.claim.sub"='7b530000-0000-4000-8000-000000000001';
select is((select count(*) from public.member_social_links),2::bigint,'An owner retains private access to manage their links');
select is((select count(*) from public.member_profile_media),1::bigint,'An owner can still inspect their own media');
select is((select count(*) from storage.objects where bucket_id='member-profile-media'),1::bigint,'Owner folder access survives');
select lives_ok($$update public.member_social_links set is_visible=false where is_visible$$,'An owner can withdraw after revocation');
select throws_ok($$update public.member_social_links set is_visible=true where provider='twitch'$$,
  '42501',null,'A revoked owner cannot republish a link');

reset role;
update public.member_verifications set gallery_access_status='approved',gallery_access_verified_at=now()
where user_id='7b530000-0000-4000-8000-000000000001';
set local role authenticated;
set local "request.jwt.claim.sub"='7b530000-0000-4000-8000-000000000002';
select is((select count(*) from public.member_social_links),0::bigint,'Restored eligibility cannot undo withdrawal');
set local "request.jwt.claim.sub"='7b530000-0000-4000-8000-000000000001';
select lives_ok($$update public.member_social_links set is_visible=true where provider='twitch'$$,'A current owner can explicitly opt in again');
reset role;
select * from finish();
rollback;
