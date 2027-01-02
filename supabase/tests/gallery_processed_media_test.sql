begin;
select plan(24);
select ok(not has_table_privilege('authenticated','private.gallery_processing_policy','insert')
  and not has_table_privilege('service_role','private.gallery_processing_policy','insert')
  and not has_table_privilege('authenticated','private.gallery_upload_reservations','select')
  and not has_table_privilege('anon','private.gallery_prepared_media','select'),'no policy or receipt access');
select ok(not has_function_privilege('anon','public.gallery_reserve_upload(uuid,uuid,bigint,text,text)','execute')
  and not has_function_privilege('service_role','public.gallery_complete_upload(uuid,uuid,jsonb)','execute')
  and not has_function_privilege('authenticated','public.gallery_processor_lease(uuid,uuid,boolean)','execute')
  and not has_function_privilege('authenticated','public.gallery_seal_media(uuid,uuid,text,text,text,bigint,uuid,bigint)','execute')
  and not has_function_privilege('authenticated','public.gallery_review_thumbnail(uuid)','execute'),'member and processor roles are distinct');

-- The release schema is inert until an owner enables a rollout independently.
select ok(not private.gallery_processing_enabled(),'no activation in migration');
insert into private.gallery_processing_policy(enabled) values(true);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
values ('bb000001-0000-4000-8000-000000000001','authenticated','authenticated','gallery-stage@example.invalid','',now(),now(),now()),
       ('bb000001-0000-4000-8000-000000000002','authenticated','authenticated','gallery-check@example.invalid','',now(),now(),now());
update public.member_profiles set member_status='active',has_required_discord_roles=true,discord_verified_at=now()
  where id='bb000001-0000-4000-8000-000000000001';
set local "request.jwt.claims"='{"role":"authenticated","sub":"bb000001-0000-4000-8000-000000000001","session_id":"bb000001-0000-4000-8000-000000000003"}';

create function pg_temp.reserve_media(bytes bigint default 1024,owner_id uuid default auth.uid())
returns jsonb language sql as $$
  select public.gallery_reserve_upload('bb000001-0000-4000-8000-000000000004',owner_id,bytes,'image/jpeg',repeat('a',64));
$$;
create function pg_temp.complete_media(p_change jsonb default '{}'::jsonb)
returns jsonb language sql as $$
  select public.gallery_complete_upload('bb000001-0000-4000-8000-000000000004',auth.uid(),
    jsonb_build_object('title','Sample','gallery_permission',true,'content_sha256',repeat('a',64),
      'instagram_opt_in',false,'facebook_opt_in',true,'tiktok_opt_in',false)||p_change);
$$;
select is(pg_temp.reserve_media()->>'ok','false','unrecognized session denied');
insert into auth.sessions(id,user_id,created_at,updated_at) values
  ('bb000001-0000-4000-8000-000000000003','bb000001-0000-4000-8000-000000000001',now(),now());
set local role authenticated;
select is(pg_temp.reserve_media(1024,'bb000001-0000-4000-8000-000000000002')->>'ok','false','wrong subject denied');
select is(pg_temp.reserve_media(52428801)->>'ok','false','50 MiB plus one byte denied');
select is(pg_temp.reserve_media()->>'state','reserved','current owner may reserve');
select is(pg_temp.reserve_media(1025)->>'ok','false','identifier cannot be retargeted');
select ok(private.gallery_reserved_original('bb000001-0000-4000-8000-000000000001/tus-v1/bb000001-0000-4000-8000-000000000004.jpeg',
  '{"mimetype":"image/jpeg","contentLength":1024}')
  and not private.gallery_reserved_original('bb000001-0000-4000-8000-000000000001/tus-v1/bb000001-0000-4000-8000-000000000004.jpeg',
  '{"mimetype":"image/jpeg","size":1023,"contentLength":1024}'),'real TUS permission probe shape and wrong size');
reset role;
insert into storage.objects(bucket_id,name,owner,version,metadata) values
 ('member-gallery','bb000001-0000-4000-8000-000000000001/tus-v1/bb000001-0000-4000-8000-000000000004.jpeg',
   'bb000001-0000-4000-8000-000000000001','v1','{"mimetype":"image/jpeg","size":1024}'),
 ('member-gallery','_approved/images/bb000001-0000-4000-8000-000000000004/'||repeat('b',64)||'.webp',
   null,'v2','{"mimetype":"image/webp","size":1200}'),
 ('member-gallery','_approved/thumbs/bb000001-0000-4000-8000-000000000004/bb000001-0000-4000-8000-000000000005.webp',
   null,'v3','{"mimetype":"image/webp","size":100}');
set local role authenticated;
select is(pg_temp.reserve_media()->>'state','stored','lost original ACK can resume without overwrite');
select is(pg_temp.complete_media('{"gallery_permission":false}'),'{}'::jsonb,'display permission required');
select is(pg_temp.complete_media('{"tiktok_opt_in":null}'),'{}'::jsonb,'all choices explicit');
select is(pg_temp.complete_media()->>'submission_id','bb000001-0000-4000-8000-000000000004','receipt created');
select is(pg_temp.complete_media(),pg_temp.complete_media(),'identical retry is idempotent');
select is(pg_temp.complete_media('{"instagram_opt_in":true}'),'{}'::jsonb,'retry cannot introduce a grant');
reset role;
select is((select count(*) from private.gallery_consent_events where submission_id='bb000001-0000-4000-8000-000000000004'),1::bigint,'one selected platform only');
set local "request.jwt.claim.role"='service_role';
set local role service_role;
select is(public.gallery_processor_lease('bb000001-0000-4000-8000-000000000004','bb000001-0000-4000-8000-000000000006',false)->>'version','v1','claim returns exact generation');
select is(public.gallery_processor_lease('bb000001-0000-4000-8000-000000000004','bb000001-0000-4000-8000-000000000007',false),'{}'::jsonb,'no second worker');
select ok(not public.gallery_seal_media('bb000001-0000-4000-8000-000000000004','bb000001-0000-4000-8000-000000000006',
  repeat('a',64),'wrong',repeat('b',64),1200,'bb000001-0000-4000-8000-000000000005',100),'stale generation rejected');
select ok(public.gallery_seal_media('bb000001-0000-4000-8000-000000000004','bb000001-0000-4000-8000-000000000006',
  repeat('a',64),'v1',repeat('b',64),1200,'bb000001-0000-4000-8000-000000000005',100),'matching pair sealed');
select is(public.gallery_processor_lease('bb000001-0000-4000-8000-000000000004','bb000001-0000-4000-8000-000000000006',true)->>'released','true','only owned lease released');
select ok(not exists(select from public.gallery_publishable_submissions() where id='bb000001-0000-4000-8000-000000000004'),'pair is not approval');
select is(public.gallery_commit_moderation('bb000001-0000-4000-8000-000000000004','bb000001-0000-4000-8000-000000000002',
 'approved',null,'bb000001-0000-4000-8000-000000000005','_approved/thumbs/bb000001-0000-4000-8000-000000000004/bb000001-0000-4000-8000-000000000005.webp','image/webp',100,null)->>'committed','true','existing moderator transaction accepts correct sealed pair');
select ok(exists(select from public.gallery_publishable_submissions() where id='bb000001-0000-4000-8000-000000000004'),'approved item visible');
reset role;
select * from finish();
rollback;
