begin;
select plan(108);

-- Opaque synthetic identities and references only. All state rolls back.
create function pg_temp.member_id(n integer) returns uuid language sql immutable as $$
  select ('7a540000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid;
$$;
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
select pg_temp.member_id(n),'authenticated','authenticated','member-' || n || '@example.invalid','',now(),now(),now()
from generate_series(1,9) n;
update public.member_profiles set member_status = 'active'
where id in (select pg_temp.member_id(n) from generate_series(1,9) n);
insert into public.member_verifications(user_id,gallery_access_status,gallery_access_verified_at)
select pg_temp.member_id(n),'approved',now() from generate_series(1,9) n;
set local "request.jwt.claim.role" = 'service_role';

create function pg_temp.overview(n integer) returns jsonb language sql as $$
  select public.mochi_contributions_v1(pg_temp.member_id(n),'status');
$$;
create function pg_temp.register_case(n integer, ref text, category text, recipient integer, witness integer default null)
returns text language sql as $$
  select public.mochi_contributions_v1(pg_temp.member_id(n),'register',jsonb_strip_nulls(jsonb_build_object(
    'reference',ref,'kind',category,
    'memberKey',(select member_key from private.mochi_contribution_members where user_id=pg_temp.member_id(recipient)),
    'witnessKey',(select member_key from private.mochi_contribution_members where user_id=pg_temp.member_id(witness))
  )))->>'status';
$$;
create function pg_temp.act(n integer, op text, ref text, reason text default null)
returns text language sql as $$
  select public.mochi_contributions_v1(pg_temp.member_id(n),op,jsonb_strip_nulls(jsonb_build_object(
    'id',(select id from private.mochi_contribution_cases where reference=ref),'reason',reason
  )))->>'status';
$$;
create function pg_temp.case_view(n integer, ref text) returns jsonb language sql as $$
  select item from jsonb_array_elements(pg_temp.overview(n)->'cases') item where item->>'reference'=ref;
$$;
create function pg_temp.balance(n integer) returns integer language sql as $$
  select (public.mochi_cakes_v1(pg_temp.member_id(n),'read') #>> '{account,balance}')::integer;
$$;

select ok((select count(*) from pg_class where relnamespace='private'::regnamespace
  and relname like 'mochi_contribution_%' and relkind='r' and relrowsecurity)=5,
  'All contribution tables enforce RLS');
select ok(not exists (select 1 from pg_class c cross join unnest(array['anon','authenticated','service_role']) as api(role_name)
  where c.relnamespace='private'::regnamespace and c.relname like 'mochi_contribution_%' and c.relkind='r'
    and has_table_privilege(api.role_name,c.oid,'select,insert,update,delete,truncate')),
  'No API actor can change the registry or policy directly');
select ok(has_function_privilege('service_role','public.mochi_contributions_v1(uuid,text,jsonb)','execute')
  and not has_function_privilege('anon','public.mochi_contributions_v1(uuid,text,jsonb)','execute')
  and not has_function_privilege('authenticated','public.mochi_contributions_v1(uuid,text,jsonb)','execute'),
  'Only the service can invoke the contribution endpoint');
set local "request.jwt.claim.role" = 'authenticated';
select throws_ok($$select pg_temp.overview(1)$$,'42501',null,'A spoofed actor cannot invoke the RPC');
set local "request.jwt.claim.role" = 'service_role';
select is(pg_temp.overview(1)->>'status','disabled','An unconfigured policy fails closed');
insert into private.mochi_contribution_policy(singleton,enabled,rate,weekly,monthly) values(true,false,5,2,6);
select is(pg_temp.overview(1)->>'status','disabled','A disabled policy fails closed');
select throws_ok($$update private.mochi_contribution_policy set rate=0$$,'23514',null,'Zero award policy is invalid');
select throws_ok($$update private.mochi_contribution_policy set weekly=7$$,'23514',null,'Invalid weekly cap is rejected');
update private.mochi_contribution_policy set enabled=true;
insert into private.mochi_contribution_roles(user_id,role) values
  (pg_temp.member_id(1),'registrar'),(pg_temp.member_id(1),'reviewer'),
  (pg_temp.member_id(2),'reviewer'),(pg_temp.member_id(2),'corrector'),
  (pg_temp.member_id(3),'reviewer'),(pg_temp.member_id(4),'corrector'),
  (pg_temp.member_id(6),'newcomer'),(pg_temp.member_id(7),'reviewer');
select is(pg_temp.overview(5)->>'status','ok','A verified account can get its own reference');
select is(pg_temp.overview(5)->'policy','{"rate":5,"weekly":2,"monthly":6}'::jsonb,'The configured rate and caps are visible');
select is(pg_temp.overview(5)->'cases','[]'::jsonb,'New accounts start with no claims');
select ok(not (pg_temp.overview(5) ? 'audit'),'Ordinary members cannot see the audit');
select is(pg_temp.balance(5),0,'Opening a contribution account does not grant funds');
select is((select count(pg_temp.overview(n)) from generate_series(1,9) n),9::bigint,'Member references are available to eligible participants');
select ok(pg_temp.overview(5)->>'memberKey' <> pg_temp.member_id(5)::text,'The reference is not the user ID');
select is(public.mochi_contributions_v1(pg_temp.member_id(5),'status','{"actor":"other"}')->>'status',
  'invalid','Unexpected fields cannot override the session');
select is(public.mochi_contributions_v1(pg_temp.member_id(2),'approve','{"amount":1000}')->>'status',
  'invalid','A caller cannot choose the award amount');
select is(pg_temp.register_case(5,'GUIDE-01','guide',8),'denied','Registration requires an assigned role');
select is(pg_temp.register_case(1,'GUIDE-01','guide',1),'denied','A registrar cannot register their own work');
select is(pg_temp.register_case(1,'GUIDE-01','guide',5),'ok','A registrar can bind a guide to its contributor');
select is(pg_temp.register_case(1,'GUIDE-01','guide',5),'ok','An exact registration retry is idempotent');
select is(pg_temp.register_case(1,'GUIDE-01','translation',5),'conflict','Changing the category cannot duplicate evidence');
select is(pg_temp.register_case(1,'GUIDE-01','guide',8),'conflict','An existing reference cannot be reassigned');
select is(pg_temp.case_view(5,'GUIDE-01')->>'state','registered','The member has a claim to submit');
select ok(pg_temp.case_view(8,'GUIDE-01') is null,'Other members cannot inspect a claim');
select ok(not (pg_temp.case_view(5,'GUIDE-01') ?| array['recipient','registrar','witness','user_id','email','balance']),
  'A claim is free of raw identifiers and private wallet data');
select throws_ok($$update private.mochi_contribution_cases set kind='translation' where reference='GUIDE-01'$$,
  '55000',null,'Evidence cannot be edited in place');
select throws_ok($$delete from private.mochi_contribution_cases where reference='GUIDE-01'$$,
  '55000',null,'Evidence cannot be removed to recycle its ID');
select is(pg_temp.act(2,'approve','GUIDE-01'),'conflict','Unsubmitted work cannot be awarded');
select is(pg_temp.act(8,'submit','GUIDE-01'),'denied','Only the assigned member can submit');
select is(pg_temp.act(5,'submit','GUIDE-01'),'ok','The assigned member submits the guide');
select is(pg_temp.act(5,'submit','GUIDE-01'),'ok','A repeated submission is harmless');
select is(pg_temp.act(1,'approve','GUIDE-01'),'denied','The registering leader cannot approve their own record');
select is(pg_temp.act(4,'approve','GUIDE-01'),'denied','A correction role alone cannot issue credits');
select is(pg_temp.act(2,'approve','GUIDE-01'),'ok','An independent reviewer awards the guide');
select is(pg_temp.act(2,'approve','GUIDE-01'),'ok','Approval replay is idempotent');
select is(pg_temp.act(3,'approve','GUIDE-01'),'conflict','A competing reviewer cannot award a second time');
select is(pg_temp.balance(5),5,'The award is exactly the configured rate');
select is(pg_temp.case_view(5,'GUIDE-01')->>'cakes','5','Member history shows the award');
select is(public.mochi_cakes_v1(pg_temp.member_id(5),'redeem',
  (select id from private.mochi_contribution_cases where reference='GUIDE-01'),'tea-toast')->>'status','conflict',
  'The contribution reserves the wallet request ID');
select is(pg_temp.act(2,'correct','GUIDE-01','error'),'denied','The approving reviewer cannot reverse their own decision');
select is(pg_temp.act(3,'correct','GUIDE-01','error'),'denied','A reviewer without correction authority is denied');
select is(pg_temp.act(4,'correct','GUIDE-01','error'),'ok','An independent corrector can reverse an unspent credit');
select is(pg_temp.act(4,'correct','GUIDE-01','error'),'ok','Correction replay is harmless');
select is(pg_temp.act(4,'correct','GUIDE-01','duplicate'),'conflict','A repeated correction with a different reason is rejected');
select is(pg_temp.balance(5),0,'Correction conserves the account balance');
select is(pg_temp.case_view(5,'GUIDE-01')->>'correction','-5','Owner sees the compensating entry');
select is(public.mochi_cakes_v1(pg_temp.member_id(5),'read') #>> '{account,ledger,0,label}',
  'Mochi Cakes correction','Wallet history distinguishes a correction from a grant');
select is((select count(*) from private.mochi_cakes_ledger d join private.mochi_cakes_ledger c on c.id=d.corrects_id
  where d.delta=-c.delta and d.contribution_id=c.contribution_id and d.user_id=c.user_id),1::bigint,
  'One and only one compensation links the same owner and original award');
select throws_ok($$update private.mochi_contribution_events set state='denied'$$,'55000',null,
  'The decision record is append-only');

select is(pg_temp.register_case(1,'MENTOR-1','mentoring',5),'invalid','Mentoring requires a named witness');
select is(pg_temp.register_case(1,'MENTOR-1','mentoring',5,8),'denied','Only a designated newcomer can confirm help');
select is(pg_temp.register_case(1,'MENTOR-1','mentoring',5,6),'ok','A second member is assigned as witness');
select is(pg_temp.act(5,'submit','MENTOR-1'),'ok','The member submits the mentoring reference');
select is(pg_temp.case_view(5,'MENTOR-1')->>'state','awaiting-confirmation','Mentoring is pending confirmation');
select is(pg_temp.act(2,'approve','MENTOR-1'),'conflict','A leader cannot skip confirmation');
select is(pg_temp.act(5,'confirm','MENTOR-1'),'denied','The contributor cannot confirm their own work');
select is(pg_temp.act(6,'confirm','MENTOR-1'),'ok','The newcomer confirms help');
select is(pg_temp.act(2,'deny','MENTOR-1','unverified'),'ok','A reviewer may decline with a reason');
select is(pg_temp.case_view(5,'MENTOR-1')->>'reason','unverified','The member can see the decision reason');
select is(pg_temp.act(8,'appeal','MENTOR-1'),'denied','Only the contributor can appeal');
select is(pg_temp.act(5,'appeal','MENTOR-1'),'ok','An appeal goes back for review');
select is(pg_temp.case_view(3,'MENTOR-1')->>'reason','unverified','Appeal reviewer sees the denial reason');
select is(pg_temp.act(2,'approve','MENTOR-1'),'denied','The original reviewer cannot resolve their own appeal');
select is(pg_temp.act(3,'approve','MENTOR-1'),'ok','Another reviewer resolves the appeal');
select ok(not (pg_temp.case_view(5,'MENTOR-1') ? 'reason'),'Overturned denial is not the current reason');
select is(pg_temp.case_view(2,'MENTOR-1')->'actions','[]'::jsonb,'A prior reviewer has no correction action');
select is(pg_temp.act(2,'correct','MENTOR-1','error'),'denied','The denying reviewer cannot reverse an appeal');
delete from private.mochi_contribution_roles where user_id in (pg_temp.member_id(1),pg_temp.member_id(6));
select ok(pg_temp.case_view(1,'MENTOR-1') is null,'Former registrar cannot read another member’s case');
select ok(pg_temp.case_view(6,'MENTOR-1') is null,'Former witness cannot read another member’s case');
select is(pg_temp.case_view(5,'MENTOR-1')->>'state','awarded','The recipient retains their own history');
insert into private.mochi_contribution_roles(user_id,role) values
  (pg_temp.member_id(1),'registrar'),(pg_temp.member_id(1),'reviewer'),(pg_temp.member_id(6),'newcomer');
select is(pg_temp.balance(5),5,'The appeal grants one credit');
select is(pg_temp.register_case(1,'GUIDE-02','translation',5),'ok','Translation is eligible for review');
select is(pg_temp.act(5,'submit','GUIDE-02'),'ok','The translation is submitted');
select is(pg_temp.act(3,'approve','GUIDE-02'),'limit','Correction does not restore weekly capacity');
select is(pg_temp.balance(5),5,'A capped award leaves the balance untouched');
select is(public.mochi_cakes_v1(pg_temp.member_id(5),'redeem',gen_random_uuid(),'lantern-guide')->>'status',
  'ok','The recipient can spend the awarded credit');
select is(pg_temp.balance(5),0,'The purchase consumes the credit');
select is(pg_temp.act(4,'correct','MENTOR-1','duplicate'),'ok','A spent award enters review');
select is(pg_temp.case_view(5,'MENTOR-1')->>'state','held','A spent credit cannot be reversed');
select is(pg_temp.act(4,'correct','MENTOR-1','duplicate'),'ok','A repeated hold does not create another decision');
select is(pg_temp.balance(5),0,'The held credit does not create a negative balance');
select is(public.mochi_cakes_v1(pg_temp.member_id(5),'read') #>> '{account,owned,0}',
  'lantern-guide','A hold preserves the reward');
select is(pg_temp.overview(4)->'audit',
  '{"issued":10,"redeemed":5,"corrected":5,"balance":0,"holds":1,"unlinked":0}'::jsonb,
  'The leader report reconciles original awards, redemptions, corrections and holds');

select is(pg_temp.register_case(1,'EVENT-01','event-support',8),'ok','A completed event task can be registered');
select is(pg_temp.act(8,'submit','EVENT-01'),'ok','The member submits event support');
select is(pg_temp.act(3,'deny','EVENT-01','ineligible'),'ok','A reviewer records a denial');
select is(pg_temp.act(8,'appeal','EVENT-01'),'ok','The contributor appeals the decision');
select is(pg_temp.act(2,'deny','EVENT-01','ineligible'),'ok','A different reviewer may deny the appeal');
select is(pg_temp.case_view(8,'EVENT-01')->>'state','declined','The second denial is terminal');
select is(pg_temp.act(3,'approve','EVENT-01'),'denied','The original reviewer cannot override a decision');
select is(pg_temp.balance(8),0,'No denied claim generates value');
select is(pg_temp.register_case(1,'ACCESS-1','accessibility',7),'ok','Accessibility work can be recorded');
select is(pg_temp.act(7,'submit','ACCESS-1'),'ok','A reviewer may submit their own work');
select is(pg_temp.act(7,'approve','ACCESS-1'),'denied','A reviewer cannot award themselves');
update public.member_profiles set member_status='suspended' where id=pg_temp.member_id(7);
select is(pg_temp.act(2,'approve','ACCESS-1'),'denied','An inactive recipient cannot receive an award');
select is(pg_temp.overview(7)->>'status','session-required','A suspended member loses access');
update public.member_profiles set member_status='active' where id=pg_temp.member_id(7);
update public.member_verifications set gallery_access_status='revoked' where user_id=pg_temp.member_id(2);
select is(pg_temp.act(2,'approve','ACCESS-1'),'session-required','Revoked reviewers cannot decide pending claims');
update public.member_verifications set gallery_access_status='approved' where user_id=pg_temp.member_id(2);
update auth.users set banned_until=now()+interval '1 hour' where id=pg_temp.member_id(2);
select is(pg_temp.act(2,'approve','ACCESS-1'),'session-required','Blocked accounts cannot review work');
update auth.users set banned_until=null where id=pg_temp.member_id(2);
delete from private.mochi_contribution_roles where user_id=pg_temp.member_id(2) and role='reviewer';
select is(pg_temp.act(2,'approve','ACCESS-1'),'denied','A removed review assignment takes effect immediately');
select is(pg_temp.act(3,'approve','ACCESS-1'),'ok','A current reviewer may proceed');
select is(pg_temp.balance(7),5,'One award is made after verification');

-- Fixture-only timestamps straddle midnight SGT. Test the server's date
-- helper directly so the public RPC never accepts a client-supplied clock.
update private.mochi_cakes_ledger set recorded_at='2026-05-31 15:59:59+00'
  where user_id=pg_temp.member_id(5) and delta > 0;
select ok(private.mochi_contribution_capped(pg_temp.member_id(5),'2026-05-31 15:59:59+00',
  (select p from private.mochi_contribution_policy p)),'Two approvals reach the cap before Monday in Singapore');
select ok(not private.mochi_contribution_capped(pg_temp.member_id(5),'2026-05-31 16:00:00+00',
  (select p from private.mochi_contribution_policy p)),'Singapore Monday and a new month reset the cap at midnight');
update private.mochi_contribution_policy set monthly=2;
update private.mochi_cakes_ledger set recorded_at='2026-06-07 15:59:59+00'
  where user_id=pg_temp.member_id(5) and delta > 0;
select ok(private.mochi_contribution_capped(pg_temp.member_id(5),'2026-06-07 16:00:00+00',
  (select p from private.mochi_contribution_policy p)),'The monthly limit still applies after the weekly reset');
select ok(not private.mochi_contribution_capped(pg_temp.member_id(5),'2026-06-30 16:00:00+00',
  (select p from private.mochi_contribution_policy p)),'The monthly limit resets at Singapore midnight');
update private.mochi_contribution_policy set enabled=false;
select is(pg_temp.act(3,'approve','GUIDE-02'),'disabled','Turning the policy off prevents further grants');
select is(pg_temp.balance(5),0,'Disabling earning leaves existing wallet history intact');

select * from finish();
rollback;
