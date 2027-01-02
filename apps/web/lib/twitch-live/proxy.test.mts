import assert from "node:assert/strict";
import { test } from "node:test";
import { approvedStreamParent, handleTwitchLive } from "./proxy.ts";

const now = Date.parse("2026-10-19T00:00:00.000Z");
const configuration = {
  parentHosts: ["example.test"],
  endpoint: "https://abcdefghijklmnopqrst.supabase.co/functions/v1/twitch-live-status",
  secret: "synthetic_feature_key_0000000000000000000000",
};
const unknown = { schemaVersion: 2, state: "unknown", checkedAt: null, expiresAt: null, broadcastKey: null };
const observed = (state = "live", age = 0) => ({
  schemaVersion: 2,
  state,
  checkedAt: new Date(now - age).toISOString(),
  expiresAt: new Date(now - age + 60_000).toISOString(),
  broadcastKey: state === "live" ? "a".repeat(64) : null,
});
const request = (path = "/api/twitch/live", init?: RequestInit) => new Request(`https://example.test${path}`, init);

test("disabled and invalid callers never reach the private function", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error("must not reach upstream"); };
  const disabled = await handleTwitchLive(request(), null, { fetchImpl });
  assert.deepEqual(await disabled.json(), unknown);
  assert.equal(disabled.headers.get("cache-control"), "no-store");
  for (const input of [
    new Request("https://unapproved.invalid/api/twitch/live"),
    new Request("http://example.test/api/twitch/live"),
    request("/api/twitch/live?channel=other"),
    request("/api/other"),
    request(undefined, { method: "POST" }),
    request(undefined, { headers: { authorization: "Bearer synthetic_member_value" } }),
    request(undefined, { headers: { origin: "https://other.test" } }),
    request(undefined, { headers: { "sec-fetch-site": "cross-site" } }),
  ]) assert((await handleTwitchLive(input, configuration, { fetchImpl })).status >= 400);
  assert.equal(calls, 0);
});

test("only sanitized public live/offline observations enter the single CDN cache", async () => {
  for (const state of ["live", "offline"]) {
    const result = await handleTwitchLive(request(), configuration, {
      now: () => now,
      fetchImpl: async (url, init) => {
        assert.equal(url, configuration.endpoint);
        assert.equal(init?.cache, "no-store");
        assert.equal(init?.redirect, "error");
        assert.deepEqual(init?.headers, { "x-mochirii-stream-key": configuration.secret, Accept: "application/json" });
        return Response.json(observed(state));
      },
    });
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), observed(state));
    assert.equal(result.headers.get("vercel-cdn-cache-control"), "public, s-maxage=30");
    assert.equal(result.headers.get("cache-control"), "public, max-age=0, must-revalidate");
    assert(!JSON.stringify([...result.headers]).includes(configuration.secret));
  }
});

test("cache reads never reset observation validity", async () => {
  const result = await handleTwitchLive(request(), configuration, {
    now: () => now,
    fetchImpl: async () => Response.json(observed("live", 50_000)),
  });
  assert.equal(result.headers.get("vercel-cdn-cache-control"), "public, s-maxage=10");
  assert.deepEqual(await result.json(), observed("live", 50_000));
});

test("unavailable, malformed, stale or oversized upstream data is never public-cacheable", async () => {
  for (const upstream of [
    Response.json(unknown, { status: 503 }),
    Response.json(observed(), { status: 206 }),
    Response.json(unknown),
    Response.json(observed("live", 60_000)),
    Response.json({ state: "live", checkedAt: observed().checkedAt, expiresAt: observed().expiresAt }),
    Response.json({ ...observed(), schemaVersion: 1 }),
    Response.json({ ...observed(), broadcastKey: null }),
    Response.json({ ...observed("offline"), broadcastKey: "a".repeat(64) }),
    Response.json({ ...observed(), broadcastKey: "A".repeat(64) }),
    Response.json({ ...observed(), broadcastKey: "123456789" }),
    Response.json({ ...observed(), rawStreamId: "123456789" }),
    Response.json({ ...observed(), privateData: configuration.secret }),
    new Response("<html>not JSON</html>", { headers: { "content-type": "text/html" } }),
    new Response("{".repeat(1_025), { headers: { "content-type": "application/json" } }),
    new Response("{", { headers: { "content-type": "application/json" } }),
    new Response("{}", { status: 302, headers: { location: "https://other.test", "content-type": "application/json" } }),
  ]) {
    const result = await handleTwitchLive(request(), configuration, { now: () => now, fetchImpl: async () => upstream });
    assert.equal(result.status, 503);
    assert.deepEqual(await result.json(), unknown);
    assert.equal(result.headers.get("cache-control"), "no-store");
    assert.equal(result.headers.get("vercel-cdn-cache-control"), "no-store");
  }
});

test("the proxy aborts a stalled upstream without retry", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const pending = handleTwitchLive(request(), configuration, {
    fetchImpl: async (_url, init) => {
      calls++;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("synthetic timeout")), { once: true });
      });
    },
  });
  t.mock.timers.tick(7_000);
  const result = await pending;
  assert.equal(result.status, 503);
  assert.deepEqual(await result.json(), unknown);
  assert.equal(calls, 1);
});

test("preview requires its exact deployment and a separately pinned staging project", () => {
  const target = {
    environment: "preview",
    productionHost: "example.test",
    publicProject: "production",
    selectedProject: "staging",
    previewProject: "staging",
    deploymentHost: "mochirii-fixture-mochirii.vercel.app",
    previewHost: "mochirii-fixture-mochirii.vercel.app",
  };
  assert.equal(approvedStreamParent(target), target.previewHost);
  for (const invalid of [
    { environment: undefined },
    { environment: "production" },
    { selectedProject: "production", previewProject: "production" },
    { previewProject: undefined },
    { deploymentHost: "mochirii-different-mochirii.vercel.app" },
    { deploymentHost: "*.vercel.app", previewHost: "*.vercel.app" },
  ]) assert.equal(approvedStreamParent({ ...target, ...invalid }), null);
  assert.equal(approvedStreamParent({ ...target, environment: "production", selectedProject: "production" }), "example.test");
});
