import "@supabase/functions-js/edge-runtime.d.ts";
import { withProtectedCors } from "../_shared/cors.ts";
import { requireModeratorAccess } from "../_shared/gallery-moderation.ts";
import { jsonResponse } from "../_shared/member-profiles.ts";

Deno.serve((req: Request) => withProtectedCors(req, handleRequest(req)));

async function handleRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: jsonResponse({}).headers,
    });
  }
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
  }

  const access = await requireModeratorAccess(req);
  if (!access.ok) {
    access.response.headers.set("Cache-Control", "private, no-store");
    return access.response;
  }
  return jsonResponse({ ok: false, error: "profile_media_queue_retired" }, 410);
}
