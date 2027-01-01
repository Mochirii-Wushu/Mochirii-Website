import type { SupabaseClient, User } from "@supabase/supabase-js";
import { handleLegacyProfileReader } from "./legacy-profile-reader.ts";
import type { ActiveMemberAccess } from "./member-profiles.ts";

const viewer = "7b530000-0000-4000-8000-000000000002";
const link = "7b530000-0000-4000-8000-000000000003";

function request(body: unknown, method = "POST") {
  return new Request("https://example.invalid/legacy", {
    method,
    headers: {
      origin: "https://mochirii.com",
      "content-type": "application/json",
    },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

function fixture(result: unknown = { status: "unavailable" }) {
  const calls: unknown[] = [];
  const adminClient = {
    rpc(name: string, args: unknown) {
      calls.push({ name, args });
      return { data: result, error: null };
    },
  } as unknown as SupabaseClient;
  const access = (): Promise<ActiveMemberAccess> =>
    Promise.resolve({
      ok: true,
      adminClient,
      userId: viewer,
      user: { id: viewer } as User,
      profile: {},
    });
  return { access, calls, enabled: true };
}

Deno.test("anonymous card probes cannot load members or sign media", async () => {
  const deps = fixture();
  for (const body of [{ slugs: [] }, { slugs: ["sample-member"] }, { link }]) {
    const response = await handleLegacyProfileReader(
      request(body),
      "cards",
      deps,
    );
    assert(
      response.headers.get("cache-control") === "private, no-store",
      "Card cache policy",
    );
    assert(response.status === 200, "Card compatibility status");
    const data = await response.json();
    assert(
      data.data.count === 0 && data.data.profiles.length === 0,
      "A card was disclosed",
    );
  }
  assert(deps.calls.length === 0, "A card lookup reached the database");
});

Deno.test("legacy directory and disabled compatibility cannot resolve a profile", async () => {
  const deps = fixture();
  const list = await handleLegacyProfileReader(request({}), "directory", deps);
  assert(list.status === 410, "Directory still active");
  const disabled = await handleLegacyProfileReader(
    request({ link }),
    "profile",
    { ...deps, enabled: false },
  );
  assert(disabled.status === 404, "Disabled compatibility exposed a reader");
  for (
    const body of [{ slug: "sample-member" }, { link, userId: viewer }, {
      link: "member",
    }]
  ) {
    const response = await handleLegacyProfileReader(
      request(body),
      "profile",
      deps,
    );
    assert(
      response.status === 404,
      "Legacy or caller-selected identity accepted",
    );
  }
  assert(deps.calls.length === 0, "A retired read reached the database");
});

Deno.test("rejected and withdrawn access cannot read a compatibility card", async () => {
  const deps = fixture();
  const denied = await handleLegacyProfileReader(request({ link }), "profile", {
    ...deps,
    access: () =>
      Promise.resolve({
        ok: false,
        response: new Response(null, { status: 403 }),
      }),
  });
  assert(
    denied.status === 403 && deps.calls.length === 0,
    "Unverified reader reached the RPC",
  );
  for (const status of ["session-required", "unavailable"]) {
    const rejected = await handleLegacyProfileReader(
      request({ link }),
      "profile",
      fixture({ status }),
    );
    assert(rejected.status === 404, "Inactive or withdrawn access was exposed");
  }
});

Deno.test("compatibility reuses current consent and returns only the verified alias", async () => {
  const deps = fixture({
    status: "ok",
    profile: {
      alias: "Jade Scribe",
      verified: true,
      gameUid: "hidden",
      region: "hidden",
      timezone: "hidden",
      bio: "hidden",
      links: ["hidden"],
      avatarUrl: "hidden",
      balance: 100,
    },
  });
  const response = await handleLegacyProfileReader(
    request({ link }),
    "profile",
    deps,
  );
  assert(
    response.headers.get("cache-control") === "private, no-store",
    "Profile cache policy",
  );
  assert(response.status === 200, "Valid profile unavailable");
  assert(
    JSON.stringify(deps.calls) === JSON.stringify([{
      name: "mochi_profile_v1",
      args: { p_actor: viewer, p_operation: "view", p_link: link },
    }]),
    "Caller identity or link not bound to consent",
  );
  assert(
    JSON.stringify(await response.json()) === JSON.stringify({
      ok: true,
      data: { profile: { alias: "Jade Scribe", verified: true } },
    }),
    "Private fields escaped the projection",
  );
});
