-- Only the verified member Edge Function may invoke this wallet. There is no
-- issuance endpoint, initial balance, public view or production activation.
create table private.mochi_cakes_offers (
  reward_id text primary key,
  name text not null,
  slot text not null check (slot in ('badge', 'sticker', 'frame', 'banner', 'nameplate')),
  cost integer not null check (cost >= 0),
  version text not null,
  unique (reward_id, slot)
);

insert into private.mochi_cakes_offers (reward_id, name, slot, cost, version)
values
  ('tea-toast', 'Tea Toast', 'sticker', 0, '1.0'),
  ('rice-stamp', 'Rice Stamp', 'badge', 10, '1.0'),
  ('lotus-hello', 'Lotus Hello', 'sticker', 15, '1.0'),
  ('bamboo-guard', 'Bamboo Guard', 'frame', 25, '1.0'),
  ('lantern-guide', 'Lantern Guide', 'sticker', 5, '1.0'),
  ('plum-wink', 'Plum Wink', 'sticker', 5, '1.0'),
  ('scroll-scribe', 'Scroll Scribe', 'sticker', 5, '1.0'),
  ('moon-nap', 'Moon Nap', 'sticker', 5, '1.0'),
  ('bamboo-bow', 'Bamboo Bow', 'sticker', 5, '1.0'),
  ('lotus-splash', 'Lotus Splash', 'sticker', 5, '1.0'),
  ('cloud-hop', 'Cloud Hop', 'sticker', 5, '1.0'),
  ('peach-blush', 'Peach Blush', 'sticker', 5, '1.0'),
  ('rice-rain', 'Rice Rain', 'sticker', 5, '1.0'),
  ('pavilion-hello', 'Pavilion Hello', 'sticker', 5, '1.0'),
  ('jade-fan', 'Jade Fan', 'sticker', 5, '1.0'),
  ('jade-gateway', 'Jade Gateway', 'frame', 30, '1.0'),
  ('lantern-loop', 'Lantern Loop', 'frame', 35, '1.0'),
  ('plum-crescent', 'Plum Crescent', 'frame', 40, '1.0'),
  ('cloud-terrace', 'Cloud Terrace', 'frame', 45, '1.0'),
  ('amber-seal', 'Amber Seal', 'frame', 50, '1.0'),
  ('crescent-watch', 'Crescent Watch', 'banner', 40, '1.0'),
  ('jade-crossing', 'Jade Crossing', 'banner', 40, '1.0'),
  ('plum-ridge', 'Plum Ridge', 'banner', 40, '1.0'),
  ('lantern-quay', 'Lantern Quay', 'banner', 40, '1.0'),
  ('lilac-moonfall', 'Lilac Moonfall', 'banner', 40, '1.0'),
  ('tea-terrace', 'Tea Terrace', 'banner', 40, '1.0'),
  ('jade-signature', 'Jade Signature', 'nameplate', 25, '1.0'),
  ('plum-signature', 'Plum Signature', 'nameplate', 25, '1.0'),
  ('amber-signature', 'Amber Signature', 'nameplate', 25, '1.0'),
  ('lilac-signature', 'Lilac Signature', 'nameplate', 25, '1.0');

create table private.mochi_cakes_ledger (
  id bigint generated always as identity primary key check (id <= 9007199254740991),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  delta integer not null,
  reward_id text references private.mochi_cakes_offers(reward_id),
  version text,
  recorded_at timestamptz not null default clock_timestamp(),
  unique (user_id, request_id),
  unique (user_id, reward_id),
  check ((reward_id is null and version is null and delta > 0)
      or (reward_id is not null and version is not null and delta <= 0))
);

create index mochi_cakes_ledger_history_idx on private.mochi_cakes_ledger (user_id, id desc);

-- The unique redemption row is the entitlement. Equipment can reference only
-- this owner's redeemed item and the catalogue's matching slot.
create table private.mochi_cakes_equipment (
  user_id uuid not null,
  slot text not null,
  reward_id text not null,
  primary key (user_id, slot),
  foreign key (user_id, reward_id) references private.mochi_cakes_ledger(user_id, reward_id) on delete cascade,
  foreign key (reward_id, slot) references private.mochi_cakes_offers(reward_id, slot)
);

create table private.mochi_cakes_consent (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null,
  recorded_at timestamptz not null default clock_timestamp()
);

create table private.mochi_cakes_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  payload jsonb not null,
  status text not null check (status in ('ok', 'not-owned', 'insufficient')),
  primary key (user_id, request_id)
);

alter table private.mochi_cakes_offers enable row level security;
alter table private.mochi_cakes_ledger enable row level security;
alter table private.mochi_cakes_equipment enable row level security;
alter table private.mochi_cakes_consent enable row level security;
alter table private.mochi_cakes_requests enable row level security;

revoke all on table private.mochi_cakes_offers, private.mochi_cakes_ledger,
  private.mochi_cakes_equipment, private.mochi_cakes_consent, private.mochi_cakes_requests
  from public, anon, authenticated, service_role;
revoke all on sequence private.mochi_cakes_ledger_id_seq from public, anon, authenticated, service_role;

create function public.mochi_cakes_v1(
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
    or (p_slot is not null and p_slot not in ('badge', 'sticker', 'frame', 'banner', 'nameplate'))
  then
    return jsonb_build_object('status', 'invalid');
  end if;

  if p_reward_id is not null then
    select * into offer from private.mochi_cakes_offers where reward_id = p_reward_id;
    if not found or (p_operation = 'equip' and offer.slot <> p_slot) then
      return jsonb_build_object('status', 'invalid');
    end if;
  end if;

  -- Serialize decisions for this member, including rechecks after waiting.
  select * into profile from public.member_profiles where id = p_user_id for update;
  if not found or profile.member_status <> 'active' then
    return jsonb_build_object('status', 'session-required');
  end if;
  checked_at := clock_timestamp();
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
        if exists (select 1 from private.mochi_cakes_ledger
          where user_id = p_user_id and reward_id = p_reward_id) then
          outcome := 'ok';
        elsif balance < offer.cost then
          outcome := 'insufficient';
        else
          insert into private.mochi_cakes_ledger (user_id, request_id, delta, reward_id, version)
          values (p_user_id, p_request_id, -offer.cost, offer.reward_id, offer.version);
          balance := balance - offer.cost;
        end if;
      elsif p_operation = 'equip' then
        if p_reward_id is null then
          delete from private.mochi_cakes_equipment where user_id = p_user_id and slot = p_slot;
        elsif not exists (select 1 from private.mochi_cakes_ledger
          where user_id = p_user_id and reward_id = p_reward_id) then
          outcome := 'not-owned';
        else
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
      'label', coalesce('Redeemed ' || item.name, 'Earned Mochi Cakes')
    ) order by entry.id desc)
      from (select id, delta, recorded_at, reward_id from private.mochi_cakes_ledger
        where user_id = p_user_id order by id desc limit 50) as entry
      left join private.mochi_cakes_offers as item on item.reward_id = entry.reward_id), '[]'::jsonb)
  ));
end;
$$;

revoke all on function public.mochi_cakes_v1(uuid, text, uuid, text, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.mochi_cakes_v1(uuid, text, uuid, text, text, boolean) to service_role;
