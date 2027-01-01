-- Private review only. No historical opt-in, job or publication is updated.
alter table public.gallery_submissions
  add column facebook_opt_in boolean not null default false,
  add column tiktok_opt_in boolean not null default false,
  add column gallery_credit_alias text check (gallery_credit_alias is null or
    (char_length(gallery_credit_alias) between 1 and 32
      and gallery_credit_alias ~ '^[[:alnum:]][[:alnum:]̀-ͯ _.-]*$'
      and strpos(gallery_credit_alias, '..') = 0
      and btrim(gallery_credit_alias) <> '')),
  add column content_sha256 text check (content_sha256 ~ '^[a-f0-9]{64}$'),
  add column consent_object_version text,
  add column display_webp_path text,
  add column display_object_version text,
  add column display_webp_size bigint check (display_webp_size between 1 and 52428800),
  add constraint gallery_consent_binding check (
    (not facebook_opt_in and not tiktok_opt_in and gallery_credit_alias is null)
    or (submission_source = 'website' and content_sha256 is not null)),
  add constraint gallery_display_binding check (
    (display_webp_path is null and display_object_version is null and display_webp_size is null) or
    (content_sha256 is not null and display_object_version is not null and display_webp_size is not null and display_webp_path is not null
      and display_webp_path ~ ('^_approved/images/' || id::text || '/[0-9a-f]{64}\.webp$')));

grant insert (facebook_opt_in, tiktok_opt_in, gallery_credit_alias, content_sha256)
  on public.gallery_submissions to authenticated;
create index gallery_review_digest_idx on public.gallery_submissions(content_sha256)
  where display_webp_path is not null;

-- A second upload may not silently inherit a withdrawn or pending grant.
create unique index gallery_member_pending_digest_idx on public.gallery_submissions(user_id,content_sha256)
  where status = 'pending' and content_sha256 is not null;

-- No member, dashboard or worker may infer another platform from Instagram.
create table private.gallery_consent_events (
  id bigint generated always as identity primary key,
  submission_id uuid not null,
  actor_id uuid not null,
  platform text not null check (platform in ('instagram','facebook','tiktok')),
  operation text not null check (operation in ('granted','withdrawn','takedown-review','manual_review','deferred')),
  copy_version text not null,
  content_sha256 text,
  recorded_at timestamptz not null default clock_timestamp(),
  reason text,
  unique (submission_id, platform, operation)
);
create table private.gallery_manual_reviews (
  submission_id uuid not null references public.gallery_submissions(id) on delete cascade,
  platform text not null check (platform in ('facebook','tiktok')),
  status text not null check (status in ('manual_review','deferred','needs_verification','canceled')),
  content_sha256 text not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (submission_id, platform)
);
alter table private.gallery_consent_events enable row level security;
alter table private.gallery_manual_reviews enable row level security;
revoke all on private.gallery_consent_events, private.gallery_manual_reviews from public, anon, authenticated, service_role;

create function private.gallery_bind_consent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  src storage.objects%rowtype;
begin
  if tg_op = 'INSERT' then
    if new.submission_source = 'website' and (auth.role() = 'authenticated' or new.content_sha256 is not null) then
      if new.content_sha256 is null or new.status <> 'pending'
         or not private.member_can_share_account_links(new.user_id) then
        raise exception 'Current membership and an image digest are required.' using errcode = '42501';
      end if;
      select * into src from storage.objects
        where bucket_id = 'member-gallery' and name = new.storage_path
          and coalesce(owner_id, owner::text) = new.user_id::text for share;
      if not found or nullif(src.version, '') is null
         or src.metadata->>'size' is distinct from new.size_bytes::text
         or lower(src.metadata->>'mimetype') is distinct from new.mime_type then
        raise exception 'Original image unavailable.' using errcode = '23514';
      end if;
      new.consent_object_version := src.version;
      new.gallery_credit_alias := nullif(normalize(btrim(new.gallery_credit_alias), NFC), '');
      new.instagram_opt_in_at := case when new.instagram_opt_in then clock_timestamp() end;
      new.instagram_opt_in_source := case when new.instagram_opt_in then 'website_upload' end;
      new.instagram_opt_in_copy_version := case when new.instagram_opt_in then 'website-platform-v2' end;
    end if;
    return new;
  end if;

  if old.content_sha256 is null then return new; end if;
  if row(old.content_sha256,old.consent_object_version,old.user_id,old.storage_path,old.mime_type,old.size_bytes,
         old.gallery_credit_alias,old.caption,old.title,old.category)
     is distinct from row(new.content_sha256,new.consent_object_version,new.user_id,new.storage_path,new.mime_type,new.size_bytes,
         new.gallery_credit_alias,new.caption,new.title,new.category)
     or (new.instagram_opt_in and not old.instagram_opt_in)
     or (new.facebook_opt_in and not old.facebook_opt_in)
     or (new.tiktok_opt_in and not old.tiktok_opt_in) then
    raise exception 'Changed content requires a new submission.' using errcode = '23514';
  end if;
  if old.status = 'pending' and new.status = 'approved' then
    if new.display_webp_path is null or not private.member_can_share_account_links(new.user_id)
       or not exists (select 1 from storage.objects where bucket_id = 'member-gallery'
         and name = new.storage_path and version = new.consent_object_version for share)
       or not exists (select 1 from storage.objects where bucket_id = 'member-gallery'
         and name = new.display_webp_path and version = new.display_object_version for share) then
      raise exception 'Verified gallery media required.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.gallery_bind_consent() from public, anon, authenticated, service_role;
create trigger gallery_bind_consent before insert or update on public.gallery_submissions
  for each row execute function private.gallery_bind_consent();

-- Only an independently authorised processor may attest decoded bytes and a stripped,
-- high-resolution display derivative. The Website browser cannot attest its own digest.
create function public.gallery_attest_review_media(p_submission_id uuid, p_digest text,
  p_storage_version text, p_display_sha256 text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  item public.gallery_submissions%rowtype;
  display_path text := '_approved/images/' || p_submission_id::text || '/' || p_display_sha256 || '.webp';
  display_version text;
  display_size bigint;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required.' using errcode = '42501';
  end if;
  select * into item from public.gallery_submissions where id = p_submission_id and status = 'pending'
    and content_sha256 = p_digest and consent_object_version = p_storage_version for update;
  if not found or p_display_sha256 is null or p_display_sha256 !~ '^[0-9a-f]{64}$'
      or not exists (select 1 from storage.objects where bucket_id = 'member-gallery'
        and name = item.storage_path and version = p_storage_version for share) then return false; end if;
  select version, (metadata->>'size')::bigint into display_version, display_size from storage.objects where bucket_id = 'member-gallery'
    and name = display_path and metadata->>'mimetype' = 'image/webp'
    and case when metadata->>'size' ~ '^[0-9]{1,8}$' then (metadata->>'size')::bigint between 1 and 52428800 else false end
    for share;
  if nullif(display_version,'') is null then return false; end if;
  if item.display_webp_path is not null then
    return item.display_webp_path = display_path and item.display_object_version = display_version;
  end if;
  update public.gallery_submissions set display_webp_path = display_path, display_object_version = display_version, display_webp_size = display_size
    where id = p_submission_id;
  return true;
end;
$$;
revoke all on function public.gallery_attest_review_media(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.gallery_attest_review_media(uuid,text,text,text) to service_role;

-- The existing moderation transaction supplies the thumbnail, submission and moderator audit.
-- This trigger adds exactly the selected review rows without granting authority to publish.
create function private.gallery_queue_consent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  platform_name text;
  ig public.gallery_instagram_publish_jobs%rowtype;
begin
  if new.content_sha256 is null then return new; end if;
  if tg_op = 'UPDATE' and (old.status <> 'pending' or new.status <> 'approved') then return new; end if;
  foreach platform_name in array array['instagram','facebook','tiktok'] loop
    if not (case platform_name when 'instagram' then new.instagram_opt_in
       when 'facebook' then new.facebook_opt_in else new.tiktok_opt_in end) then continue; end if;
    if tg_op = 'INSERT' then
      insert into private.gallery_consent_events(submission_id,actor_id,platform,operation,copy_version,content_sha256)
      values(new.id,new.user_id,platform_name,'granted','website-platform-v2',new.content_sha256);
    elsif platform_name = 'instagram' then
      insert into public.gallery_instagram_publish_jobs(submission_id,status,eligibility_reason,caption,alt_text,queued_by)
      values(new.id,case when new.mime_type = 'image/jpeg' then 'queued' else 'ineligible' end,
        case when new.mime_type <> 'image/jpeg' then 'Instagram v1 publishing supports JPEG images only.' end,
        concat_ws(E'\n\n',nullif(new.title,''),nullif(new.caption,''),'Shared from the Mōchirīī guild gallery.'),
        'Mōchirīī guild gallery submission: ' || coalesce(nullif(new.title,''),'Member gallery image'),new.reviewed_by)
      returning * into ig;
      insert into public.gallery_instagram_publish_events(job_id,submission_id,actor_id,action)
        values(ig.id,new.id,new.reviewed_by,ig.status);
    else
      insert into private.gallery_manual_reviews(submission_id,platform,status,content_sha256)
        values(new.id,platform_name,'manual_review',new.content_sha256);
      insert into private.gallery_consent_events(submission_id,actor_id,platform,operation,copy_version,content_sha256)
        values(new.id,new.reviewed_by,platform_name,'manual_review','website-platform-v2',new.content_sha256);
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.gallery_queue_consent() from public, anon, authenticated, service_role;
create trigger gallery_queue_consent after insert or update of status on public.gallery_submissions
  for each row execute function private.gallery_queue_consent();

-- Withdrawal remains available to the owning authenticated account even if its
-- upload privileges expire. No other person's case can be inspected through it.
create function public.withdraw_gallery_consent(p_submission_id uuid,p_platform text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item public.gallery_submissions%rowtype;
  ig public.gallery_instagram_publish_jobs%rowtype;
  outcome text := 'withdrawn';
begin
  if auth.role() is distinct from 'authenticated' or auth.uid() is null or p_platform is null
     or p_platform not in ('instagram','facebook','tiktok') then return '{"status":"denied"}'::jsonb; end if;
  select * into item from public.gallery_submissions where id = p_submission_id and user_id = auth.uid() for update;
  if not found then return '{"status":"denied"}'::jsonb; end if;
  if not (case p_platform when 'instagram' then item.instagram_opt_in
      when 'facebook' then item.facebook_opt_in else item.tiktok_opt_in end) then
    if exists(select 1 from private.gallery_consent_events where submission_id = item.id
        and platform = p_platform and operation = 'takedown-review') then return '{"status":"takedown-review"}'::jsonb; end if;
    return '{"status":"already-withdrawn"}'::jsonb;
  end if;
  if p_platform = 'instagram' then
    if item.content_sha256 is null then
      insert into private.gallery_consent_events(submission_id,actor_id,platform,operation,copy_version,recorded_at)
        values (item.id,item.user_id,'instagram','granted',item.instagram_opt_in_copy_version,item.instagram_opt_in_at)
        on conflict do nothing;
    end if;
    select * into ig from public.gallery_instagram_publish_jobs where submission_id = item.id for update;
    if found then
      if ig.status in ('publishing','published','failed','shared_manually')
        or ig.instagram_media_id is not null or ig.instagram_container_id is not null or ig.instagram_permalink is not null
        or (ig.status = 'queued' and item.content_sha256 is null) then
        outcome := 'takedown-review';
      elsif ig.status in ('queued','ineligible') then
        update public.gallery_instagram_publish_jobs set status = 'canceled' where id = ig.id;
        -- The private consent audit below records the withdrawing owner.
        -- The system cancellation must not create a second Auth deletion blocker.
        insert into public.gallery_instagram_publish_events(job_id,submission_id,actor_id,action)
          values(ig.id,item.id,null,'canceled');
      end if;
    end if;
    update public.gallery_submissions set instagram_opt_in = false, instagram_opt_in_at = null,
      instagram_opt_in_source = null, instagram_opt_in_copy_version = null where id = item.id;
  else
    update private.gallery_manual_reviews set status = 'canceled',updated_at = clock_timestamp()
      where submission_id = item.id and platform = p_platform and status in ('manual_review','deferred');
    if exists(select 1 from private.gallery_manual_reviews where submission_id = item.id
      and platform = p_platform and status = 'needs_verification') then outcome := 'takedown-review'; end if;
    update public.gallery_submissions set facebook_opt_in = facebook_opt_in and p_platform <> 'facebook',
      tiktok_opt_in = tiktok_opt_in and p_platform <> 'tiktok' where id = item.id;
  end if;
  insert into private.gallery_consent_events(submission_id,actor_id,platform,operation,copy_version,content_sha256)
    values(item.id,auth.uid(),p_platform,outcome,case when p_platform='instagram' then
      coalesce(item.instagram_opt_in_copy_version,'legacy') else 'website-platform-v2' end,item.content_sha256);
  return jsonb_build_object('status',outcome);
end;
$$;
revoke all on function public.withdraw_gallery_consent(uuid,text) from public, anon;
grant execute on function public.withdraw_gallery_consent(uuid,text) to authenticated;

create function public.gallery_defer_manual_review(p_submission_id uuid,p_platform text,p_moderator uuid,p_reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  item public.gallery_submissions%rowtype;
begin
  if auth.role() is distinct from 'service_role' or p_moderator is null or p_platform is null
    or p_platform not in ('facebook','tiktok') or nullif(btrim(p_reason),'') is null or length(p_reason)>500 then
    return false;
  end if;
  select * into item from public.gallery_submissions where id = p_submission_id and status = 'approved' for update;
  if not found or not (case when p_platform='facebook' then item.facebook_opt_in else item.tiktok_opt_in end) then
    return false;
  end if;
  update private.gallery_manual_reviews set status = 'deferred',updated_at = clock_timestamp()
    where submission_id = item.id and platform = p_platform and status = 'manual_review';
  if not found then return false; end if;
  insert into private.gallery_consent_events(submission_id,actor_id,platform,operation,copy_version,content_sha256,reason)
    values(item.id,p_moderator,p_platform,'deferred','website-platform-v2',item.content_sha256,btrim(p_reason));
  return true;
end;
$$;
revoke all on function public.gallery_defer_manual_review(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.gallery_defer_manual_review(uuid,text,uuid,text) to service_role;

create function public.gallery_social_review_summary(p_submission_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' or cardinality(p_submission_ids)>50 then
    raise exception 'Moderator request required.' using errcode='42501';
  end if;
  return coalesce((select jsonb_object_agg(item.id,jsonb_build_object(
    'duplicateCount',case when item.display_webp_path is null then 0 else
      (select count(*) from public.gallery_submissions other
       where other.content_sha256=item.content_sha256 and other.id<>item.id and other.display_webp_path is not null) end,
    'socialJobs',coalesce((select jsonb_agg(jsonb_build_object('platform',job.platform,
      'status',job.status,'updatedAt',job.updated_at) order by job.platform) from (
      select platform,status,updated_at from private.gallery_manual_reviews where submission_id = item.id
      union all
      select 'instagram',case when status in ('failed','publishing') or
         (status='queued' and (item.content_sha256 is null or not item.instagram_opt_in))
        then 'needs_verification' else status end,updated_at
        from public.gallery_instagram_publish_jobs where submission_id = item.id
    ) job),'[]'::jsonb)
  )) from public.gallery_submissions item where item.id = any(p_submission_ids)),'{}'::jsonb);
end;
$$;
revoke all on function public.gallery_social_review_summary(uuid[]) from public, anon, authenticated;
grant execute on function public.gallery_social_review_summary(uuid[]) to service_role;

-- The candidate deliberately cannot transmit or mark a post as shared. Retain
-- existing IDs and state even if a previous handler races the rollout.
create function private.gallery_publication_hold()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status in ('queued','ineligible') and exists (
      select 1 from public.gallery_submissions where id = new.submission_id
      and status = 'approved' and instagram_opt_in for share
    ) then return new; end if;
  elsif old.status in ('queued','ineligible') and new.status='canceled'
    and old.instagram_media_id is null and old.instagram_permalink is null and old.instagram_container_id is null
    and new.instagram_media_id is null and new.instagram_permalink is null and new.instagram_container_id is null then
    return new;
  end if;
  raise exception 'Publication is on hold.' using errcode='42501';
end;
$$;
revoke all on function private.gallery_publication_hold() from public, anon, authenticated, service_role;
create trigger gallery_publication_hold before insert or update on public.gallery_instagram_publish_jobs
  for each row execute function private.gallery_publication_hold();
