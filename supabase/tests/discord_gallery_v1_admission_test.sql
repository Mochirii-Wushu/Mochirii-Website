begin;
select plan(27);
select ok(not private.discord_gallery_v1_enabled(),'default disabled');
select ok(not has_function_privilege('authenticated','public.discord_gallery_v1_reserve(jsonb)','execute')
  and not has_function_privilege('anon','public.discord_gallery_v1_consume_nonce(text,text,timestamptz)','execute')
  and not has_table_privilege('service_role','private.discord_gallery_v1_policy','insert'),'service-only RPC and owner-only enable');
set local "request.jwt.claim.role"='service_role';
select ok(not public.discord_gallery_v1_consume_nonce('fixture',repeat('a',32),now()+interval '30 sec'),'disabled nonce denied');
insert into private.gallery_processing_policy(enabled) values(true);
insert into private.discord_gallery_v1_policy(enabled) values(true);
select ok(public.discord_gallery_v1_consume_nonce('fixture',repeat('a',32),now()+interval '30 sec'),'first nonce consumed');
select ok(not public.discord_gallery_v1_consume_nonce('fixture',repeat('a',32),now()+interval '30 sec'),'nonce replay denied');
select ok(not public.discord_gallery_v1_consume_nonce('fixture',repeat('b',32),now()+interval '10 min'),'expiry bounded');
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
values ('ab000001-0000-4000-8000-000000000001','authenticated','authenticated','discord-stage@example.invalid','',now(),now(),now());
update public.member_profiles set member_status='active',has_required_discord_roles=true,discord_verified_at=now(),
  discord_user_id='9000000000000007',discord_roles=array['1468659807736299520','1078630751077142615']
  where id='ab000001-0000-4000-8000-000000000001';
create function pg_temp.meta() returns jsonb language sql as $$
select '{"guildId":"1078630751077142608","channelId":"9000000000000002","messageId":"9000000000000005","attachmentId":"9000000000000006",
"discordUserId":"9000000000000007","mimeType":"image/png","sizeBytes":1024,"originalFilename":"fixture.png","title":"Fixture","caption":null,"instagramOptIn":true}'::jsonb;
$$;
select is(public.discord_gallery_v1_reserve(pg_temp.meta()||'{"sizeBytes":8388609}')->>'ok','false','size cap');
select is(public.discord_gallery_v1_reserve(pg_temp.meta()||'{"discordUserId":"9000000000000009"}')->>'ok','false','unknown member denied');
create temp table gallery_v1_test_receipt as select public.discord_gallery_v1_reserve(pg_temp.meta()) as r;
select is((select r->>'state' from gallery_v1_test_receipt),'reserved','admission succeeds');
select is(public.discord_gallery_v1_reserve(pg_temp.meta())->>'state','held','concurrent attempt held');
select is(public.discord_gallery_v1_reserve(pg_temp.meta()||'{"instagramOptIn":false}')->>'ok','false','consent cannot change on retry');
select is(public.discord_gallery_v1_complete((select (r->>'uploadId')::uuid from gallery_v1_test_receipt),
  (select (r->>'writerId')::uuid from gallery_v1_test_receipt),repeat('a',64))->>'state','held','storage object required');
insert into storage.objects(bucket_id,name,owner_id,version,metadata)
select 'member-gallery',r->>'path',null,'synthetic-v1','{"mimetype":"image/png","size":1024}'::jsonb from gallery_v1_test_receipt;
select is(public.discord_gallery_v1_complete((select (r->>'uploadId')::uuid from gallery_v1_test_receipt),
  gen_random_uuid(),repeat('a',64))->>'ok','false','wrong writer denied');
select is(public.discord_gallery_v1_complete((select (r->>'uploadId')::uuid from gallery_v1_test_receipt),
  (select (r->>'writerId')::uuid from gallery_v1_test_receipt),repeat('a',64))->>'state','submitted','immutable version bound');
select is(public.discord_gallery_v1_reserve(pg_temp.meta())->>'state','submitted','committed retry is idempotent');
select ok(exists(select from private.gallery_consent_events e join gallery_v1_test_receipt t on e.submission_id=(t.r->>'uploadId')::uuid
  where e.platform='instagram' and e.copy_version='2026-06-discord-submit-v1')
  and not exists(select from private.gallery_consent_events e join gallery_v1_test_receipt t on e.submission_id=(t.r->>'uploadId')::uuid
  where e.platform<>'instagram'),'only explicit platform consent recorded');
select is(public.gallery_processor_lease((select (r->>'uploadId')::uuid from gallery_v1_test_receipt),
  'ab000001-0000-4000-8000-000000000002',false)->>'version','synthetic-v1','processor bound exact original');
create temp table gallery_v1_retry as select public.discord_gallery_v1_reserve(pg_temp.meta()||'{"messageId":"9000000000000010","attachmentId":"9000000000000011","instagramOptIn":false}') r;
select is((select r->>'state' from gallery_v1_retry),'reserved','additional consent-off item may reserve');
update private.discord_gallery_v1_reservations set writer_until=now()-interval '1 sec'
  where id=(select (r->>'uploadId')::uuid from gallery_v1_retry);
create temp table gallery_v1_second_writer as select public.discord_gallery_v1_reserve(pg_temp.meta()||'{"messageId":"9000000000000010","attachmentId":"9000000000000011","instagramOptIn":false}') r;
select ok((select r->>'uploadId' from gallery_v1_retry)=(select r->>'uploadId' from gallery_v1_second_writer)
  and (select r->>'writerId' from gallery_v1_retry)<>(select r->>'writerId' from gallery_v1_second_writer),'expired empty reservation safely reacquired');
insert into storage.objects(bucket_id,name,owner_id,version,metadata)
select 'member-gallery',r->>'path',null,'synthetic-v2','{"mimetype":"image/png","size":1024}'::jsonb from gallery_v1_second_writer;
update private.discord_gallery_v1_reservations set writer_until=now()-interval '1 sec'
  where id=(select (r->>'uploadId')::uuid from gallery_v1_second_writer);
select is(public.discord_gallery_v1_reserve(pg_temp.meta()||'{"messageId":"9000000000000010","attachmentId":"9000000000000011","instagramOptIn":false}')->>'state','held','uncertain stored object is never automatically reacquired');
select is(public.discord_gallery_v1_reserve(pg_temp.meta()||'{"messageId":"9000000000000012","attachmentId":"9000000000000013","instagramOptIn":false}')->>'state','reserved','third slot shared');
select is(public.discord_gallery_v1_reserve(pg_temp.meta()||'{"messageId":"9000000000000014","attachmentId":"9000000000000015","instagramOptIn":false}')->>'state','reserved','fourth slot shared');
select is(public.discord_gallery_v1_reserve(pg_temp.meta()||'{"messageId":"9000000000000016","attachmentId":"9000000000000017","instagramOptIn":false}')->>'state','reserved','fifth slot shared');
select is(public.discord_gallery_v1_reserve(pg_temp.meta()||'{"messageId":"9000000000000018","attachmentId":"9000000000000019","instagramOptIn":false}')->>'ok','false','pending plus reservations bounded to five');
delete from private.discord_gallery_v1_policy;
select ok(not private.discord_gallery_v1_enabled() and
  public.discord_gallery_v1_reserve(pg_temp.meta())->>'ok'='false','rollback disables admission without deleting receipts');
select ok(not public.gallery_seal_media((select (r->>'uploadId')::uuid from gallery_v1_test_receipt),
  'ab000001-0000-4000-8000-000000000002',repeat('a',64),'synthetic-v1',repeat('b',64),1200,gen_random_uuid(),100),'disabled Discord gate denies in-flight seal');
select is(public.gallery_processor_lease((select (r->>'uploadId')::uuid from gallery_v1_test_receipt),
  'ab000001-0000-4000-8000-000000000002',true)->>'released','true','rollback permits safe lease release');
select * from finish();
rollback;
