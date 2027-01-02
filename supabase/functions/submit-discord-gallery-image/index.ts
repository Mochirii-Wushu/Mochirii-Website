import { withProtectedCors } from "../_shared/cors.ts";
import { parseBoundedJsonObject, readInteractionBytes } from "../_shared/discord-interaction-body.ts";
import { GALLERY_MAX_BYTES, galleryText, parseGalleryKeys, verifyGalleryIngest, type GalleryPayload } from "../_shared/discord-gallery-v1-receiver.ts";
import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import { getServiceRoleKey } from "../_shared/supabase-service-role.ts";

type JsonRecord = Record<string, unknown>;
type IngestConfig = {
  supabaseUrl: string;
  serviceRoleKey: string;
  ingestSecret: string;
  ingestProtocol?: string;
  hmacKeysJson?: string;
  ingressOrigin?: string;
  configuredGuildId: string;
  configuredChannelId: string;
  configuredRequiredRoleIds: string[];
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-mochirii-reaper-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MEMBER_GALLERY_BUCKET = "member-gallery";
const MAX_SIZE_BYTES = GALLERY_MAX_BYTES;
const EXPECTED_DISCORD_GUILD_ID = "1078630751077142608";
const EXPECTED_REQUIRED_ROLE_IDS = ["1468659807736299520", "1078630751077142615"];
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DISCORD_CDN_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net", "media.discordapp.com"]);
const RECENT_VERIFICATION_MS = 7 * 24 * 60 * 60 * 1000;
const INSTAGRAM_OPT_IN_COPY_VERSION = "2026-06-discord-submit-v1";

function jsonResponse(body: JsonRecord, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)).filter(Boolean) : [];
}

function safeString(value: unknown, maxLength: number): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  return text.slice(0, maxLength);
}

function parseCsv(value: string | null | undefined): string[] {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function snowflake(value: unknown): string | null {
  return typeof value === "string" && /^[1-9]\d{15,19}$/.test(value) &&
    BigInt(value) <= 18446744073709551615n ? value : null;
}

function normalizedMime(value: unknown): string | null {
  const mime = safeString(value, 80)?.split(";")[0]?.trim().toLowerCase() || null;
  if (mime === "image/jpg") return "image/jpeg";
  return mime && ALLOWED_MIME_TYPES.has(mime) ? mime : null;
}

function extensionForMime(mime: string): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  return "webp";
}

function sniffMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

function filenameFromInput(value: unknown, mime: string, attachmentId: string): string {
  const fallback = `discord-${attachmentId}.${extensionForMime(mime)}`;
  const raw = safeString(value, 255) || fallback;
  const basename = raw.split(/[\\/]/).pop() || fallback;
  const clean = basename
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 120);
  const withName = clean || fallback;
  return /\.[a-z0-9]{2,5}$/i.test(withName) ? withName : `${withName}.${extensionForMime(mime)}`;
}

function validAttachmentUrl(value: unknown, channelId: string | null, attachmentId: string | null): string | null {
  if (typeof value !== "string" || value.length > 4096 || value.includes("#")) return null;

  try {
    const url = new URL(value);
    const path = /^\/(?:ephemeral-)?attachments\/(\d{16,22})\/(\d{16,22})\/[^/]+$/.exec(url.pathname);
    const hasAttachmentPath = path?.[1] === channelId && path?.[2] === attachmentId;
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.href !== value ||
      !DISCORD_CDN_HOSTS.has(url.hostname) || !hasAttachmentPath) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function expectedRoleConfigMatches(configuredRoleIds: string[]): boolean {
  return (
    configuredRoleIds.length === EXPECTED_REQUIRED_ROLE_IDS.length &&
    EXPECTED_REQUIRED_ROLE_IDS.every((roleId) => configuredRoleIds.includes(roleId))
  );
}

function verificationIsRecent(value: unknown): boolean {
  const verifiedAt = safeString(value, 80);
  if (!verifiedAt) return false;

  const timestamp = Date.parse(verifiedAt);
  if (!Number.isFinite(timestamp)) return false;

  const now = Date.now();
  return timestamp <= now + 5 * 60 * 1000 && now - timestamp <= RECENT_VERIFICATION_MS;
}

function bearerOrHeaderSecret(req: Request): string {
  const headerSecret = req.headers.get("x-mochirii-reaper-secret") || "";
  if (headerSecret) return headerSecret.trim();

  const authHeader = req.headers.get("authorization") || "";
  return authHeader.replace(/^Bearer\s+/i, "").trim();
}

async function readJsonBody(req: Request): Promise<JsonRecord | null> {
  try {
    const bytes = await readInteractionBytes(req);
    return parseBoundedJsonObject(bytes);
  } catch {
    return null;
  }
}

// One allocation, bounded by validated Discord metadata even without Content-Length.
async function readAttachment(response: Response, declaredSize: number): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  try {
    const bytes = new Uint8Array(declaredSize);
    let offset = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) return offset === declaredSize ? bytes : null;
      if (!value.length || value.length > declaredSize - offset) return null;
      bytes.set(value, offset);
      offset += value.length;
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function serverConfig(): IngestConfig {
  return {
    supabaseUrl: Deno.env.get("SUPABASE_URL") || "",
    serviceRoleKey: getServiceRoleKey(),
    ingestSecret: Deno.env.get("DISCORD_GALLERY_INGEST_SECRET") || "",
    ingestProtocol: Deno.env.get("DISCORD_GALLERY_INGEST_PROTOCOL") || "legacy",
    hmacKeysJson: Deno.env.get("DISCORD_GALLERY_INGEST_HMAC_KEYS_JSON") || "",
    ingressOrigin: Deno.env.get("DISCORD_GALLERY_INGEST_ORIGIN") || "",
    configuredGuildId: Deno.env.get("DISCORD_GUILD_ID") || "",
    configuredChannelId: Deno.env.get("DISCORD_GALLERY_CHANNEL_ID") || "",
    configuredRequiredRoleIds: parseCsv(Deno.env.get("DISCORD_REQUIRED_ROLE_IDS")),
  };
}

if (import.meta.main) Deno.serve((req: Request) => withProtectedCors(req, handleRequest(req)));

async function handleRequest(req: Request): Promise<Response> {
  return await submitGalleryImage(req, undefined, fetch);
}

export async function submitGalleryImage(req: Request, config: IngestConfig | undefined, fetchImpl: typeof fetch): Promise<Response> {
  try {
    return await ingest(req, config, fetchImpl);
  } catch {
    // Provider failures can contain private object paths or attachment credentials.
    console.error("submit-discord-gallery-image request failed");
    return jsonResponse({ ok: false, error: "submission_failed", message: "Gallery submission could not be queued." }, 500);
  }
}

async function ingest(req: Request, config: IngestConfig | undefined, fetchImpl: typeof fetch): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, message: "Method not allowed." }, 405);
  }

  config = config ?? serverConfig();
  if (config.ingestProtocol === "hmac-v1") return await ingestSigned(req,config,fetchImpl);
  if ((config.ingestProtocol && config.ingestProtocol !== "legacy") || [...req.headers.keys()].some(k => k.startsWith("x-mochirii-gallery-"))) {
    return jsonResponse({ok:false,message:"Gallery submission unavailable."},503);
  }
  const {supabaseUrl, serviceRoleKey, ingestSecret, configuredGuildId, configuredChannelId, configuredRequiredRoleIds} = config;
  const guildConfigMatches = configuredGuildId === EXPECTED_DISCORD_GUILD_ID;
  const roleConfigMatches = expectedRoleConfigMatches(configuredRequiredRoleIds);

  if (
    !supabaseUrl ||
    !serviceRoleKey ||
    !ingestSecret ||
    !configuredGuildId ||
    !configuredChannelId ||
    !guildConfigMatches ||
    !roleConfigMatches
  ) {
    console.error("submit-discord-gallery-image missing required server configuration", {
      hasSupabaseUrl: Boolean(supabaseUrl),
      hasServiceRoleKey: Boolean(serviceRoleKey),
      hasIngestSecret: Boolean(ingestSecret),
      hasGuildId: Boolean(configuredGuildId),
      hasGalleryChannelId: Boolean(configuredChannelId),
      guildConfigMatches,
      roleConfigMatches,
      configuredRoleCount: configuredRequiredRoleIds.length,
    });

    return jsonResponse(
      {
        ok: false,
        error: "discord_gallery_ingest_not_configured",
        message: "Discord gallery submissions are not configured yet.",
      },
      500,
    );
  }

  if (bearerOrHeaderSecret(req) !== ingestSecret) {
    return jsonResponse(
      {
        ok: false,
        error: "invalid_ingest_secret",
        message: "Discord gallery submissions could not be authenticated.",
      },
      401,
    );
  }

  const body = await readJsonBody(req);
  if (!body) {
    return jsonResponse(
      {
        ok: false,
        error: "invalid_json",
        message: "Request body must be valid JSON.",
      },
      400,
    );
  }

  const guildId = snowflake(body.guildId);
  const channelId = snowflake(body.channelId);
  const messageId = snowflake(body.messageId);
  const attachmentId = snowflake(body.attachmentId);
  const discordUserId = snowflake(body.discordUserId);
  const attachmentUrl = validAttachmentUrl(body.attachmentUrl, channelId, attachmentId);
  const declaredMime = normalizedMime(body.mimeType);
  const declaredSize = body.sizeBytes;
  const title = body.title ?? null;
  const caption = body.caption ?? null;
  const instagramOptIn = body.instagramOptIn === undefined ? false : body.instagramOptIn;

  if (
    guildId !== EXPECTED_DISCORD_GUILD_ID ||
    channelId !== configuredChannelId ||
    (title !== null && !galleryText(title, 80)) ||
    (caption !== null && !galleryText(caption, 300)) ||
    typeof instagramOptIn !== "boolean" ||
    !messageId ||
    !attachmentId ||
    !discordUserId ||
    !attachmentUrl ||
    typeof declaredSize !== "number" || !Number.isSafeInteger(declaredSize) ||
    declaredSize <= 0 ||
    declaredSize > MAX_SIZE_BYTES
  ) {
    return jsonResponse(
      {
        ok: false,
        error: "invalid_discord_submission",
        message: "Discord submission metadata was invalid.",
      },
      400,
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    global: { fetch: fetchImpl },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: existingSubmission, error: existingError } = await adminClient
    .from("gallery_submissions")
    .select("id,status,created_at")
    .eq("submission_source", "discord")
    .eq("discord_message_id", messageId)
    .eq("discord_attachment_id", attachmentId)
    .maybeSingle();

  if (existingError) {
    console.error("submit-discord-gallery-image duplicate lookup failed");

    return jsonResponse(
      {
        ok: false,
        error: "duplicate_lookup_failed",
        message: "Gallery submission could not be checked.",
      },
      500,
    );
  }

  if (existingSubmission) {
    const existing = asRecord(existingSubmission);
    return jsonResponse({
      ok: true,
      duplicate: true,
      data: {
        submissionId: safeString(existing.id, 80),
        status: safeString(existing.status, 40),
        createdAt: safeString(existing.created_at, 80),
      },
      message: "That Discord image was already submitted.",
    });
  }

  const { data: profileData, error: profileError } = await adminClient
    .from("member_profiles")
    .select("id,discord_user_id,discord_roles,has_required_discord_roles,discord_verified_at,member_status")
    .eq("discord_user_id", discordUserId)
    .maybeSingle();

  if (profileError) {
    console.error("submit-discord-gallery-image profile lookup failed");

    return jsonResponse(
      {
        ok: false,
        error: "profile_lookup_failed",
        message: "Mochirii account status could not be checked.",
      },
      500,
    );
  }

  const profile = asRecord(profileData);
  const userId = safeString(profile.id, 80);
  const memberStatus = safeString(profile.member_status, 40) || "pending";
  const storedRoleSet = new Set(asStringArray(profile.discord_roles));
  const missingStoredRoleIds = EXPECTED_REQUIRED_ROLE_IDS.filter((roleId) => !storedRoleSet.has(roleId));

  if (
    !userId ||
    memberStatus !== "active" ||
    profile.has_required_discord_roles !== true ||
    !verificationIsRecent(profile.discord_verified_at) ||
    missingStoredRoleIds.length > 0
  ) {
    return jsonResponse(
      {
        ok: false,
        error: !userId ? "discord_account_not_linked" : "discord_gallery_not_eligible",
        missingRoleIds: missingStoredRoleIds,
        message: !userId
          ? "Link your Mochirii website account with Discord before submitting gallery images."
          : "Refresh Discord verification on mochirii.com/account before submitting gallery images.",
      },
      403,
    );
  }

  let attachmentResponse: Response;
  try {
    attachmentResponse = await fetchImpl(attachmentUrl, {
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
      headers: {
        Accept: [...ALLOWED_MIME_TYPES].join(", "),
        "User-Agent": "Mochirii-Reaper-Gallery-Ingest/1.0",
      },
    });
  } catch {
    console.error("submit-discord-gallery-image attachment fetch failed");

    return jsonResponse(
      {
        ok: false,
        error: "attachment_fetch_failed",
        message: "Discord attachment could not be downloaded.",
      },
      502,
    );
  }

  if (attachmentResponse.status !== 200 || attachmentResponse.url !== attachmentUrl || attachmentResponse.redirected) {
    void attachmentResponse.body?.cancel().catch(() => {});
    console.error("submit-discord-gallery-image unexpected attachment response");

    return jsonResponse(
      {
        ok: false,
        error: "attachment_fetch_failed",
        message: "Discord attachment could not be downloaded.",
      },
      502,
    );
  }

  const lengthHeader = attachmentResponse.headers.get("content-length");
  const contentLength = Number(lengthHeader);
  const responseMime = normalizedMime(attachmentResponse.headers.get("content-type"));
  if (contentLength > MAX_SIZE_BYTES) {
    void attachmentResponse.body?.cancel().catch(() => {});
    return jsonResponse(
      {
        ok: false,
        error: "attachment_too_large",
        message: "Discord gallery images must be 8 MiB or smaller.",
      },
      413,
    );
  }

  if (lengthHeader !== null && (!/^\d+$/.test(lengthHeader) || contentLength !== declaredSize)) {
    void attachmentResponse.body?.cancel().catch(() => {});
    return jsonResponse({ ok: false, error: "invalid_attachment_content", message: "Attachment size did not match." }, 400);
  }

  let bytes: Uint8Array | null;
  try {
    bytes = await readAttachment(attachmentResponse, declaredSize);
  } catch {
    return jsonResponse({ ok: false, error: "attachment_fetch_failed", message: "Discord attachment could not be downloaded." }, 502);
  }
  if (!bytes) {
    return jsonResponse({ ok: false, error: "invalid_attachment_content", message: "Attachment size did not match." }, 400);
  }
  const sniffedMime = sniffMime(bytes);

  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_SIZE_BYTES || !sniffedMime) {
    console.error("submit-discord-gallery-image invalid attachment content", {
      declaredMime,
      responseMime,
      sniffedMime,
      declaredSize,
      contentLength,
      downloadedSize: bytes.byteLength,
    });

    return jsonResponse(
      {
        ok: false,
        error: "invalid_attachment_content",
        message: "That file could not be read as a JPEG, PNG, or WebP image. Please re-upload the original image file at 8 MiB or smaller.",
      },
      400,
    );
  }

  const originalFilename = safeString(body.originalFilename, 255) || `discord-${attachmentId}.${extensionForMime(sniffedMime)}`;
  const storageFilename = filenameFromInput(originalFilename, sniffedMime, attachmentId);
  const storagePath = `${userId}/discord/${messageId}-${attachmentId}-${storageFilename}`;

  const { error: uploadError } = await adminClient.storage
    .from(MEMBER_GALLERY_BUCKET)
    .upload(storagePath, bytes, {
      contentType: sniffedMime,
      upsert: false,
    });

  if (uploadError) {
    const { data: duplicateAfterUpload } = await adminClient
      .from("gallery_submissions")
      .select("id,status,created_at")
      .eq("submission_source", "discord")
      .eq("discord_message_id", messageId)
      .eq("discord_attachment_id", attachmentId)
      .maybeSingle();

    if (duplicateAfterUpload) {
      const existing = asRecord(duplicateAfterUpload);
      return jsonResponse({
        ok: true,
        duplicate: true,
        data: {
          submissionId: safeString(existing.id, 80),
          status: safeString(existing.status, 40),
          createdAt: safeString(existing.created_at, 80),
        },
        message: "That Discord image was already submitted.",
      });
    }

    console.error("submit-discord-gallery-image storage upload failed");

    return jsonResponse(
      {
        ok: false,
        error: "storage_upload_failed",
        message: "Gallery image could not be stored.",
      },
      500,
    );
  }

  const { data: insertedData, error: insertError, status: insertStatus } = await adminClient
    .from("gallery_submissions")
    .insert({
      user_id: userId,
      storage_bucket: MEMBER_GALLERY_BUCKET,
      storage_path: storagePath,
      original_filename: originalFilename,
      mime_type: sniffedMime,
      size_bytes: bytes.byteLength,
      title,
      caption,
      category: "discord",
      status: "pending",
      submission_source: "discord",
      discord_guild_id: guildId,
      discord_channel_id: channelId,
      discord_message_id: messageId,
      discord_attachment_id: attachmentId,
      discord_user_id: discordUserId,
      instagram_opt_in: instagramOptIn,
      instagram_opt_in_at: instagramOptIn ? new Date().toISOString() : null,
      instagram_opt_in_source: instagramOptIn ? "discord_slash_command" : null,
      instagram_opt_in_copy_version: instagramOptIn ? INSTAGRAM_OPT_IN_COPY_VERSION : null,
    })
    .select("id,status,created_at")
    .maybeSingle();

  if (insertError || !insertedData) {
    // Only a definitive constraint rejection plus an empty path lookup permits
    // cleanup. A missing response may hide a committed moderation row.
    if (insertError && !insertedData && (insertStatus === 400 || insertStatus === 409) &&
      ["23502", "23503", "23505", "23514"].includes(insertError.code)) {
      const references = await adminClient
        .from("gallery_submissions")
        .select("id")
        .eq("storage_bucket", MEMBER_GALLERY_BUCKET)
        .eq("storage_path", storagePath)
        .limit(1);
      if (references.status === 200 && !references.error && Array.isArray(references.data) && references.data.length === 0) {
        const cleanup = await adminClient.storage.from(MEMBER_GALLERY_BUCKET).remove([storagePath]);
        if (cleanup.error) console.error("submit-discord-gallery-image unreferenced upload cleanup failed");
      }
    }

    console.error("submit-discord-gallery-image submission insert failed");

    return jsonResponse(
      {
        ok: false,
        error: "submission_insert_failed",
        message: "Gallery submission could not be queued.",
      },
      500,
    );
  }

  const inserted = asRecord(insertedData);
  return jsonResponse({
    ok: true,
    duplicate: false,
    data: {
      submissionId: safeString(inserted.id, 80),
      status: safeString(inserted.status, 40),
      createdAt: safeString(inserted.created_at, 80),
    },
    message: "Image submitted to the pending gallery queue for moderator approval.",
  });
}


// This protocol is separately configured and database-gated. A failed HMAC
// request never falls back to the legacy bearer writer.
async function ingestSigned(req: Request, config: IngestConfig, fetchImpl: typeof fetch): Promise<Response> {
  const keys = parseGalleryKeys(config.hmacKeysJson || "");
  const unavailable = () => jsonResponse({ok:false,error:"verification_unavailable",message:"Gallery submission unavailable."},503);
  if (!keys || !config.supabaseUrl || !config.serviceRoleKey || !config.ingressOrigin ||
      config.configuredGuildId !== EXPECTED_DISCORD_GUILD_ID || !expectedRoleConfigMatches(config.configuredRequiredRoleIds)) return unavailable();
  let origin: URL;
  try { origin = new URL(config.ingressOrigin); } catch { return unavailable(); }
  if (origin.origin !== config.ingressOrigin || origin.protocol !== "https:") return unavailable();
  const admin = createClient(config.supabaseUrl,config.serviceRoleKey,{
    auth:{persistSession:false,autoRefreshToken:false},global:{fetch:fetchImpl},
  });
  const verified = await verifyGalleryIngest(req,{
    keys,allowedOrigin:origin.origin,
    context:{guildId:config.configuredGuildId,channelId:config.configuredChannelId,requiredRoleIds:config.configuredRequiredRoleIds},
    consumeNonce:async (keyId,nonce,expiresAt) => {
      const {data,error} = await admin.rpc("discord_gallery_v1_consume_nonce",{p_key_id:keyId,p_nonce:nonce,p_expires_at:expiresAt});
      if (error || typeof data !== "boolean") throw new Error("Nonce unavailable");
      return data;
    },
  });
  if (!verified.ok) return jsonResponse({ok:false,error:"invalid_request",message:"Gallery submission could not be authenticated."},verified.status);
  const payload: GalleryPayload=verified.payload;
  // Do not store a Discord CDN URL, authorization context or request nonce in an admission record.
  const meta = {guildId:payload.guildId,channelId:payload.channelId,messageId:payload.messageId,attachmentId:payload.attachmentId,
    discordUserId:payload.discordUserId,mimeType:payload.mimeType,sizeBytes:payload.sizeBytes,originalFilename:payload.originalFilename,
    title:payload.title,caption:payload.caption,instagramOptIn:payload.instagramOptIn};
  const reservation=await admin.rpc("discord_gallery_v1_reserve",{p_meta:meta});
  if (reservation.error) return unavailable();
  const r=asRecord(reservation.data);
  if (r.ok!==true) return jsonResponse({ok:false,error:"invalid_discord_submission",message:"Gallery admission unavailable or held for review."},409);
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const queued=(row:JsonRecord,duplicate:boolean)=>{
    const {submissionId,status,createdAt}=row;
    if (typeof submissionId!=="string" || !uuid.test(submissionId) ||
        typeof createdAt!=="string" || createdAt.length>80 || !Number.isFinite(Date.parse(createdAt)) ||
        (status!=="pending" && !(duplicate && (status==="approved" || status==="rejected" || status==="archived")))) {
      return unavailable();
    }
    return jsonResponse({ok:true,duplicate,data:{submissionId,status,createdAt},
      message:duplicate?"Image already submitted. Your sharing choice is unchanged.":"Image is in the gallery moderation queue."});
  };
  if (r.state==="submitted") return queued(r,true);
  const uploadId=r.uploadId,writerId=r.writerId,path=r.path;
  if (r.state!=="reserved" || typeof uploadId!=="string" || !uuid.test(uploadId) ||
      typeof writerId!=="string" || !uuid.test(writerId) || typeof path!=="string") return unavailable();
  const [owner,folder,file,extra]=path.split("/");
  if (extra!==undefined || !uuid.test(owner) || folder!=="tus-v1" ||
      file!==uploadId+"."+payload.mimeType.slice(6)) return unavailable();
  let response:Response;
  try {
    response=await fetchImpl(payload.attachmentUrl,{
      redirect:"manual",signal:AbortSignal.timeout(30_000),
      headers:{Accept:payload.mimeType,"User-Agent":"Mochirii-Reaper-Gallery-Ingest/1.0"},
    });
  } catch { return unavailable(); }
  const size=response.headers.get("content-length");
  if (response.status!==200 || response.url!==payload.attachmentUrl || response.redirected ||
      response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!==payload.mimeType ||
      (size!==null && (!/^[0-9]+$/.test(size)||Number(size)!==payload.sizeBytes))) {
    void response.body?.cancel().catch(()=>{});return jsonResponse({ok:false,error:"invalid_attachment_content",message:"Gallery image could not be read."},400);
  }
  let bytes:Uint8Array|null;
  try { bytes=await readAttachment(response,payload.sizeBytes); } catch { return unavailable(); }
  if (!bytes || bytes.byteLength>GALLERY_MAX_BYTES || sniffMime(bytes)!==payload.mimeType)
    return jsonResponse({ok:false,error:"invalid_attachment_content",message:"Gallery image could not be read."},400);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new Uint8Array(bytes))),
    byte=>byte.toString(16).padStart(2,"0")).join("");
  const uploaded=await admin.storage.from(MEMBER_GALLERY_BUCKET).upload(path,bytes,{contentType:payload.mimeType,upsert:false});
  // A lost provider acknowledgement may hide a committed object. Retain the
  // reservation; never delete, overwrite or auto-claim the uncertain object.
  if (uploaded.error) return unavailable();
  const complete=await admin.rpc("discord_gallery_v1_complete",{p_id:uploadId,p_writer:writerId,p_digest:digest});
  const item=asRecord(complete.data);
  if (complete.error || item.ok!==true || item.state!=="submitted" || item.submissionId!==uploadId) return unavailable();
  return queued(item,false);
}