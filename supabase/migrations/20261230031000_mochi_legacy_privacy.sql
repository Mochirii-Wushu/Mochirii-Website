-- Account links keep their own explicit visibility switch. A Cakes share never
-- grants direct access to Account rows, nor modifies a member's existing links.
create function private.member_can_share_account_links(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as account
    join public.member_profiles as member on member.id = account.id
    left join public.member_verifications as verification on verification.user_id = account.id
    where account.id = target_user_id
      and account.deleted_at is null
      and (account.banned_until is null or account.banned_until <= now())
      and member.member_status = 'active'
      and coalesce(verification.gallery_access_status, '') not in ('rejected','revoked','expired')
      and (
        (member.has_required_discord_roles is true
          and member.discord_verified_at between now() - interval '7 days' and now())
        or (verification.gallery_access_status = 'approved'
          and verification.gallery_access_verified_at <= now()
          and (verification.gallery_access_expires_at is null or verification.gallery_access_expires_at >= now()))
      )
  );
$$;

revoke all on function private.member_can_share_account_links(uuid) from public, anon, authenticated, service_role;
grant execute on function private.member_can_share_account_links(uuid) to authenticated, service_role;

alter policy "Members can read permitted profile links" on public.member_social_links
using (
  (select auth.uid()) is not null
  and (
    (select auth.uid()) = user_id
    or (
      is_visible is true
      and (select private.member_can_share_account_links(auth.uid()))
      and private.member_can_share_account_links(user_id)
    )
  )
);

-- The bounded create RPC runs as its owner, so a policy alone cannot enforce
-- the publication check. Keep private creation and withdrawal available.
create function private.check_account_link_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_visible and not private.member_can_share_account_links(new.user_id) then
    raise exception 'current member verification required' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.check_account_link_visibility() from public, anon, authenticated, service_role;
create trigger check_account_link_visibility
before insert or update of is_visible on public.member_social_links
for each row execute function private.check_account_link_visibility();
