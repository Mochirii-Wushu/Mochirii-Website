-- No policy or roles are seeded. A deployment cannot award Cakes until the
-- owner approves an explicit policy and the service is separately enabled.
create table private.mochi_contribution_policy (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  rate integer not null check (rate between 1 and 50),
  weekly integer not null check (weekly between 1 and 14),
  monthly integer not null check (monthly between weekly and 60)
);

create table private.mochi_contribution_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('registrar','reviewer','corrector','newcomer')),
  primary key (user_id, role)
);

-- Only the owner receives this random reference. Registration resolves the
-- reference on the server and never accepts an account ID from a browser.
create table private.mochi_contribution_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  member_key uuid unique not null default gen_random_uuid()
);

create table private.mochi_contribution_cases (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^[A-Z0-9-]{8,48}$'),
  kind text not null check (kind in ('guide','translation','accessibility','mentoring','event-support')),
  recipient uuid not null references auth.users(id) on delete cascade,
  registrar uuid not null,
  witness uuid,
  created_at timestamptz not null default clock_timestamp(),
  unique (recipient, id),
  check ((kind = 'mentoring') = (witness is not null)),
  check (registrar <> recipient and witness is distinct from recipient and witness is distinct from registrar)
);
create index mochi_contribution_recipient_idx on private.mochi_contribution_cases (recipient, created_at desc);
create index mochi_contribution_witness_idx on private.mochi_contribution_cases (witness) where witness is not null;
create index mochi_contribution_registrar_idx on private.mochi_contribution_cases (registrar);

-- Decisions append a new event. The original contribution, denial and appeal
-- remain independently reviewable, even after a later correction.
create table private.mochi_contribution_events (
  id bigint generated always as identity primary key,
  case_id uuid not null references private.mochi_contribution_cases(id) on delete cascade,
  actor uuid not null,
  operation text not null check (operation in ('submit','confirm','approve','deny','appeal','decline','correct')),
  state text not null check (state in ('awaiting-confirmation','submitted','awarded','denied','appealed','declined','corrected','held')),
  reason text check (reason in ('duplicate','ineligible','unverified','error')),
  recorded_at timestamptz not null default clock_timestamp(),
  unique (case_id, operation),
  check ((operation in ('deny','decline','correct')) = (reason is not null))
);
create index mochi_contribution_event_order_idx on private.mochi_contribution_events (case_id, id desc);

alter table private.mochi_contribution_policy enable row level security;
alter table private.mochi_contribution_roles enable row level security;
alter table private.mochi_contribution_members enable row level security;
alter table private.mochi_contribution_cases enable row level security;
alter table private.mochi_contribution_events enable row level security;
revoke all on table private.mochi_contribution_policy, private.mochi_contribution_roles,
  private.mochi_contribution_members, private.mochi_contribution_cases, private.mochi_contribution_events
  from public, anon, authenticated, service_role;
revoke all on sequence private.mochi_contribution_events_id_seq from public, anon, authenticated, service_role;

-- Append-only records allow only the existing account-closure cascade.
create function private.mochi_contribution_immutable()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  raise exception 'Contribution records are immutable.' using errcode = '55000';
end;
$$;
revoke all on function private.mochi_contribution_immutable() from public, anon, authenticated, service_role;
create trigger mochi_contribution_evidence_immutable
  before update or delete on private.mochi_contribution_cases
  for each row execute function private.mochi_contribution_immutable();
create trigger mochi_contribution_events_immutable
  before update or delete on private.mochi_contribution_events
  for each row execute function private.mochi_contribution_immutable();

-- Keep the existing positive-only rule for unlinked funding. A negative
-- non-item entry must point to an original credit for the same case and owner.
alter table private.mochi_cakes_ledger
  drop constraint mochi_cakes_ledger_check,
  add column contribution_id uuid,
  add column corrects_id bigint,
  add constraint mochi_cakes_credit_case_fk foreign key (user_id, contribution_id)
    references private.mochi_contribution_cases(recipient,id) on delete cascade,
  add constraint mochi_cakes_credit_identity unique (user_id, contribution_id, id),
  add constraint mochi_cakes_correction_fk foreign key (user_id, contribution_id, corrects_id)
    references private.mochi_cakes_ledger(user_id, contribution_id, id) on delete cascade,
  add constraint mochi_cakes_credit_or_reward check (
    (reward_id is not null and version is not null and delta <= 0 and contribution_id is null and corrects_id is null)
    or (reward_id is null and version is null and delta > 0 and corrects_id is null)
    or (reward_id is null and version is null and delta < 0 and contribution_id is not null and corrects_id is not null and corrects_id < id)
  );
create unique index mochi_cakes_one_award on private.mochi_cakes_ledger(contribution_id)
  where contribution_id is not null and corrects_id is null;
create unique index mochi_cakes_one_correction on private.mochi_cakes_ledger(corrects_id)
  where corrects_id is not null;
create index mochi_cakes_contribution_caps on private.mochi_cakes_ledger(user_id, recorded_at)
  where contribution_id is not null and corrects_id is null;

-- This projection stays private to the authenticated actor. Roles are server
-- assignments, independent of vanity ranks. Other members' IDs and keys are
-- absent from every result, including the aggregate reconciliation report.
create function private.mochi_contribution_summary(
  p_actor uuid, p_roles text[], p_policy private.mochi_contribution_policy
) returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  result jsonb;
  cases jsonb;
  report jsonb;
begin
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'reference', c.reference, 'state', coalesce(last_event.state,'registered'),
    'createdAt', c.created_at, 'updatedAt', coalesce(last_event.recorded_at,c.created_at),
    'reason', case when last_event.state = 'appealed' then decision.reason else last_event.reason end,
    'cakes', credit.delta, 'correction', debit.delta,
    'actions', case
      when c.recipient = p_actor and last_event.state is null then array['submit']
      when c.recipient = p_actor and last_event.state = 'denied' then array['appeal']
      when c.witness = p_actor and 'newcomer' = any(p_roles) and last_event.state = 'awaiting-confirmation' then array['confirm']
      when p_actor not in (c.recipient,c.registrar) and p_actor is distinct from c.witness
        and 'reviewer' = any(p_roles) and last_event.state in ('submitted','appealed')
        and p_actor is distinct from decision.actor then array['approve','deny']
      when p_actor not in (c.recipient,c.registrar) and p_actor is distinct from c.witness
        and 'corrector' = any(p_roles) and last_event.state = 'awarded'
        and p_actor is distinct from decision.actor and p_actor is distinct from last_event.actor then array['correct']
      else array[]::text[]
    end
  )) order by c.created_at desc,c.id), '[]'::jsonb) into cases
  from private.mochi_contribution_cases c
  left join lateral (select state, actor, reason, recorded_at from private.mochi_contribution_events
    where case_id = c.id order by id desc limit 1) last_event on true
  left join private.mochi_contribution_events decision on decision.case_id = c.id and decision.operation = 'deny'
  left join private.mochi_cakes_ledger credit on credit.contribution_id = c.id and credit.corrects_id is null
  left join private.mochi_cakes_ledger debit on debit.corrects_id = credit.id
  where c.recipient = p_actor
    or (c.witness = p_actor and 'newcomer' = any(p_roles))
    or (c.registrar = p_actor and 'registrar' = any(p_roles))
    or (p_roles && array['reviewer','corrector'] and c.recipient <> p_actor and c.witness is distinct from p_actor);

  result := jsonb_build_object('status','ok','memberKey',
    (select member_key from private.mochi_contribution_members where user_id = p_actor),
    'progress',(select jsonb_build_object(
        'week',count(*) filter (where recorded_at >= date_trunc('week',now(),'Asia/Singapore')),
        'month',count(*) filter (where recorded_at >= date_trunc('month',now(),'Asia/Singapore')))
      from private.mochi_cakes_ledger where user_id = p_actor and contribution_id is not null
        and corrects_id is null and recorded_at <= clock_timestamp()),
    'roles',p_roles,'policy',jsonb_build_object('rate',p_policy.rate,'weekly',p_policy.weekly,'monthly',p_policy.monthly),
    'cases',cases);
  if p_roles && array['reviewer','corrector'] then
    select jsonb_build_object(
      'issued',coalesce(sum(delta) filter (where delta > 0),0),
      'redeemed',coalesce(-sum(delta) filter (where reward_id is not null),0),
      'corrected',coalesce(-sum(delta) filter (where corrects_id is not null),0),
      'balance',coalesce(sum(delta),0),
      'unlinked',coalesce(sum(delta) filter (where delta > 0 and contribution_id is null),0),
      'holds',(select count(*) from private.mochi_contribution_events where state = 'held')
    ) into report from private.mochi_cakes_ledger;
    result := result || jsonb_build_object('audit',report);
  end if;
  return result;
end;
$$;
revoke all on function private.mochi_contribution_summary(uuid,text[],private.mochi_contribution_policy)
  from public, anon, authenticated, service_role;

-- Count approvals, not net balances. A correction cannot restore a member's
-- earning capacity. The server clock is sampled only after the owner lock.
create function private.mochi_contribution_capped(
  p_member uuid, p_stamp timestamptz, p_policy private.mochi_contribution_policy
) returns boolean language sql stable security invoker set search_path = ''
as $$
  select count(*) filter (where recorded_at >= date_trunc('week',p_stamp,'Asia/Singapore')) >= (p_policy).weekly
    or count(*) filter (where recorded_at >= date_trunc('month',p_stamp,'Asia/Singapore')) >= (p_policy).monthly
  from private.mochi_cakes_ledger
  where user_id = p_member and contribution_id is not null and corrects_id is null
    and recorded_at <= p_stamp;
$$;
revoke all on function private.mochi_contribution_capped(uuid,timestamptz,private.mochi_contribution_policy)
  from public, anon, authenticated, service_role;

create function public.mochi_contributions_v1(
  p_actor uuid, p_operation text, p_input jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  policy private.mochi_contribution_policy%rowtype;
  contribution private.mochi_contribution_cases%rowtype;
  previous private.mochi_contribution_events%rowtype;
  original private.mochi_cakes_ledger%rowtype;
  roles text[];
  recipient_id uuid;
  witness_id uuid;
  member_id uuid;
  next_state text;
  action text := p_operation;
  decision_reason text := p_input->>'reason';
  stamp timestamptz;
  entry_id uuid;
  amount integer;
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role authorization is required.' using errcode = '42501';
  end if;
  select * into policy from private.mochi_contribution_policy where singleton and enabled for share;
  if not found then return jsonb_build_object('status','disabled'); end if;
  if p_actor is null or p_operation is null
    or p_operation not in ('status','register','submit','confirm','approve','deny','appeal','correct')
    or jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text) > 512
  then return jsonb_build_object('status','invalid'); end if;

  if p_operation = 'status' then
    if p_input <> '{}'::jsonb then return jsonb_build_object('status','invalid'); end if;
  elsif p_operation = 'register' then
    if p_input - array['kind','reference','memberKey','witnessKey'] <> '{}'::jsonb
      or coalesce(p_input->>'kind','') not in ('guide','translation','accessibility','mentoring','event-support')
      or coalesce(p_input->>'reference','') !~ '^[A-Z0-9-]{8,48}$'
      or jsonb_typeof(p_input->'reference') is distinct from 'string'
      or coalesce(p_input->>'memberKey','') !~ uuid_pattern
      or (p_input->>'kind' = 'mentoring') <> (p_input ? 'witnessKey')
      or (p_input ? 'witnessKey' and coalesce(p_input->>'witnessKey','') !~ uuid_pattern)
    then return jsonb_build_object('status','invalid'); end if;
    select user_id into recipient_id from private.mochi_contribution_members
      where member_key = (p_input->>'memberKey')::uuid;
    if p_input ? 'witnessKey' then
      select user_id into witness_id from private.mochi_contribution_members
        where member_key = (p_input->>'witnessKey')::uuid;
    end if;
    if recipient_id is null or recipient_id = p_actor or witness_id in (recipient_id,p_actor)
      or (p_input ? 'witnessKey' and witness_id is null)
    then return jsonb_build_object('status','denied'); end if;
  else
    if p_input - array['id','reason'] <> '{}'::jsonb
      or coalesce(p_input->>'id','') !~ uuid_pattern
      or (p_operation in ('deny','correct')) <> (p_input ? 'reason')
      or (p_input ? 'reason' and coalesce(decision_reason,'') not in ('duplicate','ineligible','unverified','error'))
    then return jsonb_build_object('status','invalid'); end if;
    select * into contribution from private.mochi_contribution_cases where id = (p_input->>'id')::uuid;
    if not found then return jsonb_build_object('status','denied'); end if;
    recipient_id := contribution.recipient;
    witness_id := contribution.witness;
  end if;

  -- Same locks and global order as the wallet and profile RPCs. A redemption,
  -- correction and approval for one recipient cannot use stale balances.
  perform id from public.member_profiles where id in (p_actor,recipient_id,witness_id) order by id for update;
  perform user_id from private.mochi_contribution_roles
    where user_id in (p_actor,witness_id) order by user_id,role for share;
  select coalesce(array_agg(role order by role),'{}') into roles
    from private.mochi_contribution_roles where user_id = p_actor;
  for member_id in select distinct member_id_value from unnest(array[p_actor,recipient_id,witness_id]) as targets(member_id_value)
      where member_id_value is not null
  loop
    if public.mochi_cakes_v1(member_id,'read')->>'status' is distinct from 'ok'
    then return jsonb_build_object('status',case when member_id = p_actor then 'session-required' else 'denied' end); end if;
  end loop;

  if p_operation = 'status' then
    insert into private.mochi_contribution_members(user_id) values (p_actor) on conflict (user_id) do nothing;
    return private.mochi_contribution_summary(p_actor,roles,policy);
  end if;
  if p_operation = 'register' then
    if not 'registrar' = any(roles) or (witness_id is not null and not exists (
      select 1 from private.mochi_contribution_roles where user_id = witness_id and role = 'newcomer'
    )) then return jsonb_build_object('status','denied'); end if;
    insert into private.mochi_contribution_cases(reference,kind,recipient,registrar,witness)
      values (p_input->>'reference',p_input->>'kind',recipient_id,p_actor,witness_id)
      on conflict (reference) do nothing;
    if not found and not exists (
      select 1 from private.mochi_contribution_cases
      where reference = p_input->>'reference' and kind = p_input->>'kind'
        and recipient = recipient_id and registrar = p_actor and witness is not distinct from witness_id
    ) then return jsonb_build_object('status','conflict'); end if;
    return private.mochi_contribution_summary(p_actor,roles,policy);
  end if;

  -- Recheck the evidence after waiting, including its current state. No
  -- caller can substitute an owner, amount, time, role or policy.
  perform id from private.mochi_contribution_cases where id = contribution.id for update;
  if not found then return jsonb_build_object('status','denied'); end if;
  select * into previous from private.mochi_contribution_events
    where case_id = contribution.id order by id desc limit 1;
  if (p_operation in ('submit','appeal') and p_actor <> recipient_id)
    or (p_operation = 'confirm' and (p_actor is distinct from witness_id or not 'newcomer' = any(roles)))
    or (p_operation in ('approve','deny','correct') and (
      p_actor in (recipient_id,contribution.registrar) or p_actor is not distinct from witness_id
      or not (case when p_operation = 'correct' then 'corrector' else 'reviewer' end) = any(roles)
    ))
  then return jsonb_build_object('status','denied'); end if;

  if p_operation = 'deny' and previous.state in ('appealed','declined') then action := 'decline'; end if;
  if exists (select 1 from private.mochi_contribution_events where case_id = contribution.id
    and operation = action and actor = p_actor and reason is not distinct from (p_input->>'reason'))
  then return private.mochi_contribution_summary(p_actor,roles,policy); end if;
  if p_operation in ('approve','deny','correct') and exists (
    select 1 from private.mochi_contribution_events where case_id = contribution.id
      and operation = 'deny' and actor = p_actor
  ) then return jsonb_build_object('status','denied'); end if;
  if p_operation = 'correct' and previous.operation = 'approve' and previous.actor = p_actor then
    return jsonb_build_object('status','denied');
  end if;

  next_state := case
    when action = 'submit' and previous.id is null then
      case when witness_id is null then 'submitted' else 'awaiting-confirmation' end
    when action = 'confirm' and previous.state = 'awaiting-confirmation' then 'submitted'
    when action = 'deny' and previous.state = 'submitted' then 'denied'
    when action = 'appeal' and previous.state = 'denied' then 'appealed'
    when action = 'decline' and previous.state = 'appealed' then 'declined'
    when action = 'approve' and previous.state in ('submitted','appealed') then 'awarded'
    when action = 'correct' and previous.state = 'awarded' then 'corrected'
  end;
  if next_state is null then return jsonb_build_object('status','conflict'); end if;

  stamp := clock_timestamp();
  if action = 'approve' then
    if private.mochi_contribution_capped(recipient_id,stamp,policy) then
      return jsonb_build_object('status','limit');
    end if;
    entry_id := contribution.id;
    amount := policy.rate;
  elsif action = 'correct' then
    select * into strict original from private.mochi_cakes_ledger
      where contribution_id = contribution.id and corrects_id is null;
    -- A later top-up must never disguise a previously spent credit. Check
    -- every running balance since the award without this credit, not just
    -- today's balance. Holds are audited and have no effect on ownership.
    if exists (
      select 1 from (
        select id, sum(delta) over (order by id) as running_balance
        from private.mochi_cakes_ledger where user_id = recipient_id
      ) balances where id >= original.id and running_balance < original.delta
    ) then
      next_state := 'held';
    else
      amount := -original.delta;
      entry_id := gen_random_uuid();
    end if;
  end if;
  if amount is not null then
    -- Reserve the wallet request namespace in both directions.
    insert into private.mochi_cakes_requests(user_id,request_id,payload,status)
      values (recipient_id,entry_id,jsonb_build_array(action,contribution.id,p_actor),'ok')
      on conflict (user_id,request_id) do nothing;
    if not found then return jsonb_build_object('status','conflict'); end if;
    insert into private.mochi_cakes_ledger(user_id,request_id,delta,recorded_at,contribution_id,corrects_id)
      values (recipient_id,entry_id,amount,stamp,contribution.id,original.id);
  end if;
  insert into private.mochi_contribution_events(case_id,actor,operation,state,reason,recorded_at)
    values (contribution.id,p_actor,action,next_state,decision_reason,stamp);
  return private.mochi_contribution_summary(p_actor,roles,policy);
end;
$$;
revoke all on function public.mochi_contributions_v1(uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.mochi_contributions_v1(uuid,text,jsonb) to service_role;

-- Preserve all existing wallet behavior, distinguishing corrections from earnings.
create or replace function public.mochi_cakes_v1(
  p_user_id uuid,
  p_operation text,
  p_request_id uuid default null,
  p_reward_id text default null,
  p_slot text default null,
  p_enabled boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile public.member_profiles%rowtype;
  offer private.mochi_cakes_offers%rowtype;
  prior private.mochi_cakes_requests%rowtype;
  payload jsonb;
  outcome text := 'ok';
  balance bigint;
  missing_ids text[];
  charge bigint;
  checked_at timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role authorization is required.' using errcode = '42501';
  end if;

  if p_user_id is null or p_operation is null or p_operation not in ('read', 'redeem', 'equip', 'consent')
    or (p_operation = 'read') <> (p_request_id is null)
    or (p_request_id is not null and p_request_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
    or (p_operation = 'consent') <> (p_enabled is not null)
    or (p_operation = 'equip') <> (p_slot is not null)
    or (p_operation in ('read', 'consent') and p_reward_id is not null)
    or (p_operation = 'redeem' and p_reward_id is null)
    or (p_slot is not null and p_slot not in ('badge', 'sticker', 'frame', 'banner', 'nameplate',
      'row', 'plate', 'color', 'font', 'effect', 'sticker-2', 'sticker-3'))
  then
    return jsonb_build_object('status', 'invalid');
  end if;

  if p_reward_id is not null then
    select * into offer from private.mochi_cakes_offers where reward_id = p_reward_id;
    if not found then
      if p_operation <> 'redeem' or not exists (
        select 1 from private.mochi_cakes_bundles where bundle_id = p_reward_id
      ) then
        return jsonb_build_object('status', 'invalid');
      end if;
    elsif p_operation = 'equip' and (
      offer.slot <> case when p_slot in ('sticker-2', 'sticker-3') then 'sticker' else p_slot end
      or (p_reward_id = 'lotus-hello' and p_slot <> 'sticker')
    ) then
      return jsonb_build_object('status', 'invalid');
    end if;
  end if;

  -- Serialize decisions for this member, including rechecks after waiting.
  select * into profile from public.member_profiles where id = p_user_id for update;
  if not found or profile.member_status is distinct from 'active' then
    return jsonb_build_object('status', 'session-required');
  end if;
  checked_at := clock_timestamp();
  -- An explicit denial overrides alternate verification for every wallet operation.
  if exists (select 1 from auth.users where id = p_user_id
      and (deleted_at is not null or banned_until > checked_at))
    or exists (select 1 from public.member_verifications where user_id = p_user_id
      and gallery_access_status in ('rejected','revoked','expired'))
  then return jsonb_build_object('status', 'session-required'); end if;

  if not exists (
    select 1 from public.member_verifications
    where user_id = p_user_id and gallery_access_status = 'approved'
      and gallery_access_verified_at <= checked_at
      and (gallery_access_expires_at is null or gallery_access_expires_at >= checked_at)
  ) and (
    profile.has_required_discord_roles is true
    and profile.discord_verified_at between checked_at - interval '168 hours' and checked_at
    and exists (
      select 1 from public.member_auth_identities
      where user_id = p_user_id and provider = 'discord' and active
      group by user_id
      having count(*) = 1 and min(provider_subject) = profile.discord_user_id
    )
  ) is not true then
    return jsonb_build_object('status', 'session-required');
  end if;

  select coalesce(sum(delta), 0) into balance
  from private.mochi_cakes_ledger where user_id = p_user_id;
  if balance not between 0 and 9007199254740991 then
    raise exception 'Invalid wallet balance.' using errcode = '22003';
  end if;

  if p_operation <> 'read' then
    payload := jsonb_build_array(p_operation, p_reward_id, p_slot, p_enabled);
    select * into prior from private.mochi_cakes_requests
    where user_id = p_user_id and request_id = p_request_id;

    if found then
      if prior.payload <> payload then
        return jsonb_build_object('status', 'conflict');
      end if;
      outcome := prior.status;
    else
      if p_operation = 'redeem' then
        -- Resolve only server-owned catalogue rows, under the owner lock.
        -- The debit and entitlement are the same row, including free items.
        select array_agg(item.reward_id order by item.reward_id), coalesce(sum(item.cost), 0)
          into missing_ids, charge
        from private.mochi_cakes_offers item
        where (item.reward_id = p_reward_id or exists (
          select 1 from private.mochi_cakes_bundle_items part
          where part.bundle_id = p_reward_id and part.reward_id = item.reward_id
        )) and not exists (
          select 1 from private.mochi_cakes_ledger owned
          where owned.user_id = p_user_id and owned.reward_id = item.reward_id
        );
        if charge > balance then
          outcome := 'insufficient';
        elsif missing_ids is not null then
          insert into private.mochi_cakes_ledger (user_id, request_id, delta, reward_id, version)
          select p_user_id, p_request_id, -item.cost, item.reward_id, item.version
          from private.mochi_cakes_offers item
          where item.reward_id = any(missing_ids)
          order by item.reward_id;
          balance := balance - charge;
        end if;
      elsif p_operation = 'equip' then
        if p_reward_id is null then
          delete from private.mochi_cakes_equipment where user_id = p_user_id and slot = p_slot;
        elsif not exists (select 1 from private.mochi_cakes_ledger
          where user_id = p_user_id and reward_id = p_reward_id) then
          outcome := 'not-owned';
        else
          if p_reward_id = 'lotus-hello' then
            delete from private.mochi_cakes_equipment
            where user_id = p_user_id and catalogue_slot = 'sticker';
          elsif offer.slot = 'sticker' then
            delete from private.mochi_cakes_equipment
            where user_id = p_user_id and reward_id in ('lotus-hello', p_reward_id);
          end if;
          insert into private.mochi_cakes_equipment (user_id, slot, reward_id)
          values (p_user_id, p_slot, p_reward_id)
          on conflict (user_id, slot) do update set reward_id = excluded.reward_id;
        end if;
      else
        insert into private.mochi_cakes_consent (user_id, enabled) values (p_user_id, p_enabled)
        on conflict (user_id) do update set enabled = excluded.enabled, recorded_at = clock_timestamp();
      end if;
      insert into private.mochi_cakes_requests (user_id, request_id, payload, status)
      values (p_user_id, p_request_id, payload, outcome);
    end if;
  end if;

  if outcome <> 'ok' then
    return jsonb_build_object('status', outcome);
  end if;

  return jsonb_build_object('status', 'ok', 'account', jsonb_build_object(
    'balance', balance,
    'owned', coalesce((select jsonb_agg(reward_id order by id)
      from private.mochi_cakes_ledger where user_id = p_user_id and reward_id is not null), '[]'::jsonb),
    'equipped', coalesce((select jsonb_object_agg(slot, reward_id)
      from private.mochi_cakes_equipment where user_id = p_user_id), '{}'::jsonb),
    'publicDisplay', coalesce((select enabled from private.mochi_cakes_consent where user_id = p_user_id), false),
    'ledger', coalesce((select jsonb_agg(jsonb_build_object(
      'id', entry.id, 'cakes', entry.delta, 'time', entry.recorded_at, 'rewardId', entry.reward_id,
      'label', case when entry.corrects_id is not null then 'Mochi Cakes correction'
        else coalesce('Redeemed ' || item.name, 'Earned Mochi Cakes') end
    ) order by entry.id desc)
      from (select id, delta, recorded_at, reward_id, corrects_id from private.mochi_cakes_ledger
        where user_id = p_user_id order by id desc limit 50) as entry
      left join private.mochi_cakes_offers as item on item.reward_id = entry.reward_id), '[]'::jsonb)
  ));
end;
$$;

revoke all on function public.mochi_cakes_v1(uuid, text, uuid, text, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.mochi_cakes_v1(uuid, text, uuid, text, text, boolean) to service_role;
