-- Private guild profiles are a separate consent surface. Legacy public profile
-- settings and the wallet's display preference cannot authorize this reader.
create table private.mochi_member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  alias text not null,
  bio text not null,
  fields text[] not null,
  share_link uuid unique,
  spotlight_id uuid,
  spotlight_revision uuid,
  selected_links uuid[] not null default '{}',
  updated_at timestamptz not null default clock_timestamp()
);
alter table private.mochi_member_profiles enable row level security;
revoke all on table private.mochi_member_profiles from public, anon, authenticated, service_role;

create function public.mochi_profile_v1(
  p_actor uuid,
  p_operation text,
  p_link uuid default null,
  p_alias text default null,
  p_bio text default null,
  p_fields text[] default null,
  p_sharing boolean default null,
  p_revision text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := p_actor;
  profile private.mochi_member_profiles%rowtype;
  owner_wallet jsonb;
  result jsonb;
  card jsonb;
  links jsonb;
  link_ids uuid[];
  spotlight record;
  shared_view boolean := p_operation = 'view';
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role authorization is required.' using errcode = '42501';
  end if;
  if p_actor is null or p_operation is null or p_operation not in ('read','save','revoke','view')
    or shared_view <> (p_link is not null)
    or (p_operation <> 'save' and p_revision is not null)
    or (p_operation <> 'save' and (p_alias is not null or p_bio is not null or p_fields is not null or p_sharing is not null))
  then
    return jsonb_build_object('status','invalid');
  end if;

  if p_operation = 'save' then
    if p_alias is null or char_length(p_alias) not between 2 and 40
      or p_alias <> btrim(p_alias) or p_alias !~ '^[[:alnum:]][[:alnum:] ._''’\-̀-ͯก-๎ກ-ໍက-႟ក-៓ஂ-௺]+$'
      or p_alias <> normalize(p_alias, NFC)
      or p_alias ~ '[[:digit:]]{6,}'
      or p_bio is null or char_length(p_bio) > 1000
      or replace(p_bio, chr(10), '') ~ '[<>@[:cntrl:]]'
      or p_bio ~* '(https?:|www\.|[[:digit:]]{6,})'
      or exists (select 1 from unnest(array[8203,8204,8205,8234,8235,8236,8237,8238,8288,8294,8295,8296,8297,65279]) as point
        where strpos(p_bio,chr(point)) > 0)
      or p_fields is null or cardinality(p_fields) > 5 or coalesce(array_ndims(p_fields), 1) <> 1
      or not p_fields <@ array['bio','links','equipped','achievements','gallery']::text[]
      or cardinality(p_fields) <> (select count(distinct field) from unnest(p_fields) as field)
      or p_sharing is null
    then
      return jsonb_build_object('status','invalid');
    end if;
  end if;

  -- Resolve access from the actor, never an owner ID supplied by a browser.
  if shared_view then
    select user_id into owner_id from private.mochi_member_profiles where share_link = p_link;
    if not found then owner_id := p_actor; end if;
  end if;

  -- Acquire locks in the wallet's order, then recheck the link after any
  -- concurrent save or withdrawal. Cross-views cannot deadlock each other.
  perform id from public.member_profiles where id in (p_actor, owner_id) order by id for update;
  if exists (
    select 1 from auth.users where id in (p_actor, owner_id)
      and (deleted_at is not null or banned_until > clock_timestamp())
  ) or exists (
    select 1 from public.member_verifications where user_id in (p_actor, owner_id)
      and gallery_access_status in ('rejected','revoked','expired')
  ) then
    return jsonb_build_object('status',case when shared_view then 'unavailable' else 'session-required' end);
  end if;
  owner_wallet := public.mochi_cakes_v1(p_actor,'read');
  if owner_wallet->>'status' is distinct from 'ok' then
    return jsonb_build_object('status','session-required');
  end if;
  if shared_view then
    select * into profile from private.mochi_member_profiles where user_id = owner_id and share_link = p_link;
    if not found then return jsonb_build_object('status','unavailable'); end if;
  else
    select * into profile from private.mochi_member_profiles where user_id = p_actor;
  end if;
  -- Read the same verified links for the editor, the revision check and
  -- the consent snapshot. The share projection never returns the revision.
  if not shared_view or 'links' = any(profile.fields) then
    select coalesce(jsonb_agg(jsonb_build_object('label',display_label,'url',profile_url)
      order by sort_order,id),'[]'::jsonb) , coalesce(array_agg(id order by sort_order,id), '{}')
      into links, link_ids
    from public.member_social_links
    where user_id = owner_id and is_visible and provider <> 'custom'
      and private.member_social_link_label_is_valid(provider,display_label)
      and private.member_social_link_url_is_valid(provider,profile_url)
      and (not shared_view or (id = any(profile.selected_links) and updated_at <= profile.updated_at));
  end if;
  -- Never inherit a different work when a featured submission changes.
  select g.id, g.thumbnail_revision_id as revision, left(g.title, 100) as title
    into spotlight from public.gallery_publishable_submissions(80,0) g
    where g.user_id = owner_id and nullif(btrim(g.title),'') is not null
      and g.title !~ '[<>@[:cntrl:]]' and g.title !~* '(https?:|www\.|[[:digit:]]{6,})'
      and (not shared_view or ('gallery' = any(profile.fields)
        and g.updated_at <= profile.updated_at
        and g.id = profile.spotlight_id and g.thumbnail_revision_id = profile.spotlight_revision))
    order by (g.id = profile.spotlight_id and g.thumbnail_revision_id = profile.spotlight_revision) desc nulls last,
             g.reviewed_at desc, g.id limit 1;
  if p_operation = 'save' then
    if 'gallery' = any(p_fields) and spotlight.id is null then
      return jsonb_build_object('status','conflict');
    end if;
    if p_revision is distinct from encode(sha256(convert_to(
      jsonb_build_array(profile.updated_at,link_ids,links,spotlight.id,spotlight.revision,spotlight.title)::text,'UTF8')), 'hex') then
      return jsonb_build_object('status','conflict');
    end if;
    insert into private.mochi_member_profiles (user_id,alias,bio,fields,share_link,selected_links,spotlight_id,spotlight_revision)
    values (p_actor,p_alias,p_bio,case when p_sharing then p_fields else '{}' end,
      case when p_sharing then gen_random_uuid() end,
      case when 'links' = any(p_fields) and p_sharing then link_ids else '{}' end,
      case when 'gallery' = any(p_fields) and p_sharing then spotlight.id end,
      case when 'gallery' = any(p_fields) and p_sharing then spotlight.revision end)
    on conflict (user_id) do update set alias = excluded.alias, bio = excluded.bio,
      fields = excluded.fields, share_link = excluded.share_link,
      selected_links = excluded.selected_links,
      spotlight_id = excluded.spotlight_id, spotlight_revision = excluded.spotlight_revision, updated_at = clock_timestamp()
    returning * into profile;
  elsif p_operation = 'revoke' then
    update private.mochi_member_profiles set share_link = null, spotlight_id = null, spotlight_revision = null, fields = '{}', selected_links = '{}',
      updated_at = clock_timestamp() where user_id = p_actor
      returning * into profile;
  end if;

  if owner_id <> p_actor then
    owner_wallet := public.mochi_cakes_v1(owner_id,'read');
    if owner_wallet->>'status' is distinct from 'ok' then
      return jsonb_build_object('status','unavailable');
    end if;
  end if;
  card := jsonb_build_object('alias',coalesce(profile.alias,''),'verified',true);
  if not shared_view or 'bio' = any(profile.fields) then
    card := card || jsonb_build_object('bio',coalesce(profile.bio,''));
  end if;
  if not shared_view or 'links' = any(profile.fields) then
    card := card || jsonb_build_object('links',links);
  end if;
  if not shared_view or 'equipped' = any(profile.fields) then
    card := card || jsonb_build_object('equipped',owner_wallet->'account'->'equipped');
  end if;
  if not shared_view or 'achievements' = any(profile.fields) then
    card := card || jsonb_build_object('achievements',
      case when jsonb_array_length(owner_wallet->'account'->'owned') > 0
        then jsonb_build_array('First reward redeemed') else '[]'::jsonb end);
  end if;
  if spotlight.id is not null then
    card := card || jsonb_build_object('gallery',spotlight.title);
  end if;
  result := jsonb_build_object('status','ok','profile',card);
  if not shared_view then
    result := result || jsonb_build_object('sharing',profile.share_link is not null,
      'revision',encode(sha256(convert_to(jsonb_build_array(profile.updated_at,link_ids,links,spotlight.id,spotlight.revision,spotlight.title)::text,'UTF8')), 'hex'),
      'fields',case when profile.spotlight_id is distinct from spotlight.id
        or profile.spotlight_revision is distinct from spotlight.revision
        then array_remove(coalesce(profile.fields,'{}'::text[]),'gallery')
        else coalesce(profile.fields,'{}'::text[]) end);
    if profile.share_link is not null then
      result := result || jsonb_build_object('link',profile.share_link);
    end if;
  end if;
  return result;
end;
$$;

revoke all on function public.mochi_profile_v1(uuid,text,uuid,text,text,text[],boolean,text)
  from public, anon, authenticated, service_role;
grant execute on function public.mochi_profile_v1(uuid,text,uuid,text,text,text[],boolean,text)
  to service_role;
