import type { SupabaseClient } from "@supabase/supabase-js";
import { handleCakes } from "./handler.ts";

const memberId = "10000000-0000-4000-8000-000000000001";
const requestId = "10000000-0000-4000-8000-000000000002";
const now = new Date().toISOString();

function request(payload: unknown, origin = "https://mochirii.com") {
  return new Request("https://example.invalid/mochi-cakes", {
    method: "POST",
    headers: {
      origin,
      authorization: "Bearer synthetic-session",
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

function fakeAdmin(
  { expired = false, invalid = false, inactive = false, mismatched = false, stale = false } =
    {},
) {
  const calls: Record<string, unknown>[] = [];
  const profile = {
    member_status: inactive ? "suspended" : "active",
    discord_user_id: "9900",
    discord_verified_at: expired ? "2001-01-01T00:00:00Z" : now,
    has_required_discord_roles: true,
  };
  const client = {
    auth: {
      getClaims: () => ({
        data: { claims: { sub: stale ? requestId : memberId, session_id: requestId } }, error: null,
      }),
      getUser: () => ({
        data: { user: invalid ? null : { id: memberId } },
        error: invalid,
      }),
    },
    from(table: string) {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle() {
          return { data: table === "member_profiles" ? profile : null };
        },
        data: [{
          provider: "discord",
          provider_subject: mismatched ? "9911" : "9900",
          active: true,
        }],
      };
    },
    rpc(name: string, args: Record<string, unknown>) {
      if (name === "mochi_contributions_v1") {
        calls.push(args);
        return { data: { status: "ok", cases: [] } };
      }
      if (name === "mochi_profile_v2" || name === "mochi_profile_v3") {
        if ((args.p_operation === "view") !== (name === "mochi_profile_v2")) throw new Error("Wrong profile boundary");
        calls.push(args);
        return { data: { status: "ok", profile: { alias: "Jade Traveller" } } };
      }
      if (name !== "mochi_cakes_v2") throw new Error("Wrong RPC");
      calls.push(args);
      return {
        data: {
          status: "ok",
          account: {
            balance: 0,
            owned: [],
            equipped: {},
            publicDisplay: false,
            ledger: [],
            progress: { gross: 0, state: "unavailable", pending: 0, held: 0 },
          },
        },
      };
    },
  };
  return { admin: client as unknown as SupabaseClient, calls };
}

Deno.test("contributions require separate approval and admit only the authenticated actor", async () => {
  const { admin, calls } = fakeAdmin();
  const status = { operation: "contribution-status" };
  const apply = { operation: "contribution-approve", id: requestId };
  if ((await handleCakes(request(status), admin, true)).status !== 503 ||
    (await handleCakes(request(status), null, true, true)).status !== 503) {
    throw new Error("Contribution gate bypass");
  }
  for (const input of [
    { ...apply, actor: memberId }, { ...apply, rate: 500 }, { ...apply, amount: 5 },
    { ...apply, id: "invalid" }, { ...apply, role: "reviewer" },
    { operation: "contribution-correct", id: requestId },
    { operation: "contribution-register", kind: "mentoring", reference: "GUIDE-001", memberKey: requestId },
    { operation: "contribution-register", kind: "guide", reference: "person@example.invalid", memberKey: requestId },
  ]) {
    if ((await handleCakes(request(input), admin, true, true)).status !== 400) throw new Error("Invalid contribution");
  }
  if ((await handleCakes(request(apply), fakeAdmin({ inactive: true }).admin, true, true)).status !== 403) {
    throw new Error("Inactive reviewer accepted");
  }
  const response = await handleCakes(request(apply), admin, true, true);
  if (response.status !== 200 || response.headers.get("cache-control") !== "private, no-store" ||
    calls.length !== 1 || calls[0].p_actor !== memberId || calls[0].p_operation !== "approve" ||
    JSON.stringify(calls[0].p_input) !== JSON.stringify({ id: requestId })) {
    throw new Error("Unexpected contribution request");
  }
});

Deno.test("private profiles require separate activation and server-derived actors", async () => {
  const { admin, calls } = fakeAdmin();
  const view = { operation: "profile-view", link: requestId };
  if ((await handleCakes(request(view), admin)).status !== 503) throw new Error("Profile gate bypass");
  if ((await handleCakes(request({ ...view, userId: memberId }), admin, true)).status !== 400) {
    throw new Error("Caller supplied an owner");
  }
  if ((await handleCakes(request({ ...view, link: "member-name" }), admin, true)).status !== 400) {
    throw new Error("Non-opaque profile link accepted");
  }
  const save = { operation: "profile-save", alias: "River", bio: "", fields: [], sharing: true };
  if ((await handleCakes(request(save), admin, true)).status !== 400 ||
    (await handleCakes(request({ ...save, revision: "stale" }), admin, true)).status !== 400) {
    throw new Error("Profile save accepted without a valid revision");
  }
  if ((await handleCakes(request(view), admin, true)).status !== 200 || calls.length !== 1 ||
    calls[0].p_actor !== memberId || calls[0].p_operation !== "view") throw new Error("Invalid viewer");
});

Deno.test("profile search requires an exact handle, current session and explicit consent", async () => {
  const { admin, calls } = fakeAdmin();
  const find = { operation: "profile-find", handle: "jade-lotus" };
  const save = { operation: "profile-save", revision: "a".repeat(64), alias: "River", bio: "", fields: [],
    sharing: true, handle: find.handle };
  for (const payload of [
    { ...find, handle: "" }, { ...find, handle: "partial*" }, { ...find, handle: "a123456" },
    { ...find, handle: "a--z" }, { ...find, handle: "a/../../b" }, { ...find, owner: memberId },
    { ...find, link: requestId }, { ...save, sharing: false }, { ...save, fields: ["game_uid"] },
    { ...save, p_session: requestId }, { ...save, gameUid: "123" },
  ]) {
    if ((await handleCakes(request(payload), admin, true)).status !== 400) throw new Error("Invalid handle request");
  }
  if ((await handleCakes(request(find), admin, false)).status !== 503 ||
    (await handleCakes(request(find), fakeAdmin({ stale: true }).admin, true)).status !== 401 ||
    (await handleCakes(request(find), fakeAdmin({ expired: true }).admin, true)).status !== 403 ||
    calls.length) throw new Error("Unverified lookup");
  for (const input of [save, find]) {
    const response = await handleCakes(request(input), admin, true);
    const sent = calls.at(-1);
    if (response.status !== 200 || response.headers.get("cache-control") !== "private, no-store" ||
      sent?.p_actor !== memberId || sent?.p_session !== requestId || sent?.p_handle !== find.handle ||
      sent?.p_operation !== (input === save ? "save" : "view")) throw new Error("Incorrect handle projection");
  }
});

Deno.test("owner editor requires a scoped patch and rejects private fields on shared operations", async () => {
  const { admin, calls } = fakeAdmin();
  const privateDetails = { stamp: "c".repeat(64), gameUid: "００１２３", region: "East" };
  const patch = { operation: "profile-details", privateDetails };
  const save = { ...patch, operation: "profile-save", revision: "a".repeat(64),
    alias: "River", bio: "Guide", fields: ["bio"], sharing: true };
  for (const bad of [
    { operation: "profile-view", link: requestId, privateDetails },
    { operation: "profile-read", privateDetails }, { operation: "profile-revoke", privateDetails },
    { ...patch, actor: memberId }, { ...save, fields: ["gameUid"] },
    ...[{ discordHandle: "bad" }, { role: "admin" }, { gameUid: 123 }, { gameUid: "12 3" },
      { gameUid: "3".repeat(41) }, { stamp: "stale" }, { displayName: " " }, { userId: memberId },
      { region: "a".repeat(81) }, { privateBio: "a".repeat(1001) }]
      .map(changes => ({ ...save, privateDetails: { ...privateDetails, ...changes } })),
  ]) {
    if ((await handleCakes(request(bad), admin, true)).status !== 400) throw new Error("Invalid editor input");
  }
  if (calls.length || (await handleCakes(request(patch), admin, false)).status !== 503) throw new Error("Profile gate");
  for (const operation of [patch, save]) {
    if ((await handleCakes(request(operation), admin, true)).status !== 200) throw new Error("Owner edit failed");
    const args = calls.at(-1);
    if (args?.p_actor !== memberId || args.p_session !== requestId ||
      JSON.stringify(args.p_private) !== JSON.stringify(privateDetails)) throw new Error("Incorrect owner");
  }
});

Deno.test("authenticated member identity is the only source of ownership", async () => {
  const { admin, calls } = fakeAdmin();
  const response = await handleCakes(
    request({ operation: "redeem", requestId, rewardId: "tea-toast" }),
    admin,
  );
  if (
    response.status !== 200 || calls.length !== 1 ||
    calls[0].p_user_id !== memberId ||
    response.headers.get("cache-control") !== "private, no-store"
  ) throw new Error("Member request failed");
});

Deno.test("earning progress travels only with the authenticated owner's wallet", async () => {
  const { admin, calls } = fakeAdmin();
  for (const key of ["balance", "progress", "actor", "stamp", "userId"]) {
    const rejected = await handleCakes(request({ operation: "read", [key]: 1 }), admin);
    if (rejected.status !== 400) throw new Error("Caller-supplied progress input");
  }
  const response = await handleCakes(request({ operation: "read" }), admin);
  const result = await response.json();
  if (calls.length !== 1 || calls[0].p_user_id !== memberId ||
    response.headers.get("cache-control") !== "private, no-store" ||
    result.account.progress.gross !== 0 || result.account.progress.state !== "unavailable") {
    throw new Error("Expected the current member's private progress");
  }
});

Deno.test("disabled, forged, stale and suspended requests cannot access the ledger", async () => {
  const { admin, calls } = fakeAdmin();
  const body = { operation: "redeem", requestId, rewardId: "tea-toast" };
  for (
    const [req, client, status] of [
      [request(body), null, 503],
      [request({ ...body, userId: memberId }), admin, 400],
      [request({ ...body, cost: 0 }), admin, 400],
      [request({ operation: "credit", requestId, balance: 100 }), admin, 400],
      [
        request({ operation: "consent", requestId, enabled: "true" }),
        admin,
        400,
      ],
      [request(body, "https://example.invalid"), admin, 403],
      [request(body), fakeAdmin({ invalid: true }).admin, 401],
      [request(body), fakeAdmin({ inactive: true }).admin, 403],
      [request(body), fakeAdmin({ expired: true }).admin, 403],
      [request(body), fakeAdmin({ mismatched: true }).admin, 403],
    ] as const
  ) {
    if ((await handleCakes(req, client)).status !== status) {
      throw new Error("Unexpected access decision");
    }
  }
  if (calls.length) throw new Error("Rejected request reached RPC");
});

Deno.test("the verified owner can request a bundle and each expanded equipment layer", async () => {
  const { admin, calls } = fakeAdmin();
  const bundle = await handleCakes(
    request({ operation: "redeem", requestId, rewardId: "set-spring-lotus" }),
    admin,
  );
  if (bundle.status !== 200 || calls[0].p_reward_id !== "set-spring-lotus") {
    throw new Error("Bundle rejected");
  }
  for (
    const slot of [
      "sticker-2",
      "sticker-3",
      "font",
      "color",
      "effect",
      "plate",
      "row",
    ]
  ) {
    const result = await handleCakes(
      request({
        operation: "equip",
        requestId: crypto.randomUUID(),
        slot,
        rewardId: null,
      }),
      admin,
    );
    if (
      result.status !== 200 || calls.at(-1)?.p_slot !== slot ||
      calls.at(-1)?.p_user_id !== memberId
    ) {
      throw new Error("Wrong equipment owner or slot");
    }
  }
});

Deno.test("invalid envelopes and unauthenticated calls fail before any RPC", async () => {
  const { admin, calls } = fakeAdmin();
  const base = { operation: "redeem", requestId, rewardId: "set-spring-lotus" };
  const missing = request(base);
  missing.headers.delete("authorization");
  const invalidType = request(base);
  invalidType.headers.set("content-type", "application/jsonp");
  const duplicate = new Request("https://example.invalid/mochi-cakes", {
    method: "POST",
    headers: request(base).headers,
    body: '{"operation":"read","operation":"redeem"}',
  });
  for (
    const [req, status] of [
      [missing, 401],
      [invalidType, 415],
      [duplicate, 400],
      [request({ ...base, pieces: ["tea-toast"] }), 400],
      [request({ ...base, owner: memberId }), 400],
      [request({ ...base, requestId: "bad-id" }), 400],
      [request({ ...base, rewardId: "a".repeat(1025) }), 400],
      [
        request({
          operation: "equip",
          requestId,
          slot: "sticker-4",
          rewardId: null,
        }),
        400,
      ],
      [request({ operation: "read", user_id: memberId }), 400],
    ] as const
  ) {
    if ((await handleCakes(req, admin)).status !== status) {
      throw new Error("Unexpected request admission");
    }
  }
  if (calls.length) throw new Error("Invalid call reached the wallet");
});
