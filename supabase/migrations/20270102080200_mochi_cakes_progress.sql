-- Keep issuance and the allowance projection consistent even with an older
-- unlinked credit. Debits and corrections never reopen an earning slot.
create or replace function private.mochi_contribution_capped(
  p_member uuid, p_stamp timestamptz, p_policy private.mochi_contribution_policy
) returns boolean language sql stable security invoker set search_path = ''
as $$
  select count(*) filter (where contribution_id is not null
          and recorded_at >= date_trunc('week',p_stamp,'Asia/Singapore')) >= (p_policy).weekly
    or count(*) filter (where contribution_id is not null
          and recorded_at >= date_trunc('month',p_stamp,'Asia/Singapore')) >= (p_policy).monthly
    or coalesce(sum(delta) filter (where recorded_at >= date_trunc('month',p_stamp,'Asia/Singapore')),0)
          + (p_policy).rate > 40
  from private.mochi_cakes_ledger
  where user_id = p_member and delta > 0 and recorded_at <= p_stamp;
$$;

-- Called only after the member check, under the wallet's existing owner lock.
-- Never infer lifetime credit from the 50 most recent transactions.
create function private.mochi_cakes_progress(actor uuid, stamp timestamptz)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  zone_name constant text := 'Asia/Singapore';
  today date := (stamp at time zone zone_name)::date;
  monday date := date_trunc('week',today::timestamp)::date;
  first_day date := date_trunc('month',today::timestamp)::date;
  resets date[] := array[today+1,monday+7,(first_day+interval '1 month')::date];
  periods text[] := array['day','week','month'];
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
    coalesce(sum(l.delta) filter (where l.contribution_id is not null or s.credit is not null),0),
    array[
      coalesce(sum(l.delta) filter (where (l.contribution_id is not null or s.credit is not null)
        and l.recorded_at >= today::timestamp at time zone zone_name),0),
      coalesce(sum(l.delta) filter (where (l.contribution_id is not null or s.credit is not null)
        and l.recorded_at >= monday::timestamp at time zone zone_name),0),
      coalesce(sum(l.delta) filter (where (l.contribution_id is not null or s.credit is not null)
        and l.recorded_at >= first_day::timestamp at time zone zone_name),0)
    ],
    count(s.credit) filter (where s.day_sgt=today)>0,
    count(s.credit) filter (where s.day_sgt>=monday),
    count(s.credit) filter (where s.day_sgt>=first_day),
    count(l.contribution_id) filter (where l.recorded_at >= monday::timestamp at time zone zone_name),
    count(l.contribution_id) filter (where l.recorded_at >= first_day::timestamp at time zone zone_name)
    into month_credits,total,earned,checked_in,week_logins,month_logins,week_reviews,month_reviews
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
    where enabled and rate=5 and weekly=2 and monthly=6;
  select r.until_at, c.opted_at<=stamp
    into pilot_end,opted from private.mochi_rollout r cross join private.mochi_controls c
    where r.enabled and r.since<=stamp and stamp<r.until_at
      and c.member=actor and not c.closing and c.suspended_at is null;
  summary:=jsonb_build_object('gross',total,'pending',pending,'held',held);
  if policy.rate is null or pilot_end is null then
    return summary || jsonb_build_object('state','unavailable');
  end if;
  summary:=summary || jsonb_build_object('state',case when opted then 'active' else 'opt-in' end,
    'until',pilot_end,'rate',policy.rate);

  -- Walk at most one calendar month. A month can change mid-week and a
  -- Monday can start a new quota before month-end. Only a sign-in needs a
  -- separate day. Count whole approvals first, then use any remaining units.
  while next_day < greatest(resets[2],resets[3]) loop
    if opted and (next_day::timestamp at time zone zone_name) < pilot_end then
      if next_day>today and extract(isodow from next_day)=1 then
        week_logins:=0;
        week_reviews:=0;
      end if;
      if next_day=resets[3] then
        month_logins:=0;
        month_reviews:=0;
        month_credits:=0;
      end if;
      available:=greatest(0,least(policy.weekly-week_reviews,policy.monthly-month_reviews,
        (40-month_credits)/policy.rate));
      approvals:=approvals+available;
      week_reviews:=week_reviews+available;
      month_reviews:=month_reviews+available;
      month_credits:=month_credits+available*policy.rate;
      if (next_day>today or not checked_in) and week_logins<3 and month_logins<10 and month_credits<40 then
        signins:=signins+1;
        week_logins:=week_logins+1;
        month_logins:=month_logins+1;
        month_credits:=month_credits+1;
      end if;
    end if;
    next_day:=next_day+1;
    for i in 1..3 loop
      if next_day=resets[i] then
        summary:=summary || jsonb_build_object(periods[i],jsonb_build_object(
          'earned',earned[i],'signIns',signins,'approvals',approvals,
          'resetAt',next_day::timestamp at time zone zone_name));
      end if;
    end loop;
  end loop;
  return summary;
end $$;
revoke all on function private.mochi_cakes_progress(uuid,timestamptz)
  from public, anon, authenticated, service_role;

-- Use a single authenticated transaction for the normal member view.
-- Internal membership probes still use v1 without collecting extra data.
create function public.mochi_cakes_v2(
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
    result:=jsonb_set(result,'{account,progress}',private.mochi_cakes_progress(p_user_id,clock_timestamp()));
  end if;
  return result;
end $$;
revoke all on function public.mochi_cakes_v2(uuid,text,uuid,text,text,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.mochi_cakes_v2(uuid,text,uuid,text,text,boolean) to service_role;
