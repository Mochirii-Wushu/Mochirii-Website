-- One verified owner editor. Account-only details never enter a shared card.
-- The existing link/handle viewer and all existing profile checks remain in v2.
create function public.mochi_profile_v3(
  p_actor uuid, p_session uuid, p_operation text, p_link uuid default null,
  p_alias text default null, p_bio text default null, p_fields text[] default null,
  p_sharing boolean default null, p_revision text default null, p_handle text default null,
  p_private jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  account public.member_profiles%rowtype;
  details jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  if p_operation = 'view' or p_operation is null
    or (p_operation = 'details' and p_private is null)
    or (p_private is not null and (
      p_operation not in ('save','details') or jsonb_typeof(p_private) <> 'object'
      or not (p_private ? 'stamp') or p_private - 'stamp' = '{}'::jsonb
      or p_private - array['stamp','gameUid','region','timezone','displayName','privateBio'] <> '{}'::jsonb
    )) then return '{"status":"invalid"}'::jsonb; end if;
  if p_private is not null and (
    exists(select from jsonb_each(p_private) d where jsonb_typeof(d.value) <> 'string')
    or p_private->>'stamp' !~ '^[a-f0-9]{64}$'
    or p_private->>'gameUid' !~ '^[0-9０-９]{0,40}$'
    or char_length(p_private->>'region') > 80 or char_length(p_private->>'timezone') > 80
    or char_length(btrim(p_private->>'displayName')) not between 2 and 40
    or char_length(p_private->>'privateBio') > 1000
  ) then return '{"status":"invalid"}'::jsonb; end if;

  -- v2 binds the session, checks current access and locks the member row.
  result := public.mochi_profile_v2(p_actor,p_session,
    case when p_operation='details' then 'read' else p_operation end,
    p_link,p_alias,p_bio,p_fields,p_sharing,p_revision,p_handle);
  if result->>'status' is distinct from 'ok' then return result; end if;
  select * into strict account from public.member_profiles where id=p_actor;
  if p_private is not null then
    -- Roll back any earlier handle reservation and consent rotation on conflict.
    if p_private->>'stamp' is distinct from encode(sha256(convert_to(
      jsonb_build_array(p_actor,account.updated_at)::text,'UTF8')), 'hex')
      then raise sqlstate 'PT409'; end if;
    update public.member_profiles set
      game_uid = case when p_private ? 'gameUid' then p_private->>'gameUid' else game_uid end,
      region = case when p_private ? 'region' then nullif(btrim(p_private->>'region'),'') else region end,
      timezone = case when p_private ? 'timezone' then nullif(btrim(p_private->>'timezone'),'') else timezone end,
      display_name = coalesce(btrim(p_private->>'displayName'),display_name),
      bio = case when p_private ? 'privateBio' then nullif(btrim(p_private->>'privateBio'),'') else bio end
    where id=p_actor returning * into strict account;
  end if;
  details := jsonb_build_object(
    'stamp',encode(sha256(convert_to(jsonb_build_array(p_actor,account.updated_at)::text,'UTF8')), 'hex'),
    'gameUid',coalesce(account.game_uid,''),'region',coalesce(account.region,''),
    'timezone',coalesce(account.timezone,''),'displayName',coalesce(account.display_name,''),
    'privateBio',coalesce(account.bio,''));
  if account.has_required_discord_roles and account.discord_verified_at between
      clock_timestamp() - interval '168 hours' and clock_timestamp()
      and exists (select from public.member_auth_identities i where i.user_id=p_actor
        and i.provider='discord' and i.active and i.provider_subject=account.discord_user_id) then
    details := details || jsonb_build_object('discordHandle',account.discord_handle);
  end if;
  return result || jsonb_build_object('privateDetails',details);
exception when sqlstate 'PT409' then return '{"status":"conflict"}'::jsonb;
end $$;
revoke all on function public.mochi_profile_v3(uuid,uuid,text,uuid,text,text,text[],boolean,text,text,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.mochi_profile_v3(uuid,uuid,text,uuid,text,text,text[],boolean,text,text,jsonb)
  to service_role;
