-- No members, privileges or rates are seeded. Admission requires both this
-- time-bounded rollout and the existing contribution policy. No scheduled jobs.
create table private.mochi_rollout (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  since timestamptz not null,
  until_at timestamptz not null,
  check(until_at>since and until_at<=since+interval '720 hours')
);
create table private.mochi_controls (
  member uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('member','registrar','reviewer','appeal','corrector','newcomer','moderator')),
  opted_at timestamptz,
  epoch integer not null default 0,
  suspended_at timestamptz,
  closing boolean not null default false
);
create table private.mochi_receipts (
  session_id uuid primary key,
  member uuid not null references private.mochi_controls(member) on delete cascade,
  epoch integer not null,
  signed_in_at timestamptz not null,
  expires_at timestamptz not null,
  purpose text not null check (purpose in ('initial','login','reauth')),
  used boolean not null default false,
  check (signed_in_at < expires_at)
);
create table private.mochi_signins (
  receipt uuid primary key,
  member uuid not null references private.mochi_controls(member) on delete cascade,
  day_sgt date not null,
  credit bigint not null unique references private.mochi_cakes_ledger(id) on delete cascade,
  unique(member,day_sgt)
);
create table private.mochi_evidence (
  origin uuid primary key,
  category text not null check (category in ('site','discord','mentoring','guide')),
  kind text not null check (kind in ('accessibility','event-support','mentoring','guide')),
  recipient uuid not null references private.mochi_controls(member) on delete cascade,
  trusted_by uuid not null,
  registrar uuid not null,
  witness uuid,
  check ((category='mentoring')=(witness is not null)),
  check (registrar not in (trusted_by,recipient) and witness is distinct from registrar
    and witness is distinct from recipient and witness is distinct from trusted_by),
  event_case uuid unique references private.mochi_contribution_cases(id) on delete cascade,
  proof uuid, -- operator reference only; never copy message contents or identifiers
  resolved_at timestamptz,
  frozen boolean not null default false,
  check (category='site' and kind='accessibility' or category='discord' and kind='event-support' or category=kind),
  check (trusted_by <> recipient)
);
create table private.mochi_exports (
  id uuid primary key default gen_random_uuid(),
  member uuid not null references private.mochi_controls(member) on delete cascade,
  epoch integer not null,
  expires_at timestamptz not null,
  content jsonb not null
);
create table private.mochi_withdrawals (
  subject text primary key,
  epoch integer not null,
  closing boolean not null,
  revoked_at timestamptz not null
);
create table private.mochi_detached (
  subject text not null,
  day_sgt date not null,
  amount integer not null,
  event text not null check(event in ('login','contribution','correction','reward')),
  seq bigint not null,
  corrects bigint,
  primary key(subject,seq)
);
create index mochi_receipt_member on private.mochi_receipts(member);
create index mochi_evidence_owner on private.mochi_evidence(recipient);
create index mochi_export_member on private.mochi_exports(member);
create index mochi_export_expiry on private.mochi_exports(expires_at);

alter table private.mochi_rollout enable row level security;
alter table private.mochi_controls enable row level security;
alter table private.mochi_receipts enable row level security;
alter table private.mochi_signins enable row level security;
alter table private.mochi_evidence enable row level security;
alter table private.mochi_exports enable row level security;
alter table private.mochi_withdrawals enable row level security;
alter table private.mochi_detached enable row level security;
revoke all on table private.mochi_rollout,
  private.mochi_controls,
  private.mochi_receipts,
  private.mochi_signins,
  private.mochi_evidence,
  private.mochi_exports,
  private.mochi_withdrawals,
  private.mochi_detached from public, anon, authenticated, service_role;

create function private.mochi_signin_allowed(member_id uuid, event_at timestamptz) returns boolean
language sql stable security invoker set search_path = '' as $$
  select
    (select count(*) filter (where day_sgt >= date_trunc('week',event_at at time zone 'Asia/Singapore')::date) < 3
       and count(*) filter (where day_sgt >= date_trunc('month',event_at at time zone 'Asia/Singapore')::date) < 10
       and coalesce(max(day_sgt) < (event_at at time zone 'Asia/Singapore')::date,true)
       from private.mochi_signins where member=member_id)
    and (select coalesce(sum(delta),0) < 40 from private.mochi_cakes_ledger
       where user_id=member_id and delta>0 and recorded_at >= date_trunc('month',event_at,'Asia/Singapore'));
$$;

create function private.mochi_record_signin(member_id uuid, receipt_id uuid) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  proof private.mochi_receipts%rowtype;
  credit_id bigint;
  request uuid := gen_random_uuid();
  now_at timestamptz := clock_timestamp();
  today date;
begin
  select * into proof from private.mochi_receipts where member=member_id and session_id=receipt_id for update;
  if not found or proof.purpose <> 'login' or proof.expires_at <= now_at then return 'denied'; end if;
  if proof.used then return 'already'; end if;
  if proof.signed_in_at not between now_at-interval '2 minutes' and now_at or
     (proof.signed_in_at at time zone 'Asia/Singapore')::date <> (now_at at time zone 'Asia/Singapore')::date
  then return 'expired'; end if;
  if not exists(select from private.mochi_controls where member=member_id and opted_at<=proof.signed_in_at
       and epoch=proof.epoch and suspended_at is null and not closing) then return 'opt-in-required'; end if;
  today := (proof.signed_in_at at time zone 'Asia/Singapore')::date;
  update private.mochi_receipts set used=true where session_id=receipt_id;
  if exists(select from private.mochi_signins where member=member_id and day_sgt=today) then return 'already'; end if;
  if not private.mochi_signin_allowed(member_id,proof.signed_in_at) then return 'limit'; end if;
  insert into private.mochi_cakes_requests(user_id,request_id,payload,status)
    values(member_id,request,jsonb_build_array('login',request),'ok');
  insert into private.mochi_cakes_ledger(user_id,request_id,delta,recorded_at)
    values(member_id,request,1,proof.signed_in_at) returning id into credit_id;
  insert into private.mochi_signins(receipt,member,day_sgt,credit) values(receipt_id,member_id,today,credit_id);
  return 'ok';
end $$;

-- Only an offline custodian may age records. Never remove a disputed case or a ledger row.
create function private.mochi_expire_proof() returns void language plpgsql security invoker set search_path='' as $$
begin
  delete from private.mochi_exports where expires_at<=clock_timestamp();
  update private.mochi_evidence set proof=null
    where not frozen and resolved_at<=clock_timestamp()-interval '30 days' and proof is not null;
end $$;

create function private.mochi_withdraw(actor uuid, closing_now boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare
  next_epoch integer;
begin
  perform id from public.member_profiles where id=actor for update;
  update private.mochi_controls set epoch=epoch+1,opted_at=null,suspended_at=clock_timestamp(),closing=closing or closing_now
    where member=actor returning epoch into strict next_epoch;
  update private.mochi_member_profiles set share_link=null,fields='{}',spotlight_id=null,
    spotlight_revision=null,selected_links='{}',updated_at=clock_timestamp() where user_id=actor;
  update private.mochi_cakes_consent set enabled=false,recorded_at=clock_timestamp() where user_id=actor;
  update public.member_social_links set is_visible=false where user_id=actor and is_visible;
  delete from private.mochi_exports where member=actor;
  delete from private.mochi_receipts where member=actor;
  insert into private.mochi_withdrawals(subject,epoch,closing,revoked_at)
    values(encode(sha256(convert_to(actor::text,'UTF8')),'hex'),next_epoch,closing_now,clock_timestamp())
    on conflict(subject) do update set epoch=excluded.epoch,closing=excluded.closing or private.mochi_withdrawals.closing,
      revoked_at=excluded.revoked_at;
end $$;

-- Replay from a restricted, independently retained register before opening a restored instance.
create function private.mochi_replay_withdrawal(subject_hash text, min_epoch integer, closing_now boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare actor uuid;
begin
  select member into actor from private.mochi_controls where encode(sha256(convert_to(member::text,'UTF8')),'hex')=subject_hash
    and epoch<min_epoch;
  if not found then return false; end if;
  perform id from public.member_profiles where id=actor for update;
  if not exists(select from private.mochi_controls where member=actor and epoch<min_epoch for update) then return false; end if;
  perform private.mochi_withdraw(actor,closing_now);
  update private.mochi_controls set epoch=min_epoch where member=actor;
  update private.mochi_withdrawals set epoch=min_epoch where subject=subject_hash;
  return true;
end $$;

-- Only the operator can finalize an authenticated closure. Keep held and storage-owned data sealed.
create function private.mochi_prepare_closure(actor uuid) returns text language plpgsql security invoker set search_path='' as $$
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
           when contribution_id is null then 'login' else 'contribution' end, id,corrects_id
    from private.mochi_cakes_ledger where user_id=actor on conflict do nothing;
  return 'closure-prepared'; -- separate, approved Auth and Storage operations are still required
end $$;

-- Service users must derive actor and session from a verified access token.
-- Validate the current session here as well, including revocation after restore.
create function public.mochi_member_v1(actor uuid, receipt_id uuid, op text, opts jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  self private.mochi_controls%rowtype;
  target uuid;
  witness_id uuid;
  registrar_id uuid;
  moderator uuid;
  receipt private.mochi_receipts%rowtype;
  evidence_row private.mochi_evidence%rowtype;
  wallet jsonb;
  profile jsonb;
  card jsonb;
  result jsonb;
  details jsonb;
  args jsonb;
  allowed text[];
  status text := 'ok';
  item text := opts->>'id';
  owner_link uuid;
  export_id uuid;
  case_state text;
  reviewed boolean;
  cases jsonb;
  stamp timestamptz;
  signed_at timestamptz;
  intent text := opts->>'purpose';
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  if actor is null or receipt_id is null or op is null or jsonb_typeof(opts) is distinct from 'object'
    or octet_length(opts::text)>8192 then return '{"status":"invalid"}'::jsonb; end if;
  if not exists(select from private.mochi_rollout where enabled and since<=clock_timestamp()
    and until_at>clock_timestamp() for share)
    or not exists(select from private.mochi_contribution_policy where enabled and rate=5 and weekly=2 and monthly=6 for share)
  then
    -- Withdrawal remains available when issuance is paused.
    if op<>'withdraw' then return '{"status":"disabled"}'::jsonb; end if;
  end if;

  -- Derive the participants from an immutable operator-originated reference.
  if op in ('register','submit','confirm','approve','deny','appeal','correct') then
    if coalesce(item,'') !~ uuid_pattern then return '{"status":"invalid"}'::jsonb; end if;
    select * into evidence_row from private.mochi_evidence
      where case when op='register' then origin=item::uuid else event_case=item::uuid end;
    if not found then return '{"status":"denied"}'::jsonb; end if;
    target:=evidence_row.recipient;
    witness_id:=evidence_row.witness;
    registrar_id:=evidence_row.registrar;
    moderator:=evidence_row.trusted_by;
  elsif op='view' then
    if coalesce(opts->>'link','') !~ uuid_pattern then return '{"status":"unavailable"}'::jsonb; end if;
    owner_link:=(opts->>'link')::uuid;
    select user_id into target from private.mochi_member_profiles where share_link=owner_link;
  end if;

  perform id from public.member_profiles where id in(actor,target,witness_id,moderator,registrar_id) order by id for update;
  perform user_id from public.member_verifications where user_id in(actor,target,witness_id,moderator,registrar_id) order by user_id for share;
  stamp:=clock_timestamp();
  select s.created_at into signed_at from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=receipt_id and s.user_id=actor and s.created_at<=stamp
      and (s.not_after is null or s.not_after>stamp) and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=stamp)
      and exists(select from auth.mfa_amr_claims a where a.session_id=s.id and a.authentication_method='password')
    for share of s;
  if not found then return '{"status":"session-required"}'::jsonb; end if;
  select * into self from private.mochi_controls where member=actor for update;
  if not found or self.closing then return '{"status":"session-required"}'::jsonb; end if;
  if op='attest' then
    if intent is null or intent not in ('initial','login','reauth') or opts-array['purpose']<>'{}'::jsonb
       or signed_at<stamp-interval '2 minutes'
       or exists(select from private.mochi_withdrawals where subject=encode(sha256(convert_to(actor::text,'UTF8')),'hex') and revoked_at>=signed_at)
       or (self.suspended_at is not null and intent<>'reauth') then return '{"status":"denied"}'::jsonb; end if;
    insert into private.mochi_receipts(session_id,member,epoch,signed_in_at,expires_at,purpose)
      values(receipt_id,actor,self.epoch,signed_at,signed_at+interval '1 hour',intent)
      on conflict do nothing;
    if not found and not exists(select from private.mochi_receipts where session_id=receipt_id
      and member=actor and epoch=self.epoch and purpose=intent and signed_in_at=signed_at)
      then return '{"status":"conflict"}'::jsonb; end if;
    if intent='reauth' then update private.mochi_controls set suspended_at=null where member=actor; end if;
    return '{"status":"ok"}'::jsonb;
  end if;
  if self.suspended_at is not null then return '{"status":"session-required"}'::jsonb; end if;
  select * into receipt from private.mochi_receipts where member=actor and session_id=receipt_id
    and epoch=self.epoch and expires_at>stamp for update;
  if not found then return '{"status":"session-required"}'::jsonb; end if;
  if op in ('withdraw','close') then
    if op='close' and (receipt.used or receipt.purpose<>'reauth' or receipt.signed_in_at < stamp-interval '5 minutes')
      then return '{"status":"fresh-login-required"}'::jsonb; end if;
    perform private.mochi_withdraw(actor,op='close');
    return '{"status":"ok","fields":[],"opted":false}'::jsonb;
  end if;
  wallet := public.mochi_cakes_v1(actor,'read');
  if wallet->>'status'<>'ok' then return '{"status":"session-required"}'::jsonb; end if;
  if op='opt-in' then
    update private.mochi_controls set opted_at=coalesce(opted_at,stamp) where member=actor;
  elsif op='login' then
    status:=private.mochi_record_signin(actor,receipt_id);
  elsif evidence_row.origin is not null then
    perform origin from private.mochi_evidence where origin=evidence_row.origin and proof is not null
      and recipient=target and registrar=registrar_id and trusted_by=moderator and witness is not distinct from witness_id
      and kind=evidence_row.kind and category=evidence_row.category for update;
    if not found then return '{"status":"denied"}'::jsonb; end if;
    if op in ('register','approve') then
      if not exists(select from private.mochi_controls where member=target and opted_at is not null and not closing and suspended_at is null for share)
        or not exists(select from private.mochi_contribution_roles r join private.mochi_controls a on a.member=r.user_id
            where a.member=registrar_id and a.role='registrar' and r.role='registrar' and a.suspended_at is null and not a.closing for share)
        or not exists(select from private.mochi_controls where member=moderator and role='moderator' and suspended_at is null and not closing for share)
        or public.mochi_cakes_v1(moderator,'read')->>'status' is distinct from 'ok'
        or public.mochi_cakes_v1(registrar_id,'read')->>'status' is distinct from 'ok'
      then return '{"status":"denied"}'::jsonb; end if;
    end if;
    if op='register' then
      if actor<>registrar_id then return '{"status":"denied"}'::jsonb; end if;
      args:=jsonb_build_object('reference','CASE-'||upper(replace(evidence_row.origin::text,'-','')),
        'kind',evidence_row.kind,'memberKey',(select member_key from private.mochi_contribution_members where user_id=target));
      if witness_id is not null then
        args:=args||jsonb_build_object('witnessKey',(select member_key from private.mochi_contribution_members where user_id=witness_id));
      end if;
      result:=public.mochi_contributions_v1(actor,'register',args);
      if result->>'status'<>'ok' then return result; end if;
      update private.mochi_evidence set event_case=(select id from private.mochi_contribution_cases where reference=args->>'reference')
        where origin=evidence_row.origin;
    else
      select exists(select from private.mochi_contribution_events e where e.case_id=evidence_row.event_case and operation='appeal') into reviewed;
      if (op in ('approve','deny') and self.role<>(case when reviewed then 'appeal' else 'reviewer' end))
         or (op='correct' and self.role<>'corrector') or (op='confirm' and self.role<>'newcomer')
         or (op in ('correct','approve','deny') and actor=moderator) then return '{"status":"denied"}'::jsonb; end if;
      result:=public.mochi_contributions_v1(actor,op,opts);
      if result->>'status'<>'ok' then return result; end if;
      select state into case_state from private.mochi_contribution_events e
        where e.case_id=evidence_row.event_case order by e.id desc limit 1;
      update private.mochi_evidence set frozen=case_state in ('held','appealed'),
        resolved_at=case when case_state in ('awarded','denied','corrected','declined') then
          (select max(recorded_at) from private.mochi_contribution_events e where e.case_id=evidence_row.event_case) end
        where origin=evidence_row.origin;
    end if;
  elsif op in ('redeem','equip','unequip') then
    if coalesce(opts->>'requestId','') !~ uuid_pattern or opts-array['requestId','id','slot']<>'{}'::jsonb
       or (op='unequip')<>(item is null) or (op='redeem' and opts?'slot')
       or (op='unequip' and not opts?'slot') then return '{"status":"invalid"}'::jsonb; end if;
    result:=public.mochi_cakes_v1(actor,case when op='redeem' then op else 'equip' end,
      (opts->>'requestId')::uuid,item,case when op<>'redeem' then
        coalesce(opts->>'slot',(select slot from private.mochi_cakes_offers where reward_id=item)) end);
    if result->>'status'<>'ok' then return result; end if;
  elsif op='share' then
    if jsonb_typeof(opts->'sharing') is distinct from 'boolean' or jsonb_typeof(opts->'fields') is distinct from 'array'
       or jsonb_typeof(opts->'alias') is distinct from 'string' or jsonb_typeof(opts->'bio') is distinct from 'string'
       or (opts->'sharing'='false'::jsonb and opts->'fields'<>'[]'::jsonb)
       or opts-array['sharing','fields','alias','bio','revision']<>'{}'::jsonb
    then return '{"status":"invalid"}'::jsonb; end if;
    allowed:=array(select jsonb_array_elements_text(opts->'fields'));
    profile:=public.mochi_profile_v1(actor,'save',null,opts->>'alias',opts->>'bio',allowed,(opts->>'sharing')::boolean,opts->>'revision');
    if profile->>'status'<>'ok' then return profile; end if;
  elsif op='view' then
    if target is null or not exists(select from private.mochi_controls where member=target and not closing and suspended_at is null)
      then return '{"status":"unavailable"}'::jsonb; end if;
    return public.mochi_profile_v1(actor,'view',owner_link);
  elsif op='export' then
    if receipt.purpose<>'reauth' or receipt.signed_in_at<clock_timestamp()-interval '5 minutes' or receipt.used
      then return '{"status":"fresh-login-required"}'::jsonb; end if;
    update private.mochi_receipts set used=true where session_id=receipt_id;
    profile:=public.mochi_profile_v1(actor,'read');
    details:=public.mochi_contributions_v1(actor,'status');
    insert into private.mochi_exports(member,epoch,expires_at,content) values(actor,self.epoch,clock_timestamp()+interval '24 hours',
      jsonb_build_object('profile',profile->'profile','fields',profile->'fields','opted',self.opted_at is not null,
        'owned',wallet->'account'->'owned','equipped',wallet->'account'->'equipped','balance',wallet->'account'->'balance',
        'history',coalesce((select jsonb_agg(jsonb_build_object('cakes',delta,'time',recorded_at,'rewardId',reward_id) order by id)
          from private.mochi_cakes_ledger where user_id=actor),'[]'::jsonb),
        'reviews',coalesce((select jsonb_agg(x.value-'actions') from jsonb_array_elements(details->'cases') x
          join private.mochi_contribution_cases c on c.id=(x.value->>'id')::uuid where c.recipient=actor),'[]'::jsonb)))
      returning id into export_id;
  elsif op='download' then
    select content into card from private.mochi_exports where member=actor and id=item::uuid and epoch=self.epoch and expires_at>clock_timestamp();
    if not found then return '{"status":"unavailable"}'::jsonb; end if;
    return jsonb_build_object('status','ok','export',card);
  elsif op not in ('status','reauth') then
    return '{"status":"invalid"}'::jsonb;
  end if;
  if status<>'ok' then return jsonb_build_object('status',status); end if;
  details:=public.mochi_contributions_v1(actor,'status');
  if details->>'status' is distinct from 'ok' then raise exception 'Membership lapsed'; end if;
  wallet:=public.mochi_cakes_v1(actor,'read')->'account';
  profile:=public.mochi_profile_v1(actor,'read');
  -- Keep private membership keys, internal references and all account identifiers off the wire.
  select coalesce(jsonb_agg(x.value || jsonb_build_object('kind',e.category,
    'actions', case when (self.role='reviewer' and x.value->>'state'='appealed') or
      (self.role='appeal' and x.value->>'state'='submitted') then '[]'::jsonb else x.value->'actions' end)),'[]')
  into cases from jsonb_array_elements(details->'cases') x join private.mochi_evidence e on e.event_case=(x.value->>'id')::uuid
    where e.proof is not null;
  return jsonb_strip_nulls(jsonb_build_object('status','ok','balance',wallet->'balance','owned',wallet->'owned',
    'equipped',wallet->'equipped','history',wallet->'ledger','profile',profile->'profile','revision',profile->'revision','link',profile->'link','opted',(select opted_at is not null from private.mochi_controls where member=actor),
    'fields',profile->'fields','sharing',profile->'sharing','cases',cases,'exportId',export_id));
end $$;
revoke all on function public.mochi_member_v1(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.mochi_member_v1(uuid,uuid,text,jsonb) to service_role;
revoke all on function private.mochi_signin_allowed(uuid,timestamptz),
  private.mochi_record_signin(uuid,uuid),
  private.mochi_expire_proof(),
  private.mochi_withdraw(uuid,boolean),
  private.mochi_replay_withdrawal(text,integer,boolean),
  private.mochi_prepare_closure(uuid) from public, anon, authenticated, service_role;
