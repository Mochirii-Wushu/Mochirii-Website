import type { SupabaseClient } from "@supabase/supabase-js";
import { currentMemberAccess } from "../_shared/member-access-policy.ts";
import {
  asRecord,
  resolveDiscordIdentity,
} from "../_shared/member-verification-identity.ts";
import { protectedCorsHeaders } from "../_shared/cors.ts";
import { SITE_ORIGIN } from "../_shared/public-origins.ts";
import { readContainmentJson } from "../_shared/pending-containment-receipts.ts";

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const slug = /^[a-z0-9-]{1,48}$/;
const slots = new Set([
  "badge",
  "sticker",
  "sticker-2",
  "sticker-3",
  "frame",
  "banner",
  "nameplate",
  "row",
  "plate",
  "color",
  "font",
  "effect",
]);

function requestArguments(body: Record<string, unknown>) {
  const { operation, requestId, rewardId, slot, enabled } = body;
  if (operation === "read" && Object.keys(body).length === 1) {
    return { p_operation: operation };
  }
  if (typeof requestId !== "string" || !uuid.test(requestId)) return null;
  const common = { p_operation: operation, p_request_id: requestId };
  if (
    operation === "redeem" && Object.keys(body).length === 3 &&
    typeof rewardId === "string" && slug.test(rewardId)
  ) {
    return { ...common, p_reward_id: rewardId };
  }
  if (
    operation === "equip" && Object.keys(body).length === 4 &&
    typeof slot === "string" && slots.has(slot) &&
    (rewardId === null || (typeof rewardId === "string" && slug.test(rewardId)))
  ) {
    return { ...common, p_slot: slot, p_reward_id: rewardId };
  }
  if (
    operation === "consent" && Object.keys(body).length === 3 &&
    typeof enabled === "boolean"
  ) {
    return { ...common, p_enabled: enabled };
  }
  return null;
}

function privateChanges(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const patch = value as Record<string, unknown>;
  return typeof patch.stamp === "string" && /^[a-f0-9]{64}$/.test(patch.stamp) &&
    Object.keys(patch).length > 1 && Object.entries(patch).every(([name, field]) => {
      if (typeof field !== "string") return false;
      switch (name) {
        case "stamp": return true;
        case "gameUid": return /^[0-9０-９]{0,40}$/.test(field);
        case "region":
        case "timezone": return field.length <= 80;
        case "displayName": return field.trim().length >= 2 && field.length <= 40;
        case "privateBio": return field.length <= 1000;
        default: return false;
      }
    });
}

function profileArguments(body: Record<string, unknown>) {
  const { operation, link, alias, bio, fields, sharing, revision, handle } = body;
  const count = Object.keys(body).length;
  if (handle !== undefined && (typeof handle !== "string" ||
    !/^[a-z][a-z0-9-]{1,22}[a-z0-9]$/.test(handle) || /--|[0-9]{6}/.test(handle))) return null;
  if ((operation === "profile-read" || operation === "profile-revoke") && count === 1) {
    return { p_operation: operation.slice(8) };
  }
  if (operation === "profile-view" && count === 2 && typeof link === "string" && uuid.test(link)) {
    return { p_operation: "view", p_link: link };
  }
  if (operation === "profile-find" && count === 2 && typeof handle === "string") {
    return { p_operation: "view", p_handle: handle };
  }
  const { privateDetails } = body;
  if (privateDetails !== undefined && !privateChanges(privateDetails)) return null;
  if (operation === "profile-details" && count === 2 && privateDetails !== undefined) {
    return { p_operation: "details", p_private: privateDetails };
  }
  if (operation === "profile-save" && count === 6 + Number(handle !== undefined) + Number(privateDetails !== undefined) &&
    (handle === undefined || sharing === true) &&
    typeof revision === "string" && /^[a-f0-9]{64}$/.test(revision) &&
    typeof alias === "string" && alias.length <= 40 &&
    typeof bio === "string" && bio.length <= 1000 &&
    Array.isArray(fields) && fields.length <= 5 &&
    fields.every(field => ["bio", "links", "equipped", "achievements", "gallery"].includes(field)) &&
    new Set(fields).size === fields.length && typeof sharing === "boolean") {
    return { p_operation: "save", p_alias: alias, p_bio: bio, p_fields: fields, p_sharing: sharing, p_revision: revision,
      ...(privateDetails === undefined ? {} : { p_private: privateDetails }),
      ...(handle === undefined ? {} : { p_handle: handle }) };
  }
  return null;
}

function contributionArguments(body: Record<string, unknown>) {
  const { operation, ...input } = body;
  const { kind, reference, memberKey, witnessKey, id, reason } = input;
  const count = Object.keys(input).length;
  if (typeof operation !== "string") return null;
  const action = operation.slice("contribution-".length);
  const args = { p_operation: action, p_input: input };
  if (action === "status" && count === 0) return args;
  if (action === "register" && typeof kind === "string" &&
    ["guide", "translation", "accessibility", "mentoring", "event-support"].includes(kind) &&
    typeof reference === "string" && /^[A-Z0-9-]{8,48}$/.test(reference) &&
    typeof memberKey === "string" && uuid.test(memberKey)) {
    if (kind === "mentoring") {
      return count === 4 && typeof witnessKey === "string" && uuid.test(witnessKey) ? args : null;
    }
    return count === 3 ? args : null;
  }
  if (typeof id !== "string" || !uuid.test(id)) return null;
  if (["submit", "confirm", "approve", "appeal"].includes(action) && count === 1) return args;
  if (["deny", "correct"].includes(action) && count === 2 &&
    typeof reason === "string" && ["duplicate", "ineligible", "unverified", "error"].includes(reason)) {
    return args;
  }
  return null;
}

export async function handleCakes(
  req: Request,
  admin: SupabaseClient | null,
  profiles = false,
  contributions = false,
): Promise<Response> {
  const headers = {
    ...protectedCorsHeaders(req),
    "Cache-Control": "private, no-store",
    "Content-Type": "application/json",
  };
  const reply = (status: string, code: number) =>
    Response.json({ status }, { status: code, headers });
  if (req.headers.get("origin") !== SITE_ORIGIN) return reply("invalid", 403);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (req.method !== "POST") return reply("invalid", 405);
  if (!admin) return reply("disabled", 503);
  const bearer = /^Bearer ([^\s,]+)$/i.exec(
    req.headers.get("authorization") ?? "",
  );
  if (!bearer) return reply("session-required", 401);
  if (
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  ) {
    return reply("invalid", 415);
  }
  const limit = profiles ? 8192 : 1024;
  if (Number(req.headers.get("content-length")) > limit) {
    return reply("invalid", 413);
  }
  let args;
  let profileRequest = false;
  let contributionRequest = false;
  try {
    const body = asRecord(await readContainmentJson(req, limit));
    profileRequest = typeof body.operation === "string" && body.operation.startsWith("profile-");
    if (profileRequest && !profiles) return reply("disabled", 503);
    contributionRequest = typeof body.operation === "string" && body.operation.startsWith("contribution-");
    if (contributionRequest && !contributions) return reply("disabled", 503);
    args = contributionRequest ? contributionArguments(body)
      : profileRequest ? profileArguments(body) : requestArguments(body);
  } catch {
    return reply("invalid", 400);
  }
  if (!args) return reply("invalid", 400);
  try {
    const { data, error } = await admin.auth.getUser(bearer[1]);
    const user = data?.user;
    if (error || !user?.id) return reply("session-required", 401);
    if (profileRequest) {
      const { data: verified, error: invalid } = await admin.auth.getClaims(bearer[1]);
      const session = verified?.claims.session_id;
      if (invalid || verified?.claims.sub !== user.id || typeof session !== "string" || !uuid.test(session)) {
        return reply("session-required", 401);
      }
      args = { ...args, p_session: session };
    }
    const [profile, verification, identities] = await Promise.all([
      admin.from("member_profiles").select(
        "member_status,discord_user_id,discord_verified_at,has_required_discord_roles",
      )
        .eq("id", user.id).maybeSingle(),
      admin.from("member_verifications").select(
        "gallery_access_status,gallery_access_verified_at,gallery_access_expires_at",
      )
        .eq("user_id", user.id).maybeSingle(),
      admin.from("member_auth_identities").select(
        "provider,provider_subject,active",
      )
        .eq("user_id", user.id).eq("provider", "discord").eq("active", true),
    ]);
    if (profile.error || verification.error || identities.error) {
      return reply("unavailable", 503);
    }
    const access = currentMemberAccess({
      profile: profile.data,
      verification: verification.data,
      trustedDiscordUserId: resolveDiscordIdentity(
        asRecord(user),
        identities.data ?? [],
      ),
    });
    if (!access.eligible) return reply("session-required", 403);
    const wallet = contributionRequest
      ? await admin.rpc("mochi_contributions_v1", { ...args, p_actor: user.id })
      : profileRequest
      ? await admin.rpc(args.p_operation === "view" ? "mochi_profile_v2" : "mochi_profile_v3", { ...args, p_actor: user.id })
      : await admin.rpc("mochi_cakes_v2", { ...args, p_user_id: user.id });
    if (wallet.error || !wallet.data) return reply("unavailable", 503);
    if (wallet.data.status === "session-required") {
      return reply("session-required", 403);
    }
    return Response.json(wallet.data, { headers });
  } catch {
    return reply("unavailable", 503);
  }
}
