begin;
select plan(95);

-- Synthetic users and storage metadata only. Browser sessions cannot issue
-- capabilities, see receipts, serve another member's original or approve.
select ok((select count(*)=4 and bool_and(p.prosecdef and p.proconfig @> array['search_path=""']
  and has_function_privilege('service_role',p.oid,'execute')
  and not has_function_privilege('anon',p.oid,'execute')
  and not has_function_privilege('authenticated',p.oid,'execute'))
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'gallery_direct_%'),
  'all four RPCs restrict execution and search path');
select ok((select relrowsecurity from pg_class where oid='private.gallery_direct_receipts'::regclass)
  and not exists(select from unnest(array['anon','authenticated','service_role']) r
    where has_table_privilege(r,'private.gallery_direct_receipts','select,insert,update,delete')
      or has_function_privilege(r,'private.gallery_direct_input(uuid,uuid)','execute')),
  'private receipts and internal authority are isolated');

create function pg_temp.g(n int) returns uuid language sql immutable as $$
  select ('ef120003-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
$$;
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
select pg_temp.g(n),'authenticated','authenticated','gallery-'||n||'@example.invalid','',now(),now(),now()
from generate_series(1,4) n;
update public.member_profiles set member_status='active',has_required_discord_roles=true,discord_verified_at=now(),
  discord_roles=case when id=pg_temp.g(2) then array['1078630751165222984'] else '{}' end
  where id in (select pg_temp.g(n) from generate_series(1,4) n);

create temporary table originals as
  select n,pg_temp.g(n) id,pg_temp.g(1) owner,
    pg_temp.g(1)::text||'/'||case n
      when 12 then '1770000000000-ac4d7a3791-example.jpeg'
      when 13 then 'tus-v1/'||pg_temp.g(n)||'.jpeg'
      when 14 then 'folder/hidden.jpeg'
      when 15 then 'unsafe%2Fname.jpeg'
      else pg_temp.g(n)::text||'.jpeg' end path,
    lpad(n::text,64,'a') digest,pg_temp.g(100+n) revision
  from generate_series(10,24) n;
insert into storage.objects(bucket_id,name,owner_id,version,metadata)
select 'member-gallery',path,owner::text,'v1','{"size":1024,"mimetype":"image/jpeg"}'::jsonb from originals;
insert into public.gallery_submissions(id,user_id,storage_path,size_bytes,mime_type,content_sha256,
  instagram_opt_in,instagram_opt_in_at,instagram_opt_in_source,instagram_opt_in_copy_version,facebook_opt_in)
select id,owner,path,1024,'image/jpeg',case when n<>12 then digest end,
  n=12,case when n=12 then now() end,case when n=12 then 'website_upload' end,case when n=12 then 'legacy' end,n=11
  from originals;
insert into storage.objects(bucket_id,name,version,metadata)
select 'member-gallery','_approved/images/'||id||'/'||repeat('b',64)||'.webp',
  'd1','{"size":3000,"mimetype":"image/webp"}'::jsonb from originals
union all select 'member-gallery','_approved/thumbs/'||id||'/'||revision||'.webp',
  't1','{"size":1200,"mimetype":"image/webp"}'::jsonb from originals;

create function pg_temp.claim(n int,actor int default 1,token int default 900)
returns jsonb language sql as $$
  select public.gallery_direct_claim(pg_temp.g(n),pg_temp.g(actor),pg_temp.g(token));
$$;
create function pg_temp.fetch_source(n int,token int default 900)
returns jsonb language sql as $$
  select public.gallery_direct_source(pg_temp.g(n),pg_temp.g(token));
$$;
create function pg_temp.seal(n int,token int default 900,ver text default 'v1',hash text default null,
  display_bytes bigint default 3000,thumb_bytes bigint default 1200)
returns boolean language sql as $$
  select public.gallery_direct_seal(pg_temp.g(n),pg_temp.g(token),coalesce(hash,lpad(n::text,64,'a')),ver,
    repeat('b',64),display_bytes,pg_temp.g(100+n),thumb_bytes);
$$;
create function pg_temp.approve(n int,actor int default 2,rev int default null)
returns boolean language sql as $$
  select (public.gallery_commit_moderation(pg_temp.g(n),pg_temp.g(actor),'approved',null,
    pg_temp.g(coalesce(rev,100+n)),'_approved/thumbs/'||pg_temp.g(n)||'/'||pg_temp.g(coalesce(rev,100+n))||'.webp',
    'image/webp',1200,null)->>'committed')::boolean;
$$;

set local "request.jwt.claim.role"='authenticated';
set local "request.jwt.claim.sub"='ef120003-0000-4000-8000-000000000003';
select is(pg_temp.claim(10),'{}'::jsonb,'role claim required even for privileged execution');
set local role authenticated;
select is((select count(*) from public.gallery_submissions where user_id=pg_temp.g(1)),0::bigint,'other account sees no pending cases');
select is((select count(*) from storage.objects where bucket_id='member-gallery' and name like pg_temp.g(1)::text||'/%'),
  0::bigint,'other account sees no private originals');
select throws_ok('select pg_temp.claim(10)','42501','permission denied for function gallery_direct_claim',
  'ordinary member cannot mint an owner lease');
reset role;
set local "request.jwt.claim.role"='service_role';
set local role service_role;
select is(pg_temp.claim(10,3),'{}'::jsonb,'eligible member is not a moderator');
select throws_ok('select pg_temp.approve(12,1)','42501','Independent moderator required.',
  'an uploader cannot approve an unclaimed legacy submission');
select ok((select bool_and(pg_temp.claim(n)='{}'::jsonb) from generate_series(13,15) n),
  'TUS, nested and encoded paths never enter direct processing');
select is(pg_temp.claim(10)->>'path',pg_temp.g(1)::text||'/'||pg_temp.g(10)::text||'.jpeg',
  'direct claim resumes with TUS disabled and derives the exact storage path');
select is(pg_temp.claim(10,2,901),'{}'::jsonb,'single writer even for a second authorized actor');
select is(pg_temp.claim(11,1,902),'{}'::jsonb,'processing is globally bounded');
select ok(not pg_temp.seal(10),'seal before one-time source exchange denied');
select is(pg_temp.fetch_source(11),'{}'::jsonb,'lease cannot move to another submission');
select is(pg_temp.fetch_source(10,901),'{}'::jsonb,'wrong token cannot consume source');
select is(pg_temp.fetch_source(10),jsonb_build_object('owner',pg_temp.g(1),'path',pg_temp.g(1)::text||'/'||
  pg_temp.g(10)::text||'.jpeg','bytes',1024,'version','v1','mime','image/jpeg','digest',lpad('10',64,'a')),
  'one source response with only approved fields');
select is(pg_temp.fetch_source(10),'{}'::jsonb,'source exchange replay denied');
select ok(not pg_temp.seal(10,900,'v1','invalid'),'invalid digest rejected');
select ok(not pg_temp.seal(10,900,'changed') and not pg_temp.seal(10,900,'v1',repeat('a',64)),
  'wrong original version and digest rejected');
select ok(not pg_temp.seal(10,900,'v1',null,3145729) and not pg_temp.seal(10,900,'v1',null,3000,81921)
  and not pg_temp.seal(10,900,'v1',null,2999),'bounded and exact derivative sizes');
select ok(pg_temp.seal(10),'trusted display and thumbnail sealed');
select ok(not pg_temp.seal(10),'seal replay cannot repeat writes');
select is(pg_temp.claim(10,2,903),'{"ready":true}'::jsonb,'ready pair has no new lease');
select is(public.gallery_review_thumbnail(pg_temp.g(10)),jsonb_build_object('revision',pg_temp.g(110),'size',1200),
  'trusted review metadata works with TUS off');
select ok(public.gallery_direct_release(pg_temp.g(10),pg_temp.g(900))
  and not public.gallery_direct_release(pg_temp.g(11),pg_temp.g(900)),'release is scoped after success');
select ok(not exists(select from public.gallery_publishable_submissions()),'sealing is private');
select throws_ok('select pg_temp.approve(10,1)','42501','Independent moderator required.','owner cannot approve own item');
select throws_ok('select pg_temp.approve(10,3)','42501','Independent moderator required.','ordinary account cannot approve');
reset role;

update storage.objects set version='different' where bucket_id='member-gallery' and name like '_approved/thumbs/'||pg_temp.g(10)||'/%';
select is(public.gallery_review_thumbnail(pg_temp.g(10)),null::jsonb,'replaced thumbnail not returned');
select throws_ok('select pg_temp.approve(10)','23514','Gallery thumbnail version mismatch.','stale pair cannot be approved');
update storage.objects set version='t1' where bucket_id='member-gallery' and name like '_approved/thumbs/'||pg_temp.g(10)||'/%';
select ok(pg_temp.approve(10),'independent moderator selects the sealed pair');
select ok(not pg_temp.approve(10),'moderation retry cannot duplicate audit');
select is((select count(*) from public.gallery_moderation_events where submission_id=pg_temp.g(10)),1::bigint,
 'one moderation receipt');
select ok(not exists(select from public.gallery_instagram_publish_jobs) and not exists(select from private.gallery_manual_reviews),
 'no social jobs without consent');
select is((select count(*) from public.gallery_publishable_submissions()),1::bigint,'approved pair publishable');
update storage.objects set version='swapped' where bucket_id='member-gallery' and name like '_approved/thumbs/'||pg_temp.g(10)||'/%';
select is((select count(*) from public.gallery_publishable_submissions()),0::bigint,'feed rejects same-size version replacement');

select is(pg_temp.claim(11,2,904)->>'version','v1','verified moderator can retry existing pending content');
select is(pg_temp.fetch_source(11,904)->>'mime','image/jpeg','moderator exchange');
set local "request.jwt.claim.role"='authenticated';
set local "request.jwt.claim.sub"='ef120003-0000-4000-8000-000000000001';
select is(public.withdraw_gallery_consent(pg_temp.g(11),'facebook')->>'status','withdrawn','withdraw while decoding');
set local "request.jwt.claim.role"='service_role';
select ok(not pg_temp.seal(11,904),'changed consent invalidates the lease');
select ok(public.gallery_direct_release(pg_temp.g(11),pg_temp.g(904)),'failure receipt');
select ok(public.gallery_direct_release(pg_temp.g(11),pg_temp.g(904)),'duplicate release acknowledged');
select is(pg_temp.claim(11,1,905),'{}'::jsonb,'cooldown applies after failure');
update private.gallery_direct_receipts set finished_at=clock_timestamp()-interval '16 seconds' where submission_id=pg_temp.g(11);
select is(pg_temp.claim(11,1,904),'{}'::jsonb,'spent lease cannot be reminted');
select is(pg_temp.claim(11,1,905)->>'version','v1','retry after cooldown');
select is(pg_temp.fetch_source(11,905)->>'bytes','1024','retried source');
select ok(pg_temp.seal(11,905),'retry binds only current choices');
select ok(pg_temp.approve(11),'withdrawal does not prevent a later website-only approval');
select ok(not exists(select from private.gallery_manual_reviews),'withdrawn platform receives nothing');

select throws_ok('select pg_temp.approve(12)','23514','Verified gallery media required.','versioned legacy needs preparation');
select is(pg_temp.claim(12,2,906)->'digest','null'::jsonb,'legacy claim has no unverified hash');
select is(pg_temp.fetch_source(12,906)->>'version','v1','exact pending generation bound');
select ok(pg_temp.seal(12,906),'server binds digest on legacy item');
select ok((select content_sha256=lpad('12',64,'a') and consent_object_version='v1' and not instagram_opt_in
  from public.gallery_submissions where id=pg_temp.g(12)),'legacy choice never inherited');
select is((select count(*) from private.gallery_consent_events where submission_id=pg_temp.g(12)),2::bigint,
  'old Instagram choice preserved and held for fresh consent');
select ok(pg_temp.approve(12),'verified legacy item can be approved');
select ok(not exists(select from public.gallery_instagram_publish_jobs),'old unbound choice schedules nothing');

select is(pg_temp.claim(16,1,907)->>'version','v1','claim before changed source');
update storage.objects set version='v2' where bucket_id='member-gallery' and name=(select path from originals where n=16);
select is(pg_temp.fetch_source(16,907),'{}'::jsonb,'changed original cannot be fetched');
select ok(public.gallery_direct_release(pg_temp.g(16),pg_temp.g(907)),'changed original released');
select is(pg_temp.claim(17,1,908)->>'version','v1','claim before revoked membership');
select is(pg_temp.fetch_source(17,908)->>'version','v1','generation fetched before revocation');
update public.member_profiles set member_status='suspended' where id=pg_temp.g(1);
select ok(not pg_temp.seal(17,908),'owner revocation blocks in-flight seal');
select ok(public.gallery_direct_release(pg_temp.g(17),pg_temp.g(908)),'revoked item released');
select is(pg_temp.claim(18,2,909),'{}'::jsonb,'moderator cannot override revocation');
update public.member_profiles set member_status='active' where id=pg_temp.g(1);
select is(pg_temp.claim(18,2,909)->>'version','v1','moderator claimed before losing role');
update public.member_profiles set discord_roles='{}' where id=pg_temp.g(2);
select is(pg_temp.fetch_source(18,909),'{}'::jsonb,'removed role cannot finish exchange');
select ok(public.gallery_direct_release(pg_temp.g(18),pg_temp.g(909)),'expired access released');
select is(pg_temp.claim(19,1,910)->>'version','v1','claim before timed expiry');
select is(pg_temp.fetch_source(19,910)->>'version','v1','source before expiry');
update private.gallery_direct_receipts set claimed_at=clock_timestamp()-interval '3 minutes' where submission_id=pg_temp.g(19);
select ok(not pg_temp.seal(19,910),'stale worker denied');
select is(pg_temp.claim(19,1,911)->>'version','v1','expired worker automatically reclaimed');
select is((select count(*) from private.gallery_direct_receipts where outcome='expired'),1::bigint,'durable expiry receipt');
select is(pg_temp.fetch_source(19,910),'{}'::jsonb,'stale lease cannot regain ownership');
select ok(public.gallery_direct_release(pg_temp.g(19),pg_temp.g(911)),'release active retry');
update storage.objects set owner_id=pg_temp.g(4)::text where name=(select path from originals where n=20);
select is(pg_temp.claim(20,1,912),'{}'::jsonb,'wrong private object owner rejected');
update storage.objects set metadata='{"size":1024,"mimetype":"image/png"}' where name=(select path from originals where n=21);
select is(pg_temp.claim(21,1,913),'{}'::jsonb,'mismatched media type denied');
update storage.objects set metadata='{"size":52428801,"mimetype":"image/jpeg"}' where name=(select path from originals where n=22);
select is(pg_temp.claim(22,1,914),'{}'::jsonb,'size mismatch rejected');
update storage.objects set metadata='{"size":1024,"mimetype":"image/jpeg"}' where name=(select path from originals where n=22);
select is(pg_temp.claim(22,1,918)->>'version','v1','claim before concurrent overwrite');
select is(pg_temp.fetch_source(22,918)->>'version','v1','exchange before concurrent overwrite');
update storage.objects set version='new' where name=(select path from originals where n=22);
select ok(not pg_temp.seal(22,918),'generation changed during processing');
select ok(public.gallery_direct_release(pg_temp.g(22),pg_temp.g(918)),'failed compare-and-swap released');
select is(pg_temp.claim(23,1,915)->>'version','v1','claim before removal');
select is(pg_temp.fetch_source(23,915)->>'version','v1','exchange before deletion');
delete from public.gallery_submissions where id=pg_temp.g(23);
select ok(not pg_temp.seal(23,915) and not exists(select from private.gallery_direct_receipts where submission_id=pg_temp.g(23)),
  'deletion cancels claim and removes the private receipt');

-- Charge failed and successful attempts alike. No live quotas are changed.
update private.gallery_direct_receipts set size_bytes=52428800;
select is(pg_temp.claim(24,1,916),'{}'::jsonb,'member byte budget enforced');
update private.gallery_direct_receipts set size_bytes=1;
insert into private.gallery_direct_receipts(lease_hash,submission_id,actor_id,owner_id,size_bytes,binding,finished_at,outcome)
  select extensions.digest(i::text,'sha256'),pg_temp.g(24),pg_temp.g(1),pg_temp.g(1),1,'x',clock_timestamp(),'failed'
  from generate_series(1,20) i;
update private.gallery_direct_receipts set finished_at=clock_timestamp()-interval '1 hour' where submission_id=pg_temp.g(24);
select is(pg_temp.claim(24,1,916),'{}'::jsonb,'per-member attempt cap');
savepoint project_attempts;
insert into private.gallery_direct_receipts(lease_hash,submission_id,actor_id,owner_id,size_bytes,binding,finished_at,outcome)
  select extensions.digest(i::text,'sha256'),pg_temp.g(24),pg_temp.g(4),pg_temp.g(4),1,'x',
    clock_timestamp()-interval '1 hour','failed' from generate_series(21,100) i;
update private.gallery_direct_receipts set owner_id=pg_temp.g(4);
select is(pg_temp.claim(24,1,916),'{}'::jsonb,'global attempt limit spans owners');
rollback to project_attempts;
update private.gallery_direct_receipts set owner_id=pg_temp.g(4),size_bytes=52428800 where submission_id=pg_temp.g(24);
select is(pg_temp.claim(24,1,916),'{}'::jsonb,'project byte budget enforced');
update private.gallery_direct_receipts set claimed_at=clock_timestamp()-interval '2 days' where submission_id=pg_temp.g(24);
select is(pg_temp.claim(16,1,916),'{}'::jsonb,'invalidated item remains closed');
savepoint storage_pressure;
insert into storage.objects(bucket_id,name,metadata)
  select 'member-gallery','fixture/'||i||'.jpeg','{"size":52428800,"mimetype":"image/jpeg"}'::jsonb
  from generate_series(1,15) i;
select is(pg_temp.claim(24,1,916),'{}'::jsonb,'derivatives require Storage headroom');
rollback to storage_pressure;
savepoint unknown_size;
insert into storage.objects(bucket_id,name,metadata) values ('member-gallery','fixture/no-size.jpg','{}');
select is(pg_temp.claim(24,1,916),'{}'::jsonb,'unknown Storage size cannot be treated as zero');
rollback to unknown_size;
select is(pg_temp.claim(24,1,916)->>'version','v1','daily limits reset independently');
select ok(public.gallery_direct_release(pg_temp.g(24),pg_temp.g(916)),'last release acknowledged');
update private.gallery_direct_receipts set claimed_at=clock_timestamp()-interval '2 days',size_bytes=52428800;
select is(pg_temp.claim(24,1,917),'{}'::jsonb,'rolling budget holds across days');
select * from finish();
rollback;
