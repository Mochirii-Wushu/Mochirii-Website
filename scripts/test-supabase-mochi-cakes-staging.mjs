// Run with Node 22 --experimental-strip-types on a fresh, isolated Supabase CLI stack.
// Never point this harness at a linked project. Only disposable local identities are used.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { reviewOffers, reviewBundles } from "../apps/web/lib/member-perks/jade-expansion.ts";

const root = process.cwd();
const require = createRequire(path.join(root, "apps/web/package.json"));
const { createClient } = require("@supabase/supabase-js");
const workdir = realpathSync(process.env.SUPABASE_LOCAL_WORKDIR || ".");
const config = readFileSync(path.join(workdir, "supabase/config.toml"), "utf8");
const match = config.match(/^project_id = "(mochirii-cakes-staging-([a-f0-9]{8}))"$/mu);
assert.ok(match && workdir !== root && !workdir.startsWith(root + path.sep), "Dedicated staging workdir required");
assert.equal(existsSync(path.join(workdir, "supabase/.temp/project-ref")), false, "Linked project refused");
const [, project, suffix] = match;
const network = "mochirii-cakes-only-" + suffix;
const db = "supabase_db_" + project;
const cli = path.join(root, "node_modules/supabase/dist/supabase.js");
function run(executable, args, input = "") {
  const result = spawnSync(executable, args, { encoding: "utf8", input, timeout: 15000, windowsHide: true });
  if (result.status !== 0) throw new Error("Local staging command failed");
  return result.stdout.trim();
}
function sql(statement) {
  return run("docker", ["exec", "-i", db, "psql", "-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"], statement);
}
const endpoint = run("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
assert.match(endpoint, /^(npipe:\/\/\/\/\.\/pipe\/dockerDesktopLinuxEngine|unix:\/\/\/.*docker\.sock)$/u);
assert.ok(!process.env.DOCKER_HOST, "An explicit Docker host is not allowed");
for (const service of ["db", "kong", "edge_runtime", "auth", "rest"]) {
  const name = "supabase_" + service + "_" + project;
  assert.equal(run("docker", ["inspect", name, "--format", "{{.HostConfig.NetworkMode}}"]), network);
}
const state = JSON.parse(run(process.execPath, [cli, "status", "--network-id", network, "--workdir", workdir, "--output", "json"]));
const api = new URL(state.API_URL);
const database = new URL(state.DB_URL);
assert.equal(api.origin, "http://127.0.0.1:57401");
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.port, "57402");
assert.equal(sql("select count(*) from auth.users; select count(*) from private.mochi_cakes_ledger;"), "0\n0",
  "Run only against a freshly reset database");
assert.equal(sql("select count(*) from private.mochi_cakes_offers; select count(*) from private.mochi_cakes_bundles;"), "388\n58");
const options = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const admin = createClient(api.origin, state.SERVICE_ROLE_KEY, options);
const identities = [];
const origin = "https://mochirii.com";
const idPattern = /^[a-f0-9-]{36}$/u;

async function member(mode = "approved", credit = 0) {
  const email = randomUUID() + "@example.invalid";
  const password = randomBytes(24).toString("base64url");
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error("Synthetic local Auth creation failed");
  const id = created.data.user.id;
  assert.match(id, idPattern);
  identities.push(id);
  const client = createClient(api.origin, state.ANON_KEY, options);
  const signed = await client.auth.signInWithPassword({ email, password });
  if (signed.error || !signed.data.session) throw new Error("Local password login failed");
  const session = signed.data.session;
  assert.equal(session.user.id, id);
  const verified = await client.auth.getUser(session.access_token);
  assert.equal(verified.data.user?.id, id);
  if (mode !== "pending") {
    const status = mode === "suspended" ? "suspended" : "active";
    sql("update public.member_profiles set member_status='" + status + "' where id='" + id + "';");
    if (mode === "discord") {
      const subject = String(BigInt("0x" + id.replaceAll("-", "").slice(0, 15)));
      sql("update public.member_profiles set discord_user_id='" + subject +
        "', has_required_discord_roles=true, discord_verified_at=now() where id='" + id + "';" +
        "insert into public.member_auth_identities(user_id,provider,provider_subject) values('" +
        id + "','discord','" + subject + "');");
    } else if (mode !== "unverified") {
      const expiration = mode === "expired" ? "now() - interval '1 hour'" : "now() + interval '1 hour'";
      sql("insert into public.member_verifications(user_id,gallery_access_status,gallery_access_method,gallery_access_verified_at,gallery_access_expires_at) " +
        "values('" + id + "','approved','manual_review',now()," + expiration + ");");
    }
  }
  if (credit) {
    // Test funding only. No issuance operation is exposed by the wallet.
    assert.ok(Number.isSafeInteger(credit) && credit > 0 && credit < 10000);
    sql("insert into private.mochi_cakes_ledger (user_id,request_id,delta) values ('" + id + "','" + randomUUID() + "'," + credit + ");");
  }
  return { id, jwt: session.access_token, client, session };
}

async function invoke(user, body, pathName = "mochi-cakes-stage", requestOrigin = origin) {
  const headers = { origin: requestOrigin, apikey: state.ANON_KEY, "content-type": "application/json" };
  if (user?.jwt) headers.authorization = "Bearer " + user.jwt;
  const result = await fetch(api.origin + "/functions/v1/" + pathName, {
    method: "POST", headers, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(20000),
  });
  const payload = await result.json();
  if (result.ok) assert.equal(result.headers.get("cache-control"), "private, no-store");
  return { code: result.status, payload };
}
async function wallet(user, body = { operation: "read" }) {
  const { code, payload } = await invoke(user, body);
  if (code !== 200) throw new Error("Unexpected Edge response " + code + " " + (payload.status || "unavailable"));
  return payload;
}
const redeem = (rewardId, requestId = randomUUID()) => ({ operation: "redeem", rewardId, requestId });
const equip = (slot, rewardId) => ({ operation: "equip", slot, rewardId, requestId: randomUUID() });
const consent = (enabled) => ({ operation: "consent", enabled, requestId: randomUUID() });
const pass = (name) => console.log("PASS " + name);

// Synthetic staging schema only. It runs after the local stack and empty database checks.
const earningFixture = `
-- Isolated earning experiment. Installed only by the guarded staging harness.
-- This file is deliberately outside supabase/migrations and has no deployed caller.
begin;
create table private.cakes_review_gate (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into private.cakes_review_gate default values;
create table private.cakes_review_operators (
  actor uuid primary key references auth.users(id) on delete cascade
);
create table private.cakes_review_awards (
  ledger_id bigint primary key references private.mochi_cakes_ledger(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  actor uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null,
  reason text not null check (reason in ('guide', 'mentoring', 'event-help')),
  policy_version text not null default 'trial-1',
  awarded_at timestamptz not null,
  unique (recipient, event_id)
);
alter table private.cakes_review_gate enable row level security;
alter table private.cakes_review_operators enable row level security;
alter table private.cakes_review_awards enable row level security;
revoke all on private.cakes_review_gate, private.cakes_review_operators, private.cakes_review_awards
  from public, anon, authenticated, service_role;

create function public.cakes_review_award(
  p_actor uuid, p_recipient uuid, p_event uuid, p_reason text, p_request uuid
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  stamp timestamptz;
  local_time timestamp;
  entry bigint;
  prior private.cakes_review_awards%rowtype;
  previous_request uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service authorization required' using errcode = '42501';
  end if;
  if not exists (select 1 from private.cakes_review_gate where enabled for share) then
    return 'disabled';
  end if;
  if p_actor is null or p_recipient is null or p_actor = p_recipient
    or p_request is null or p_event is null or p_reason is null
    or p_reason not in ('guide', 'mentoring', 'event-help') then
    return 'invalid';
  end if;
  if not exists (select 1 from private.cakes_review_operators where actor = p_actor for share) then
    return 'denied';
  end if;

  -- Use the same member lock as redemption. Stable order also covers two
  -- reviewers awarding each other at the same time.
  perform id from public.member_profiles where id in (p_actor, p_recipient) order by id for update;
  if (public.mochi_cakes_v1(p_actor, 'read')->>'status') is distinct from 'ok'
    or (public.mochi_cakes_v1(p_recipient, 'read')->>'status') is distinct from 'ok' then
    return 'denied';
  end if;

  select a.* into prior from private.cakes_review_awards a
    join private.mochi_cakes_ledger l on l.id = a.ledger_id
    where a.recipient = p_recipient and (a.event_id = p_event or l.request_id = p_request)
    order by (l.request_id = p_request) desc limit 1;
  if found then
    select request_id into previous_request from private.mochi_cakes_ledger where id = prior.ledger_id;
    if prior.actor = p_actor and prior.event_id = p_event and prior.reason = p_reason then
      return 'already-awarded';
    end if;
    return case when previous_request = p_request then 'conflict' else 'duplicate-event' end;
  end if;
  if exists (select 1 from private.mochi_cakes_requests
    where user_id = p_recipient and request_id = p_request) then
    return 'conflict';
  end if;

  stamp := clock_timestamp();
  local_time := stamp at time zone 'Asia/Singapore';
  if (select count(*) from private.cakes_review_awards where recipient = p_recipient
      and awarded_at >= (date_trunc('week', local_time) at time zone 'Asia/Singapore')) >= 2
    or (select count(*) from private.cakes_review_awards where recipient = p_recipient
      and awarded_at >= (date_trunc('month', local_time) at time zone 'Asia/Singapore')) >= 6 then
    return 'capped';
  end if;
  -- Reserve the existing request namespace in both directions. The member
  -- wallet rejects a later redeem/equip using this ID and a different payload.
  insert into private.mochi_cakes_requests (user_id, request_id, payload, status)
    values (p_recipient, p_request, jsonb_build_array('award', p_actor, p_event, p_reason), 'ok');
  insert into private.mochi_cakes_ledger (user_id, request_id, delta, recorded_at)
    values (p_recipient, p_request, 5, stamp) returning id into entry;
  insert into private.cakes_review_awards (ledger_id, recipient, actor, event_id, reason, awarded_at)
    values (entry, p_recipient, p_actor, p_event, p_reason, stamp);
  return 'awarded';
end;
$$;
revoke all on function public.cakes_review_award(uuid,uuid,uuid,text,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.cakes_review_award(uuid,uuid,uuid,text,uuid) to service_role;
notify pgrst, 'reload schema';
commit;
`;

async function earningReview() {
  const reviewer = await member();
  const recipient = await member();
  const other = await member();
  const approval = { p_recipient: recipient.id, p_event: randomUUID(), p_reason: "guide", p_request: randomUUID() };
  async function award(user, changes = {}) {
    // The trusted adapter derives the actor from Auth. No caller can supply an actor or amount.
    const { data, error } = await admin.auth.getUser(user.jwt);
    if (error || !data.user) return "unauthenticated";
    const result = await admin.rpc("cakes_review_award", { ...approval, ...changes, p_actor: data.user.id });
    if (result.error) throw new Error("Award transaction failed");
    return result.data;
  }
  sql(earningFixture);
  const roleCheck = "has_function_privilege('authenticated','public.cakes_review_award(uuid,uuid,uuid,text,uuid)','execute')";
  assert.equal(sql("select " + roleCheck + ";"), "f");
  assert.equal(sql("select count(*) from pg_class where relnamespace='private'::regnamespace and relname like 'cakes_review_%' and relrowsecurity;"), "3");
  sql("insert into private.cakes_review_operators values ('" + reviewer.id + "');");
  assert.equal(await award(reviewer), "disabled");
  assert.equal((await wallet(recipient)).account.balance, 0);
  sql("update private.cakes_review_gate set enabled=true;");
  try {
    assert.equal(await award({ jwt: "invalid" }), "unauthenticated");
    assert.equal(await award(other), "denied");
    assert.equal(await award(reviewer, { p_recipient: reviewer.id }), "invalid");
    assert.equal(await award(reviewer, { p_reason: "purchase" }), "invalid");
    for (const mode of ["pending", "suspended", "expired", "unverified"]) {
      assert.equal(await award(reviewer, { p_recipient: (await member(mode)).id }), "denied");
    }
    const spoof = await recipient.client.rpc("cakes_review_award", { ...approval, p_actor: reviewer.id });
    assert.ok(spoof.error);
    assert.ok((await recipient.client.schema("private").from("cakes_review_awards").select("*")).error);
    assert.equal((await invoke(recipient, { operation: "award", amount: 100 })).code, 400);
    pass("Default-off gate, verified reviewer, forged JWT, unverified member and direct RPC/table denials");

    // Fail the last insert and verify that neither reservation nor money survived.
    sql("alter table private.cakes_review_awards add constraint reject_fixture check (false) not valid;");
    try {
      await assert.rejects(award(reviewer), /Award transaction failed/);
    } finally {
      sql("alter table private.cakes_review_awards drop constraint reject_fixture;");
    }
    assert.equal(sql("select count(*) from private.mochi_cakes_requests;select count(*) from private.mochi_cakes_ledger;"), "0\n0");
    const repeats = await Promise.all(Array.from({ length: 8 }, (_, i) =>
      award(reviewer, i % 2 ? { p_request: randomUUID() } : {})));
    assert.equal(repeats.filter(x => x === "awarded").length, 1);
    assert.equal(repeats.filter(x => x === "already-awarded").length, 7);
    // Any of the eight simultaneous submissions may have committed first.
    const reserved = sql("select request_id from private.mochi_cakes_ledger;");
    assert.equal(await award(reviewer, { p_event: randomUUID(), p_request: reserved }), "conflict");
    assert.equal(await award(reviewer, { p_reason: "mentoring", p_request: randomUUID() }), "duplicate-event");
    assert.equal((await wallet(recipient, redeem("tea-toast", reserved))).status, "conflict");
    const attempts = await Promise.all(Array.from({ length: 8 }, () =>
      award(reviewer, { p_event: randomUUID(), p_request: randomUUID(), p_reason: "event-help" })));
    assert.equal(attempts.filter(x => x === "awarded").length, 1);
    assert.equal(attempts.filter(x => x === "capped").length, 7);
    assert.equal((await wallet(recipient)).account.balance, 10);
    assert.equal((await wallet(other)).account.balance, 0);
    assert.equal((await wallet(recipient, redeem("rice-stamp"))).account.balance, 0);
    assert.equal(sql("select count(*) from private.cakes_review_awards where actor='" + reviewer.id +
      "' and recipient='" + recipient.id + "' and policy_version='trial-1';"), "2");
    pass("Rollback, concurrent duplicate events, weekly cap, conflicting requests, owner isolation and redemption");

    const monthly = await member();
    sql("with entries as (insert into private.mochi_cakes_ledger(user_id,request_id,delta) " +
      "select '" + monthly.id + "',gen_random_uuid(),5 from generate_series(1,6) returning id,user_id) " +
      "insert into private.cakes_review_awards(ledger_id,recipient,actor,event_id,reason,awarded_at) " +
      "select id,user_id,'" + reviewer.id + "',gen_random_uuid(),'guide'," +
      "date_trunc('month',clock_timestamp(),'Asia/Singapore') from entries;");
    assert.equal(await award(reviewer, { p_recipient: monthly.id }), "capped");
    assert.equal((await wallet(monthly)).account.balance, 30);
    pass("Monthly cap and exact balance with synthetic SGT history");
    sql("update public.member_profiles set member_status='suspended' where id='" + reviewer.id + "';");
    assert.equal(await award(reviewer, { p_recipient: other.id }), "denied");
  } finally {
    sql("update private.cakes_review_gate set enabled=false;");
  }
  assert.equal(await award(reviewer), "disabled");
  pass("Suspended operator and disabled gate fail closed");
}

async function contributionTests(browser = false) {
  const owner = await member();
  const reviewer = await member();
  const registrar = await member();
  const corrector = await member();
  const witness = await member();
  const other = await member();
  const call = (actor, operation, data = {}) => wallet(actor, { operation: "contribution-" + operation, ...data });
  assert.equal((await invoke(owner, { operation: "contribution-status" }, "mochi-cakes")).code, 503);
  assert.equal((await call(owner, "status")).status, "disabled");
  const roles = [[reviewer, "reviewer"], [registrar, "registrar"], [corrector, "corrector"], [witness, "newcomer"]];
  sql("insert into private.mochi_contribution_policy(singleton,enabled,rate,weekly,monthly) values(true,true,5,2,6);" +
    "insert into private.mochi_contribution_roles(user_id,role) values " +
    roles.map(([actor, role]) => "('" + actor.id + "','" + role + "')").join(",") + ";");
  const { memberKey } = await call(owner, "status");
  const witnessKey = (await call(witness, "status")).memberKey;
  try {
    if (browser) {
      const { testContributionBrowser } = await import("./lib/supabase-mochi-cakes-browser.mjs");
      await testContributionBrowser({ api: api.origin, publicKey: state.ANON_KEY, owner, reviewer, registrar, witness,
        corrector, memberKey, witnessKey, wallet });
      return;
    }
    assert.equal((await invoke(null, { operation: "contribution-status" })).code, 401);
    assert.equal((await invoke(owner, { operation: "contribution-status", actor: reviewer.id })).code, 400);
    assert.equal((await invoke(owner, { operation: "contribution-approve", id: randomUUID(), rate: 999 })).code, 400);
    assert.equal((await call(other, "register", { memberKey, kind: "guide", reference: "GUIDE-001" })).status, "denied");
    const registered = await call(registrar, "register", { memberKey, witnessKey, kind: "mentoring", reference: "MENTOR-01" });
    const id = registered.cases[0].id;
    assert.equal((await call(other, "submit", { id })).status, "denied");
    assert.equal((await call(owner, "approve", { id })).status, "denied");
    assert.equal((await call(owner, "submit", { id })).cases[0].state, "awaiting-confirmation");
    assert.equal((await call(reviewer, "approve", { id })).status, "conflict");
    await call(witness, "confirm", { id });
    const results = await Promise.all(Array.from({ length: 8 }, () => call(reviewer, "approve", { id })));
    assert.ok(results.every(result => result.status === "ok"));
    assert.equal((await wallet(owner)).account.balance, 5);
    assert.equal((await wallet(owner)).account.ledger.length, 1);
    assert.equal((await call(other, "status")).cases.length, 0);
    assert.equal((await call(owner, "status")).audit, undefined);
    assert.equal((await call(reviewer, "correct", { id, reason: "error" })).status, "denied");
    const corrected = await Promise.all(Array.from({ length: 4 }, () => call(corrector, "correct", { id, reason: "error" })));
    assert.ok(corrected.every(result => result.status === "ok"));
    assert.equal((await wallet(owner)).account.balance, 0);
    assert.equal((await wallet(owner)).account.ledger.length, 2);
    assert.equal((await call(reviewer, "status")).audit.corrected, 5);
    assert.ok((await owner.client.rpc("mochi_contributions_v1", { p_actor: reviewer.id, p_operation: "status" })).error);
    const another = await call(registrar, "register", { memberKey, kind: "translation", reference: "TRANS-001" });
    const second = another.cases.find(row => row.reference === "TRANS-001").id;
    await call(owner, "submit", { id: second });
    await call(reviewer, "approve", { id: second });
    const race = await Promise.all([call(corrector, "correct", { id: second, reason: "error" }), wallet(owner, redeem("plum-wink"))]);
    const outcome = race[0].cases.find(row => row.id === second);
    const balance = (await wallet(owner)).account;
    assert.equal(balance.balance, 0);
    assert.ok(outcome.state === "held" ? balance.owned.includes("plum-wink") && race[1].status === "ok"
      : outcome.state === "corrected" && race[1].status === "insufficient" && !balance.owned.length);
    pass("Gated contributions, independent roles, mentoring, concurrent awards, corrections and spending");
  } finally {
    sql("delete from private.mochi_contribution_policy where singleton;");
  }
}

async function profileTests() {
  const owner = await member();
  const other = await member();
  const profile = { operation: "profile-read" };
  const initial = await wallet(owner, profile);
  const save = { operation: "profile-save", revision: initial.revision, alias: "Jade Traveller", bio: "I write guild guides.",
    fields: ["equipped", "achievements"], sharing: true };
  assert.equal((await invoke(null, profile)).code, 401);
  assert.equal((await invoke(owner, { ...save, user_id: other.id })).code, 400);
  assert.equal((await invoke(owner, { ...save, alias: "A123456" })).payload.status, "invalid");
  assert.equal((await invoke(owner, { ...save, bio: "<script>" })).payload.status, "invalid");
  assert.equal((await invoke(owner, { ...save, fields: ["balance"] })).code, 400);
  assert.equal(initial.sharing, false);
  assert.equal(initial.link, undefined);
  await wallet(owner, redeem("tea-toast"));
  await wallet(owner, equip("sticker", "tea-toast"));
  const result = await wallet(owner, save);
  assert.ok(idPattern.test(result.link));
  const read = { operation: "profile-view", link: result.link };
  const shared = await wallet(other, read);
  assert.deepEqual(Object.keys(shared).sort(), ["profile", "status"]);
  assert.deepEqual(Object.keys(shared.profile).sort(), ["achievements", "alias", "equipped", "verified"]);
  assert.deepEqual(shared.profile.equipped, { sticker: "tea-toast" });
  assert.equal((await invoke(null, read)).code, 401);
  assert.equal((await invoke(await member("suspended"), read)).code, 403);
  assert.equal((await invoke(await member("unverified"), read)).code, 403);
  assert.ok((await other.client.rpc("mochi_profile_v1", { p_actor: owner.id, p_operation: "read" })).error);
  assert.equal((await wallet(other, { operation: "profile-revoke" })).sharing, false);
  assert.equal((await wallet(other, read)).status, "ok");
  assert.equal((await wallet(owner, { operation: "profile-revoke" })).sharing, false);
  assert.equal((await wallet(other, read)).status, "unavailable");
  assert.equal((await wallet(owner, { ...save, revision: result.revision })).status, "conflict");
  assert.equal((await wallet(owner, profile)).sharing, false);
  const current = await wallet(owner, profile);
  const second = await wallet(owner, { ...save, revision: current.revision, fields: ["bio"] });
  assert.notEqual(second.link, result.link);
  const view = { operation: "profile-view", link: second.link };
  const projected = await wallet(other, view);
  assert.equal(projected.profile.bio, save.bio);
  assert.equal(projected.profile.equipped, undefined);
  sql("update public.member_profiles set member_status='suspended' where id='" + owner.id + "';");
  assert.equal((await wallet(other, view)).status, "unavailable");
  pass("Verified profile ownership, selective projection, denied viewers, withdrawal, rotation and suspension");
}

async function tests() {
  const owner = await member("approved", 100);
  const other = await member("discord");
  const read = { operation: "read" };
  const disabled = await invoke(owner, read, "mochi-cakes");
  assert.equal(disabled.code, 503);
  assert.equal(disabled.payload.status, "disabled");
  assert.equal((await invoke(null, read)).code, 401);
  assert.equal((await invoke({ jwt: "invalid" }, read)).code, 401);
  assert.equal((await invoke(owner, read, "mochi-cakes-stage", "https://example.invalid")).code, 403);
  for (const mode of ["pending", "unverified", "expired", "suspended"]) {
    assert.equal((await invoke(await member(mode), read)).code, 403);
  }
  pass("Real Auth JWTs, original feature gate, missing and forged credentials, invalid origin and four denied membership states");

  assert.equal((await wallet(other)).account.balance, 0);
  assert.equal((await wallet(other, redeem("tea-toast"))).account.balance, 0);
  assert.equal((await wallet(other, redeem("set-spring-lotus"))).status, "insufficient");
  for (const bad of [{ ...redeem("rice-stamp"), userId: owner.id }, { ...redeem("rice-stamp"), cost: 0 },
    { operation: "grant", balance: 100 }, { ...redeem("tea-toast"), pieces: [] }, equip("sticker-4", null)]) {
    assert.equal((await invoke(other, bad)).code, 400);
  }
  assert.equal((await wallet(other, redeem("unknown"))).status, "invalid");
  assert.equal((await wallet(other, equip("font", "tea-toast"))).status, "invalid");
  assert.equal((await wallet(other, equip("sticker-2", "lotus-hello"))).status, "invalid");
  assert.equal((await other.client.rpc("mochi_cakes_v1", { p_user_id: owner.id, p_operation: "read" })).data, null);
  const anonymous = createClient(api.origin, state.ANON_KEY, options);
  assert.equal((await anonymous.rpc("mochi_cakes_v1", { p_user_id: owner.id, p_operation: "read" })).data, null);
  for (const table of ["offers", "ledger", "equipment", "consent", "requests", "bundles", "bundle_items"]) {
    assert.ok((await other.client.schema("private").from("mochi_cakes_" + table).select("*")).error);
  }
  pass("Zero starting balance, free Tea Toast, invalid payloads, direct RPC and table denials");

  const original = await wallet(owner, redeem("lotus-hello"));
  assert.equal(original.account.balance, 85);
  const request = redeem("set-spring-lotus");
  const results = await Promise.all(Array.from({ length: 16 }, (_, i) =>
    wallet(owner, i < 8 ? request : redeem("set-spring-lotus"))));
  assert.ok(results.every((result) => result.status === "ok" && result.account.balance === 25));
  assert.equal(results[0].account.owned.length, 7);
  assert.equal(results[0].account.ledger.length, 8);
  assert.equal((await wallet(owner, { ...request, rewardId: "set-spring-jade" })).status, "conflict");
  assert.equal((await wallet(other, equip("font", "font-alegreya"))).status, "not-owned");
  assert.deepEqual((await wallet(other)).account.owned, ["tea-toast"]);
  pass("16 simultaneous bundle requests grant six missing pieces once and never cross owners");

  const buyer = await member("approved", 40);
  const offers = ["crescent-watch", "plum-ridge", "tea-terrace", "jade-crossing"];
  const competing = await Promise.all(offers.map((id) => wallet(buyer, redeem(id))));
  assert.equal(competing.filter((item) => item.status === "ok").length, 1);
  assert.equal(competing.filter((item) => item.status === "insufficient").length, 3);
  assert.equal((await wallet(buyer)).account.balance, 0);
  const overlap = await member("approved", reviewBundles[0].cost);
  const pieces = reviewBundles[0].members.map((item) => item.id);
  await Promise.all(["set-spring-lotus", ...pieces].map((id) => wallet(overlap, redeem(id))));
  const joined = (await wallet(overlap)).account;
  assert.equal(joined.balance, 0);
  assert.equal(joined.owned.length, 7);
  pass("Competing purchases and overlapping bundle and component requests conserve every Cake");

  const slots = ["sticker", "sticker-2", "sticker-3"];
  const stickers = ["tea-toast", "plum-wink", "lantern-guide"];
  await Promise.all(stickers.map((id) => wallet(owner, redeem(id))));
  await Promise.all(stickers.map((id, i) => wallet(owner, equip(slots[i], id))));
  assert.equal(Object.keys((await wallet(owner)).account.equipped).length, 3);
  await Promise.all(slots.map((slot) => wallet(owner, equip(slot, "tea-toast"))));
  assert.equal(Object.values((await wallet(owner)).account.equipped).filter((id) => id === "tea-toast").length, 1);
  assert.deepEqual((await wallet(owner, equip("sticker", "lotus-hello"))).account.equipped, { sticker: "lotus-hello" });
  assert.deepEqual((await wallet(owner, equip("sticker-3", "tea-toast"))).account.equipped, { "sticker-3": "tea-toast" });
  const optIn = consent(true);
  assert.equal((await wallet(owner, optIn)).account.publicDisplay, true);
  assert.equal((await wallet(other)).account.publicDisplay, false);
  assert.equal((await wallet(owner, consent(false))).account.publicDisplay, false);
  assert.equal((await wallet(owner, optIn)).account.publicDisplay, false);
  sql("update public.member_profiles set member_status='suspended' where id='" + owner.id + "';");
  assert.equal((await invoke(owner, read)).code, 403);
  pass("Three slots, simultaneous equipment, pack replacement, consent withdrawal, stale replay and suspended session");

  const total = reviewOffers.reduce((sum, item) => sum + item.cost, 0);
  const collector = await member("approved", total);
  const all = [...reviewOffers, ...reviewBundles];
  for (const offer of all) {
    assert.equal((await wallet(collector, redeem(offer.id))).status, "ok", offer.id);
  }
  const collection = (await wallet(collector)).account;
  assert.equal(collection.balance, 0);
  assert.equal(collection.owned.length, 388);
  assert.equal(new Set(collection.owned).size, 388);
  assert.equal(sql("select count(*), sum(delta) from private.mochi_cakes_ledger where user_id='" + collector.id + "';"), "389|0");
  pass("All 388 individual offers and 58 bundles through the real local Edge gateway, with exactly 388 ownership entries");
}

try {
  if (process.argv.includes("--contributions") || process.argv.includes("--contribution-browser")) {
    await contributionTests(process.argv.includes("--contribution-browser"));
  } else if (process.argv.includes("--profile")) {
    await profileTests();
  } else if (process.argv.includes("--earning-review")) {
    await earningReview();
  } else if (process.argv.includes("--browser")) {
    const { testMemberBrowser } = await import("./lib/supabase-mochi-cakes-browser.mjs");
    await testMemberBrowser({ api: api.origin, publicKey: state.ANON_KEY, member, wallet, redeem,
      suspend: (user) => sql("update public.member_profiles set member_status='suspended' where id='" + user.id + "';") });
  } else {
    await tests();
  }
} catch (error) {
  // Avoid printing transport exceptions, user IDs, session data or response bodies.
  const line = error.stack?.match(/(?:staging|browser)\.mjs:(\d+)/u)?.[1] || "unknown";
  console.error("Staging check failed at line " + line);
  process.exitCode = 1;
} finally {
  for (const id of identities) {
    const result = await admin.auth.admin.deleteUser(id);
    if (result.error) process.exitCode = 1;
  }
  if (process.argv.includes("--earning-review")) {
    assert.equal(sql("select count(*) from private.cakes_review_awards;select count(*) from private.cakes_review_operators;"), "0\n0");
  }
  const remainder = sql("select count(*) from auth.users;select count(*) from private.mochi_cakes_ledger;");
  if (remainder !== "0\n0") {
    console.error("Staging reset is required before another run");
    process.exitCode = 1;
  } else {
    pass("Synthetic identities and ledger rows removed");
  }
}
