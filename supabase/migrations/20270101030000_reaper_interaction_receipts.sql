-- Inert until a separately deployed, authenticated service binds the adapter.
-- No interaction tokens, member IDs, messages or provider payloads are stored.
create table private.reaper_interaction_receipts (
  interaction_id text primary key check (interaction_id ~ '^[1-9][0-9]{15,19}$' and interaction_id::numeric <= 18446744073709551615),
  lease uuid not null default gen_random_uuid(),
  outcome text not null default 'working' check (outcome in ('working','complete','held')),
  admitted_at timestamptz not null default clock_timestamp(),
  settled_at timestamptz,
  check ((outcome = 'working') = (settled_at is null))
);
alter table private.reaper_interaction_receipts enable row level security;
revoke all on private.reaper_interaction_receipts from public, anon, authenticated, service_role;
create index reaper_receipt_active on private.reaper_interaction_receipts (admitted_at) where outcome = 'working';
create index reaper_receipt_expiry on private.reaper_interaction_receipts (settled_at) where outcome = 'complete';

create function public.reaper_interaction_receipt_v1(p_action text, p_id text, p_lease uuid default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  token uuid;
  observed text;
  stamp timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service access required' using errcode = '42501';
  end if;
  if p_id is null or p_id !~ '^[1-9][0-9]{15,19}$' or p_id::numeric > 18446744073709551615 then
    raise exception 'Invalid interaction' using errcode = '22023';
  end if;
  if p_action = 'claim' and p_lease is null then
    -- Serialize short admissions across workers without blocking a Discord
    -- response behind an unbounded queue. Never take over a stale lease.
    if not pg_try_advisory_xact_lock(729914, 1) then
      return '{"status":"unavailable"}'::jsonb;
    end if;
    stamp := clock_timestamp();
    update private.reaper_interaction_receipts
       set outcome = 'held', settled_at = stamp
     where outcome = 'working' and admitted_at <= stamp - interval '15 minutes';
    -- Lazy bounded expiry exceeds the signed request freshness window.
    -- Held receipts require operator reconciliation and are never auto-replayed.
    delete from private.reaper_interaction_receipts r
     where r.interaction_id in (
       select interaction_id from private.reaper_interaction_receipts
       where outcome = 'complete' and settled_at < stamp - interval '7 days'
       order by settled_at limit 32
     );
    select outcome into observed from private.reaper_interaction_receipts where interaction_id = p_id;
    if found then
      return jsonb_build_object('status', case observed when 'complete' then 'duplicate-complete'
        when 'working' then 'duplicate-in-flight' else 'unavailable' end);
    end if;
    if (select count(*) from private.reaper_interaction_receipts where outcome = 'working') >= 64 then
      return '{"status":"unavailable"}'::jsonb;
    end if;
    insert into private.reaper_interaction_receipts (interaction_id) values (p_id)
      on conflict do nothing returning lease into token;
    if token is null then return '{"status":"unavailable"}'::jsonb; end if;
    return jsonb_build_object('status','acquired','leaseToken',token);
  end if;
  if p_action in ('complete','hold') and p_lease is not null then
    stamp := clock_timestamp();
    update private.reaper_interaction_receipts
       set outcome = case when p_action = 'complete' and admitted_at > stamp - interval '15 minutes'
         then 'complete' else 'held' end, settled_at = stamp
     where interaction_id = p_id and lease = p_lease and outcome = 'working'
     returning outcome into observed;
    return to_jsonb(found and observed = (case when p_action = 'complete' then 'complete' else 'held' end));
  end if;
  raise exception 'Invalid action' using errcode = '22023';
end;
$$;
revoke all on function public.reaper_interaction_receipt_v1(text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.reaper_interaction_receipt_v1(text,text,uuid) to service_role;
