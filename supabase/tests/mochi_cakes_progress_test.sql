begin;
select plan(34);
set local timezone='America/Los_Angeles';
set local "request.jwt.claim.role"='service_role';
create function pg_temp.actor(n int) returns uuid language sql immutable as $$
  select ('7a550000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
$$;
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
  select pg_temp.actor(n),'authenticated','authenticated','progress-'||n||'@example.invalid','',now(),now(),now()
    from generate_series(1,3) n;
update public.member_profiles set member_status='active'
  where id in (pg_temp.actor(1),pg_temp.actor(2),pg_temp.actor(3));
insert into public.member_verifications(user_id,gallery_access_status,gallery_access_verified_at)
  select pg_temp.actor(n),'approved',now() from generate_series(1,3) n;
insert into private.mochi_controls(member) select pg_temp.actor(n) from generate_series(1,3) n;
create function pg_temp.progress(at_time timestamptz default '2027-01-04 13:00+08') returns jsonb language sql as $$
  select private.mochi_cakes_progress(pg_temp.actor(1),at_time);
$$;
create function pg_temp.credit(day_sgt date, login boolean) returns void language plpgsql as $$
declare
  owner_id uuid:=pg_temp.actor(1);
  award_id bigint;
  case_id uuid;
begin
  if not login then
    insert into private.mochi_contribution_cases(reference,kind,recipient,registrar)
      values(upper(gen_random_uuid()::text),'guide',owner_id,pg_temp.actor(2)) returning id into case_id;
  end if;
  insert into private.mochi_cakes_ledger(user_id,request_id,contribution_id,delta,recorded_at)
    values(owner_id,gen_random_uuid(),case_id,case when login then 1 else 5 end,
           (day_sgt+time '12:00') at time zone 'Asia/Singapore') returning id into award_id;
  if login then
    insert into private.mochi_signins values(gen_random_uuid(),owner_id,day_sgt,award_id);
  end if;
end $$;

select ok(not exists(select from unnest(array['authenticated','anon','service_role']) u
  where has_function_privilege(u,'private.mochi_cakes_progress(uuid,timestamptz)','execute')),
  'No API role can choose a progress owner or clock');
select ok(has_function_privilege('service_role','public.mochi_cakes_v2(uuid,text,uuid,text,text,boolean)','execute')
  and not has_function_privilege('authenticated','public.mochi_cakes_v2(uuid,text,uuid,text,text,boolean)','execute')
  and not has_function_privilege('anon','public.mochi_cakes_v2(uuid,text,uuid,text,text,boolean)','execute'),
  'Only the verified service can invoke the combined wallet');
set local "request.jwt.claim.role"='authenticated';
select throws_ok($$select public.mochi_cakes_v2(pg_temp.actor(1),'read')$$,'42501',null,'Spoofed actors denied');
set local "request.jwt.claim.role"='service_role';
select is(pg_temp.progress()->>'state','unavailable','No rates or windows activated during migration');
insert into private.mochi_rollout(enabled,since,until_at)
  values(true,'2027-01-04 00:00+08','2027-02-02 12:00+08');
insert into private.mochi_contribution_policy(enabled,rate,weekly,monthly) values(true,5,2,6);
select is(pg_temp.progress()->>'state','opt-in','No participation implied');
select is(pg_temp.progress()#>>'{day,signIns}','0','No potential credit before consent');
update private.mochi_controls set opted_at='2027-01-04 00:00+08' where member=pg_temp.actor(1);
select is(pg_temp.progress()#>>'{day,signIns}','1','One sign-in today');
select is(pg_temp.progress()#>>'{day,approvals}','2','Two approvals can fit on a single day');
select is(pg_temp.progress()#>>'{week,signIns}','3','Monday-start week has three available days');
select is(pg_temp.progress()#>>'{month,signIns}','10','Month has ten available days');
select is(pg_temp.progress()#>>'{month,approvals}','6','Month has six available approvals');
select is((pg_temp.progress()#>>'{day,resetAt}')::timestamptz,'2027-01-04 16:00+00'::timestamptz,
  'Midnight UTC+8 independent of database timezone');
select is((pg_temp.progress()#>>'{week,resetAt}')::timestamptz,'2027-01-10 16:00+00'::timestamptz,'Week resets Monday');
select is((pg_temp.progress()#>>'{month,resetAt}')::timestamptz,'2027-01-31 16:00+00'::timestamptz,'First of month');
select is(pg_temp.progress('2027-01-31 15:59:59+00')#>>'{month,signIns}','1','Only one sign-in day remains before February');
select is(pg_temp.progress('2027-01-31 16:00:00+00')#>>'{month,signIns}','2','Pilot ends part-way through Tuesday');
select is(pg_temp.progress('2027-02-02 12:00+08')->>'state','unavailable','Pilot end is exclusive');

do $$begin
  for i in 0..2 loop
    for j in 0..2 loop perform pg_temp.credit('2027-01-04'::date+7*i+j,true); end loop;
    for j in 0..1 loop perform pg_temp.credit('2027-01-04'::date+7*i,false); end loop;
  end loop;
  perform pg_temp.credit('2027-01-25',true);
end $$;
insert into private.mochi_cakes_ledger(user_id,request_id,contribution_id,corrects_id,delta,recorded_at)
  select user_id,gen_random_uuid(),contribution_id,id,-5,'2027-01-25 13:00+08' from private.mochi_cakes_ledger
    where user_id=pg_temp.actor(1) and contribution_id is not null order by id limit 1;
select is(pg_temp.progress('2027-01-25 14:00+08')#>>'{month,earned}','40','Gross preserves the corrected approval');
select is(pg_temp.progress('2027-01-25 14:00+08')#>>'{month,approvals}','0','Correction does not restore an approval');
select is(pg_temp.progress('2027-01-25 14:00+08')#>>'{week,signIns}','0','Monthly cap blocks further weekly sign-ins');
select is(pg_temp.progress('2027-01-25 14:00+08')#>>'{day,earned}','1','Only positive credits count today');

-- A month ending on Wednesday leaves four days in the same week. Capping a
-- month must not hide Thursday's new quota or erase weekly usage.
update private.mochi_rollout set since='2027-03-03 00:00+08',until_at='2027-04-01 23:00+08';
do $$begin
  for i in 0..2 loop
    for j in 0..2 loop perform pg_temp.credit('2027-03-08'::date+7*i+j,true); end loop;
    for j in 0..1 loop perform pg_temp.credit('2027-03-08'::date+7*i,false); end loop;
  end loop;
  perform pg_temp.credit('2027-03-29',true);
end $$;
select is(pg_temp.progress('2027-03-31 15:59+00')#>>'{week,signIns}','1','One future day in the same week after the monthly reset');
select is(pg_temp.progress('2027-03-31 15:59+00')#>>'{week,approvals}','2','New month permits two approvals before the pilot ends');
select is(pg_temp.progress('2027-03-31 16:00+00')#>>'{week,earned}','1','Monday credit stays in this week');
select is(pg_temp.progress('2027-03-31 16:00+00')#>>'{month,earned}','0','April starts with no earned credit');

-- A fresh owner has no previous grants. Unlinked fixture credits eat into
-- the gross cap, but are not presented as verified earnings.
insert into private.mochi_cakes_ledger(user_id,request_id,delta,recorded_at)
  values(pg_temp.actor(2),gen_random_uuid(),36,'2027-03-30 12:00+08');
select ok(private.mochi_contribution_capped(pg_temp.actor(2),'2027-03-31 12:00+08',
  (select p from private.mochi_contribution_policy p)),'Cannot approve a partial award over 40');
select is(private.mochi_cakes_progress(pg_temp.actor(2),'2027-03-31 12:00+08')->>'gross','0',
  'Unlinked funds are not verified earnings');
select is(private.mochi_cakes_progress(pg_temp.actor(2),'2027-03-31 12:00+08')#>>'{month,earned}','0',
  'Period totals exclude unlinked funds too');
insert into private.mochi_contribution_events(case_id,actor,operation,state,reason)
  select id,pg_temp.actor(2),'correct','held','error' from private.mochi_contribution_cases
    where recipient=pg_temp.actor(1) order by id limit 1;
insert into private.mochi_contribution_events(case_id,actor,operation,state)
  select id,pg_temp.actor(1),'submit','submitted' from private.mochi_contribution_cases
    where recipient=pg_temp.actor(1) order by id desc limit 1;
select is(pg_temp.progress('2027-03-31 12:00+08')->>'held','1','Held corrections visible to the owner only');
select is(pg_temp.progress('2027-03-31 12:00+08')->>'pending','1','Pending work is separate from earnings');
select is(private.mochi_cakes_progress(pg_temp.actor(3),'2027-03-31 12:00+08')->>'held','0',
  'No held activity disclosed to another owner');
select is(public.mochi_cakes_v2(pg_temp.actor(3),'read')#>>'{account,progress,gross}','0','Another owner sees zero');
select is(public.mochi_cakes_v2(pg_temp.actor(3),'redeem',gen_random_uuid(),'rice-stamp')->>'status',
  'insufficient','No other owner can spend those credits');
update private.mochi_controls set suspended_at=now() where member=pg_temp.actor(3);
select is(public.mochi_cakes_v2(pg_temp.actor(3),'read'),'{"status":"session-required"}'::jsonb,
  'Suspension hides history and balance');
select * from finish();
rollback;
