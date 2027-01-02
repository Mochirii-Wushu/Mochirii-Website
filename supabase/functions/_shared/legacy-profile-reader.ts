import {
  asRecord,
  CORS_HEADERS,
  jsonResponse,
  PROFILE_MEDIA_SIGNED_URL_SECONDS,
  requireActiveMember,
} from "./member-profiles.ts";
import { readContainmentJson } from "./pending-containment-receipts.ts";
import { SITE_ORIGIN } from "./public-origins.ts";

type Reader = "cards" | "directory" | "profile";
type Dependencies = {
  access: typeof requireActiveMember;
  enabled: boolean;
};

const shareLink =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function compatibilityEnabled(): boolean {
  return [
    "MOCHIRII_CAKES_ENABLED",
    "MOCHIRII_CAKES_ART_APPROVED",
    "MOCHIRII_CAKES_EXPANSION_APPROVED",
    "MOCHIRII_PROFILES_ENABLED",
    "MOCHIRII_LEGACY_PROFILE_READER_ENABLED",
  ].every((name) => Deno.env.get(name) === "1");
}

export async function handleLegacyProfileReader(
  req: Request,
  reader: Reader,
  dependencies?: Dependencies,
): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: { ...CORS_HEADERS, "Cache-Control": "private, no-store" },
    });
  }
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
  }

  // The public leader page has its own fallback links. Keep the old response
  // envelope without resolving a slug, looking up a member or signing media.
  if (reader === "cards") {
    const cards = { profiles: [], count: 0 };
    return jsonResponse({
      ok: true,
      data: {
        ...cards,
        signedUrlSeconds: PROFILE_MEDIA_SIGNED_URL_SECONDS,
      },
    });
  }

  const unavailable = () =>
    jsonResponse({ ok: false, error: "profile_unavailable" }, 404);
  if (req.headers.get("origin") !== SITE_ORIGIN) return unavailable();
  try {
    const access = await (dependencies?.access ?? requireActiveMember)(req);
    if (!access.ok) return access.response;
    if (reader === "directory") {
      return jsonResponse({ ok: false, error: "directory_retired" }, 410);
    }
    if (!(dependencies?.enabled ?? compatibilityEnabled())) {
      return unavailable();
    }
    if (
      req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
        "application/json"
    ) {
      return unavailable();
    }
    const body = asRecord(await readContainmentJson(req, 256));
    if (
      Object.keys(body).length !== 1 || typeof body.link !== "string" ||
      !shareLink.test(body.link)
    ) {
      return unavailable();
    }

    // The current consent reader checks both memberships and the live link.
    // Never fall back to legacy visibility settings, slugs or media.
    const { data, error } = await access.adminClient.rpc("mochi_profile_v1", {
      p_actor: access.userId,
      p_operation: "view",
      p_link: body.link,
    });
    const result = asRecord(data);
    const profile = asRecord(result.profile);
    if (
      error || result.status !== "ok" || profile.verified !== true ||
      typeof profile.alias !== "string" || !profile.alias.trim()
    ) return unavailable();
    return jsonResponse({
      ok: true,
      data: { profile: { alias: profile.alias, verified: true } },
    });
  } catch {
    return unavailable();
  }
}
