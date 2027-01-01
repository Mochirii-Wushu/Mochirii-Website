import { createTwitchLiveHandler } from "./index.ts";

const START = Date.parse("2026-10-19T00:00:00.000Z");
const PROXY = "synthetic_proxy_key_not_a_credential_123456";
const CLIENT_ID = "syntheticclientid1234";
const CLIENT_SECRET = "synthetic_client_secret_not_a_credential_1234";
const TOKEN = "synthetic_generated_app_token_123456";
const PATH = "https://example.invalid/functions/v1/twitch-live-status";
const BROADCAST_KEY =
  "1155d6ef8ad595090ba7f9bd04b891091ae0cdc34826206ddd7778ef02328e56";
const UNKNOWN = {
  schemaVersion: 2,
  state: "unknown",
  checkedAt: null,
  expiresAt: null,
  broadcastKey: null,
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function equal(actual: unknown, expected: unknown, message: string) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), message);
}

function json(body: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function request(init: RequestInit = {}, path = PATH) {
  return new Request(path, {
    ...init,
    headers: { "x-mochirii-stream-key": PROXY, ...init.headers },
  });
}

function live(id = "123456789") {
  return {
    data: [{
      id,
      user_id: "67890",
      user_login: "mochiriiguild",
      type: "live",
      title: "PRIVATE_PROVIDER_STREAM_TITLE",
    }],
    pagination: {},
  };
}

function harness(options: {
  stream?: () => Response | Promise<Response>;
  token?: () => Response | Promise<Response>;
  validation?: () => Response | Promise<Response>;
  digest?: SubtleCrypto["digest"];
  timeout?: number;
} = {}) {
  const env: Record<string, string | undefined> = {
    TWITCH_LIVE_ENABLED: "true",
    TWITCH_LIVE_PROXY_SECRET: PROXY,
    TWITCH_LIVE_CLIENT_ID: CLIENT_ID,
    TWITCH_LIVE_CLIENT_SECRET: CLIENT_SECRET,
  };
  const reads: string[] = [];
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const diagnostics: string[] = [];
  const time = { value: START };
  const fetchImpl: typeof fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    assert(init.redirect === "error", "outbound redirects must be rejected");
    assert(
      init.cache === "no-store",
      "authenticated requests must never cache",
    );
    assert(init.signal instanceof AbortSignal, "every fetch needs a deadline");
    if (url === "https://id.twitch.tv/oauth2/token") {
      return await (options.token?.() ?? json({
        access_token: TOKEN,
        expires_in: 86400,
        token_type: "bearer",
      }));
    }
    if (url === "https://id.twitch.tv/oauth2/validate") {
      return await (options.validation?.() ?? json({
        client_id: env.TWITCH_LIVE_CLIENT_ID,
        scopes: [],
        expires_in: 86400,
        login: null,
        user_id: null,
      }));
    }
    assert(
      url ===
        "https://api.twitch.tv/helix/streams?user_login=mochiriiguild&type=live&first=1",
      "only the fixed channel stream endpoint is permitted",
    );
    return await (options.stream?.() ?? json(live()));
  };
  const handler = createTwitchLiveHandler({
    env: (name) => {
      reads.push(name);
      return env[name];
    },
    fetch: fetchImpl,
    digest: options.digest,
    now: () => time.value,
    reportFailure: (category) => diagnostics.push(category),
    requestTimeoutMs: options.timeout,
  });
  return { env, reads, calls, time, diagnostics, handler };
}

async function body(result: Response) {
  assert(result.headers.get("cache-control") === "no-store", "no Edge caching");
  assert(result.headers.get("x-content-type-options") === "nosniff", "nosniff");
  assert(!result.headers.has("access-control-allow-origin"), "no browser CORS");
  const text = await result.text();
  for (
    const privateValue of [
      PROXY,
      CLIENT_ID,
      CLIENT_SECRET,
      TOKEN,
      "123456789",
      "PRIVATE_",
    ]
  ) {
    assert(
      !text.includes(privateValue),
      "public output must contain no credentials or provider payload",
    );
  }
  const parsed = JSON.parse(text);
  equal(
    Object.keys(parsed).sort(),
    ["broadcastKey", "checkedAt", "expiresAt", "schemaVersion", "state"],
    "exact public fields",
  );
  equal(parsed.schemaVersion, 2, "only the reviewed v2 contract is emitted");
  if (parsed.state === "live") {
    assert(
      /^[a-f0-9]{64}$/u.test(parsed.broadcastKey),
      "public identity is SHA-256 hex",
    );
  } else {
    equal(
      parsed.broadcastKey,
      null,
      "only live observations have public identity",
    );
  }
  return parsed;
}

async function unknown(result: Response) {
  assert(
    result.status !== 200,
    "unknown must not appear as a successful observation",
  );
  equal(await body(result), UNKNOWN, "failures are unknown, never offline");
}

Deno.test("missing, wrong, oversized or malformed proxy authentication never contacts Twitch", async () => {
  for (
    const supplied of [
      "",
      "wrong_key_12345678901234567890123456",
      "x".repeat(257),
      "x,duplicate".repeat(8),
    ]
  ) {
    const fixture = harness();
    await unknown(
      await fixture.handler(
        request({ headers: { "x-mochirii-stream-key": supplied } }),
      ),
    );
    equal(
      fixture.calls.length,
      0,
      "unauthenticated caller must not trigger any fetch",
    );
    assert(
      !fixture.reads.includes("TWITCH_LIVE_CLIENT_SECRET"),
      "auth must precede client-secret access",
    );
  }
  for (const configured of [undefined, "short", " x".repeat(32)]) {
    const fixture = harness();
    Object.assign(fixture.env, { TWITCH_LIVE_PROXY_SECRET: configured });
    await unknown(await fixture.handler(request()));
    equal(fixture.calls.length, 0, "invalid expected key must fail closed");
  }
});

Deno.test("only exact GET paths without body, query or Origin are admitted", async () => {
  const fixture = harness();
  for (
    const req of [
      request({ method: "POST", body: "PRIVATE_BODY" }),
      request({ method: "OPTIONS" }),
      request({}, `${PATH}?channel=other`),
      request({}, `${PATH}/extra`),
      request({ headers: { Origin: "https://mochirii.com" } }),
      request({}, "https://example.invalid/"),
    ]
  ) await unknown(await fixture.handler(req));
  equal(
    fixture.calls.length,
    0,
    "rejected request shapes must not cause network calls",
  );
  assert(
    (await fixture.handler(
      request({}, "https://example.invalid/twitch-live-status"),
    )).ok,
    "platform short path works",
  );
});

Deno.test("feature is disabled by default and malformed runtime configuration is private", async () => {
  for (
    const [name, value] of [
      ["TWITCH_LIVE_ENABLED", undefined],
      ["TWITCH_LIVE_ENABLED", "TRUE"],
      ["TWITCH_LIVE_CLIENT_ID", "bad"],
      ["TWITCH_LIVE_CLIENT_SECRET", undefined],
      ["TWITCH_LIVE_CLIENT_SECRET", "PRIVATE_\n_SECRET"],
    ]
  ) {
    const fixture = harness();
    fixture.env[name!] = value;
    await unknown(await fixture.handler(request()));
    equal(fixture.calls.length, 0, "invalid config must not contact Twitch");
  }
  const handler = createTwitchLiveHandler({
    env: () => {
      throw new Error("PRIVATE_ENV_ERROR");
    },
    reportFailure: () => {},
    fetch: () => {
      throw new Error("must not fetch");
    },
  });
  await unknown(await handler(request()));
});

Deno.test("live is observed only for the fixed identity with fresh 60-second timestamps", async () => {
  const fixture = harness();
  const result = await fixture.handler(request());
  equal(result.status, 200, "live success");
  equal(await body(result), {
    schemaVersion: 2,
    state: "live",
    checkedAt: "2026-10-19T00:00:00.000Z",
    expiresAt: "2026-10-19T00:01:00.000Z",
    broadcastKey: BROADCAST_KEY,
  }, "fresh public DTO");
  equal(fixture.calls.length, 3, "issue, validate, then stream lookup");
  const issuance = fixture.calls[0];
  assert(
    !issuance.url.includes(CLIENT_SECRET),
    "credentials are never in the URL",
  );
  const fields = new URLSearchParams(issuance.init.body as URLSearchParams);
  equal(Array.from(fields.keys()).sort(), [
    "client_id",
    "client_secret",
    "grant_type",
  ], "scope-free app grant only");
  equal(fields.get("grant_type"), "client_credentials", "app grant");
  equal(
    new Headers(fixture.calls[1].init.headers).get("Authorization"),
    `OAuth ${TOKEN}`,
    "startup validates token",
  );
  equal(
    new Headers(fixture.calls[2].init.headers).get("Authorization"),
    `Bearer ${TOKEN}`,
    "token sent only in auth header",
  );
});

Deno.test("valid empty data is offline, not a provider error", async () => {
  const fixture = harness({ stream: () => json({ data: [], pagination: {} }) });
  const result = await fixture.handler(request());
  equal(result.status, 200, "offline is a successful observation");
  equal(
    await body(result),
    {
      schemaVersion: 2,
      state: "offline",
      checkedAt: "2026-10-19T00:00:00.000Z",
      expiresAt: "2026-10-19T00:01:00.000Z",
      broadcastKey: null,
    },
    "empty filtered result means offline with no broadcast identity",
  );
});

Deno.test("public broadcast fingerprint is deterministic across instances and credential changes", async () => {
  let identityInput: BufferSource | undefined;
  const fixture = harness({
    digest: async (algorithm, input) => {
      equal(algorithm, "SHA-256", "only built-in SHA-256 is used");
      identityInput = input;
      return await crypto.subtle.digest(algorithm, input);
    },
  });
  equal(
    (await body(await fixture.handler(request()))).broadcastKey,
    BROADCAST_KEY,
    "public vector",
  );
  equal(
    new TextDecoder().decode(identityInput),
    "mochirii:twitch-live:broadcast:v2\0mochiriiguild\0" + "123456789",
    "exact public domain, channel, NUL separators and unmodified ID only",
  );
  fixture.time.value += 1000;
  equal(
    (await body(await fixture.handler(request()))).broadcastKey,
    BROADCAST_KEY,
    "same instance",
  );

  const other = harness({
    token: () =>
      json({
        access_token: "other_synthetic_app_token_1234",
        expires_in: 86400,
        token_type: "bearer",
      }),
  });
  Object.assign(other.env, {
    TWITCH_LIVE_PROXY_SECRET: "other_synthetic_proxy_key_1234567890",
    TWITCH_LIVE_CLIENT_ID: "otherpublicclientid1234",
    TWITCH_LIVE_CLIENT_SECRET: "other_synthetic_client_secret_123456",
  });
  equal(
    (await body(
      await other.handler(
        request({
          headers: {
            "x-mochirii-stream-key": other.env.TWITCH_LIVE_PROXY_SECRET!,
          },
        }),
      ),
    )).broadcastKey,
    BROADCAST_KEY,
    "different instance and every synthetic credential preserve public identity",
  );
  equal(fixture.diagnostics, [], "no identity or raw ID is logged");
  equal(
    other.diagnostics,
    [],
    "credential changes do not produce identity diagnostics",
  );
});

Deno.test("different exact decimal stream strings have different public identities", async () => {
  const keys: string[] = [];
  for (const id of ["123456789", "0123456789", "123456790", "9".repeat(32)]) {
    const fixture = harness({ stream: () => json(live(id)) });
    keys.push((await body(await fixture.handler(request()))).broadcastKey);
  }
  equal(
    new Set(keys).size,
    keys.length,
    "no numeric conversion, trimming or leading-zero normalization",
  );
});

Deno.test("malformed or oversized stream IDs fail closed before any digest", async () => {
  for (
    const id of [
      "",
      " ",
      " 123",
      "123 ",
      "+123",
      "1.23",
      "1e3",
      "１２３",
      "123\0",
      "9".repeat(33),
      123,
      null,
    ]
  ) {
    let digests = 0;
    const value = live();
    const fixture = harness({
      stream: () => json({ ...value, data: [{ ...value.data[0], id }] }),
      digest: () => {
        digests += 1;
        return Promise.resolve(new ArrayBuffer(32));
      },
    });
    await unknown(await fixture.handler(request()));
    equal(digests, 0, "invalid identity never reaches hashing");
    equal(
      fixture.diagnostics,
      ["invalid_response"],
      "no raw invalid ID logged",
    );
  }
});

Deno.test("offline observations do not hash and digest failures are sanitized v2 unknown", async () => {
  const offline = harness({
    stream: () => json({ data: [], pagination: {} }),
    digest: () => {
      throw new Error("offline must not hash");
    },
  });
  equal(
    (await body(await offline.handler(request()))).state,
    "offline",
    "offline needs no digest",
  );
  for (
    const digest of [
      () => Promise.reject(new Error("PRIVATE_DIGEST_ERROR_123456789")),
      () => Promise.resolve(new ArrayBuffer(31)),
    ]
  ) {
    const fixture = harness({ digest });
    await unknown(await fixture.handler(request()));
    assert(
      fixture.diagnostics.every((category) =>
        ["upstream", "invalid_response"].includes(category)
      ),
      "only fixed failure categories",
    );
  }
});

Deno.test("observation timestamp precedes digest and is never renewed by asynchronous work", async () => {
  const fixture = harness({
    digest: async (algorithm, input) => {
      fixture.time.value += 1000;
      return await crypto.subtle.digest(algorithm, input);
    },
  });
  const result = await body(await fixture.handler(request()));
  equal(
    result.checkedAt,
    new Date(START).toISOString(),
    "hash time does not move observation",
  );
  equal(
    result.expiresAt,
    new Date(START + 60_000).toISOString(),
    "hash time consumes original lifetime",
  );
  const expired = harness({
    digest: async (algorithm, input) => {
      expired.time.value += 60_000;
      return await crypto.subtle.digest(algorithm, input);
    },
  });
  await unknown(await expired.handler(request()));
  equal(
    expired.diagnostics,
    ["timeout"],
    "an expired observation is not published",
  );
});

Deno.test("digest shares total request deadline and caller cancellation fails closed", async () => {
  const stalled = harness({
    digest: () => new Promise<ArrayBuffer>(() => {}),
    timeout: 15,
  });
  const start = performance.now();
  await unknown(await stalled.handler(request()));
  assert(
    performance.now() - start < 1000,
    "a stalled digest cannot hold a lookup open",
  );
  equal(
    stalled.diagnostics,
    ["timeout"],
    "digest deadline uses existing fixed category",
  );

  const controller = new AbortController();
  const cancelled = harness({
    digest: async (algorithm, input) => {
      controller.abort();
      return await crypto.subtle.digest(algorithm, input);
    },
  });
  await unknown(
    await cancelled.handler(request({ signal: controller.signal })),
  );
  equal(
    cancelled.diagnostics,
    ["timeout"],
    "no identity after cancellation during digest",
  );

  const failedController = new AbortController();
  const failed = harness({
    digest: () => {
      failedController.abort();
      return Promise.reject(new Error("PRIVATE_ABORTED_DIGEST_123456789"));
    },
  });
  await unknown(
    await failed.handler(request({ signal: failedController.signal })),
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  equal(
    failed.diagnostics,
    ["timeout"],
    "abandoned digest rejection stays private",
  );
});

Deno.test("bounded pagination cursors never change fixed-channel status or cause another fetch", async () => {
  for (const data of [live().data, []]) {
    const fixture = harness({
      stream: () =>
        json({ data, pagination: { cursor: "IA+/opaque_cursor==" } }),
    });
    const result = await fixture.handler(request());
    equal(result.status, 200, "a bounded opaque cursor is valid metadata");
    equal(
      (await body(result)).state,
      data.length === 1 ? "live" : "offline",
      "only the fixed-channel data determines status",
    );
    equal(fixture.calls.length, 3, "never follow the returned cursor");
  }
});

Deno.test("successive lookups neither cache secrets nor reuse a previous observation", async () => {
  let count = 0;
  const fixture = harness({
    stream: () => json(count++ === 0 ? live() : { data: [], pagination: {} }),
  });
  equal(
    (await body(await fixture.handler(request()))).state,
    "live",
    "first lookup live",
  );
  fixture.time.value += 1000;
  equal(
    (await body(await fixture.handler(request()))).state,
    "offline",
    "second lookup actually fetches",
  );
  equal(
    fixture.calls.length,
    6,
    "each observation issues and validates its own app token",
  );
  equal(
    fixture.reads.filter((name) => name === "TWITCH_LIVE_CLIENT_SECRET").length,
    2,
    "secret read only for issuance, never cached",
  );
});

Deno.test("concurrent lookups deduplicate token issuance and validation within the instance", async () => {
  const fixture = harness();
  const results = await Promise.all(
    Array.from({ length: 12 }, () => fixture.handler(request())),
  );
  for (const result of results) {
    equal((await body(result)).state, "live", "all requests succeed");
  }
  equal(
    fixture.calls.filter(({ url }) => url.includes("oauth2/token")).length,
    1,
    "single issuance",
  );
  equal(
    fixture.calls.filter(({ url }) => url.includes("oauth2/validate")).length,
    1,
    "single validation",
  );
  equal(
    fixture.calls.filter(({ url }) => url.includes("helix/streams")).length,
    1,
    "one in-flight stream lookup across all authenticated callers",
  );
});

Deno.test("concurrent callers share one fresh observation after an hour and on expiry", async () => {
  const fixture = harness();
  await body(await fixture.handler(request()));
  fixture.time.value += 3_600_000;
  await Promise.all([fixture.handler(request()), fixture.handler(request())]);
  equal(
    fixture.calls.filter(({ url }) => url.includes("oauth2/token")).length,
    2,
    "the first token never survives its lookup",
  );
  equal(
    fixture.calls.filter(({ url }) => url.includes("oauth2/validate")).length,
    2,
    "hourly validation once",
  );
  fixture.time.value = START + 86_340_000;
  await body(await fixture.handler(request()));
  equal(
    fixture.calls.filter(({ url }) => url.includes("oauth2/token")).length,
    3,
    "new request always obtains a fresh token",
  );
});

Deno.test("null scopes are valid for app-token issuance and the next hour without user grants", async () => {
  for (const scopes of [null, []]) {
    const fixture = harness({
      validation: () =>
        json({ client_id: CLIENT_ID, scopes, expires_in: 86400 }),
    });
    equal(
      (await body(await fixture.handler(request()))).state,
      "live",
      "scope-free app validation works on issuance",
    );
    fixture.time.value += 3_600_000;
    equal(
      (await body(await fixture.handler(request()))).state,
      "live",
      "scope-free app validation works on the next hour",
    );
    equal(
      fixture.calls.filter(({ url }) => url.includes("oauth2/token")).length,
      2,
      "validate every fresh token",
    );
    equal(
      fixture.calls.filter(({ url }) => url.includes("oauth2/validate")).length,
      2,
      "issuance and the next hour both validate",
    );
  }
});

Deno.test("stream 401 invalidates the token without retrying that lookup", async () => {
  let first = true;
  const fixture = harness({
    stream: () => {
      if (first) {
        first = false;
        return json({ message: "PRIVATE_AUTH_FAILURE" }, 401);
      }
      return json(live());
    },
  });
  await unknown(await fixture.handler(request()));
  equal(fixture.calls.length, 3, "no immediate retry on 401");
  equal(
    (await body(await fixture.handler(request()))).state,
    "live",
    "later lookup can issue a new token",
  );
  equal(
    fixture.calls.length,
    6,
    "new issuance, validation, lookup only on future request",
  );
  equal(fixture.diagnostics, ["unauthorized_token"], "fixed diagnostics only");
});

Deno.test("failed hourly validation invalidates token and does not fall back to unvalidated token", async () => {
  let validations = 0;
  const fixture = harness({
    validation: () =>
      ++validations === 2
        ? json({ message: "PRIVATE_INVALID_TOKEN" }, 401)
        : json({ client_id: CLIENT_ID, scopes: [], expires_in: 86400 }),
  });
  await body(await fixture.handler(request()));
  fixture.time.value += 3_600_000;
  await unknown(await fixture.handler(request()));
  equal(
    fixture.calls.length,
    5,
    "failed validation must not attempt streams or retry",
  );
  await body(await fixture.handler(request()));
  equal(fixture.calls.length, 8, "future lookup reissues after invalidation");
});

Deno.test("429 reset is respected in instance memory without extra requests or retry loop", async () => {
  let count = 0;
  const fixture = harness({
    stream: () =>
      ++count === 1
        ? json({ message: "PRIVATE_RATE_LIMIT" }, 429, {
          "ratelimit-reset": String((START + 120_000) / 1000),
        })
        : json(live()),
  });
  await unknown(await fixture.handler(request()));
  fixture.time.value += 119_000;
  await unknown(await fixture.handler(request()));
  equal(fixture.calls.length, 3, "no outbound before reset");
  fixture.time.value += 1000;
  equal(
    (await body(await fixture.handler(request()))).state,
    "live",
    "lookup resumes at reset",
  );
  equal(
    fixture.calls.length,
    6,
    "fresh token and status only after reset",
  );
});

Deno.test("a reset beyond one hour is not shortened into an early retry", async () => {
  const fixture = harness({
    stream: () =>
      json({}, 429, {
        "ratelimit-reset": String((START + 7_200_000) / 1000),
      }),
  });
  await unknown(await fixture.handler(request()));
  fixture.time.value += 3_600_000;
  await unknown(await fixture.handler(request()));
  equal(fixture.calls.length, 3, "the upstream reset must be honored exactly");
});

Deno.test("token and validation HTTP failures are unknown and do not trigger further calls", async () => {
  for (const stage of ["token", "validation"] as const) {
    for (const status of [301, 401, 429, 500]) {
      const fixture = harness({
        [stage]: () => json({ message: "PRIVATE_UPSTREAM_ERROR" }, status),
      });
      await unknown(await fixture.handler(request()));
      equal(
        fixture.calls.length,
        stage === "token" ? 1 : 2,
        "do not continue after failed prerequisite",
      );
      if (status === 429) {
        await unknown(await fixture.handler(request()));
        equal(
          fixture.calls.length,
          stage === "token" ? 1 : 2,
          "token endpoint cooldown also prevents loops",
        );
      }
    }
  }
});

Deno.test("validation rejects wrong app, scopes, user grants, invalid expiry and unexpected fields", async () => {
  for (
    const patch of [
      { client_id: "another_app" },
      { scopes: ["user:read:email"] },
      { scopes: undefined },
      { scopes: {} },
      { scopes: "" },
      { login: "member" },
      { user_id: "123" },
      { expires_in: 60 },
      { expires_in: 1.5 },
      { expires_in: "86400" },
      { unexpected: "PRIVATE_UNEXPECTED" },
    ]
  ) {
    const fixture = harness({
      validation: () =>
        json({ client_id: CLIENT_ID, scopes: [], expires_in: 86400, ...patch }),
    });
    await unknown(await fixture.handler(request()));
    equal(
      fixture.calls.length,
      2,
      "invalid validation must never query streams",
    );
  }
});

Deno.test("issuance accepts only a bounded scope-free app access token", async () => {
  for (
    const patch of [
      { access_token: "short" },
      { access_token: "x".repeat(513) },
      { expires_in: 60 },
      { expires_in: 999999999999 },
      { token_type: "mac" },
      { scope: ["user:read:email"] },
      { refresh_token: "PRIVATE_REFRESH_TOKEN" },
    ]
  ) {
    const fixture = harness({
      token: () =>
        json({
          access_token: TOKEN,
          expires_in: 86400,
          token_type: "bearer",
          ...patch,
        }),
    });
    await unknown(await fixture.handler(request()));
    equal(fixture.calls.length, 1, "invalid token is not used");
  }
});

Deno.test("malformed, mismatched or ambiguous stream records are never live or offline", async () => {
  const stream = live().data[0];
  for (
    const value of [
      null,
      [],
      {},
      { data: null, pagination: {} },
      ...[
        null,
        { cursor: 123 },
        { cursor: null },
        { cursor: "" },
        { cursor: "x".repeat(2049) },
        { cursor: "invalid\ncontrol" },
        { cursor: "valid", unexpected: true },
      ].map((pagination) => ({ data: [], pagination })),
      { data: [], pagination: {}, unexpected: true },
      { data: [stream, stream], pagination: {} },
      { data: [null], pagination: {} },
      ...[
        { user_login: "anotherchannel" },
        { user_login: "MOCHIRIIGUILD" },
        { type: "" },
        { type: "offline" },
        { id: "invalid" },
        { user_id: 123 },
      ].map((patch) => ({ data: [{ ...stream, ...patch }], pagination: {} })),
    ]
  ) {
    const fixture = harness({ stream: () => json(value) });
    await unknown(await fixture.handler(request()));
    equal(fixture.calls.length, 3, "no repeated lookup for malformed streams");
  }
});

Deno.test("JSON content type, byte bounds, UTF-8, duplicate keys and depth fail closed", async () => {
  const cases = [
    () =>
      new Response("PRIVATE_HTML", {
        headers: { "Content-Type": "text/html" },
      }),
    () =>
      new Response("not json", {
        headers: { "Content-Type": "application/json" },
      }),
    () => json(live(), 200, { "content-length": "32769" }),
    () => json(live(), 200, { "content-length": "not-a-length" }),
    () => json({ padding: "x".repeat(32769) }),
    () =>
      new Response(new Uint8Array([0xff]), {
        headers: { "Content-Type": "application/json" },
      }),
    () =>
      new Response('{"data":[],"d\\u0061ta":[],"pagination":{}}', {
        headers: { "Content-Type": "application/json" },
      }),
    () =>
      new Response("[".repeat(17) + "0" + "]".repeat(17), {
        headers: { "Content-Type": "application/json" },
      }),
    () =>
      new Response(null, { headers: { "Content-Type": "application/json" } }),
  ];
  for (const stream of cases) {
    const fixture = harness({ stream });
    await unknown(await fixture.handler(request()));
  }
});

Deno.test("provider redirect flags and network exceptions never leak data", async () => {
  const redirected = json(live());
  Object.defineProperty(redirected, "redirected", { value: true });
  for (
    const stream of [
      () => redirected,
      () => {
        throw new Error(`PRIVATE_FETCH_ERROR_${TOKEN}`);
      },
    ]
  ) {
    const fixture = harness({ stream });
    await unknown(await fixture.handler(request()));
    equal(fixture.diagnostics, ["upstream"], "only fixed categories logged");
  }
});

Deno.test("total deadline covers a stalled fetch and stalled response body", async () => {
  for (
    const stream of [
      () => new Promise<Response>(() => {}),
      () =>
        new Response(new ReadableStream<Uint8Array>({ start() {} }), {
          headers: { "Content-Type": "application/json" },
        }),
    ]
  ) {
    const fixture = harness({ stream, timeout: 15 });
    const start = performance.now();
    await unknown(await fixture.handler(request()));
    assert(
      performance.now() - start < 1000,
      "stalled read must finish within bounded test deadline",
    );
    equal(
      fixture.diagnostics,
      ["timeout"],
      "timeout has only fixed diagnostics",
    );
  }
});

Deno.test("issuance and validation share the same total request deadline", async () => {
  for (
    const options of [
      { token: () => new Promise<Response>(() => {}) },
      {
        validation: () =>
          new Response(new ReadableStream<Uint8Array>({ start() {} }), {
            headers: { "Content-Type": "application/json" },
          }),
      },
    ]
  ) {
    const fixture = harness({ ...options, timeout: 15 });
    await unknown(await fixture.handler(request()));
    assert(
      fixture.calls.length <= 2,
      "a timed-out prerequisite must not reach the streams API",
    );
    equal(fixture.diagnostics, ["timeout"], "bounded timeout diagnostic");
  }
});

Deno.test("already-aborted callers make no outbound requests", async () => {
  const fixture = harness();
  const controller = new AbortController();
  controller.abort();
  await unknown(await fixture.handler(request({ signal: controller.signal })));
  equal(
    fixture.calls.length,
    0,
    "do not issue credentials for abandoned requests",
  );
});

Deno.test("disable blocks the lookup and changing app identity never reuses the old token", async () => {
  const fixture = harness();
  await body(await fixture.handler(request()));
  fixture.env.TWITCH_LIVE_ENABLED = "false";
  await unknown(await fixture.handler(request()));
  equal(fixture.calls.length, 3, "disabled lookup has no network calls");
  fixture.env.TWITCH_LIVE_ENABLED = "true";
  fixture.env.TWITCH_LIVE_CLIENT_ID = "newsyntheticclientid1234";
  await body(await fixture.handler(request()));
  equal(
    fixture.calls.filter(({ url }) => url.includes("oauth2/token")).length,
    2,
    "fresh token needed after disable or identity change",
  );
});

Deno.test("a concurrent unauthenticated request cannot join a live lookup", async () => {
  const fixture = harness();
  const authorized = fixture.handler(request());
  const denied = await fixture.handler(new Request(PATH));
  equal(denied.status, 401, "reject before joining the pending lookup");
  equal(await body(denied), UNKNOWN, "never return a live result");
  equal((await body(await authorized)).state, "live", "authorized request succeeds");
  equal(fixture.calls.length, 3, "one upstream observation");
});
