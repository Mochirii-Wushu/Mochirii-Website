import { cancelResponseBody, readBoundedResponseText } from "../bounded-response.ts";
import { parseLiveStatus, unknownLiveStatus } from "./status.ts";

type Configuration = { endpoint: string; secret: string; parentHosts: readonly string[] } | null;

type StreamTarget = {
  environment?: string;
  productionHost: string;
  publicProject: string;
  selectedProject: string;
  previewProject?: string;
  deploymentHost?: string;
  previewHost?: string;
};

export function approvedStreamParent(target: StreamTarget): string | null {
  if (target.environment === "production") {
    return target.selectedProject === target.publicProject ? target.productionHost : null;
  }
  const host = target.previewHost;
  if (target.environment !== "preview" || !host || host !== target.deploymentHost ||
    !/^mochirii-[a-z0-9-]+-mochirii\.vercel\.app$/.test(host) ||
    target.selectedProject === target.publicProject || target.previewProject !== target.selectedProject) return null;
  return host;
}

type Dependencies = { fetchImpl?: typeof fetch; now?: () => number };

function response(body: unknown, status = 200, cacheSeconds = 0) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": cacheSeconds ? "public, max-age=0, must-revalidate" : "no-store",
      "Vercel-CDN-Cache-Control": cacheSeconds ? `public, s-maxage=${cacheSeconds}` : "no-store",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function handleTwitchLive(
  request: Request,
  configuration: Configuration,
  { fetchImpl = fetch, now = Date.now }: Dependencies = {},
): Promise<Response> {
  const url = new URL(request.url);
  if (request.method !== "GET") return response(unknownLiveStatus(), 405);
  if (
    url.pathname !== "/api/twitch/live" || url.search
    || request.headers.has("authorization")
    || request.headers.get("sec-fetch-site") === "cross-site"
    || (request.headers.has("origin") && request.headers.get("origin") !== url.origin)
  ) return response(unknownLiveStatus(), 404);
  if (!configuration) return response(unknownLiveStatus());
  if (url.protocol !== "https:" || !configuration.parentHosts.includes(url.host)) {
    return response(unknownLiveStatus(), 404);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const upstream = await fetchImpl(configuration.endpoint, {
      method: "GET",
      headers: { "x-mochirii-stream-key": configuration.secret, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    if (upstream.status !== 200 || upstream.redirected || !/^application\/json(?:\s*;|$)/i.test(upstream.headers.get("content-type") || "")) {
      await cancelResponseBody(upstream);
      return response(unknownLiveStatus(), 503);
    }
    const text = await readBoundedResponseText(upstream, 1_024);
    if (controller.signal.aborted || text === null) return response(unknownLiveStatus(), 503);
    const parsed = parseLiveStatus(JSON.parse(text), now());
    if (!parsed || parsed.state === "unknown") return response(unknownLiveStatus(), 503);
    const remaining = Math.floor((Date.parse(parsed.expiresAt!) - now()) / 1_000);
    return response(parsed, 200, Math.max(0, Math.min(30, remaining)));
  } catch {
    // Fixed category only: never log request headers, credentials or upstream text.
    console.error("twitch_live_status_unavailable");
    return response(unknownLiveStatus(), 503);
  } finally {
    clearTimeout(timer);
  }
}
