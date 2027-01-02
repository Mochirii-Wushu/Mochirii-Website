import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { getServiceRoleKey } from "./supabase-service-role.ts";

export type JsonRecord = Record<string, unknown>;

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const PROFILE_MEDIA_BUCKET = "member-profile-media";
export const PROFILE_MEDIA_SIGNED_URL_SECONDS = 10 * 60;
export const PROFILE_MEDIA_LIMITS = {
  avatar: 50 * 1024 * 1024,
  banner: 50 * 1024 * 1024,
} as const;
export const ACCEPTED_PROFILE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const RECENT_VERIFICATION_MS = 7 * 24 * 60 * 60 * 1000;

export type ActiveMemberAccess = {
  ok: true;
  adminClient: SupabaseClient;
  user: User;
  userId: string;
  profile: JsonRecord;
};

export type AccessFailure = {
  ok: false;
  response: Response;
};

export function jsonResponse(body: JsonRecord, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
    },
  });
}

export function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

export function safeString(value: unknown, maxLength: number): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  return text.slice(0, maxLength);
}

export function profileImageKind(value: unknown): "avatar" | "banner" | null {
  const kind = safeString(value, 20)?.toLowerCase();
  return kind === "avatar" || kind === "banner" ? kind : null;
}

export function normalizedMime(value: unknown): string | null {
  const mime = safeString(value, 80)?.split(";")[0]?.trim().toLowerCase() || null;
  if (mime === "image/jpg") return "image/jpeg";
  return mime && ACCEPTED_PROFILE_IMAGE_TYPES.has(mime) ? mime : null;
}

export function createAdminClient(): SupabaseClient | null {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = getServiceRoleKey();
  if (!supabaseUrl || !serviceRoleKey) return null;

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export async function readJsonBody(req: Request): Promise<{ ok: true; body: JsonRecord } | AccessFailure> {
  try {
    return { ok: true, body: asRecord(await req.json()) };
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          error: "invalid_json",
          message: "Request body must be valid JSON.",
        },
        400,
      ),
    };
  }
}

function recentVerification(value: unknown): boolean {
  const verifiedAt = new Date(String(value || "")).getTime();
  const now = Date.now();
  return Number.isFinite(verifiedAt) && verifiedAt <= now && now - verifiedAt <= RECENT_VERIFICATION_MS;
}

export async function requireActiveMember(req: Request): Promise<ActiveMemberAccess | AccessFailure> {
  const adminClient = createAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          error: "member_profiles_not_configured",
          message: "Member profiles are not configured yet.",
        },
        500,
      ),
    };
  }

  const accessToken = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) {
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          error: "missing_auth",
          message: "Choose a sign-in method before viewing member profiles.",
        },
        401,
      ),
    };
  }

  const { data: userData, error: userError } = await adminClient.auth.getUser(accessToken);
  const user = userData?.user;
  if (userError || !user?.id) {
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          error: "invalid_auth",
          message: "Your sign-in session could not be verified. Please sign in again.",
        },
        401,
      ),
    };
  }

  const { data: profileData, error: profileError } = await adminClient
    .from("member_profiles")
    .select("member_status,has_required_discord_roles,discord_verified_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profileData) {
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          error: "profile_not_found",
          message: "Your member profile could not be loaded.",
        },
        403,
      ),
    };
  }

  const profile = asRecord(profileData);
  if (
    profile.member_status !== "active" ||
    profile.has_required_discord_roles !== true ||
    !recentVerification(profile.discord_verified_at)
  ) {
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          error: "active_member_required",
          message: "Member profiles require active, recently verified Discord membership.",
        },
        403,
      ),
    };
  }

  return {
    ok: true,
    adminClient,
    user,
    userId: String(user.id),
    profile,
  };
}
