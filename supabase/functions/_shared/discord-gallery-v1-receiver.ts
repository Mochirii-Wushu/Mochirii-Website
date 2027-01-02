import {
  parseBoundedJsonObject,
  readInteractionBytes,
} from "./discord-interaction-body.ts";

// Independent Website receiver for Reaper's signed v1 wire contract.
// Do not activate until the database reservation and single-writer cutover are reviewed.
export const GALLERY_INGEST_PATH = "/functions/v1/submit-discord-gallery-image";
export const GALLERY_MAX_BYTES = 8 * 1024 * 1024;
const BODY_MAX = 16 * 1024;
const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const id = (v: unknown): v is string =>
  typeof v === "string" && /^[1-9][0-9]{15,19}$/.test(v) &&
  BigInt(v) <= 18446744073709551615n;
const keyIdPattern = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const version = "discord-gallery-authorization-context.v1";
const hosts = new Set([
  "cdn.discordapp.com",
  "media.discordapp.net",
  "media.discordapp.com",
]);
const keys = [
  "guildId",
  "channelId",
  "messageId",
  "attachmentId",
  "discordUserId",
  "attachmentUrl",
  "mimeType",
  "sizeBytes",
  "originalFilename",
  "title",
  "caption",
  "instagramOptIn",
  "authorizationContextVersion",
  "authorizationContextSha256",
];
export type GalleryContext = {
  guildId: string;
  channelId: string;
  requiredRoleIds: readonly string[];
};
export type GalleryPayload = {
  guildId: string;
  channelId: string;
  messageId: string;
  attachmentId: string;
  discordUserId: string;
  attachmentUrl: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
  originalFilename: string;
  title: string | null;
  caption: string | null;
  instagramOptIn: boolean;
  authorizationContextVersion: string;
  authorizationContextSha256: string;
};
export type GalleryAuthResult =
  | { ok: true; payload: GalleryPayload }
  | { ok: false; status: 400 | 401 | 413 | 503 };
const fail = (status: 400 | 401 | 413 | 503): GalleryAuthResult => ({
  ok: false,
  status,
});
const sha = async (bytes: Uint8Array<ArrayBuffer>) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));

export function parseGalleryKeys(
  raw: string,
): Readonly<Record<string, string>> | null {
  try {
    const bytes = encoder.encode(raw);
    if (bytes.length > 4096) return null;
    const data: Record<string, unknown> = parseBoundedJsonObject(bytes);
    const entries = Object.entries(data);
    if (entries.length < 1 || entries.length > 3) return null;
    const result: Record<string, string> = Object.create(null);
    const secrets = new Set<string>();
    for (const [name, secret] of entries) {
      if (
        !keyIdPattern.test(name) || typeof secret !== "string" ||
        encoder.encode(secret).length < 32 ||
        encoder.encode(secret).length > 128 || secrets.has(secret)
      ) return null;
      result[name] = secret;
      secrets.add(secret);
    }
    return Object.freeze(result);
  } catch {
    return null;
  }
}

export async function galleryContextDigest(
  context: GalleryContext,
): Promise<string | null> {
  const roles = [...context.requiredRoleIds];
  if (
    !id(context.guildId) || !id(context.channelId) || roles.length !== 2 ||
    !roles.every(id) || new Set(roles).size !== 2
  ) return null;
  const rows = [
    ["version", version],
    ["guild", context.guildId],
    ["gallery-channel", context.channelId],
    ["required-role-count", "2"],
    ["required-role-match", "all"],
    ...roles.sort().map((role) => ["required-role", role]),
  ];
  return await sha(
    encoder.encode(rows.map(([k, v]) => k + "\0" + v + "\n").join("")),
  );
}
export function galleryText(v: unknown, n: number): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= n &&
    v.trim() === v && !/[\u0000-\u001f\u007f\ufeff]/u.test(v);
}
function payloadShape(
  data: Record<string, unknown>,
  context: GalleryContext,
  digest: string,
): data is GalleryPayload {
  if (
    Object.keys(data).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(data, k)) ||
    data.guildId !== context.guildId || data.channelId !== context.channelId ||
    ![data.messageId, data.attachmentId, data.discordUserId].every(id) ||
    data.authorizationContextVersion !== version ||
    data.authorizationContextSha256 !== digest ||
    !Number.isSafeInteger(data.sizeBytes) || Number(data.sizeBytes) < 1 ||
    Number(data.sizeBytes) > GALLERY_MAX_BYTES ||
    typeof data.instagramOptIn !== "boolean" ||
    !galleryText(data.originalFilename, 255) ||
    (data.title !== null && !galleryText(data.title, 80)) ||
    (data.caption !== null && !galleryText(data.caption, 300)) ||
    !galleryText(data.attachmentUrl, 4096)
  ) return false;
  const ext = /\.([a-z]+)$/i.exec(data.originalFilename)?.[1].toLowerCase();
  if (
    /[/\\]/.test(data.originalFilename) ||
    !((data.mimeType === "image/jpeg" && ["jpg", "jpeg"].includes(ext ?? "")) ||
      (data.mimeType === "image/png" && ext === "png") ||
      (data.mimeType === "image/webp" && ext === "webp"))
  ) return false;
  try {
    const u = new URL(data.attachmentUrl);
    const match = /^\/(?:ephemeral-)?attachments\/([^/]+)\/([^/]+)\/[^/]+$/
      .exec(u.pathname);
    return u.protocol === "https:" && !u.port && !u.username && !u.password &&
      !u.hash &&
      u.href === data.attachmentUrl && hosts.has(u.hostname) &&
      match?.[1] === data.channelId &&
      match[2] === data.attachmentId;
  } catch {
    return false;
  }
}
export async function verifyGalleryIngest(request: Request, config: {
  allowedOrigin: string;
  keys: Readonly<Record<string, string>>;
  context: GalleryContext;
  consumeNonce: (
    keyId: string,
    nonce: string,
    expiresAt: string,
  ) => Promise<boolean>;
  nowMs?: number;
}): Promise<GalleryAuthResult> {
  const uri = new URL(request.url);
  const h = request.headers;
  // Never permit an ambiguous combination of legacy and HMAC authentication.
  if (
    request.method !== "POST" || uri.origin !== config.allowedOrigin ||
    uri.pathname !== GALLERY_INGEST_PATH ||
    uri.search || uri.hash || uri.username || uri.password ||
    h.has("x-mochirii-reaper-secret") ||
    h.has("authorization") ||
    h.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  ) return fail(401);
  const keyId = h.get("x-mochirii-gallery-key-id") || "";
  const timestamp = h.get("x-mochirii-gallery-timestamp") || "";
  const nonce = h.get("x-mochirii-gallery-nonce") || "";
  const signature = h.get("x-mochirii-gallery-signature") || "";
  const secret = Object.hasOwn(config.keys, keyId) ? config.keys[keyId] : "";
  const now = Math.floor((config.nowMs ?? Date.now()) / 1000);
  if (
    !keyIdPattern.test(keyId) || !/^[1-9][0-9]{9,12}$/.test(timestamp) ||
    !/^[0-9a-f]{32}$/.test(nonce) || !/^v1=[0-9a-f]{64}$/.test(signature) ||
    !Number.isSafeInteger(now) || Math.abs(now - Number(timestamp)) > 60 ||
    encoder.encode(secret).length < 32 || encoder.encode(secret).length > 128
  ) return fail(401);
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await readInteractionBytes(request, BODY_MAX));
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
      .decode(bytes);
    if (text.includes("\ufeff")) return fail(400);
  } catch (e) {
    return fail(e instanceof RangeError ? 413 : 400);
  }
  const canonical = encoder.encode(
    ["v1", keyId, "POST", uri.pathname, timestamp, nonce, await sha(bytes)]
      .join("\n"),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const sig = Uint8Array.from(
    signature.slice(3).match(/../g)!,
    (b) => Number.parseInt(b, 16),
  );
  if (!await crypto.subtle.verify("HMAC", key, sig, canonical)) {
    return fail(401);
  }
  try {
    if (
      !await config.consumeNonce(
        keyId,
        nonce,
        new Date((Number(timestamp) + 65) * 1000).toISOString(),
      )
    ) return fail(401);
  } catch {
    return fail(503);
  }
  try {
    const payload: Record<string, unknown> = parseBoundedJsonObject(bytes);
    const digest = await galleryContextDigest(config.context);
    if (!digest || !payloadShape(payload, config.context, digest)) {
      return fail(400);
    }
    return { ok: true, payload };
  } catch {
    return fail(400);
  }
}
