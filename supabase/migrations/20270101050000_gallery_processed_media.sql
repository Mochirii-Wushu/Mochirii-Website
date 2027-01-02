-- Additive after the existing member and platform consent contracts.
-- No activation, queue send, credit or backfill. Keep the legacy path while off.
create table private.gallery_processing_policy (
  enabled boolean primary key check (enabled)
);
alter table private.gallery_processing_policy enable row level security;
revoke all on private.gallery_processing_policy from public,anon,authenticated,service_role;

create function private.gallery_processing_enabled()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from private.gallery_processing_policy where enabled);
$$;
revoke all on function private.gallery_processing_enabled() from public,anon,service_role;
grant execute on function private.gallery_processing_enabled() to authenticated;

-- A JWT can outlive the session. Inspect only the current subject's proof.
create function private.gallery_current_uploader()
returns boolean language sql stable security definer set search_path='' as $$
  select private.gallery_processing_enabled() and auth.role()='authenticated'
    and private.member_has_gallery_upload_access(auth.uid())
    and private.member_can_share_account_links(auth.uid())
    and exists (select from auth.sessions s where s.user_id=auth.uid()
      and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now()));
$$;
revoke all on function private.gallery_current_uploader() from public,anon,authenticated,service_role;

create table private.gallery_upload_reservations (
  id uuid primary key,
  user_id uuid not null,
  storage_path text not null unique,
  size_bytes bigint not null check (size_bytes between 1 and 52428800),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  receipt bytea,
  created_at timestamptz not null default clock_timestamp()
);
create index gallery_reservation_owner on private.gallery_upload_reservations(user_id,created_at);

-- Single shared slot. Elapsed time can invalidate work but cannot steal a lease.
create table private.gallery_processing_leases (
  id uuid primary key, submission_id uuid not null,
  acquired_at timestamptz not null default clock_timestamp(), released_at timestamptz
);
create unique index gallery_one_processor on private.gallery_processing_leases((true)) where released_at is null;
create table private.gallery_prepared_media (
  submission_id uuid primary key references public.gallery_submissions(id) on delete cascade,
  revision uuid not null unique,
  display_version text not null,
  thumbnail_version text not null,
  thumbnail_size bigint not null check (thumbnail_size between 1 and 81920)
);
alter table private.gallery_upload_reservations enable row level security;
alter table private.gallery_processing_leases enable row level security;
alter table private.gallery_prepared_media enable row level security;
revoke all on private.gallery_upload_reservations,private.gallery_processing_leases,
  private.gallery_prepared_media from public,anon,authenticated,service_role;

create function private.gallery_reserve_upload(p_upload_id uuid,p_owner uuid,p_size_bytes bigint,p_mime_type text,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r private.gallery_upload_reservations%rowtype;
  start_day timestamptz := date_trunc('day',clock_timestamp(),'Asia/Singapore');
  pending_count bigint;
  pending_bytes numeric;
  project_bytes numeric;
  object_name text := p_owner::text || '/tus-v1/' || p_upload_id::text || '.' || split_part(p_mime_type,'/',2);
begin
  if auth.role() is distinct from 'authenticated' or p_owner is null or auth.uid() is distinct from p_owner
     or private.gallery_current_uploader() is not true
     or p_upload_id is null or p_upload_id::text !~ '^[0-9a-f-]{14}4[0-9a-f-]{4}[89ab]' or p_size_bytes is null or p_size_bytes not between 1 and 52428800
     or p_mime_type is null or p_mime_type not in ('image/jpeg','image/png','image/webp')
     or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then return '{"ok":false}'::jsonb; end if;

  perform pg_advisory_xact_lock(731924,1);
  select * into r from private.gallery_upload_reservations where id=p_upload_id for update;
  if found then
    if row(r.user_id,r.size_bytes,r.mime_type,r.digest) is distinct from row(p_owner,p_size_bytes,p_mime_type,p_digest)
      then return '{"ok":false}'::jsonb; end if;
    return jsonb_build_object('ok',true,'upload_id',r.id,'state',case when r.receipt is not null then 'submitted'
      when exists(select from storage.objects where bucket_id='member-gallery' and name=r.storage_path) then 'stored'
      else 'reserved' end);
  end if;
  if exists(select from public.gallery_submissions where id=p_upload_id or storage_path=object_name)
     or exists(select from storage.objects where bucket_id='member-gallery' and name=object_name)
     or (select count(*) from private.gallery_upload_reservations where user_id=p_owner and created_at>=start_day)
       + (select count(*) from public.gallery_submissions s where s.user_id=p_owner and s.created_at>=start_day
         and not exists(select from private.gallery_upload_reservations a where a.id=s.id)) >= 20
    then return '{"ok":false}'::jsonb; end if;

  select count(*),coalesce(sum(size_bytes),0) into pending_count,pending_bytes from (
    select size_bytes from public.gallery_submissions where user_id=p_owner and status='pending'
    union all
    select 52428800 from private.gallery_upload_reservations where user_id=p_owner and receipt is null
  ) holds;
  if pending_count>=5 or pending_bytes+52428800>262144000 then return '{"ok":false}'::jsonb; end if;

  -- Conservative admission, not a hard physical billing cap. Unfinished
  -- originals retain a full slot including after cancellation or a lost ACK.
  if exists(select from storage.objects where coalesce(metadata->>'size','') !~ '^[0-9]{1,18}$')
    then return '{"ok":false}'::jsonb; end if;
  select coalesce(sum((metadata->>'size')::numeric),0) from storage.objects into project_bytes;
  select project_bytes + coalesce(sum(3227648+greatest(0,52428800-coalesce((o.metadata->>'size')::numeric,0))),0)
    into project_bytes from private.gallery_upload_reservations a
    left join storage.objects o on o.bucket_id='member-gallery' and o.name=a.storage_path where a.receipt is null;
  select project_bytes + coalesce(sum(3227648+greatest(0,s.size_bytes-coalesce((o.metadata->>'size')::numeric,0))),0)
    into project_bytes from public.gallery_submissions s
    left join storage.objects o on o.bucket_id='member-gallery' and o.name=s.storage_path where s.status='pending';
  if project_bytes+55656448>786432000 then return '{"ok":false}'::jsonb; end if;
  insert into private.gallery_upload_reservations(id,user_id,storage_path,size_bytes,mime_type,digest)
    values(p_upload_id,p_owner,object_name,p_size_bytes,p_mime_type,p_digest);
  return jsonb_build_object('ok',true,'upload_id',p_upload_id,'state','reserved');
end;
$$;
create function public.gallery_reserve_upload(p_upload_id uuid,p_owner uuid,p_size_bytes bigint,p_mime_type text,p_digest text)
returns jsonb language sql security invoker set search_path='' as $$
  select private.gallery_reserve_upload(p_upload_id,p_owner,p_size_bytes,p_mime_type,p_digest);
$$;

create function private.gallery_complete_upload(p_upload_id uuid,p_owner uuid,p_metadata jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r private.gallery_upload_reservations%rowtype;
  receipt_hash bytea := extensions.digest(p_metadata::text,'sha256');
begin
  if auth.role() is distinct from 'authenticated' or p_owner is null or auth.uid() is distinct from p_owner
     or private.gallery_current_uploader() is not true
     or jsonb_typeof(p_metadata) is distinct from 'object' then return '{}'::jsonb; end if;
  if not (p_metadata @> '{"gallery_permission":true}')
     or exists(select from jsonb_object_keys(p_metadata) k where k not in
        ('gallery_permission','title','caption','category','gallery_credit_alias','instagram_opt_in','facebook_opt_in','tiktok_opt_in','content_sha256'))
     or exists(select from jsonb_each(p_metadata) e where e.key in ('title','caption','category','gallery_credit_alias')
        and jsonb_typeof(e.value) not in ('string','null'))
     or exists(select from unnest(array['instagram_opt_in','facebook_opt_in','tiktok_opt_in']) k
        where jsonb_typeof(p_metadata->k) is distinct from 'boolean')
     or nullif(btrim(p_metadata->>'title'),'') is null or length(p_metadata->>'title')>80
     or length(p_metadata->>'caption')>300 or length(p_metadata->>'category')>40 then return '{}'::jsonb; end if;
  perform pg_advisory_xact_lock(731924,1);
  select * into r from private.gallery_upload_reservations where id=p_upload_id and user_id=p_owner for update;
  if not found or r.digest is distinct from p_metadata->>'content_sha256' then return '{}'::jsonb; end if;
  if r.receipt is null then
    -- Existing platform trigger binds owner, original version, size, content,
    -- recorded time and each explicit selection before creating consent events.
    insert into public.gallery_submissions(id,user_id,storage_path,size_bytes,mime_type,original_filename,
      title,caption,category,content_sha256,gallery_credit_alias,instagram_opt_in,facebook_opt_in,tiktok_opt_in)
    values(r.id,r.user_id,r.storage_path,r.size_bytes,r.mime_type,'gallery-image.'||split_part(r.mime_type,'/',2),
      p_metadata->>'title',p_metadata->>'caption',p_metadata->>'category',r.digest,p_metadata->>'gallery_credit_alias',
      (p_metadata->>'instagram_opt_in')::boolean,(p_metadata->>'facebook_opt_in')::boolean,(p_metadata->>'tiktok_opt_in')::boolean);
    update private.gallery_upload_reservations set receipt=receipt_hash where id=r.id;
  elsif r.receipt is distinct from receipt_hash then return '{}'::jsonb;
  end if;
  return jsonb_build_object('submission_id',r.id);
end;
$$;
create function public.gallery_complete_upload(p_upload_id uuid,p_owner uuid,p_metadata jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.gallery_complete_upload(p_upload_id,p_owner,p_metadata);
$$;
revoke all on function private.gallery_reserve_upload(uuid,uuid,bigint,text,text),
  public.gallery_reserve_upload(uuid,uuid,bigint,text,text), private.gallery_complete_upload(uuid,uuid,jsonb),
  public.gallery_complete_upload(uuid,uuid,jsonb) from public,anon,service_role;
grant execute on function private.gallery_reserve_upload(uuid,uuid,bigint,text,text),
  public.gallery_reserve_upload(uuid,uuid,bigint,text,text), private.gallery_complete_upload(uuid,uuid,jsonb),
  public.gallery_complete_upload(uuid,uuid,jsonb) to authenticated;

-- This trusted worker only prepares private media, never approves the item.
create function public.gallery_processor_lease(p_submission_id uuid,p_lease uuid,p_release boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.gallery_submissions%rowtype;
begin
  if auth.role() is distinct from 'service_role' or p_submission_id is null or p_lease is null or p_release is null
     then return '{}'::jsonb; end if;
  if p_release then
    update private.gallery_processing_leases set released_at=coalesce(released_at,clock_timestamp())
      where id=p_lease and submission_id=p_submission_id;
    return jsonb_build_object('released',found);
  end if;
  if not private.gallery_processing_enabled() then return '{}'::jsonb; end if;
  select * into s from public.gallery_submissions
    where id=p_submission_id and status='pending' and submission_source='website'
      and storage_path=user_id::text||'/tus-v1/'||id::text||'.'||split_part(mime_type,'/',2)
      and content_sha256 is not null and consent_object_version is not null and display_webp_path is null
      and exists(select from private.gallery_upload_reservations r where r.id=public.gallery_submissions.id
        and r.receipt is not null and r.digest=public.gallery_submissions.content_sha256) for share;
  if not found or not private.member_can_share_account_links(s.user_id) then return '{}'::jsonb; end if;
  insert into private.gallery_processing_leases(id,submission_id) values(p_lease,p_submission_id)
    on conflict do nothing;
  if not found then return '{}'::jsonb; end if;
  return jsonb_build_object('path',s.storage_path,'mime',s.mime_type,'bytes',s.size_bytes,
    'digest',s.content_sha256,'version',s.consent_object_version);
end;
$$;

create function public.gallery_seal_media(p_submission_id uuid,p_lease uuid,p_digest text,p_version text,
  p_display_digest text,p_display_size bigint,p_revision uuid,p_thumbnail_size bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare image_version text; thumb_version text;
begin
  if auth.role() is distinct from 'service_role' or not private.gallery_processing_enabled() or not exists (
    select from private.gallery_processing_leases where id=p_lease and submission_id=p_submission_id
      and released_at is null and acquired_at>clock_timestamp()-interval '120 seconds' for update)
    or not exists (select from public.gallery_submissions where id=p_submission_id and status='pending'
      and private.member_can_share_account_links(user_id) for update)
    then return false; end if;
  select version into image_version from storage.objects where bucket_id='member-gallery'
    and name='_approved/images/'||p_submission_id::text||'/'||p_display_digest||'.webp'
    and metadata->>'mimetype'='image/webp' and metadata->>'size'=p_display_size::text
    and p_display_size between 1 and 3145728 for share;
  select version into thumb_version from storage.objects where bucket_id='member-gallery'
    and name='_approved/thumbs/'||p_submission_id::text||'/'||p_revision::text||'.webp'
    and metadata->>'mimetype'='image/webp' and metadata->>'size'=p_thumbnail_size::text
    and p_thumbnail_size between 1 and 81920 for share;
  if nullif(image_version,'') is null or nullif(thumb_version,'') is null
    or not public.gallery_attest_review_media(p_submission_id,p_digest,p_version,p_display_digest)
    then return false; end if;
  insert into private.gallery_prepared_media(submission_id,revision,display_version,thumbnail_version,thumbnail_size)
    values(p_submission_id,p_revision,image_version,thumb_version,p_thumbnail_size);
  return true;
end;
$$;
create function public.gallery_review_thumbnail(p_submission_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('revision',m.revision,'size',m.thumbnail_size)
  from private.gallery_prepared_media m join public.gallery_submissions s on s.id=m.submission_id
  where auth.role()='service_role' and private.gallery_processing_enabled()
    and s.id=p_submission_id and s.status='pending' and private.member_can_share_account_links(s.user_id)
    and m.display_version=s.display_object_version
    and exists(select from storage.objects where bucket_id=s.storage_bucket and name=s.storage_path and version=s.consent_object_version)
    and exists(select from storage.objects where bucket_id=s.storage_bucket and name=s.display_webp_path and version=m.display_version)
    and exists(select from storage.objects where bucket_id=s.storage_bucket
      and name='_approved/thumbs/'||s.id::text||'/'||m.revision::text||'.webp' and version=m.thumbnail_version);
$$;
revoke all on function public.gallery_processor_lease(uuid,uuid,boolean),
  public.gallery_seal_media(uuid,uuid,text,text,text,bigint,uuid,bigint),
  public.gallery_review_thumbnail(uuid) from public,anon,authenticated;
grant execute on function public.gallery_processor_lease(uuid,uuid,boolean),
  public.gallery_seal_media(uuid,uuid,text,text,text,bigint,uuid,bigint),
  public.gallery_review_thumbnail(uuid) to service_role;

-- Retain the existing nine-argument moderator transaction and audit. Neither
-- the moderator's browser nor any client may substitute an unrelated thumbnail.
create function private.gallery_require_prepared_pair()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='approved' and split_part(new.storage_path,'/',2) like 'tus-%' and not exists (
    select from private.gallery_prepared_media m join storage.objects thumb
      on thumb.bucket_id='member-gallery' and thumb.name=new.thumbnail_storage_path
      and thumb.version=m.thumbnail_version
    where private.gallery_processing_enabled() and new.reviewed_by is distinct from new.user_id
      and m.submission_id=new.id and m.revision=new.thumbnail_revision_id
      and m.thumbnail_size=new.thumbnail_size_bytes and m.display_version=new.display_object_version
      for share of thumb) then
    raise exception 'Gallery thumbnail version mismatch.' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.gallery_require_prepared_pair() from public,anon,authenticated,service_role;
create trigger gallery_require_prepared_pair before update of status,thumbnail_revision_id,display_webp_path
  on public.gallery_submissions for each row execute function private.gallery_require_prepared_pair();

-- Apply the same object-version checks to the Gallery and profile projections.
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
      and ((s.content_sha256 is null and split_part(s.storage_path,'/',2) not like 'tus-%') or (
        src.version=s.consent_object_version and s.display_object_version=d.version
        and (split_part(s.storage_path,'/',2) not like 'tus-%' or
          (private.gallery_processing_enabled() and m.revision=s.thumbnail_revision_id and m.thumbnail_version=t.version and m.display_version=s.display_object_version))
        and d.metadata->>'size'=s.display_webp_size::text and lower(d.metadata->>'mimetype')='image/webp'))
    order by s.reviewed_at desc nulls last,s.created_at desc,s.id desc
    limit least(greatest(coalesce(p_limit,80),1),80) offset least(greatest(coalesce(p_offset,0),0),10000);
end;
$$;

-- Admission policies. These only narrow the existing member policies.
create function private.gallery_reserved_original(p_name text,p_metadata jsonb)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from private.gallery_upload_reservations r where r.storage_path=p_name
    and r.user_id=auth.uid() and r.receipt is null and private.gallery_current_uploader()
    and p_metadata->>'mimetype'=r.mime_type
    and (p_metadata ? 'size' or p_metadata ? 'contentLength')
    and (not p_metadata ? 'size' or p_metadata->>'size'=r.size_bytes::text)
    and (not p_metadata ? 'contentLength' or p_metadata->>'contentLength'=r.size_bytes::text));
$$;
revoke all on function private.gallery_reserved_original(text,jsonb) from public,anon,service_role;
grant execute on function private.gallery_reserved_original(text,jsonb) to authenticated;

-- While disabled preserve legacy access outside the reserved namespace.
-- During rollout require reservations on *all* new member originals.
create policy gallery_reservation_required on storage.objects as restrictive for insert to authenticated
  with check(bucket_id<>'member-gallery' or case when (select private.gallery_processing_enabled())
    then private.gallery_reserved_original(name,metadata)
    else split_part(name,'/',2) not like 'tus-%' end);
create policy gallery_no_member_overwrite on storage.objects as restrictive for update to authenticated
  using(bucket_id<>'member-gallery' or (split_part(name,'/',2) not like 'tus-%' and not (select private.gallery_processing_enabled())))
  with check(bucket_id<>'member-gallery' or (split_part(name,'/',2) not like 'tus-%' and not (select private.gallery_processing_enabled())));
create policy gallery_no_member_removal on storage.objects as restrictive for delete to authenticated
  using(bucket_id<>'member-gallery' or (split_part(name,'/',2) not like 'tus-%' and not (select private.gallery_processing_enabled())));
create policy gallery_completion_required on public.gallery_submissions as restrictive for insert to authenticated
  with check(split_part(storage_path,'/',2) not like 'tus-%' and not (select private.gallery_processing_enabled()));
