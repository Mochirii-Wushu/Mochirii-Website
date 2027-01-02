begin;
select plan(68);
set local timezone='America/Los_Angeles';
set local "request.jwt.claim.role"='service_role';
create function pg_temp.ident(n int) returns uuid immutable language sql as $$
  select ('7a590000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
$$;
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
  select pg_temp.ident(n),'authenticated','authenticated','setup-'||n||'@example.invalid','',now(),now(),now()
    from generate_series(1,5) n;
update public.member_profiles set member_status='active' where id in (select pg_temp.ident(n) from generate_series(1,5) n);
insert into public.member_verifications(user_id,gallery_access_status,gallery_access_verified_at)
  select pg_temp.ident(n),'approved',now() from generate_series(1,5) n;
insert into private.mochi_controls(member,role, opted_at)
  select pg_temp.ident(n),case when n=2 then 'moderator' else 'member' end,
    case when n<>3 then now() end from generate_series(1,5) n;
insert into auth.sessions(id,user_id,created_at,updated_at)
  select pg_temp.ident(n+10),pg_temp.ident(n),now(),now() from generate_series(1,5) n;
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at)
  select gen_random_uuid(),pg_temp.ident(n+10),'password',now(),now() from generate_series(1,5) n;
insert into private.mochi_receipts(session_id,member,epoch,signed_in_at,expires_at,purpose)
  select pg_temp.ident(n+10),pg_temp.ident(n),0,now(),now()+interval '1 hour','login' from generate_series(1,5) n;

create function pg_temp.request(slot text, rid int) returns jsonb immutable language sql as $$
  select jsonb_build_object('task',slot,'requestId',pg_temp.ident(100+rid),
    'answer',coalesce(private.mochi_setup_answers()->>slot,'invalid'));
$$;
create function pg_temp.run(n int, options jsonb) returns jsonb language sql as $$
  select public.mochi_member_v1(pg_temp.ident(n),pg_temp.ident(n+10),'setup',options);
$$;
select ok((select relrowsecurity from pg_class where oid='private.mochi_cakes_ledger'::regclass)
  and not exists(select from unnest(array['anon','authenticated','service_role']) r
    where has_table_privilege(r,'private.mochi_cakes_ledger','select,insert,update,delete')
       or has_function_privilege(r,'private.mochi_award_setup(uuid,jsonb,jsonb)','execute')
       or has_function_privilege(r,'private.mochi_owner_history(uuid)','execute')),
  'Setup uses the existing private ledger with no direct reader or writer');
select ok(not exists(select from unnest(array['anon','authenticated']) r where
  has_function_privilege(r,'public.mochi_member_v1(uuid,uuid,text,jsonb)','execute'))
  and has_function_privilege('service_role','public.mochi_member_v1(uuid,uuid,text,jsonb)','execute'),
  'Only the existing verified service gateway can invoke governance');
set local role anon;
select throws_ok($$select public.mochi_member_v1(null,null,'setup','{}')$$,'42501',null,'Anonymous RPC denied');
reset role;
set local role authenticated;
select throws_ok($$select public.mochi_member_v1(null,null,'setup','{}')$$,'42501',null,'Browser RPC denied');
select throws_ok($$select setup_task from private.mochi_cakes_ledger$$,'42501',null,'Direct ledger access denied');
reset role;
select is(pg_temp.run(1,pg_temp.request('sign-in',1))->>'status','disabled','No policy or rollout enabled by migration');
insert into private.mochi_contribution_policy(enabled,rate,weekly,monthly) values(true,5,2,6);
insert into private.mochi_rollout(enabled,since,until_at) values(true,now()-interval '1 hour',now()+interval '29 days');
select is(pg_temp.run(1,pg_temp.request('sign-in',1))->>'status','disabled','Ordinary pilot alone cannot issue setup credits');
update private.mochi_rollout set setup_enabled=true;
select is(pg_temp.run(3,pg_temp.request('privacy',3))->>'status','denied','No automatic opt-in');
select is(public.mochi_member_v1(pg_temp.ident(1),pg_temp.ident(12),'setup',pg_temp.request('sign-in',1))->>'status',
  'session-required','Moderator session cannot claim on behalf of a different account');
select is(pg_temp.run(1,pg_temp.request('privacy',1)||'{"answer":"unique-password"}')->>'status','invalid','Incorrect answer');
select ok(not exists(select from unnest(array[null,'null','4','true','"word"','[]','{}']::jsonb[]) bad
  where pg_temp.run(1,bad)->>'status' is distinct from 'invalid'),'Malformed inputs fail closed without SQL errors');
select is(pg_temp.run(1,pg_temp.request('privacy',1)||jsonb_build_object('answer',repeat('x',257)))->>'status',
  'invalid','Oversized input denied');
select is(pg_temp.run(1,pg_temp.request('sign-in',1)||'{"balance":500}')->>'status','invalid','Forged amounts refused');
select is(pg_temp.run(1,pg_temp.request('sessions',1)||'{"consent":true}')->>'status','invalid','Consent cannot earn credit');
select is(pg_temp.run(1,pg_temp.request('sessions',1)||'{"requestId":"bad"}')->>'status','invalid','Bad request ID refused');
select is(pg_temp.run(1,pg_temp.request('sessions',1)||'{"userId":"other"}')->>'status','invalid','Forged owner refused');
select is(pg_temp.run(1,pg_temp.request('sessions',1)||'{"provider":"google"}')->>'status','invalid','No provider override');
select ok(not exists(select from unnest(array['google','apple','discord','twitch']) p
  where pg_temp.run(1,pg_temp.request(p,1))->>'status' is distinct from 'invalid'),'All four unsupported provider claims denied');
select is((select count(*) from private.mochi_cakes_ledger),0::bigint,'Invalid and anonymous attempts create no credit');

create temp table first_claim as select pg_temp.run(1,pg_temp.request('sign-in',1)) as response;
select is((select response->>'balance' from first_claim),'2','Correct member gets exactly two');
select is((select response#>>'{progress,setup,available}' from first_claim),'6','Six setup Cakes still available');
select is((select response#>>'{progress,day,earned}' from first_claim),'2','Daily gross includes the credit');
select is((select response#>>'{progress,week,earned}' from first_claim),'2','Weekly gross includes the credit');
select is((select response#>>'{progress,month,earned}' from first_claim),'2','Monthly gross includes the credit');
select is((select response#>>'{history,0,label}' from first_claim),'Account setup','Receipt identifies the category');
select ok(not exists(select from first_claim where response::text ~ 'unique-password|requestId|subject|@example'),
  'Answers and private identifiers stay out of history');
select is(pg_temp.run(1,pg_temp.request('sign-in',1)),(select response from first_claim),'Exact replay is idempotent');
select is(pg_temp.run(1,pg_temp.request('privacy',1))->>'status','conflict','A request ID cannot be reassigned');
select is(pg_temp.run(1,pg_temp.request('sign-in',9))->>'status','conflict','A second ID cannot reclaim a slot');
select is(pg_temp.run(1,pg_temp.request('recovery',2))->>'balance','4','Second distinct milestone');
select is(pg_temp.run(1,pg_temp.request('privacy',3))->>'balance','6','Third distinct milestone');
select is(pg_temp.run(1,pg_temp.request('sessions',4))->>'balance','8','Fourth distinct milestone');
select is(public.mochi_cakes_v2(pg_temp.ident(1),'read')#>>'{account,progress,setup,available}','0','Lifetime cap exhausted');
select is(public.mochi_cakes_v2(pg_temp.ident(1),'read')#>>'{account,progress,gross}','8','Owner wallet matches setup history');
select is(public.mochi_cakes_v2(pg_temp.ident(2),'read')#>>'{account,progress,gross}','0','Another member sees no credits');
select is(pg_temp.run(2,pg_temp.request('privacy',1))->>'balance','2','A moderator can only complete a personal review');
select is((select sum(delta) from private.mochi_cakes_ledger where user_id=pg_temp.ident(1)),8::bigint,'Balance conserved');
-- Existing, detached, relinked and reassigned identities never change a slot.
insert into public.member_auth_identities(user_id,provider,provider_subject)
  select pg_temp.ident(1),p,'fixture-'||p from unnest(array['google','apple','discord','twitch']) p;
select ok(not exists(select from unnest(array['google','apple','discord','twitch']) p
  where pg_temp.run(1,pg_temp.request(p,20))->>'status' is distinct from 'invalid'),'No existing-link backcredit');
update public.member_auth_identities set active=false where user_id=pg_temp.ident(1);
select is(pg_temp.run(1,pg_temp.request('sign-in',1))->>'balance','8','Unlink has no bearing on a valid award');
update public.member_auth_identities set active=true where user_id=pg_temp.ident(1);
select is(pg_temp.run(1,pg_temp.request('sessions',24))->>'status','conflict','Relink cannot reset a task');
update public.member_auth_identities set user_id=pg_temp.ident(2) where user_id=pg_temp.ident(1);
select ok(not exists(select from unnest(array['google','apple','discord','twitch']) p
  where pg_temp.run(2,pg_temp.request(p,25))->>'status' is distinct from 'invalid'),'Moving provider evidence earns nothing');
select is(public.mochi_cakes_v2(pg_temp.ident(2),'read')#>>'{account,balance}','2','Second account retains only its own milestone');
select throws_ok($$update private.mochi_cakes_ledger set delta=9 where user_id=pg_temp.ident(1)$$,
  '55000',null,'Setup receipts are immutable');
select throws_ok($$delete from private.mochi_cakes_ledger where user_id=pg_temp.ident(1)$$,
  '55000',null,'Independent deletion of a receipt denied');

-- Monthly pressure, correction and daylight-independent UTC+8 rollover.
insert into private.mochi_cakes_ledger(user_id,request_id,delta) values
  (pg_temp.ident(4),gen_random_uuid(),38),(pg_temp.ident(5),gen_random_uuid(),39);
select is(pg_temp.run(4,pg_temp.request('privacy',4))->>'balance','40','An exact fit is atomic');
select is(pg_temp.run(4,pg_temp.request('sessions',5))->>'status','limit','No room for a further grant');
select is(pg_temp.run(5,pg_temp.request('sessions',5))->>'status','limit','Partial setup credits forbidden');
select ok(not private.mochi_signin_allowed(pg_temp.ident(4),now()),'Sign-in obeys combined cap');
select ok(private.mochi_contribution_capped(pg_temp.ident(4),clock_timestamp(),(select c from private.mochi_contribution_policy c)),
  'Contributions obey combined cap');
select is(public.mochi_cakes_v2(pg_temp.ident(4),'redeem',gen_random_uuid(),'rice-stamp')#>>'{account,balance}','30',
  'A purchase consumes available funds only');
select is(pg_temp.run(4,pg_temp.request('sessions',5))->>'status','limit','Spending cannot reopen a cap');
select is(public.mochi_cakes_v2(pg_temp.ident(4),'read')#>>'{account,progress,month,remaining}','0','No conflicting allowance after spend');
update auth.sessions set not_after=now()-interval '1 minute' where id=pg_temp.ident(11);
select is(pg_temp.run(1,pg_temp.request('sign-in',1))->>'status','session-required','Expired actor cannot replay');
update auth.sessions set not_after=null where id=pg_temp.ident(11);
update public.member_verifications set gallery_access_status='revoked' where user_id=pg_temp.ident(1);
select is(pg_temp.run(1,pg_temp.request('sign-in',1))->>'status','session-required','Role revocation checked before replay');
update public.member_verifications set gallery_access_status='approved' where user_id=pg_temp.ident(1);
select is(public.mochi_member_v1(pg_temp.ident(1),pg_temp.ident(11),'withdraw')->>'status','ok','Owner may withdraw');
select is(pg_temp.run(1,pg_temp.request('sign-in',1))->>'status','session-required','Withdrawal invalidates all receipts');
select is((select sum(delta) from private.mochi_cakes_ledger where user_id=pg_temp.ident(1)),8::bigint,'No forfeiture');
update private.mochi_controls set closing=true where member=pg_temp.ident(1);
select is(private.mochi_prepare_closure(pg_temp.ident(1)),'closure-prepared','No provider linkage required to seal records');
select is((select count(*) from private.mochi_detached where event='setup'),4::bigint,'Sealed entries keep category only');
insert into private.mochi_cakes_ledger(user_id,request_id,delta,recorded_at)
  select pg_temp.ident(2),gen_random_uuid(),1,now()-interval '2 years' from generate_series(1,51);
select is(jsonb_array_length(public.mochi_cakes_v2(pg_temp.ident(2),'read')#>'{account,ledger}'),52,
  'Owner can see more than 50 receipts');
select is(jsonb_array_length(public.mochi_member_v1(pg_temp.ident(2),pg_temp.ident(12),'status')->'history'),52,
  'The private member transaction projects the same complete history');

-- Explicit clock fixtures for an allowance crossing a month midweek.
update private.mochi_rollout set since='2027-03-28 00:00+08',until_at='2027-04-06 00:00+08';
update private.mochi_controls set opted_at='2027-03-28 00:00+08' where member=pg_temp.ident(3);
insert into private.mochi_cakes_ledger(user_id,request_id,delta,recorded_at)
  values(pg_temp.ident(3),gen_random_uuid(),40,'2027-03-29 10:00+08');
select is(private.mochi_cakes_progress(pg_temp.ident(3),'2027-03-31 23:59+08')#>>'{setup,available}','0',
  'Setup held until the new month');
select is(private.mochi_cakes_progress(pg_temp.ident(3),'2027-04-01 00:00+08')#>>'{setup,available}','8',
  'Month resets exactly at midnight in Singapore');
select is(private.mochi_cakes_progress(pg_temp.ident(3),'2027-04-01 00:00+08')#>>'{day,remaining}','19',
  'Day can contain one login, two approvals and four neutral tasks');
select is(private.mochi_cakes_progress(pg_temp.ident(3),'2027-03-31 23:59+08')#>>'{week,remaining}','21',
  'A week crossing a month still has three logins, two reviews and four tasks');
select is(private.mochi_cakes_progress(pg_temp.ident(3),'2027-04-01 00:00+08')#>>'{month,remaining}','32',
  'Actual remaining five days include Monday reset within the pilot');
insert into private.mochi_cakes_ledger(user_id,request_id,delta,recorded_at)
  values(pg_temp.ident(3),gen_random_uuid(),36,'2027-04-01 09:00+08');
with credited as (
  insert into private.mochi_cakes_ledger(user_id,request_id,delta,recorded_at)
    values(pg_temp.ident(3),gen_random_uuid(),1,'2027-04-01 10:00+08') returning id)
insert into private.mochi_signins select gen_random_uuid(),pg_temp.ident(3),'2027-04-01',id from credited;
select is(private.mochi_cakes_progress(pg_temp.ident(3),'2027-04-01 13:00+08')#>>'{day,remaining}','2',
  'With three left and a consumed login, only a two-Cake milestone fits today');
select is(private.mochi_cakes_progress(pg_temp.ident(3),'2027-04-01 13:00+08')#>>'{week,remaining}','3',
  'A future login may fill the final Cake this week');
select * from finish();
rollback;
