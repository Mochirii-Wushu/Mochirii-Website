-- Dormant proposal. No third-party account, consent or token earns credit.
-- One slot per member and safety review. Any future alternative must use
-- that same slot, with separately approved subject custody and policy.
alter table private.mochi_rollout add column setup_enabled boolean not null default false;
alter table private.mochi_cakes_ledger add column setup_task text,
  add constraint mochi_setup_amount check (setup_task is null or
    (setup_task in ('sign-in','recovery','privacy','sessions') and delta=2
      and reward_id is null and contribution_id is null and corrects_id is null));
create unique index mochi_setup_once on private.mochi_cakes_ledger(user_id,setup_task)
  where setup_task is not null;
create trigger mochi_setup_immutable before update or delete on private.mochi_cakes_ledger
  for each row when (old.setup_task is not null)
  execute function private.mochi_contribution_immutable();

-- Versioned server contract. A parity test pins the public rates and the
-- four non-personal quiz answers in the isolated Website walkthrough.
create function private.mochi_cakes_limits() returns jsonb
language sql immutable security invoker set search_path='' as $$
  select '{"signIn":{"rate":1,"day":1,"week":3,"month":10},"contribution":{"rate":5,"week":2,"month":6},"setup":{"rate":2,"limit":8},"month":40}'::jsonb
$$;
create function private.mochi_setup_answers() returns jsonb
language sql immutable security invoker set search_path='' as $$
  select '{"sign-in":"unique-password","recovery":"private-codes","privacy":"choose-sharing","sessions":"sign-out"}'::jsonb
$$;
revoke all on function private.mochi_cakes_limits(),private.mochi_setup_answers()
  from public,anon,authenticated,service_role;

-- Existing positive credits still consume room after spending or correction.
create or replace function private.mochi_signin_allowed(member_id uuid, event_at timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
  select
    (select count(*) filter (where day_sgt >= date_trunc('week',event_at at time zone 'Asia/Singapore')::date)
           < (private.mochi_cakes_limits()#>>'{signIn,week}')::int
       and count(*) filter (where day_sgt >= date_trunc('month',event_at at time zone 'Asia/Singapore')::date)
           < (private.mochi_cakes_limits()#>>'{signIn,month}')::int
       and coalesce(max(day_sgt) < (event_at at time zone 'Asia/Singapore')::date,true)
       from private.mochi_signins where member=member_id)
    and (select coalesce(sum(delta),0) < (private.mochi_cakes_limits()->>'month')::int
       from private.mochi_cakes_ledger where user_id=member_id and delta>0
       and recorded_at >= date_trunc('month',event_at,'Asia/Singapore'));
$$;

-- Complete owner history, excluding proof, account and request identifiers.
create function private.mochi_owner_history(actor uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'cakes',l.delta,'time',l.recorded_at,
    'rewardId',l.reward_id,'label',case when l.setup_task is not null then 'Account setup'
      when l.corrects_id is not null then 'Mochi Cakes correction'
      else coalesce('Redeemed '||o.name,'Earned Mochi Cakes') end)
    || case when l.setup_task is null then '{}'::jsonb else jsonb_build_object('setupTask',l.setup_task) end
    order by l.id desc),'[]'::jsonb)
  from private.mochi_cakes_ledger l left join private.mochi_cakes_offers o on o.reward_id=l.reward_id
  where l.user_id=actor;
$$;
revoke all on function private.mochi_owner_history(uuid) from public,anon,authenticated,service_role;

create or replace function private.mochi_contribution_capped(
  p_member uuid, p_stamp timestamptz, p_policy private.mochi_contribution_policy
) returns boolean language sql stable security invoker set search_path = ''
as $$
  select count(*) filter (where contribution_id is not null
          and recorded_at >= date_trunc('week',p_stamp,'Asia/Singapore')) >= (p_policy).weekly
    or count(*) filter (where contribution_id is not null
          and recorded_at >= date_trunc('month',p_stamp,'Asia/Singapore')) >= (p_policy).monthly
    or coalesce(sum(delta) filter (where recorded_at >= date_trunc('month',p_stamp,'Asia/Singapore')),0)
          + (p_policy).rate > (private.mochi_cakes_limits()->>'month')::int
  from private.mochi_cakes_ledger
  where user_id = p_member and delta > 0 and recorded_at <= p_stamp;
$$;

create or replace function private.mochi_cakes_progress(actor uuid, stamp timestamptz)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  zone_name constant text := 'Asia/Singapore';
  today date := (stamp at time zone zone_name)::date;
  monday date := date_trunc('week',today::timestamp)::date;
  first_day date := date_trunc('month',today::timestamp)::date;
  resets date[] := array[today+1,monday+7,(first_day+interval '1 month')::date];
  periods text[] := array['day','week','month'];
  limits constant jsonb:=private.mochi_cakes_limits();
  setup_rate constant int:=(limits#>>'{setup,rate}')::int;
  setup_limit constant int:=(limits#>>'{setup,limit}')::int;
  setup_enabled_now boolean;
  completed text[];
  slots int:=0;
  headroom int;
  remaining int;
  earned bigint[];
  week_logins int;
  month_logins int;
  checked_in boolean;
  week_reviews int;
  month_reviews int;
  month_credits bigint;
  total bigint;
  pending int;
  held int;
  pilot_end timestamptz;
  opted boolean;
  policy private.mochi_contribution_policy%rowtype;
  next_day date := today;
  signins int := 0;
  approvals int := 0;
  available int;
  summary jsonb;
begin
  -- Unlinked legacy funds consume monthly headroom but are not proof of earnings.
  select coalesce(sum(l.delta) filter (where l.recorded_at >= first_day::timestamp at time zone zone_name),0),
    coalesce(sum(l.delta) filter (where l.contribution_id is not null or s.credit is not null or l.setup_task is not null),0),
    array[
      coalesce(sum(l.delta) filter (where (l.contribution_id is not null or s.credit is not null or l.setup_task is not null)
        and l.recorded_at >= today::timestamp at time zone zone_name),0),
      coalesce(sum(l.delta) filter (where (l.contribution_id is not null or s.credit is not null or l.setup_task is not null)
        and l.recorded_at >= monday::timestamp at time zone zone_name),0),
      coalesce(sum(l.delta) filter (where (l.contribution_id is not null or s.credit is not null or l.setup_task is not null)
        and l.recorded_at >= first_day::timestamp at time zone zone_name),0)
    ],
    coalesce(array_agg(l.setup_task order by l.id) filter (where l.setup_task is not null),'{}'),
    count(s.credit) filter (where s.day_sgt=today)>0,
    count(s.credit) filter (where s.day_sgt>=monday),
    count(s.credit) filter (where s.day_sgt>=first_day),
    count(l.contribution_id) filter (where l.recorded_at >= monday::timestamp at time zone zone_name),
    count(l.contribution_id) filter (where l.recorded_at >= first_day::timestamp at time zone zone_name)
    into month_credits,total,earned,completed,checked_in,week_logins,month_logins,week_reviews,month_reviews
    from private.mochi_cakes_ledger l
    left join private.mochi_signins s on s.credit=l.id and s.member=actor
    where l.user_id=actor and l.delta>0 and l.recorded_at<=stamp;
  select count(*) filter (where e.state in ('submitted','awaiting-confirmation','appealed')),
         count(*) filter (where e.state='held')
    into pending,held
    from private.mochi_contribution_cases c
    join lateral (select state from private.mochi_contribution_events
      where case_id=c.id order by id desc limit 1) e on true
    where c.recipient=actor;

  select * into policy from private.mochi_contribution_policy
    where enabled and rate=(limits#>>'{contribution,rate}')::int
      and weekly=(limits#>>'{contribution,week}')::int and monthly=(limits#>>'{contribution,month}')::int;
  select r.until_at, c.opted_at<=stamp, r.setup_enabled
    into pilot_end,opted,setup_enabled_now from private.mochi_rollout r cross join private.mochi_controls c
    where r.enabled and r.since<=stamp and stamp<r.until_at
      and c.member=actor and not c.closing and c.suspended_at is null;
  summary:=jsonb_build_object('gross',total,'pending',pending,'held',held);
  if policy.rate is null or pilot_end is null then
    return summary || jsonb_build_object('state','unavailable');
  end if;
  summary:=summary || jsonb_build_object('state',case when opted then 'active' else 'opt-in' end,
    'until',pilot_end,'rate',policy.rate);
  headroom:=greatest(0,(limits->>'month')::int-month_credits);
  if setup_enabled_now then
    if opted then slots:=greatest(0,setup_limit/setup_rate-cardinality(completed)); end if;
    summary:=summary || jsonb_build_object('setup',jsonb_build_object(
      'rate',setup_rate,'limit',setup_limit,'completed',completed,
      'earned',cardinality(completed)*setup_rate,'available',least(slots,headroom/setup_rate)*setup_rate));
  end if;

  -- Determine each source's independent capacity through each reset. A week
  -- can cross a month boundary. In that case approvals and setup may all wait
  -- for next month, while a sign-in must fit on its own day.
  while next_day < greatest(resets[2],resets[3]) loop
    if opted and (next_day::timestamp at time zone zone_name) < pilot_end then
      if next_day>today and extract(isodow from next_day)=1 then
        week_logins:=0;
        week_reviews:=0;
      end if;
      if next_day=resets[3] then
        month_logins:=0;
        month_reviews:=0;
        headroom:=(limits->>'month')::int;
      end if;
      available:=greatest(0,least(policy.weekly-week_reviews,policy.monthly-month_reviews,
        headroom/policy.rate-approvals));
      approvals:=approvals+available;
      week_reviews:=week_reviews+available;
      month_reviews:=month_reviews+available;
      if (next_day>today or not checked_in) and week_logins<(limits#>>'{signIn,week}')::int
        and month_logins<(limits#>>'{signIn,month}')::int and signins<headroom then
        signins:=signins+1;
        week_logins:=week_logins+1;
        month_logins:=month_logins+1;
      end if;
    end if;
    next_day:=next_day+1;
    for i in 1..3 loop
      if next_day=resets[i] then
        -- Credits are indivisible. Enumerate at most 5 × 7 combinations and
        -- fill unused units with sign-ins. Never add competing ceilings.
        select max(amount+least(signins,headroom-amount)) into remaining from (
          select t*setup_rate + a*policy.rate as amount from
            generate_series(0,slots) t cross join generate_series(0,approvals) a
        ) choices where amount<=headroom;
        summary:=summary || jsonb_build_object(periods[i],jsonb_build_object(
          'earned',earned[i],'signIns',signins,'approvals',approvals,'remaining',remaining,
          'resetAt',next_day::timestamp at time zone zone_name));
      end if;
    end loop;
  end loop;
  return summary;
end $$;

-- Called only after the regular authenticated status operation has locked
-- the owner, current verification, controls, session and active receipt.
create function private.mochi_award_setup(actor uuid, opts jsonb, snapshot jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  limits constant jsonb:=private.mochi_cakes_limits();
  amount constant int:=(limits#>>'{setup,rate}')::int;
  task text:=opts->>'task';
  rid uuid;
  prior jsonb;
  issued_at timestamptz:=clock_timestamp();
  credit bigint;
  lifetime bigint;
  balance bigint:=(snapshot->>'balance')::bigint;
begin
  if jsonb_typeof(opts) is distinct from 'object' or octet_length(opts::text)>256
    then return '{"status":"invalid"}'::jsonb; end if;
  if opts-array['task','answer','requestId']<>'{}'::jsonb
     or jsonb_typeof(opts->'task') is distinct from 'string'
     or jsonb_typeof(opts->'answer') is distinct from 'string'
     or private.mochi_setup_answers()->>task is distinct from opts->>'answer'
     or coalesce(opts->>'requestId','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  then return '{"status":"invalid"}'::jsonb; end if;
  if not exists(select from private.mochi_rollout where enabled and setup_enabled
      and since<=issued_at and issued_at<until_at) then return '{"status":"disabled"}'::jsonb; end if;
  if snapshot->'opted' is distinct from 'true'::jsonb or not exists(
    select from private.mochi_controls where member=actor and opted_at<=issued_at
      and not closing and suspended_at is null)
    then return '{"status":"denied"}'::jsonb; end if;
  rid:=(opts->>'requestId')::uuid;
  select payload into prior from private.mochi_cakes_requests where user_id=actor and request_id=rid;
  if found then
    if prior=jsonb_build_array('setup',task) then return snapshot; end if;
    return '{"status":"conflict"}'::jsonb;
  end if;
  if exists(select from private.mochi_cakes_ledger where user_id=actor and (setup_task=task or request_id=rid))
    then return '{"status":"conflict"}'::jsonb; end if;
  select coalesce(sum(delta) filter (where recorded_at>=date_trunc('month',issued_at,'Asia/Singapore')),0),
         coalesce(sum(delta) filter (where setup_task is not null),0)
    into credit,lifetime from private.mochi_cakes_ledger where user_id=actor and delta>0;
  if lifetime+amount>(limits#>>'{setup,limit}')::int or credit+amount>(limits->>'month')::int
    then return '{"status":"limit"}'::jsonb; end if;
  if balance is null or balance<0 or balance>9007199254740991-amount then
    raise exception 'Invalid wallet balance.' using errcode='22003';
  end if;
  insert into private.mochi_cakes_requests(user_id,request_id,payload,status)
    values(actor,rid,jsonb_build_array('setup',task),'ok');
  insert into private.mochi_cakes_ledger(user_id,request_id,delta,recorded_at,setup_task)
    values(actor,rid,amount,issued_at,task);
  return jsonb_set(snapshot,'{balance}',to_jsonb(balance+amount));
end $$;
revoke all on function private.mochi_award_setup(uuid,jsonb,jsonb)
  from public,anon,authenticated,service_role;

create or replace function public.mochi_member_v1(actor uuid, receipt_id uuid, op text, opts jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  candidate text;
  result jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  if opts ? 'handle' then
    candidate := opts->>'handle';
    if jsonb_typeof(opts->'handle') is distinct from 'string' or not private.mochi_valid_handle(candidate)
      or op not in ('share','view') or (op='share' and opts->'sharing' is distinct from 'true'::jsonb)
      or (op='view' and opts - 'handle' <> '{}'::jsonb)
      then return '{"status":"invalid"}'::jsonb; end if;
    if op='view' then
      opts := jsonb_build_object('link',coalesce(private.mochi_lookup_link(candidate), gen_random_uuid()));
    else
      opts := opts - 'handle';
    end if;
  end if;
  if op='setup' then
    result := private.mochi_member_v1(actor,receipt_id,'status','{}');
    if result->>'status'='ok' and result ? 'balance' then
      result := private.mochi_award_setup(actor,opts,result);
    end if;
  else
    result := private.mochi_member_v1(actor,receipt_id,op,opts);
  end if;
  if result->>'status' = 'ok' and result ? 'balance' then
    result := private.mochi_profile_address(actor, candidate, result);
    result := jsonb_set(result,'{history}',private.mochi_owner_history(actor));
    result := result || jsonb_build_object('progress',private.mochi_cakes_progress(actor,clock_timestamp()));
  end if;
  return result;
exception when unique_violation then
  if candidate is null then raise; end if;
  return '{"status":"handle-unavailable"}'::jsonb;
end $$;

create or replace function public.mochi_cakes_v2(
  p_user_id uuid, p_operation text, p_request_id uuid default null,
  p_reward_id text default null, p_slot text default null, p_enabled boolean default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  perform id from public.member_profiles where id=p_user_id for update;
  if exists(select from private.mochi_controls where member=p_user_id and (closing or suspended_at is not null))
    then return '{"status":"session-required"}'::jsonb; end if;
  result:=public.mochi_cakes_v1(p_user_id,p_operation,p_request_id,p_reward_id,p_slot,p_enabled);
  if result->>'status'='ok' then
    result:=jsonb_set(result,'{account,ledger}',private.mochi_owner_history(p_user_id));
    result:=jsonb_set(result,'{account,progress}',private.mochi_cakes_progress(p_user_id,clock_timestamp()));
  end if;
  return result;
end $$;

-- Preserve the closure audit category without storing task, identity or answers.
alter table private.mochi_detached drop constraint mochi_detached_event_check,
  add constraint mochi_detached_event_check check (event in ('login','contribution','correction','reward','setup'));
create or replace function private.mochi_prepare_closure(actor uuid) returns text language plpgsql security invoker set search_path='' as $$
declare subject_key text := encode(sha256(convert_to(actor::text,'UTF8')),'hex');
begin
  perform id from public.member_profiles where id=actor for update;
  if not exists(select from private.mochi_controls where member=actor and closing and suspended_at is not null)
     or exists(select from private.mochi_receipts where member=actor) then return 'denied'; end if;
  if exists(select from storage.objects where owner_id=actor::text or owner=actor) then return 'storage-hold'; end if;
  if exists(select from private.mochi_evidence where recipient=actor and frozen) then return 'dispute-hold'; end if;
  insert into private.mochi_detached(subject,day_sgt,amount,event,seq,corrects)
    select subject_key,(recorded_at at time zone 'Asia/Singapore')::date,delta,
      case when corrects_id is not null then 'correction' when reward_id is not null then 'reward'
           when setup_task is not null then 'setup' when contribution_id is null then 'login' else 'contribution' end, id,corrects_id
    from private.mochi_cakes_ledger where user_id=actor on conflict do nothing;
  return 'closure-prepared'; -- separate, approved Auth and Storage operations are still required
end $$;
