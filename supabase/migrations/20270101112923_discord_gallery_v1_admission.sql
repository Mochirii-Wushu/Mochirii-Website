-- Forward-only dormant receiver admission. No production role, policy, or
-- delivery changes. Records are retained on rollback until reconciled.
create table private.discord_gallery_v1_policy (
  enabled boolean primary key check(enabled)
);
alter table private.discord_gallery_v1_policy enable row level security;
revoke all on private.discord_gallery_v1_policy from public,anon,authenticated,service_role;
create function private.discord_gallery_v1_enabled()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from private.discord_gallery_v1_policy where enabled)
    and private.gallery_processing_enabled();
$$;
revoke all on function private.discord_gallery_v1_enabled() from public,anon,authenticated,service_role;

create table private.discord_gallery_v1_nonces (
  key_id text not null check (key_id ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  nonce text not null check (nonce ~ '^[0-9a-f]{32}$'),
  expires_at timestamptz not null,
  primary key(key_id,nonce)
);
create index discord_gallery_v1_nonce_expiry on private.discord_gallery_v1_nonces(expires_at);
alter table private.discord_gallery_v1_nonces enable row level security;
revoke all on private.discord_gallery_v1_nonces from public,anon,authenticated,service_role;

-- A fresh nonce is the only pre-context mutation. Bounded expiry and a global
-- cap prevent retention from being ordinarily unbounded. Lock is separate
-- from media admission, and an unavailable/disabled ledger fails closed.
create function public.discord_gallery_v1_consume_nonce(p_key_id text,p_nonce text,p_expires_at timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.role() is distinct from 'service_role' or not private.discord_gallery_v1_enabled()
    or p_key_id is null or p_key_id !~ '^[a-z0-9][a-z0-9_-]{0,31}$'
    or p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$'
    or p_expires_at is null or p_expires_at <= clock_timestamp()
    or p_expires_at > clock_timestamp()+interval '126 seconds'
    then return false; end if;
  perform pg_advisory_xact_lock(731924,2);
  delete from private.discord_gallery_v1_nonces where expires_at <= clock_timestamp();
  if (select count(*) from private.discord_gallery_v1_nonces) >= 4096 then
    raise exception 'Gallery nonce capacity unavailable.' using errcode='54000';
  end if;
  insert into private.discord_gallery_v1_nonces(key_id,nonce,expires_at)
    values(p_key_id,p_nonce,p_expires_at) on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.discord_gallery_v1_consume_nonce(text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.discord_gallery_v1_consume_nonce(text,text,timestamptz) to service_role;

-- Reuse the conservative Website reservation ledger and quota lock.
alter table private.gallery_upload_reservations add column producer text not null default 'website'
  check(producer in ('website','discord-v1'));
create table private.discord_gallery_v1_reservations (
  id uuid primary key references private.gallery_upload_reservations(id),
  message_id text not null, attachment_id text not null, metadata jsonb not null,
  writer_id uuid not null, writer_until timestamptz not null, unique(message_id,attachment_id)
);
alter table private.discord_gallery_v1_reservations enable row level security;
revoke all on private.discord_gallery_v1_reservations from public,anon,authenticated,service_role;

create function private.discord_gallery_v1_profile(p_discord_id text)
returns uuid language sql stable security definer set search_path='' as $$
  select m.id from public.member_profiles m where m.discord_user_id=p_discord_id and m.member_status='active'
    and m.has_required_discord_roles and m.discord_roles @> array['1468659807736299520','1078630751077142615']::text[]
    and m.discord_verified_at between now()-interval '7 days' and now()
    and private.member_can_share_account_links(m.id);
$$;
revoke all on function private.discord_gallery_v1_profile(text) from public,anon,authenticated,service_role;

create function public.discord_gallery_v1_reserve(p_meta jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid; r private.gallery_upload_reservations%rowtype; d private.discord_gallery_v1_reservations%rowtype;
  existing public.gallery_submissions%rowtype; upload_id uuid:=gen_random_uuid(); writer uuid:=gen_random_uuid();
  start_day timestamptz:=date_trunc('day',clock_timestamp(),'Asia/Singapore');
  pending_count bigint; pending_bytes numeric; project_bytes numeric; object_name text; bytes bigint; mime text;
begin
  if auth.role() is distinct from 'service_role' or not private.discord_gallery_v1_enabled()
    or jsonb_typeof(p_meta) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(p_meta))<>11
    or not p_meta ?& array['guildId','channelId','messageId','attachmentId','discordUserId','mimeType','sizeBytes','originalFilename','title','caption','instagramOptIn']
    or exists(select from unnest(array['guildId','channelId','messageId','attachmentId','discordUserId']) k
      where jsonb_typeof(p_meta->k) is distinct from 'string' or p_meta->>k !~ '^[1-9][0-9]{15,19}$')
    or p_meta->>'guildId'<>'1078630751077142608'
    or jsonb_typeof(p_meta->'sizeBytes') is distinct from 'number' or p_meta->>'sizeBytes' !~ '^[0-9]{1,7}$'
    or (p_meta->>'sizeBytes')::bigint not between 1 and 8388608
    or jsonb_typeof(p_meta->'mimeType') is distinct from 'string' or p_meta->>'mimeType' not in ('image/jpeg','image/png','image/webp')
    or jsonb_typeof(p_meta->'originalFilename') is distinct from 'string' or length(p_meta->>'originalFilename') not between 1 and 255
    or jsonb_typeof(p_meta->'instagramOptIn') is distinct from 'boolean'
    or exists(select from jsonb_each(p_meta)e where e.key in ('title','caption') and jsonb_typeof(e.value) not in ('string','null'))
    or length(p_meta->>'title')>80 or length(p_meta->>'caption')>300
    then return '{"ok":false}'::jsonb; end if;
  bytes:=(p_meta->>'sizeBytes')::bigint; mime:=p_meta->>'mimeType';
  perform pg_advisory_xact_lock(731924,1);
  owner_id:=private.discord_gallery_v1_profile(p_meta->>'discordUserId');
  if owner_id is null then return '{"ok":false}'::jsonb; end if;
  select * into existing from public.gallery_submissions s where s.submission_source='discord'
    and s.discord_message_id=p_meta->>'messageId' and s.discord_attachment_id=p_meta->>'attachmentId';
  if found then
    if existing.user_id<>owner_id or existing.discord_user_id<>p_meta->>'discordUserId' then return '{"ok":false}'::jsonb; end if;
    select * into d from private.discord_gallery_v1_reservations where id=existing.id;
    if found and d.metadata is distinct from p_meta then return '{"ok":false}'::jsonb; end if;
    return jsonb_build_object('ok',true,'state','submitted','submissionId',existing.id,'status',existing.status,'createdAt',existing.created_at);
  end if;
  select * into d from private.discord_gallery_v1_reservations where message_id=p_meta->>'messageId' and attachment_id=p_meta->>'attachmentId' for update;
  if found then
    select * into r from private.gallery_upload_reservations where id=d.id for update;
    if r.user_id<>owner_id or r.producer<>'discord-v1' or d.metadata is distinct from p_meta or r.receipt is not null
      or d.writer_until>=clock_timestamp() or exists(select from storage.objects where bucket_id='member-gallery' and name=r.storage_path)
      then return '{"ok":false,"state":"held"}'::jsonb; end if;
    update private.discord_gallery_v1_reservations set writer_id=writer,writer_until=clock_timestamp()+interval '120 seconds' where id=d.id;
    return jsonb_build_object('ok',true,'state','reserved','uploadId',r.id,'writerId',writer,'path',r.storage_path);
  end if;
  object_name:=owner_id::text||'/tus-v1/'||upload_id::text||'.'||split_part(mime,'/',2);
  if exists(select from public.gallery_submissions where id=upload_id or storage_path=object_name)
    or exists(select from storage.objects where bucket_id='member-gallery' and name=object_name)
    or (select count(*) from private.gallery_upload_reservations where user_id=owner_id and created_at>=start_day)
     +(select count(*) from public.gallery_submissions s where s.user_id=owner_id and s.created_at>=start_day
       and not exists(select from private.gallery_upload_reservations a where a.id=s.id))>=20 then return '{"ok":false}'::jsonb; end if;
  select count(*),coalesce(sum(h.bytes),0) into pending_count,pending_bytes from (
    select s.size_bytes as bytes from public.gallery_submissions s where s.user_id=owner_id and s.status='pending'
    union all select 52428800 from private.gallery_upload_reservations a where a.user_id=owner_id and a.receipt is null) h;
  if pending_count>=5 or pending_bytes+52428800>262144000 then return '{"ok":false}'::jsonb; end if;
  if exists(select from storage.objects where coalesce(metadata->>'size','') !~ '^[0-9]{1,18}$') then return '{"ok":false}'::jsonb; end if;
  select coalesce(sum((metadata->>'size')::numeric),0) from storage.objects into project_bytes;
  select project_bytes+coalesce(sum(3227648+greatest(0,52428800-coalesce((o.metadata->>'size')::numeric,0))),0)
    into project_bytes from private.gallery_upload_reservations a left join storage.objects o
      on o.bucket_id='member-gallery' and o.name=a.storage_path where a.receipt is null;
  select project_bytes+coalesce(sum(3227648+greatest(0,s.size_bytes-coalesce((o.metadata->>'size')::numeric,0))),0)
    into project_bytes from public.gallery_submissions s left join storage.objects o
      on o.bucket_id='member-gallery' and o.name=s.storage_path where s.status='pending';
  if project_bytes+55656448>786432000 then return '{"ok":false}'::jsonb; end if;
  insert into private.gallery_upload_reservations(id,user_id,storage_path,size_bytes,mime_type,digest,producer)
    values(upload_id,owner_id,object_name,bytes,mime,encode(extensions.digest(p_meta::text,'sha256'),'hex'),'discord-v1');
  insert into private.discord_gallery_v1_reservations(id,message_id,attachment_id,metadata,writer_id,writer_until)
    values(upload_id,p_meta->>'messageId',p_meta->>'attachmentId',p_meta,writer,clock_timestamp()+interval '120 seconds');
  return jsonb_build_object('ok',true,'state','reserved','uploadId',upload_id,'writerId',writer,'path',object_name);
end;
$$;
create function public.discord_gallery_v1_complete(p_id uuid,p_writer uuid,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r private.gallery_upload_reservations%rowtype; d private.discord_gallery_v1_reservations%rowtype;
  item public.gallery_submissions%rowtype; object_version text; m jsonb; opt_in boolean;
begin
  if auth.role() is distinct from 'service_role' or not private.discord_gallery_v1_enabled()
    or p_id is null or p_writer is null or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then return '{"ok":false}'::jsonb; end if;
  perform pg_advisory_xact_lock(731924,1);
  select * into r from private.gallery_upload_reservations where id=p_id and producer='discord-v1' for update;
  if not found then return '{"ok":false}'::jsonb; end if;
  select * into d from private.discord_gallery_v1_reservations where id=p_id and writer_id=p_writer for update;
  if not found then return '{"ok":false}'::jsonb; end if;
  m:=d.metadata;
  if private.discord_gallery_v1_profile(m->>'discordUserId') is distinct from r.user_id then return '{"ok":false}'::jsonb; end if;
  if r.receipt is not null then
    select * into item from public.gallery_submissions where id=r.id and content_sha256=p_digest and user_id=r.user_id;
    if not found then return '{"ok":false}'::jsonb; end if;
    return jsonb_build_object('ok',true,'state','submitted','submissionId',item.id,'status',item.status,'createdAt',item.created_at);
  end if;
  if d.writer_until<clock_timestamp() then return '{"ok":false,"state":"held"}'::jsonb; end if;
  select version into object_version from storage.objects where bucket_id='member-gallery' and name=r.storage_path
    and metadata->>'size'=r.size_bytes::text and lower(metadata->>'mimetype')=r.mime_type for share;
  if nullif(object_version,'') is null then return '{"ok":false,"state":"held"}'::jsonb; end if;
  opt_in:=(m->>'instagramOptIn')::boolean;
  insert into public.gallery_submissions(id,user_id,storage_bucket,storage_path,original_filename,mime_type,size_bytes,
    title,caption,category,status,submission_source,discord_guild_id,discord_channel_id,discord_message_id,discord_attachment_id,
    discord_user_id,content_sha256,consent_object_version,instagram_opt_in,instagram_opt_in_at,instagram_opt_in_source,instagram_opt_in_copy_version)
  values(r.id,r.user_id,'member-gallery',r.storage_path,m->>'originalFilename',r.mime_type,r.size_bytes,
    m->>'title',m->>'caption','discord','pending','discord',m->>'guildId',m->>'channelId',m->>'messageId',m->>'attachmentId',
    m->>'discordUserId',p_digest,object_version,opt_in,case when opt_in then clock_timestamp() end,
    case when opt_in then 'discord_slash_command' end,case when opt_in then '2026-06-discord-submit-v1' end)
  returning * into item;
  update private.gallery_upload_reservations set digest=p_digest,receipt=extensions.digest(m::text,'sha256') where id=r.id;
  return jsonb_build_object('ok',true,'state','submitted','submissionId',item.id,'status',item.status,'createdAt',item.created_at);
end;
$$;
revoke all on function public.discord_gallery_v1_reserve(jsonb),public.discord_gallery_v1_complete(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.discord_gallery_v1_reserve(jsonb),public.discord_gallery_v1_complete(uuid,uuid,text) to service_role;

create function private.discord_gallery_v1_require_reservation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.submission_source='discord' and private.gallery_processing_enabled() and not (
    private.discord_gallery_v1_enabled() and auth.role()='service_role' and new.content_sha256 is not null and new.consent_object_version is not null
    and exists(select from private.gallery_upload_reservations r where r.id=new.id and r.producer='discord-v1'
      and r.user_id=new.user_id and r.storage_path=new.storage_path and r.receipt is null)
  ) then raise exception 'Discord reservation required.' using errcode='23514'; end if;
  return new;
end;
$$;
revoke all on function private.discord_gallery_v1_require_reservation() from public,anon,authenticated,service_role;
create trigger discord_gallery_v1_require_reservation before insert on public.gallery_submissions for each row
  execute function private.discord_gallery_v1_require_reservation();

create or replace function private.gallery_reserve_upload(p_upload_id uuid,p_owner uuid,p_size_bytes bigint,p_mime_type text,p_digest text)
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
    if r.producer <> 'website' or row(r.user_id,r.size_bytes,r.mime_type,r.digest) is distinct from row(p_owner,p_size_bytes,p_mime_type,p_digest)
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


create or replace function private.gallery_complete_upload(p_upload_id uuid,p_owner uuid,p_metadata jsonb)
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
  select * into r from private.gallery_upload_reservations where id=p_upload_id and user_id=p_owner and producer='website' for update;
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


create or replace function public.gallery_processor_lease(p_submission_id uuid,p_lease uuid,p_release boolean)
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
    where id=p_submission_id and status='pending' and (submission_source='website' or (submission_source='discord' and private.discord_gallery_v1_enabled()))
      and storage_path=user_id::text||'/tus-v1/'||id::text||'.'||split_part(mime_type,'/',2)
      and content_sha256 is not null and consent_object_version is not null and display_webp_path is null
      and exists(select from private.gallery_upload_reservations r where r.id=public.gallery_submissions.id
        and r.producer=case when public.gallery_submissions.submission_source='discord' then 'discord-v1' else 'website' end and r.receipt is not null and r.digest=public.gallery_submissions.content_sha256) for share;
  if not found or not private.member_can_share_account_links(s.user_id) then return '{}'::jsonb; end if;
  insert into private.gallery_processing_leases(id,submission_id) values(p_lease,p_submission_id)
    on conflict do nothing;
  if not found then return '{}'::jsonb; end if;
  return jsonb_build_object('path',s.storage_path,'mime',s.mime_type,'bytes',s.size_bytes,
    'digest',s.content_sha256,'version',s.consent_object_version);
end;
$$;


create or replace function private.gallery_reserved_original(p_name text,p_metadata jsonb)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from private.gallery_upload_reservations r where r.storage_path=p_name
    and r.producer='website' and r.user_id=auth.uid() and r.receipt is null and private.gallery_current_uploader()
    and p_metadata->>'mimetype'=r.mime_type
    and (p_metadata ? 'size' or p_metadata ? 'contentLength')
    and (not p_metadata ? 'size' or p_metadata->>'size'=r.size_bytes::text)
    and (not p_metadata ? 'contentLength' or p_metadata->>'contentLength'=r.size_bytes::text));
$$;


create or replace function private.gallery_queue_consent()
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
      values(new.id,new.user_id,platform_name,'granted',case when new.submission_source='discord' then new.instagram_opt_in_copy_version else 'website-platform-v2' end,new.content_sha256);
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


create or replace function public.gallery_seal_media(p_submission_id uuid,p_lease uuid,p_digest text,p_version text,
  p_display_digest text,p_display_size bigint,p_revision uuid,p_thumbnail_size bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare image_version text; thumb_version text;
begin
  if auth.role() is distinct from 'service_role' or not private.gallery_processing_enabled() or not exists (
    select from private.gallery_processing_leases where id=p_lease and submission_id=p_submission_id
      and released_at is null and acquired_at>clock_timestamp()-interval '120 seconds' for update)
    or not exists (select from public.gallery_submissions where id=p_submission_id and status='pending'
      and (submission_source<>'discord' or private.discord_gallery_v1_enabled()) and private.member_can_share_account_links(user_id) for update)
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


create or replace function public.gallery_review_thumbnail(p_submission_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('revision',m.revision,'size',m.thumbnail_size)
  from private.gallery_prepared_media m join public.gallery_submissions s on s.id=m.submission_id
  where auth.role()='service_role' and private.gallery_processing_enabled()
    and (s.submission_source<>'discord' or private.discord_gallery_v1_enabled()) and s.id=p_submission_id and s.status='pending' and private.member_can_share_account_links(s.user_id)
    and m.display_version=s.display_object_version
    and exists(select from storage.objects where bucket_id=s.storage_bucket and name=s.storage_path and version=s.consent_object_version)
    and exists(select from storage.objects where bucket_id=s.storage_bucket and name=s.display_webp_path and version=m.display_version)
    and exists(select from storage.objects where bucket_id=s.storage_bucket
      and name='_approved/thumbs/'||s.id::text||'/'||m.revision::text||'.webp' and version=m.thumbnail_version);
$$;


create or replace function private.gallery_require_prepared_pair()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='approved' and split_part(new.storage_path,'/',2) like 'tus-%' and not exists (
    select from private.gallery_prepared_media m join storage.objects thumb
      on thumb.bucket_id='member-gallery' and thumb.name=new.thumbnail_storage_path
      and thumb.version=m.thumbnail_version
    where private.gallery_processing_enabled() and (new.submission_source<>'discord' or private.discord_gallery_v1_enabled()) and new.reviewed_by is distinct from new.user_id
      and m.submission_id=new.id and m.revision=new.thumbnail_revision_id
      and m.thumbnail_size=new.thumbnail_size_bytes and m.display_version=new.display_object_version
      for share of thumb) then
    raise exception 'Gallery thumbnail version mismatch.' using errcode='23514';
  end if;
  return new;
end;
$$;
