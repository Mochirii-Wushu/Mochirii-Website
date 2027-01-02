-- A guild handle is separate from the retired public slug, Discord identity
-- and private WWM UID. An opaque link alone never opts a profile into search.
create function private.mochi_normalize_wwm_uid() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.game_uid is not distinct from old.game_uid then return new; end if;
  if tg_op = 'UPDATE' and auth.role() = 'authenticated' and (new.id is distinct from auth.uid()
     or not exists(select from auth.sessions s where s.id = (auth.jwt()->>'session_id')::uuid
       and s.user_id = new.id and s.created_at <= clock_timestamp()
       and (s.not_after is null or s.not_after > clock_timestamp()) for share))
    then raise insufficient_privilege; end if;
  new.game_uid := nullif(translate(btrim(new.game_uid), '０１２３４５６７８９', '0123456789'), '');
  if new.game_uid is not null and new.game_uid !~ '^[0-9]{1,40}$' then
    raise check_violation using message = 'WWM UID must contain digits only.';
  end if;
  return new;
end $$;
revoke all on function private.mochi_normalize_wwm_uid() from public, anon, authenticated, service_role;
create trigger mochi_normalize_wwm_uid before insert or update of game_uid on public.member_profiles
  for each row execute function private.mochi_normalize_wwm_uid();

-- A rename never redirects an old URL to the new identity or another member.
-- Retired names leave only a reservation digest, with no account reference.
create table private.mochi_handle_reservations (fingerprint bytea primary key);
alter table private.mochi_handle_reservations enable row level security;
revoke all on table private.mochi_handle_reservations from public, anon, authenticated, service_role;
alter table private.mochi_member_profiles
  add column lookup_handle text unique,
  add column lookup_consent uuid;

create function private.mochi_valid_handle(candidate text) returns boolean
language sql immutable strict security invoker set search_path = '' as $$
  select candidate collate "C" ~ '^[a-z][a-z0-9-]{1,22}[a-z0-9]$'
    and candidate !~ '(--|[0-9]{6})'
    and replace(candidate, '-', '') !~ '^(admin|moderator|mod|official|staff|support|guildleader|viceleader|steward|hallleader|dharmapala|petalkeeper|lotuswarden|kitoko|mochirii|reaper|root|system|account|auth|login|logout|profile|privacy|members?|twills|meenari|blackheart|sinbell|mrssya)[0-9]*$'
$$;

-- Bind consent to the exact link version. Existing withdrawals and legacy
-- writes clear or rotate share_link, immediately invalidating lookup.
create function private.mochi_lookup_link(candidate text) returns uuid
language sql stable security invoker set search_path = '' as $$
  select share_link from private.mochi_member_profiles
  where lookup_handle = candidate and lookup_consent = share_link
$$;

create function private.mochi_profile_address(actor uuid, candidate text, result jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  current_handle text;
  badge text;
begin
  if result->>'status' is distinct from 'ok' then return result; end if;
  -- Only the owner sees a current, unambiguous vanity rank. It grants no rights.
  select min(r.label) into badge from public.member_profiles p
    join public.discord_resources r on r.discord_id = any(p.discord_roles)
    join public.discord_resources guild on guild.kind = 'guild' and guild.enabled and guild.discord_id = r.discord_parent_id
    where p.id = actor and p.has_required_discord_roles and p.member_status = 'active'
      and p.discord_verified_at between clock_timestamp() - interval '168 hours' and clock_timestamp()
      and exists (select from public.member_auth_identities i where i.user_id = actor and i.provider = 'discord'
        and i.active and i.provider_subject = p.discord_user_id)
      and r.enabled and r.kind = 'role' and r.metadata @> '{"managedBy":"reaper-rank-sync","vanityOnly":true}'::jsonb
      and r.metadata->>'rankOrder' = array_position(array['Guild Leader','Vice Leader','Steward','Hall Leader',
        'Dharmapāla','Petal Keeper','Lotus Warden','Kitoko','Mōchī Blossom','Young Bamboo','Rice Sprout'],r.label)::text
    having count(*) = 1;
  if badge is not null then result := jsonb_set(result,'{profile,rank}',to_jsonb(badge)); end if;
  if result->>'sharing' is distinct from 'true' then return result; end if;
  if candidate is not null then
    -- Both callers save through v1 first, holding its per-member lock.
    -- A unique collision aborts the entire enclosing save, including link rotation.
    if not exists(select from private.mochi_member_profiles where user_id = actor and lookup_handle = candidate) then
      insert into private.mochi_handle_reservations values (sha256(convert_to(candidate, 'UTF8')));
    end if;
    update private.mochi_member_profiles set lookup_handle = candidate, lookup_consent = share_link
      where user_id = actor and share_link = (result->>'link')::uuid;
  end if;
  select lookup_handle into current_handle from private.mochi_member_profiles
    where user_id = actor and lookup_consent = share_link and share_link = (result->>'link')::uuid;
  if current_handle is not null then
    return result || jsonb_build_object('handle', current_handle);
  end if;
  return result;
end $$;
revoke all on function private.mochi_valid_handle(text), private.mochi_lookup_link(text),
  private.mochi_profile_address(uuid,text,jsonb) from public, anon, authenticated, service_role;

-- Only the verified Edge function may supply the current actor and Auth session.
-- Keep the v1 projection, revision checks, link rotation and both verification checks.
create function public.mochi_profile_v2(
  p_actor uuid, p_session uuid, p_operation text, p_link uuid default null,
  p_alias text default null, p_bio text default null, p_fields text[] default null,
  p_sharing boolean default null, p_revision text default null, p_handle text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  target uuid;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  if p_handle is not null then
    if not private.mochi_valid_handle(p_handle) or p_link is not null
       or p_operation not in ('save','view') or (p_operation = 'save' and p_sharing is not true)
      then return '{"status":"invalid"}'::jsonb; end if;
    if p_operation = 'view' then p_link := coalesce(private.mochi_lookup_link(p_handle), gen_random_uuid()); end if;
  end if;
  if p_operation = 'view' then
    select user_id into target from private.mochi_member_profiles where share_link = p_link;
  end if;
  perform id from public.member_profiles where id in (p_actor, target) order by id for update;
  perform user_id from public.member_verifications where user_id in (p_actor, target) order by user_id for share;
  if not exists(select from auth.sessions s where s.id = p_session and s.user_id = p_actor
    and s.created_at <= clock_timestamp() and (s.not_after is null or s.not_after > clock_timestamp()) for share)
    or exists(select from private.mochi_controls where member = p_actor and (closing or suspended_at is not null))
    then return '{"status":"session-required"}'::jsonb; end if;
  if exists(select from private.mochi_controls where member = target and (closing or suspended_at is not null))
    then return '{"status":"unavailable"}'::jsonb; end if;
  result := public.mochi_profile_v1(p_actor,p_operation,p_link,p_alias,p_bio,p_fields,p_sharing,p_revision);
  if p_operation = 'view' then return result; end if;
  return private.mochi_profile_address(p_actor,p_handle,result);
exception when unique_violation then
  if p_handle is null then raise; end if;
  return '{"status":"handle-unavailable"}'::jsonb;
end $$;
revoke all on function public.mochi_profile_v2(uuid,uuid,text,uuid,text,text,text[],boolean,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.mochi_profile_v2(uuid,uuid,text,uuid,text,text,text[],boolean,text,text)
  to service_role;

-- Preserve the full review governance contract, including session receipts,
-- independent approvers, closure and withdrawal, behind a single entry point.
alter function public.mochi_member_v1(uuid,uuid,text,jsonb) set schema private;
revoke all on function private.mochi_member_v1(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
create function public.mochi_member_v1(actor uuid, receipt_id uuid, op text, opts jsonb default '{}')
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
  result := private.mochi_member_v1(actor,receipt_id,op,opts);
  if result->>'status' = 'ok' and result ? 'balance' then
    result := private.mochi_profile_address(actor, candidate, result);
    result := result || jsonb_build_object('progress',private.mochi_cakes_progress(actor,clock_timestamp()));
  end if;
  return result;
exception when unique_violation then
  if candidate is null then raise; end if;
  return '{"status":"handle-unavailable"}'::jsonb;
end $$;
revoke all on function public.mochi_member_v1(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.mochi_member_v1(uuid,uuid,text,jsonb) to service_role;
