begin;
select plan(30);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
values
  ('aa000001-0000-4000-8000-000000000001','authenticated','authenticated','gallery-a@example.invalid','',now(),now(),now()),
  ('aa000001-0000-4000-8000-000000000002','authenticated','authenticated','gallery-b@example.invalid','',now(),now(),now());

update public.member_profiles set member_status='active',has_required_discord_roles=true,discord_verified_at=now()
  where id in ('aa000001-0000-4000-8000-000000000001','aa000001-0000-4000-8000-000000000002');
insert into storage.objects (bucket_id,name,owner,version,metadata)
select 'member-gallery','aa000001-0000-4000-8000-000000000001/' || i || '.jpg',
  'aa000001-0000-4000-8000-000000000001','v1','{"mimetype":"image/jpeg","size":1024}'
from generate_series(0,9) i;

-- Existing records have no trusted v2 receipt and never receive additional platforms.
insert into public.gallery_submissions (id,user_id,storage_path,mime_type,size_bytes,
  instagram_opt_in,instagram_opt_in_at,instagram_opt_in_source,instagram_opt_in_copy_version)
values ('ab000001-0000-4000-8000-000000000008','aa000001-0000-4000-8000-000000000001',
  'aa000001-0000-4000-8000-000000000001/8.jpg','image/jpeg',1024,true,now(),'website_upload','legacy');
select ok((select instagram_opt_in and not facebook_opt_in and not tiktok_opt_in from public.gallery_submissions
  where id='ab000001-0000-4000-8000-000000000008'),'prior permission is Instagram only');

select ok(not has_function_privilege('anon','public.withdraw_gallery_consent(uuid,text)','execute')
  and not has_function_privilege('authenticated','public.gallery_social_review_summary(uuid[])','execute')
  and not has_function_privilege('authenticated','public.gallery_attest_review_media(uuid,text,text,text)','execute')
  and not has_function_privilege('authenticated','public.gallery_defer_manual_review(uuid,text,uuid,text)','execute'),
  'anonymous and ordinary members lack restricted operations');
select ok(not has_table_privilege('authenticated','private.gallery_manual_reviews','select')
  and not has_table_privilege('anon','private.gallery_consent_events','select')
  and not has_column_privilege('authenticated','public.gallery_submissions','facebook_opt_in','update')
  and not has_column_privilege('authenticated','public.gallery_submissions','display_webp_path','insert'),
  'owner cannot bypass selection or forge a processed copy');

set local "request.jwt.claim.role"='authenticated';
set local "request.jwt.claim.sub"='aa000001-0000-4000-8000-000000000001';
set local role authenticated;
insert into public.gallery_submissions (user_id,storage_path,mime_type,size_bytes,
  content_sha256,instagram_opt_in,instagram_opt_in_at,facebook_opt_in,tiktok_opt_in)
select 'aa000001-0000-4000-8000-000000000001','aa000001-0000-4000-8000-000000000001/' || i || '.jpg',
  'image/jpeg',1024,repeat(i::text,64),i & 1 = 1,'2001-01-01T00:00:00Z',i & 2 = 2,i & 4 = 4
from generate_series(0,7) i;

select throws_ok($$insert into public.gallery_submissions(user_id,storage_path,mime_type,size_bytes)
 values('aa000001-0000-4000-8000-000000000001','aa000001-0000-4000-8000-000000000001/9.jpg','image/jpeg',1024)$$,
 '42501','Current membership and an image digest are required.','no downgrade to legacy uploads');
select throws_ok($$update public.gallery_submissions set title='New scope' where content_sha256=repeat('7',64)$$,
 '23514','Changed content requires a new submission.','caption or content changes require fresh consent');
reset role;
select is((select count(*) from private.gallery_consent_events where operation='granted'
  and actor_id='aa000001-0000-4000-8000-000000000001'),12::bigint,'eight independent opt-in combinations');
select is((select count(*) from public.gallery_submissions where instagram_opt_in_at >= now()
  and instagram_opt_in_copy_version='website-platform-v2'),4::bigint,'server time and permission version');
select is((select count(*) from private.gallery_manual_reviews),0::bigint,'pending items are not queued');

create temporary table sample as
select id,content_sha256,gen_random_uuid() as rev from public.gallery_submissions
  where user_id='aa000001-0000-4000-8000-000000000001' and content_sha256 is not null;
insert into storage.objects (bucket_id,name,version,metadata)
select 'member-gallery','_approved/thumbs/'||id||'/'||rev||'.webp','t1','{"size":2345,"mimetype":"image/webp"}'
from sample;
insert into storage.objects (bucket_id,name,version,metadata)
select 'member-gallery','_approved/images/'||id||'/'||repeat('a',64)||'.webp','d1','{"size":4096,"mimetype":"image/webp"}'
from sample;

set local "request.jwt.claim.role"='service_role';
select throws_ok($$select public.gallery_commit_moderation(id,'aa000001-0000-4000-8000-000000000002',
  'approved',null,rev,'_approved/thumbs/'||id||'/'||rev||'.webp','image/webp',2345,null)
  from sample where content_sha256=repeat('7',64)$$,
  '23514','Verified gallery media required.','approval is blocked before processor verification');
select ok((select not public.gallery_attest_review_media(id,content_sha256,'stale',repeat('a',64))
  from sample where content_sha256=repeat('7',64)), 'reject wrong object version');
select ok((select not public.gallery_attest_review_media(id,repeat('f',64),'v1',repeat('a',64))
  from sample where content_sha256=repeat('7',64)), 'reject wrong digest');
select ok((select bool_and(public.gallery_attest_review_media(id,content_sha256,'v1',repeat('a',64))) from sample),
  'synthetic processor binds all display copies');
select ok((select bool_and((public.gallery_commit_moderation(id,'aa000001-0000-4000-8000-000000000002',
  'approved',null,rev,'_approved/thumbs/'||id||'/'||rev||'.webp','image/webp',2345,null)->>'committed')::boolean)
  from sample), 'all combinations permit website-only approval');
select is((select count(*) from public.gallery_publishable_submissions(80,0) where id in (select id from sample)),
  8::bigint,'isolated website gallery readback after approval');
select ok((select bool_and(not (public.gallery_commit_moderation(id,'aa000001-0000-4000-8000-000000000002',
  'approved',null,rev,'_approved/thumbs/'||id||'/'||rev||'.webp','image/webp',2345,null)->>'committed')::boolean)
  from sample),'approval replay cannot create additional jobs');
select is((select count(*) from public.gallery_instagram_publish_jobs where submission_id in (select id from sample)),
  4::bigint,'only opted-in Instagram records are queued');
select is((select count(*) from private.gallery_manual_reviews where platform='facebook'),4::bigint,'Facebook is independent');
select is((select count(*) from private.gallery_manual_reviews where platform='tiktok'),4::bigint,'TikTok is independent');
select is((select jsonb_array_length(public.gallery_social_review_summary(array[id])->(id::text)->'socialJobs')
  from sample where content_sha256=repeat('0',64)),0,'website-only has zero jobs');
select is((select jsonb_array_length(public.gallery_social_review_summary(array[id])->(id::text)->'socialJobs')
  from sample where content_sha256=repeat('7',64)),3,'all selected platforms have a distinct review');
select throws_ok($$update public.gallery_instagram_publish_jobs set status='publishing'
  where submission_id in(select id from sample)$$,'42501','Publication is on hold.',
  'queue cannot dispatch or replay a post');
select ok((select public.gallery_defer_manual_review(id,'tiktok','aa000001-0000-4000-8000-000000000002','Check crop')
  from sample where content_sha256=repeat('7',64)), 'defer an individual platform');
select ok((select not public.gallery_defer_manual_review(id,'tiktok','aa000001-0000-4000-8000-000000000002','Again')
  from sample where content_sha256=repeat('7',64)), 'defer replay has no effect');

set local "request.jwt.claim.role"='authenticated';
set local "request.jwt.claim.sub"='aa000001-0000-4000-8000-000000000002';
select is((select public.withdraw_gallery_consent(id,'instagram')->>'status' from sample where content_sha256=repeat('7',64)),
  'denied','another account cannot withdraw or probe permissions');
set local "request.jwt.claim.sub"='aa000001-0000-4000-8000-000000000001';
select is((select public.withdraw_gallery_consent(id,'instagram')->>'status' from sample where content_sha256=repeat('7',64)),
  'withdrawn','author can cancel Instagram');
select is((select public.withdraw_gallery_consent(id,'instagram')->>'status' from sample where content_sha256=repeat('7',64)),
  'already-withdrawn','withdrawal replay is idempotent');
select is((select public.withdraw_gallery_consent(id,'tiktok')->>'status' from sample where content_sha256=repeat('7',64)),
  'withdrawn','deferred TikTok is canceled');
select ok((select facebook_opt_in and not instagram_opt_in and not tiktok_opt_in and status='approved'
  from public.gallery_submissions where content_sha256=repeat('7',64)),'Facebook and the website remain separate');
select ok((select status='canceled' from private.gallery_manual_reviews where platform='tiktok'
  and submission_id=(select id from sample where content_sha256=repeat('7',64))), 'withdrawal cancels deferred social job');
select ok((select status='canceled' from public.gallery_instagram_publish_jobs
  where submission_id=(select id from sample where content_sha256=repeat('7',64))), 'withdrawal cancels queued Instagram job');

select * from finish();
rollback;
