import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { protectedOptionsResponse, withProtectedCors } from "../_shared/cors.ts";
import { jsonResponse, requireModeratorAccess } from "../_shared/gallery-moderation.ts";
import { galleryThumbnailStoragePath } from "../_shared/gallery-thumbnail.ts";
import { SITE_ORIGIN } from "../_shared/public-origins.ts";
import { getServiceRoleKey } from "../_shared/supabase-service-role.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const bucket = "member-gallery";
const invalid = () => jsonResponse({ ok: false, message: "This image is unavailable." }, 403);
const held = () => jsonResponse({ ok: false, message: "The image is private. Try preparing it again later." }, 503);
const maximumDisplay = 3 * 1024 * 1024;
const maximumThumb = 80 * 1024;

async function bounded(input: Request | Response, limit: number) {
  const length = input.headers.get("content-length");
  if (!input.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > limit))) {
    await input.body?.cancel();
    throw new Error("Invalid size");
  }
  const reader = input.body.getReader();
  const bytes = new Uint8Array(limit);
  let used = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return bytes.subarray(0, used);
      if (used + value.length > limit) throw new Error("Oversize");
      bytes.set(value, used);
      used += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function digest(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest("SHA-256", bytes.slice());
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

async function store(admin: SupabaseClient, path: string, data: Uint8Array, expected: string) {
  const storage = admin.storage.from(bucket);
  const { error } = await storage.upload(path, data, { contentType: "image/webp", upsert: false, cacheControl: "0" });
  // Duplicate objects may be from an interrupted attempt. Never overwrite.
  if (error && !(error.name === "StorageApiError" &&
    (error.statusCode === "409" || error.message === "The resource already exists"))) throw new Error("Upload failed");
  const { data: saved, error: readError } = await storage.download(path);
  if (readError || saved?.size !== data.length || saved.type !== "image/webp" ||
    await digest(new Uint8Array(await saved.arrayBuffer())) !== expected) throw new Error("Media not verified");
}

type Lease = { p_submission_id: string; p_lease: string };

// A lease is generated here. It never belongs to a caller or appears in the
// member response. The decoder exchanges it for the exact private read once.
async function exchange(admin: SupabaseClient, lease: Lease) {
  const { data, error } = await admin.rpc("gallery_direct_source", lease);
  if (error || !data?.path) return invalid();
  const signed = await admin.storage.from(bucket).createSignedUrl(data.path, 45);
  if (signed.error || !signed.data?.signedUrl) return held();
  return Response.json({ ...data, url: signed.data.signedUrl }, { headers: { "cache-control": "private, no-store" } });
}

async function processClaim(admin: SupabaseClient, endpoint: string, lease: Lease, expected: string | null, version: string) {
  const response = await fetch(endpoint + "/api/gallery/prepare", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(42_000),
    headers: { "content-type": "application/json", "x-gallery-lease": lease.p_lease },
    body: JSON.stringify({ submission_id: lease.p_submission_id }),
  });
  const source = response.headers.get("x-source-digest");
  const split = Number(response.headers.get("x-display-size"));
  if (response.status === 429 || response.status >= 500) {
    await response.body?.cancel();
    throw new Error("Decoder temporarily unavailable");
  }
  if (response.status !== 200 || response.headers.get("content-type") !== "application/octet-stream" ||
    !source || !/^[0-9a-f]{64}$/.test(source) || (expected !== null && source !== expected) ||
    !Number.isSafeInteger(split) || split < 1 || split > maximumDisplay) {
    await response.body?.cancel();
    return false;
  }
  const bytes = await bounded(response, split + maximumThumb);
  const display = bytes.subarray(0, split);
  const thumb = bytes.subarray(split);
  if (![display, thumb].every(b => b.length >= 16 && String.fromCharCode(...b.slice(0, 4), ...b.slice(8, 12)) === "RIFFWEBP")) return false;
  const imageHash = await digest(display);
  const thumbHash = await digest(thumb);
  // Deterministic UUID-format revision makes retrying the same pair immutable.
  const revisionHash = await digest(new TextEncoder().encode(lease.p_submission_id + ":" + thumbHash));
  const revision = [revisionHash.slice(0, 8), revisionHash.slice(8, 12), "4" + revisionHash.slice(13, 16),
    "8" + revisionHash.slice(17, 20), revisionHash.slice(20, 32)].join("-");
  await store(admin, "_approved/images/" + lease.p_submission_id + "/" + imageHash + ".webp", display, imageHash);
  await store(admin, galleryThumbnailStoragePath(lease.p_submission_id, revision), thumb, thumbHash);
  const sealed = await admin.rpc("gallery_direct_seal", {
    ...lease, p_digest: source, p_version: version,
    p_display_digest: imageHash, p_display_size: display.length, p_revision: revision, p_thumbnail_size: thumb.length,
  });
  return !sealed.error && sealed.data === true;
}

async function handle(req: Request) {
  const project = Deno.env.get("SUPABASE_URL") ?? "";
  const local = /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(project);
  const endpoint = local ? Deno.env.get("GALLERY_LOCAL_DECODER") ?? "" : SITE_ORIGIN;
  const lease = req.headers.get("x-gallery-lease");
  const token = req.headers.get("authorization")?.match(/^Bearer (\S{1,8192})$/i)?.[1];
  if (req.method !== "POST" || req.headers.get("content-type")?.split(";")[0] !== "application/json") return invalid();
  if (lease !== null) {
    if (req.headers.has("origin") || !uuid.test(lease)) return invalid();
  } else if (!token) return invalid();
  if (Deno.env.get("GALLERY_DIRECT_ENABLED") !== "1" ||
    (local ? !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(endpoint) : project !== "https://deyvmtncimmcinldjyqe.supabase.co")) return held();
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(await bounded(req, 96)));
  } catch { return invalid(); }
  const id = body?.submission_id;
  if (typeof id !== "string" || !uuid.test(id) || Object.keys(body).length !== 1) return invalid();

  const admin = createClient(project, getServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (url, options) => fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(8000) }) },
  });
  if (lease !== null) return exchange(admin, { p_submission_id: id, p_lease: lease });
  const auth = await admin.auth.getUser(token);
  const actor = auth.data.user?.id;
  if (!actor || auth.error) return invalid();
  const { data: row } = await admin.from("gallery_submissions").select("user_id").eq("id", id).eq("status", "pending").maybeSingle();
  if (!row) return invalid();
  if (row.user_id !== actor) {
    const moderator = await requireModeratorAccess(req);
    if (!moderator.ok || moderator.userId !== actor) return invalid();
  }

  const run = async () => {
    const lock = { p_submission_id: id, p_lease: crypto.randomUUID() };
    const { data, error } = await admin.rpc("gallery_direct_claim", { ...lock, p_actor: actor });
    if (error || !data?.path) return data?.ready === true ? "ready" : "held";
    try {
      return await processClaim(admin, endpoint, lock, data.digest, data.version) ? "ready" : "held";
    } catch {
      return "retry";
    } finally {
      await admin.rpc("gallery_direct_release", lock);
    }
  };

  const outcome = await run();
  if (outcome === "retry") {
    // One bounded cloud retry for transport failures. The next lease checks
    // current membership, ownership, consent, version and quota again.
    EdgeRuntime.waitUntil((async () => {
      await new Promise(resolve => setTimeout(resolve, 16_000 + Math.random() * 1000));
      const fresh = await admin.auth.getUser(token);
      if (fresh.error || fresh.data.user?.id !== actor) return;
      if (row.user_id !== actor) {
        const moderator = await requireModeratorAccess(req);
        if (!moderator.ok || moderator.userId !== actor) return;
      }
      await run();
    })().catch(() => {}));
  }
  return outcome === "ready" ? jsonResponse({ ok: true, data: { ready: true } }) : held();
}

Deno.serve(req => req.method === "OPTIONS" ? protectedOptionsResponse(req) : withProtectedCors(req, handle(req).catch(held)));
