type LiveStatus = {
  schemaVersion: 2;
  state: "live" | "offline" | "unknown";
  checkedAt: string | null;
  expiresAt: string | null;
  broadcastKey: string | null;
};

type FailureCategory =
  | "configuration"
  | "upstream"
  | "invalid_response"
  | "unauthorized_token"
  | "rate_limited"
  | "timeout";

export type TwitchLiveDependencies = {
  env?: (name: string) => string | undefined;
  fetch?: typeof fetch;
  digest?: SubtleCrypto["digest"];
  now?: () => number;
  reportFailure?: (category: FailureCategory) => void;
  requestTimeoutMs?: number;
};

type AppToken = {
  value: string;
  clientId: string;
  expiresAt: number;
};

const TOKEN_URL = "https://id.twitch.tv/oauth2/token";
const VALIDATE_URL = "https://id.twitch.tv/oauth2/validate";
const STREAMS_URL =
  "https://api.twitch.tv/helix/streams?user_login=mochiriiguild&type=live&first=1";
const PROXY_KEY = /^[A-Za-z0-9_-]{32,256}$/u;
const CREDENTIAL = /^[A-Za-z0-9_-]{16,256}$/u;
const APP_ACCESS_PATTERN = /^[A-Za-z0-9_-]{16,512}$/u;
const BROADCAST_DOMAIN = "mochirii:twitch-live:broadcast:v2\0mochiriiguild\0";
const UNKNOWN: LiveStatus = {
  schemaVersion: 2,
  state: "unknown",
  checkedAt: null,
  expiresAt: null,
  broadcastKey: null,
};
const APP_EXPIRY_MARGIN_MS = 60_000;

class LookupFailure extends Error {
  constructor(readonly category: FailureCategory) {
    super(category);
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function appExpiry(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === "number" &&
    value > 60 && value <= 365 * 24 * 60 * 60;
}

function constantTimeEqual(left: string, right: string): boolean {
  let difference = left.length ^ right.length;
  for (let index = 0; index < 256; index += 1) {
    difference |= (left.charCodeAt(index) || 0) ^
      (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}

function response(body: LiveStatus = UNKNOWN, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    // The already-started operation may still reject after its caller aborts.
    void promise.catch(() => {});
    return Promise.reject(new LookupFailure("timeout"));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new LookupFailure("timeout"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", onAbort);
    });
  });
}

function parseJson(text: string): unknown {
  // Reject ambiguous repeated keys, including escaped spellings, before parsing.
  const containers: Array<Set<string> | null> = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\]]/gu)) {
    const part = match[0];
    if (part === "{" || part === "[") {
      containers.push(part === "{" ? new Set() : null);
      if (containers.length > 16) throw new LookupFailure("invalid_response");
    } else if (part === "}" || part === "]") {
      containers.pop();
    } else if (/^\s*:/u.test(text.slice((match.index ?? 0) + part.length))) {
      const keys = containers.at(-1);
      if (keys) {
        const key: string = JSON.parse(part);
        if (keys.has(key)) throw new LookupFailure("invalid_response");
        keys.add(key);
      }
    }
  }
  return JSON.parse(text);
}

async function boundedJson(
  result: Response,
  limit: number,
  signal: AbortSignal,
): Promise<unknown> {
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/iu.test(
      result.headers.get("content-type") ?? "",
    ) || !result.body
  ) throw new LookupFailure("invalid_response");
  const advertised = result.headers.get("content-length");
  if (
    advertised !== null &&
    (!/^\d{1,8}$/u.test(advertised) || Number(advertised) > limit)
  ) {
    void result.body.cancel().catch(() => {});
    throw new LookupFailure("invalid_response");
  }
  const reader = result.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new LookupFailure("invalid_response");
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return parseJson(text);
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** Only concurrent checks share a public observation. Credentials never outlive a lookup. */
export function createTwitchLiveHandler(
  dependencies: TwitchLiveDependencies = {},
): (req: Request) => Promise<Response> {
  const env = dependencies.env ?? ((name: string) => Deno.env.get(name));
  const fetchImpl = dependencies.fetch ?? fetch;
  const digest = dependencies.digest ??
    crypto.subtle.digest.bind(crypto.subtle);
  const now = dependencies.now ?? Date.now;
  const report = dependencies.reportFailure ??
    ((category: FailureCategory) =>
      console.error(`twitch-live-status: ${category}`));
  const timeoutMs = Math.max(
    1,
    Math.min(dependencies.requestTimeoutMs ?? 6_000, 6_000),
  );
  let pending: Promise<LiveStatus> | null = null;
  let cooldownUntil = 0;

  async function upstream(
    url: string,
    init: RequestInit,
    signal: AbortSignal,
  ): Promise<Response> {
    if (signal.aborted) throw new LookupFailure("timeout");
    if (now() < cooldownUntil) throw new LookupFailure("rate_limited");
    const result = await abortable(
      fetchImpl(url, { ...init, signal, redirect: "error", cache: "no-store" }),
      signal,
    );
    if (result.status === 429) {
      const reset = result.headers.get("ratelimit-reset") ?? "";
      const resetAt = /^\d{1,12}$/u.test(reset) ? Number(reset) * 1000 : 0;
      cooldownUntil = Math.max(now() + 60_000, resetAt);
    }
    if (result.status !== 200 || result.redirected) {
      void result.body?.cancel().catch(() => {});
      throw new LookupFailure(
        result.status === 429
          ? "rate_limited"
          : result.status === 401
          ? "unauthorized_token"
          : "upstream",
      );
    }
    return result;
  }

  async function validate(
    token: AppToken,
    signal: AbortSignal,
  ): Promise<AppToken> {
    const result = await upstream(
      VALIDATE_URL,
      {
        headers: {
          Authorization: `OAuth ${token.value}`,
          Accept: "application/json",
        },
      },
      signal,
    );
    const body = await boundedJson(result, 2_048, signal);
    if (
      !record(body) || body.client_id !== token.clientId ||
      (body.scopes !== null &&
        (!Array.isArray(body.scopes) || body.scopes.length !== 0)) ||
      (body.login !== undefined && body.login !== null) ||
      (body.user_id !== undefined && body.user_id !== null) ||
      !appExpiry(body.expires_in) ||
      Object.keys(body).some((key) =>
        !["client_id", "scopes", "expires_in", "login", "user_id"].includes(key)
      )
    ) throw new LookupFailure("invalid_response");
    const observedAt = now();
    return {
      ...token,
      expiresAt: Math.min(token.expiresAt, observedAt + body.expires_in * 1000),
    };
  }

  async function issue(
    clientId: string,
    signal: AbortSignal,
  ): Promise<AppToken> {
    // Read the client secret only when issuing; never retain it in instance state.
    const clientSecret = env("TWITCH_LIVE_CLIENT_SECRET");
    if (!clientSecret || !CREDENTIAL.test(clientSecret)) {
      throw new LookupFailure("configuration");
    }
    const result = await upstream(TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "client_credentials",
      }),
    }, signal);
    const body = await boundedJson(result, 2_048, signal);
    if (
      !record(body) || typeof body.access_token !== "string" ||
      !APP_ACCESS_PATTERN.test(body.access_token) ||
      body.token_type !== "bearer" ||
      !appExpiry(body.expires_in) ||
      (body.scope !== undefined &&
        (!Array.isArray(body.scope) || body.scope.length !== 0)) ||
      Object.keys(body).some((key) =>
        !["access_token", "expires_in", "token_type", "scope"].includes(key)
      )
    ) throw new LookupFailure("invalid_response");
    return await validate({
      value: body.access_token,
      clientId,
      expiresAt: now() + body.expires_in * 1000,
    }, signal);
  }

  async function observe(clientId: string, signal: AbortSignal): Promise<LiveStatus> {
    const token = await issue(clientId, signal);
    if (token.expiresAt - APP_EXPIRY_MARGIN_MS <= now()) {
      throw new LookupFailure("unauthorized_token");
    }
    const result = await upstream(
      STREAMS_URL,
      {
        headers: {
          Authorization: `Bearer ${token.value}`,
          "Client-Id": clientId,
          Accept: "application/json",
        },
      },
      signal,
    );
    const body = await boundedJson(result, 32_768, signal);
    if (
      !record(body) || !Array.isArray(body.data) || body.data.length > 1 ||
      !record(body.pagination) ||
      Object.keys(body.pagination).some((key) => key !== "cursor") ||
      (body.pagination.cursor !== undefined &&
        (typeof body.pagination.cursor !== "string" ||
          !/^[\x21-\x7e]{1,2048}$/u.test(body.pagination.cursor))) ||
      Object.keys(body).some((key) => !["data", "pagination"].includes(key))
    ) throw new LookupFailure("invalid_response");
    // A cursor is ancillary metadata, never another lookup or status signal.
    let streamId: string | null = null;
    if (body.data.length === 1) {
      const stream = body.data[0];
      if (
        !record(stream) || stream.user_login !== "mochiriiguild" ||
        stream.type !== "live" || typeof stream.id !== "string" ||
        !/^\d{1,32}$/u.test(stream.id) ||
        typeof stream.user_id !== "string" ||
        !/^\d{1,32}$/u.test(stream.user_id)
      ) throw new LookupFailure("invalid_response");
      streamId = stream.id;
    }
    // Freshness starts at the observation, never after asynchronous hashing.
    const observedAt = now();
    let broadcastKey: string | null = null;
    if (streamId !== null) {
      // Only validated public identity enters this domain-separated digest.
      const hash = await abortable(
        digest(
          "SHA-256",
          new TextEncoder().encode(BROADCAST_DOMAIN + streamId),
        ),
        signal,
      );
      if (hash.byteLength !== 32) {
        throw new LookupFailure("invalid_response");
      }
      broadcastKey = Array.from(
        new Uint8Array(hash),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("");
    }
    if (signal.aborted || now() >= observedAt + 60_000) {
      throw new LookupFailure("timeout");
    }
    return {
      schemaVersion: 2,
      state: body.data.length === 1 ? "live" : "offline",
      checkedAt: new Date(observedAt).toISOString(),
      expiresAt: new Date(observedAt + 60_000).toISOString(),
      broadcastKey,
    };
  }

  return async (req: Request): Promise<Response> => {
    try {
      const url = new URL(req.url);
      if (req.method !== "GET") return response(UNKNOWN, 405);
      if (
        !["/twitch-live-status", "/functions/v1/twitch-live-status"].includes(
          url.pathname,
        ) ||
        url.search || req.body !== null || req.headers.has("origin")
      ) return response(UNKNOWN, 400);
      const expected = env("TWITCH_LIVE_PROXY_SECRET") ?? "";
      const supplied = req.headers.get("x-mochirii-stream-key") ?? "";
      if (!PROXY_KEY.test(expected)) return response(UNKNOWN, 503);
      if (!PROXY_KEY.test(supplied) || !constantTimeEqual(expected, supplied)) {
        return response(UNKNOWN, 401);
      }
      if (env("TWITCH_LIVE_ENABLED") !== "true") {
        return response(UNKNOWN, 503);
      }
      const clientId = env("TWITCH_LIVE_CLIENT_ID") ?? "";
      if (!/^[A-Za-z0-9]{16,128}$/u.test(clientId)) {
        return response(UNKNOWN, 503);
      }
      if (now() < cooldownUntil) return response(UNKNOWN, 503);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      const onAbort = () => controller.abort();
      req.signal.addEventListener("abort", onAbort, { once: true });
      if (req.signal.aborted) controller.abort();
      try {
        if (controller.signal.aborted) throw new LookupFailure("timeout");
        if (pending) return response(await abortable(pending, controller.signal));
        // Share the in-flight public result, never the app token or a consumed response.
        pending = observe(clientId, controller.signal);
        try {
          return response(await pending);
        } finally {
          pending = null;
        }
      } finally {
        clearTimeout(timeout);
        req.signal.removeEventListener("abort", onAbort);
      }
    } catch (error) {
      report(error instanceof LookupFailure ? error.category : "upstream");
      return response(UNKNOWN, 503);
    }
  };
}

if (import.meta.main) Deno.serve(createTwitchLiveHandler());
