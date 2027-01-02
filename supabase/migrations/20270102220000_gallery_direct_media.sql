-- Service-only standard upload processing. No schedule, policy activation or
-- historical rewrite. A pending submission is the work item, not permission
-- to approve or publish it. Keep TUS and Discord admission separate.
create table private.gallery_direct_receipts (
  lease_hash bytea primary key,
  submission_id uuid not null references public.gallery_submissions(id) on delete cascade,
  actor_id uuid not null,
  owner_id uuid not null,
  size_bytes bigint not null check (size_bytes between 1 and 52428800),
  binding bytea not null,
  claimed_at timestamptz not null default clock_timestamp(),
  consumed_at timestamptz,
  finished_at timestamptz,
  outcome text check (outcome in ('sealed','failed','expired')),
  check ((finished_at is null) = (outcome is null)),
  check (outcome <> 'sealed' or consumed_at is not null)
);
alter table private.gallery_direct_receipts enable row level security;
revoke all on private.gallery_direct_receipts from public,anon,authenticated,service_role;
create unique index gallery_direct_one_active on private.gallery_direct_receipts ((true)) where outcome is null;
create unique index gallery_direct_one_seal on private.gallery_direct_receipts (submission_id) where outcome='sealed';
create index gallery_direct_attempts on private.gallery_direct_receipts (submission_id,claimed_at);
create index gallery_direct_budget on private.gallery_direct_receipts (claimed_at);

-- The Edge handler checks the live Moderator role as well. Never accept an
-- owner's assertion of another role, or infer one from a rank or screen name.
create function private.gallery_direct_moderator(p_actor uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select private.member_can_share_account_links(p_actor) and exists (
    select from public.member_profiles m where m.id=p_actor and m.has_required_discord_roles
      and m.discord_verified_at between now()-interval '7 days' and now()
      and '1078630751165222984'=any(m.discord_roles)
  );
$$;

-- Repeat this check under lock at claim, one-time source exchange and seal.
-- The fingerprint includes permissions and the exact current original. A
-- withdrawal or edit during decode invalidates this attempt, even for legacy
-- rows that do not yet have a trusted digest. No path comes from the caller.
create function private.gallery_direct_input(p_submission_id uuid,p_actor uuid)
returns table(source jsonb,binding bytea) language sql volatile security definer set search_path='' as $$
  select jsonb_build_object('path',s.storage_path,'owner',s.user_id,'bytes',s.size_bytes,
      'mime',s.mime_type,'digest',s.content_sha256,'version',o.version),
    extensions.digest(jsonb_build_array(s.user_id,s.storage_path,s.mime_type,s.size_bytes,s.content_sha256,
      o.id,o.version,s.title,s.caption,s.category,s.gallery_credit_alias,s.instagram_opt_in,
      s.instagram_opt_in_copy_version,s.facebook_opt_in,s.tiktok_opt_in)::text,'sha256')
  from public.gallery_submissions s join storage.objects o
    on o.bucket_id=s.storage_bucket and o.name=s.storage_path
  where s.id=p_submission_id and s.status='pending' and s.submission_source='website'
    and s.storage_bucket='member-gallery' and s.size_bytes between 1 and 52428800
    and s.storage_path ~ ('^'||s.user_id::text||'/[a-zA-Z0-9][a-zA-Z0-9_-]{0,159}[.](jpe?g|webp|png)$')
    and split_part(s.storage_path,'/',2) not like 'tus-%'
    and coalesce(o.owner_id,o.owner::text)=s.user_id::text
    and nullif(o.version,'') is not null
    and o.metadata->>'size'=s.size_bytes::text and lower(o.metadata->>'mimetype')=s.mime_type
    and ((s.content_sha256 is not null and s.consent_object_version=o.version)
      or (s.content_sha256 is null and s.consent_object_version is null and o.created_at<=s.created_at))
    and private.member_can_share_account_links(s.user_id)
    and (p_actor=s.user_id or private.gallery_direct_moderator(p_actor))
  for update of s for share of o;
$$;

-- Return only current, independently prepared revisions. TUS continues to
-- require its own policy and producer checks even when direct uploads work.
create or replace function public.gallery_review_thumbnail(p_submission_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('revision',m.revision,'size',m.thumbnail_size)
  from private.gallery_prepared_media m join public.gallery_submissions s on s.id=m.submission_id
    join storage.objects o on o.bucket_id=s.storage_bucket and o.name=s.storage_path
    join storage.objects d on d.bucket_id=s.storage_bucket and d.name=s.display_webp_path
    join storage.objects t on t.bucket_id=s.storage_bucket
      and t.name='_approved/thumbs/'||s.id::text||'/'||m.revision::text||'.webp'
  where auth.role()='service_role' and s.id=p_submission_id and s.status='pending'
    and private.member_can_share_account_links(s.user_id)
    and o.version=s.consent_object_version and d.version=m.display_version
    and m.display_version=s.display_object_version and t.version=m.thumbnail_version
    and t.metadata->>'size'=m.thumbnail_size::text and t.metadata->>'mimetype'='image/webp'
    and d.metadata->>'size'=s.display_webp_size::text and d.metadata->>'mimetype'='image/webp'
    and case when split_part(s.storage_path,'/',2) like 'tus-%' then
      private.gallery_processing_enabled() and (s.submission_source<>'discord' or private.discord_gallery_v1_enabled())
    else s.submission_source='website' and coalesce(o.owner_id,o.owner::text)=s.user_id::text
      and exists(select from private.gallery_direct_receipts r where r.submission_id=s.id and r.outcome='sealed') end;
$$;

create function public.gallery_direct_claim(p_submission_id uuid,p_actor uuid,p_lease uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  item record;
  started timestamptz := clock_timestamp();
  day_start timestamptz := date_trunc('day',started,'Asia/Singapore');
  uploader uuid;
  bytes bigint;
begin
  if auth.role() is distinct from 'service_role' or p_submission_id is null or p_actor is null
      or p_lease is null or not pg_try_advisory_xact_lock(731924,1) then return '{}'::jsonb; end if;

  update private.gallery_direct_receipts set outcome='expired',finished_at=claimed_at+interval '120 seconds'
    where outcome is null and claimed_at<=started-interval '120 seconds';
  select * into item from private.gallery_direct_input(p_submission_id,p_actor);
  if not found then return '{}'::jsonb; end if;
  if public.gallery_review_thumbnail(p_submission_id) is not null then return '{"ready":true}'::jsonb; end if;
  if exists(select from public.gallery_submissions where id=p_submission_id and display_webp_path is not null)
    or exists(select from private.gallery_direct_receipts where outcome is null)
    then return '{}'::jsonb; end if;

  -- Each accepted attempt consumes budget even on failure. Receipts impose
  -- a per-item cooldown and bound total input including retries. Admission
  -- reserves headroom for both derivatives below the existing Storage limit.
  uploader := (item.source->>'owner')::uuid;
  bytes := (item.source->>'bytes')::bigint;
  if exists(select from private.gallery_direct_receipts r
      where r.submission_id=p_submission_id and r.claimed_at>=started-interval '1 day'
      having max(r.finished_at)+make_interval(secs=>least(300,15*power(2,least(count(*)-1,5))))>started)
    or exists(select from private.gallery_direct_receipts r where r.claimed_at>=started-interval '30 days'
      having count(*) filter(where r.claimed_at>=day_start)>=80
        or count(*) filter(where r.claimed_at>=day_start and r.owner_id=uploader)>=20
        or coalesce(sum(r.size_bytes) filter(where r.claimed_at>=day_start and r.owner_id=uploader),0)+bytes>262144000
        or coalesce(sum(r.size_bytes) filter(where r.claimed_at>=day_start),0)+bytes>536870912
        or coalesce(sum(r.size_bytes),0)+bytes>1073741824)
    or (select coalesce(sum(case when metadata->>'size' ~ '^[0-9]{1,18}$'
         then (metadata->>'size')::numeric else 786432000 end),0) from storage.objects)+3227648>786432000
    then return '{}'::jsonb; end if;
  insert into private.gallery_direct_receipts(lease_hash,submission_id,actor_id,owner_id,size_bytes,binding)
    values(extensions.digest(p_lease::text,'sha256'),p_submission_id,p_actor,uploader,bytes,item.binding)
    on conflict do nothing;
  if not found then return '{}'::jsonb; end if;
  return item.source;
end;
$$;

-- Exchange the unguessable server-side lease exactly once. The digest in
-- the private receipt cannot be used in its place. Never send this to a client.
create function public.gallery_direct_source(p_submission_id uuid,p_lease uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  receipt private.gallery_direct_receipts%rowtype;
  item record;
begin
  if auth.role() is distinct from 'service_role' then return '{}'::jsonb; end if;
  select * into receipt from private.gallery_direct_receipts
    where lease_hash=extensions.digest(p_lease::text,'sha256') and submission_id=p_submission_id
      and outcome is null and consumed_at is null for update;
  if not found then return '{}'::jsonb; end if;
  select * into item from private.gallery_direct_input(p_submission_id,receipt.actor_id);
  if not found or receipt.binding is distinct from item.binding
    or receipt.claimed_at<=clock_timestamp()-interval '120 seconds' then return '{}'::jsonb; end if;
  update private.gallery_direct_receipts set consumed_at=clock_timestamp() where lease_hash=receipt.lease_hash;
  return item.source;
end;
$$;

create function public.gallery_direct_release(p_submission_id uuid,p_lease uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare receipt private.gallery_direct_receipts%rowtype;
begin
  if auth.role() is distinct from 'service_role' then return false; end if;
  select * into receipt from private.gallery_direct_receipts
    where lease_hash=extensions.digest(p_lease::text,'sha256') and submission_id=p_submission_id for update;
  if not found then return false; end if;
  if receipt.outcome is null then
    update private.gallery_direct_receipts set finished_at=clock_timestamp(),
      outcome=case when claimed_at<=clock_timestamp()-interval '120 seconds' then 'expired' else 'failed' end
      where lease_hash=receipt.lease_hash;
  end if;
  return true;
end;
$$;

create function public.gallery_direct_seal(p_submission_id uuid,p_lease uuid,p_digest text,p_version text,
  p_display_digest text,p_display_size bigint,p_revision uuid,p_thumbnail_size bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  receipt private.gallery_direct_receipts%rowtype;
  item record;
  display_path text := '_approved/images/'||p_submission_id::text||'/'||p_display_digest||'.webp';
  image_version text;
  thumb_version text;
begin
  if auth.role() is distinct from 'service_role'
    or p_digest is null or p_digest !~ '^[0-9a-f]{64}$'
    or p_display_digest is null or p_display_digest !~ '^[0-9a-f]{64}$'
    or p_revision is null or p_display_size not between 1 and 3145728
    or p_thumbnail_size not between 1 and 81920 then return false; end if;
  select * into receipt from private.gallery_direct_receipts
    where lease_hash=extensions.digest(p_lease::text,'sha256') and submission_id=p_submission_id
      and outcome is null and consumed_at is not null for update;
  if not found then return false; end if;
  select * into item from private.gallery_direct_input(p_submission_id,receipt.actor_id);
  if not found or receipt.binding is distinct from item.binding
    or item.source->>'version' is distinct from p_version
    or coalesce(item.source->>'digest',p_digest)<>p_digest then return false; end if;

  select version into image_version from storage.objects where bucket_id='member-gallery'
    and name=display_path and metadata->>'mimetype'='image/webp' and metadata->>'size'=p_display_size::text
    for share;
  select version into thumb_version from storage.objects where bucket_id='member-gallery'
    and name='_approved/thumbs/'||p_submission_id::text||'/'||p_revision::text||'.webp'
    and metadata->>'mimetype'='image/webp' and metadata->>'size'=p_thumbnail_size::text
    for share;
  if nullif(image_version,'') is null or nullif(thumb_version,'') is null
    or receipt.claimed_at<=clock_timestamp()-interval '120 seconds'
    or exists(select from public.gallery_submissions where id=p_submission_id and display_webp_path is not null)
    then return false; end if;

  -- Preserve the history of unbound Instagram permission. It cannot travel
  -- with newly verified bytes. There is no new consent or social review job.
  if item.source->>'digest' is null then
    insert into private.gallery_consent_events(submission_id,actor_id,platform,operation,copy_version,recorded_at)
      select id,user_id,'instagram','granted',instagram_opt_in_copy_version,instagram_opt_in_at
      from public.gallery_submissions where id=p_submission_id and instagram_opt_in
      on conflict do nothing;
    insert into private.gallery_consent_events(submission_id,actor_id,platform,operation,copy_version,reason)
      select id,user_id,'instagram','deferred',instagram_opt_in_copy_version,'Prior choice was not bound to the verified image.'
      from public.gallery_submissions where id=p_submission_id and instagram_opt_in
      on conflict do nothing;
  end if;
  update public.gallery_submissions set content_sha256=p_digest,consent_object_version=p_version,
    instagram_opt_in=content_sha256 is not null and instagram_opt_in,
    instagram_opt_in_at=case when content_sha256 is not null then instagram_opt_in_at end,
    instagram_opt_in_source=case when content_sha256 is not null then instagram_opt_in_source end,
    instagram_opt_in_copy_version=case when content_sha256 is not null then instagram_opt_in_copy_version end,
    display_webp_path=display_path,display_object_version=image_version,display_webp_size=p_display_size
    where id=p_submission_id;
  insert into private.gallery_prepared_media(submission_id,revision,display_version,thumbnail_version,thumbnail_size)
    values(p_submission_id,p_revision,image_version,thumb_version,p_thumbnail_size);
  update private.gallery_direct_receipts set outcome='sealed',finished_at=clock_timestamp()
    where lease_hash=receipt.lease_hash;
  return true;
exception when unique_violation then
  -- A duplicate pending digest or a reused revision rolls the whole seal back.
  return false;
end;
$$;

-- Retain the existing service-only moderation transaction and its audit.
-- Claimed direct submissions must use the exact sealed pair. Never accept a
-- replacement thumbnail from the browser or permit an uploader to approve.
create function private.gallery_guard_direct_pair()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.status='pending' and new.reviewed_by=new.user_id then
    raise exception 'Independent moderator required.' using errcode='42501';
  end if;
  if old.status='pending' and new.content_sha256 is null and exists(
    select from storage.objects where bucket_id=new.storage_bucket and name=new.storage_path and version is not null
  ) then raise exception 'Verified gallery media required.' using errcode='23514'; end if;

  if exists(select from private.gallery_direct_receipts where submission_id=new.id) then
    if old.status='pending' and not private.gallery_direct_moderator(new.reviewed_by)
      then raise exception 'Independent moderator required.' using errcode='42501'; end if;
    if not exists(
      select from private.gallery_prepared_media m
        join storage.objects t on t.bucket_id='member-gallery' and t.name=new.thumbnail_storage_path
          and t.version=m.thumbnail_version
        join storage.objects o on o.bucket_id=new.storage_bucket and o.name=new.storage_path
          and o.version=new.consent_object_version and coalesce(o.owner_id,o.owner::text)=new.user_id::text
      where m.submission_id=new.id and m.revision=new.thumbnail_revision_id
        and m.thumbnail_size=new.thumbnail_size_bytes and m.display_version=new.display_object_version
        and exists(select from private.gallery_direct_receipts where submission_id=new.id and outcome='sealed')
      for share of t,o
    ) then raise exception 'Gallery thumbnail version mismatch.' using errcode='23514'; end if;
  end if;
  return new;
end;
$$;
create trigger gallery_guard_direct_pair before update of status,thumbnail_revision_id,display_webp_path
  on public.gallery_submissions for each row
  when (new.status='approved' and new.submission_source='website' and split_part(new.storage_path,'/',2) not like 'tus-%')
  execute function private.gallery_guard_direct_pair();

-- Keep historical approvals visible under the existing contract. For any
-- prepared pair reject even a same-size replacement of the thumbnail before
-- applying the public page limit.
create or replace function public.gallery_publishable_submissions(p_limit integer default 80,p_offset integer default 0)
returns setof public.gallery_submissions language plpgsql security definer set search_path='' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service role required.' using errcode='42501'; end if;
  return query select s.* from public.gallery_submissions s
    join storage.objects src on src.bucket_id=s.storage_bucket and src.name=s.storage_path
    join storage.objects t on t.bucket_id='member-gallery' and t.name=s.thumbnail_storage_path
    left join private.gallery_prepared_media m on m.submission_id=s.id
    left join storage.objects d on d.bucket_id='member-gallery' and d.name=s.display_webp_path
    where s.status='approved' and s.thumbnail_mime_type='image/webp' and s.thumbnail_size_bytes between 1 and 81920
      and s.thumbnail_storage_path='_approved/thumbs/'||s.id::text||'/'||s.thumbnail_revision_id::text||'.webp'
      and src.metadata->>'size'=s.size_bytes::text and lower(src.metadata->>'mimetype')=s.mime_type
      and t.metadata->>'size'=s.thumbnail_size_bytes::text and lower(t.metadata->>'mimetype')='image/webp'
      and (m.submission_id is null or (m.revision=s.thumbnail_revision_id and m.thumbnail_version=t.version
        and m.display_version=s.display_object_version and m.thumbnail_size=s.thumbnail_size_bytes))
      and ((s.content_sha256 is null and split_part(s.storage_path,'/',2) not like 'tus-%') or (
        src.version=s.consent_object_version and s.display_object_version=d.version
        and (split_part(s.storage_path,'/',2) not like 'tus-%' or (private.gallery_processing_enabled() and m.submission_id is not null))
        and d.metadata->>'size'=s.display_webp_size::text and lower(d.metadata->>'mimetype')='image/webp'))
    order by s.reviewed_at desc nulls last,s.created_at desc,s.id desc
    limit least(greatest(coalesce(p_limit,80),1),80) offset least(greatest(coalesce(p_offset,0),0),10000);
end;
$$;

revoke all on function private.gallery_direct_moderator(uuid),private.gallery_direct_input(uuid,uuid),
  private.gallery_guard_direct_pair() from public,anon,authenticated,service_role;
revoke all on function public.gallery_direct_claim(uuid,uuid,uuid),public.gallery_direct_source(uuid,uuid),
  public.gallery_direct_release(uuid,uuid),public.gallery_direct_seal(uuid,uuid,text,text,text,bigint,uuid,bigint)
  from public,anon,authenticated;
grant execute on function public.gallery_direct_claim(uuid,uuid,uuid),public.gallery_direct_source(uuid,uuid),
  public.gallery_direct_release(uuid,uuid),public.gallery_direct_seal(uuid,uuid,text,text,text,bigint,uuid,bigint)
  to service_role;
