begin;
select plan(73);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('7a510000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'cakes-one@example.invalid', '', now(), now(), now()),
  ('7a510000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'cakes-two@example.invalid', '', now(), now(), now());

insert into public.member_profiles (id, member_status, has_required_discord_roles, discord_verified_at, discord_user_id)
values ('7a510000-0000-4000-8000-000000000001', 'active', true, now(), '700000000000000001'),
       ('7a510000-0000-4000-8000-000000000002', 'active', false, null, null)
on conflict (id) do update set member_status = excluded.member_status,
  has_required_discord_roles = excluded.has_required_discord_roles,
  discord_verified_at = excluded.discord_verified_at, discord_user_id = excluded.discord_user_id;
insert into public.member_auth_identities (user_id, provider, provider_subject)
values ('7a510000-0000-4000-8000-000000000001', 'discord', '700000000000000001');
insert into public.member_verifications (user_id, gallery_access_status, gallery_access_verified_at)
values ('7a510000-0000-4000-8000-000000000002', 'approved', now());
set local "request.jwt.claim.role" = 'service_role';

select ok((select count(*) from private.mochi_cakes_offers) = 388,
  'The catalogue has 388 fixed offers');

select ok((select count(*) from pg_class where relnamespace = 'private'::regnamespace and relname like 'mochi_cakes_%' and relkind = 'r' and relrowsecurity) = 7,
  'All wallet tables enforce row security');

select ok(not exists (select 1 from pg_class as t cross join unnest(array['anon','authenticated','service_role']) as client(role_name)
  where t.relnamespace = 'private'::regnamespace and t.relname like 'mochi_cakes_%' and t.relkind = 'r'
    and has_table_privilege(client.role_name,t.oid,'select,insert,update,delete,truncate') ),
  'Every API role lacks direct wallet table access');

select ok(has_function_privilege('service_role','public.mochi_cakes_v1(uuid,text,uuid,text,text,boolean)','execute')
  and not has_function_privilege('authenticated','public.mochi_cakes_v1(uuid,text,uuid,text,text,boolean)','execute')
  and not has_function_privilege('anon','public.mochi_cakes_v1(uuid,text,uuid,text,text,boolean)','execute'),
  'Only the service role can invoke the wallet');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'read') #>> '{account,balance}') = '0',
  'A new member has zero Cakes');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'read') #>> '{account,publicDisplay}') = 'false',
  'Consent defaults to private');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem',
  '00000000-0000-0000-0000-000000000000', 'tea-toast') ->> 'status') = 'invalid',
  'Invalid request IDs cannot create an entitlement');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'grant', '7a520000-0000-4000-8000-000000000001') ->> 'status') = 'invalid',
  'A caller cannot issue Cakes');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a520000-0000-4000-8000-000000000001', 'unknown') ->> 'status') = 'invalid',
  'Unknown offers are rejected');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', null, 'tea-toast') ->> 'status') = 'invalid',
  'A request ID is required');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'consent', '7a520000-0000-4000-8000-000000000002') ->> 'status') = 'invalid',
  'Consent requires an explicit boolean');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a520000-0000-4000-8000-000000000001', null, 'other') ->> 'status') = 'invalid',
  'Invalid slots are rejected');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a520000-0000-4000-8000-000000000001', 'tea-toast', 'frame') ->> 'status') = 'invalid',
  'The offer must match its slot');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a520000-0000-4000-8000-000000000001', 'crescent-watch') ->> 'status') = 'insufficient',
  'Insufficient funds never create an entitlement');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a520000-0000-4000-8000-000000000002', 'tea-toast') ->> 'status') = 'ok',
  'The free item is available');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a520000-0000-4000-8000-000000000002', 'tea-toast') ->> 'status') = 'ok',
  'Repeating the same request succeeds once');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a520000-0000-4000-8000-000000000003', 'tea-toast') ->> 'status') = 'ok',
  'A second request for an owned item has no charge');

select ok((select count(*) from private.mochi_cakes_ledger where user_id = '7a510000-0000-4000-8000-000000000001') = 1,
  'One free entitlement is recorded');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a520000-0000-4000-8000-000000000002', 'rice-stamp') ->> 'status') = 'conflict',
  'Request IDs cannot be reused with a different payload');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000002', 'equip', '7a520000-0000-4000-8000-000000000002', 'tea-toast', 'sticker') ->> 'status') = 'not-owned',
  'A different user cannot equip another wallet item');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000002', 'read') #>> '{account,owned}') = '[]',
  'Only the current owner sees their collection');

-- Synthetic credit exists only for this rolled-back test transaction.
insert into private.mochi_cakes_ledger (user_id, request_id, delta)
values ('7a510000-0000-4000-8000-000000000001', '7a520000-0000-4000-8000-000000000004', 40);

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a520000-0000-4000-8000-000000000001', 'crescent-watch') ->> 'status') = 'insufficient',
  'A prior failed request cannot silently spend a later credit');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a520000-0000-4000-8000-000000000005', 'crescent-watch') #>> '{account,balance}') = '0',
  'The server charges the exact fixed price');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a520000-0000-4000-8000-000000000006', 'crescent-watch') #>> '{account,balance}') = '0',
  'A second purchase does not debit again');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a520000-0000-4000-8000-000000000007', 'crescent-watch', 'banner') #>> '{account,equipped,banner}') = 'crescent-watch',
  'Owned banners can be equipped');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a520000-0000-4000-8000-000000000008', 'tea-toast', 'sticker') #>> '{account,equipped,banner}') = 'crescent-watch',
  'Independent slots coexist');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a520000-0000-4000-8000-000000000009', null, 'banner') #>> '{account,equipped,sticker}') = 'tea-toast',
  'Clearing one slot preserves other items');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'consent', '7a520000-0000-4000-8000-000000000010', null, null, true) #>> '{account,publicDisplay}') = 'true',
  'Explicit consent is stored privately');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'consent', '7a520000-0000-4000-8000-000000000011', null, null, false) #>> '{account,publicDisplay}') = 'false',
  'Consent can be revoked');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'consent', '7a520000-0000-4000-8000-000000000010', null, null, true) #>> '{account,publicDisplay}') = 'false',
  'A stale consent replay cannot restore permission');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000002', 'read') #>> '{account,publicDisplay}') = 'false',
  'Consent is isolated by member');

select ok((select count(*) from private.mochi_cakes_bundles) = 58 and (select count(*) from private.mochi_cakes_bundle_items) = 412,
  '52 original sets and six eight-piece collections');

select ok(not exists (select bundle_id from private.mochi_cakes_bundle_items group by bundle_id having count(*) <> case when bundle_id like 'set-court-%' then 8 else 7 end),
  'Each bundle is complete');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a530000-0000-4000-8000-000000000001', 'set-spring-lotus') ->> 'status') = 'insufficient',
  'A bundle cannot be partially granted');

select ok((select count(*) from private.mochi_cakes_ledger where user_id = '7a510000-0000-4000-8000-000000000001' and reward_id is not null) = 2,
  'Insufficient balance leaves the original collection intact');

insert into private.mochi_cakes_ledger (user_id, request_id, delta)
values ('7a510000-0000-4000-8000-000000000001', '7a530000-0000-4000-8000-000000000002', 100);

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a530000-0000-4000-8000-000000000003', 'lotus-hello') #>> '{account,balance}') = '85',
  'The owned sticker set costs 15 Cakes');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a530000-0000-4000-8000-000000000001', 'set-spring-lotus') ->> 'status') = 'insufficient',
  'A retry cannot use a later credit');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a530000-0000-4000-8000-000000000004', 'set-spring-lotus') #>> '{account,balance}') = '25',
  'Only missing bundle pieces are charged');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a530000-0000-4000-8000-000000000004', 'set-spring-lotus') #>> '{account,balance}') = '25',
  'A replay cannot charge twice');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a530000-0000-4000-8000-000000000005', 'set-spring-lotus') #>> '{account,balance}') = '25',
  'A second request for the same bundle is free');

select ok((select count(*) from private.mochi_cakes_ledger where user_id = '7a510000-0000-4000-8000-000000000001' and request_id = '7a530000-0000-4000-8000-000000000004') = 6,
  'Exactly six missing items were granted together');

select ok((select sum(delta) from private.mochi_cakes_ledger where user_id = '7a510000-0000-4000-8000-000000000001') = 25,
  'Ledger debits and credits conserve the balance');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a530000-0000-4000-8000-000000000004', 'set-spring-jade') ->> 'status') = 'conflict',
  'A request ID cannot be reused with a different bundle');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000006', 'set-spring-lotus', 'sticker') ->> 'status') = 'invalid',
  'A bundle is not an equippable item');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000007', 'color-lotus', 'font') ->> 'status') = 'invalid',
  'A name colour cannot occupy the font slot');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000002', 'equip', '7a530000-0000-4000-8000-000000000008', 'color-lotus', 'color') ->> 'status') = 'not-owned',
  'Another member cannot equip a bundle component');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000009', 'lotus-hello', 'sticker-2') ->> 'status') = 'invalid',
  'The full sticker set needs the primary slot');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000010', 'lotus-hello', 'sticker') #>> '{account,equipped,sticker}') = 'lotus-hello',
  'The full sticker set replaces the primary sticker');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000011', 'tea-toast', 'sticker-3') #>> '{account,equipped}') = '{"sticker-3": "tea-toast"}',
  'One sticker clears the full set');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a530000-0000-4000-8000-000000000012', 'plum-wink') #>> '{account,balance}') = '20',
  'Single sticker pricing stays fixed');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'redeem', '7a530000-0000-4000-8000-000000000013', 'lantern-guide') #>> '{account,balance}') = '15',
  'A second sticker costs five Cakes');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000014', 'plum-wink', 'sticker-2') #>> '{account,equipped,sticker-2}') = 'plum-wink',
  'The second position can be occupied separately');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000015', 'lantern-guide', 'sticker') #>> '{account,equipped,sticker-3}') = 'tea-toast',
  'The third position survives a primary replacement');

select ok((select count(*) from private.mochi_cakes_equipment where user_id = '7a510000-0000-4000-8000-000000000001' and catalogue_slot = 'sticker') = 3,
  'Three distinct stickers can be worn');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000016', 'tea-toast', 'sticker') #>> '{account,equipped,sticker}') = 'tea-toast',
  'An already worn sticker moves between slots');

select ok((select count(*) from private.mochi_cakes_equipment where user_id = '7a510000-0000-4000-8000-000000000001' and catalogue_slot = 'sticker') = 2,
  'A moved sticker never duplicates');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000017', 'lotus-hello', 'sticker') #>> '{account,equipped}') = '{"sticker": "lotus-hello"}',
  'The full sticker set clears other stickers');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000018', 'font-alegreya', 'font') #>> '{account,equipped,font}') = 'font-alegreya',
  'An owned font can be equipped');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000019', 'color-lotus', 'color') #>> '{account,equipped,color}') = 'color-lotus',
  'An owned colour can be equipped');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000020', 'effect-lotus-outline', 'effect') #>> '{account,equipped,effect}') = 'effect-lotus-outline',
  'An owned effect can be equipped');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000021', 'row-lotus-shrine', 'row') #>> '{account,equipped,row}') = 'row-lotus-shrine',
  'An owned row can be equipped');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000022', 'plate-lotus-inlay', 'plate') #>> '{account,equipped,plate}') = 'plate-lotus-inlay',
  'An owned name background can be equipped');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000023', null, 'row') #>> '{account,equipped,plate}') = 'plate-lotus-inlay',
  'Removing one layer preserves others');

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'equip', '7a530000-0000-4000-8000-000000000021', 'row-lotus-shrine', 'row') #>> '{account,equipped,plate}') = 'plate-lotus-inlay',
  'Replaying an equip cannot restore removed gear');

select ok(not exists (select 1 from private.mochi_cakes_equipment where user_id = '7a510000-0000-4000-8000-000000000001' and slot = 'row'),
  'A stale equip request does not restore the deleted row');

insert into public.member_verifications (user_id, gallery_access_status)
values ('7a510000-0000-4000-8000-000000000001','revoked');
select is(public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001','read')->>'status','session-required',
  'Explicit revocation overrides a fresh identity');
select is(public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001','redeem',gen_random_uuid(),'tea-toast')->>'status',
  'session-required','Revocation blocks wallet writes before duplicate handling');
delete from public.member_verifications where user_id='7a510000-0000-4000-8000-000000000001';
update auth.users set banned_until = now() + interval '1 day' where id='7a510000-0000-4000-8000-000000000001';
select is(public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001','read')->>'status','session-required',
  'A blocked account cannot read its wallet through an existing session');
update auth.users set banned_until = null where id='7a510000-0000-4000-8000-000000000001';
update public.member_profiles set discord_verified_at = now() - interval '8 days' where id = '7a510000-0000-4000-8000-000000000001';

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'read') ->> 'status') = 'session-required',
  'Expired Discord verification denies account access');

update public.member_profiles set discord_verified_at = now() + interval '1 day' where id = '7a510000-0000-4000-8000-000000000001';

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'read') ->> 'status') = 'session-required',
  'A future verification does not qualify');

update public.member_profiles set discord_verified_at = now() where id = '7a510000-0000-4000-8000-000000000001';
update public.member_auth_identities set active = false where user_id = '7a510000-0000-4000-8000-000000000001';

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000001', 'read') ->> 'status') = 'session-required',
  'An inactive synced identity cannot authorize the wallet');

update public.member_verifications set gallery_access_expires_at = now() - interval '1 second' where user_id = '7a510000-0000-4000-8000-000000000002';

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000002', 'read') ->> 'status') = 'session-required',
  'Expired manual approval denies account access');

update public.member_profiles set member_status = 'suspended' where id = '7a510000-0000-4000-8000-000000000002';
update public.member_verifications set gallery_access_expires_at = null where user_id = '7a510000-0000-4000-8000-000000000002';

select ok((public.mochi_cakes_v1('7a510000-0000-4000-8000-000000000002', 'read') ->> 'status') = 'session-required',
  'Suspension overrides manual approval');

select * from finish();
rollback;
