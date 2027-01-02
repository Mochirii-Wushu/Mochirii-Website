import type { JadeAccount } from "./types.ts";

export type ProfileDraft = { alias: string; bio: string; fields: string[]; sharing: boolean; handle?: string };
export type PrivateFields = { gameUid: string; region: string; timezone: string; displayName: string; privateBio: string };
export type PrivateDetails = PrivateFields & { stamp: string; discordHandle?: string | null };
export type PrivatePatch = Partial<PrivateFields> & { stamp: string };

export function privateChanges(original: PrivateDetails, fields: PrivateFields): PrivatePatch | undefined {
  const patch: PrivatePatch = { stamp: original.stamp };
  for (const key of ["gameUid", "region", "timezone", "displayName", "privateBio"] as const) {
    if (original[key] === fields[key]) continue;
    let value = fields[key].trim();
    if (key === "gameUid") {
      value = value.replace(/[０-９]/g, digit => digit.normalize("NFKC"));
      if (!/^[0-9]{0,40}$/.test(value)) throw new Error("gameUid");
    }
    if (key === "displayName" && value.length < 2 ||
      value.length > (key === "privateBio" ? 1000 : key === "displayName" ? 40 : 80)) throw new Error(key);
    if (original[key] !== value) patch[key] = value;
  }
  return Object.keys(patch).length > 1 ? patch : undefined;
}

export type ProfileView = {
  alias: string;
  rank?: string;
  gallery?: string;
  bio?: string;
  links?: readonly { label: string; url: string }[];
  equipped?: JadeAccount["equipped"];
  achievements?: readonly string[];
};
export type ProfileResult =
  | { status: "ok"; profile: ProfileView; fields: string[]; sharing: boolean; link?: string; revision?: string; handle?: string; privateDetails?: PrivateDetails }
  | { status: "invalid" | "unavailable" | "session-required" | "conflict" | "handle-unavailable" };

const fields = ["bio", "links", "equipped", "achievements", "gallery"];
export const profileLink = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const reserved = /^(admin|moderator|mod|official|staff|support|guildleader|viceleader|steward|hallleader|dharmapala|petalkeeper|lotuswarden|kitoko|mochirii|reaper|root|system|account|auth|login|logout|profile|privacy|members?|twills|meenari|blackheart|sinbell|mrssya)[0-9]*$/;

export function validHandle(value: unknown): value is string {
  return typeof value === "string" && /^[a-z][a-z0-9-]{1,22}[a-z0-9]$/.test(value) &&
    !/--|[0-9]{6}/.test(value) && !reserved.test(value.replaceAll("-", ""));
}

export function normalizeHandle(value: string) {
  return value.trim().replace(/^@/, "").replace(/[A-Z]/g, letter => letter.toLowerCase());
}

export function profileAddress(link?: string, handle?: string) {
  if (!link || !profileLink.test(link)) return;
  return "/account/profile#" + (validHandle(handle) ? "@" + handle : link);
}

export function validDraft(value: unknown): value is ProfileDraft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const draft = value as ProfileDraft;
  return Object.keys(value).length === (draft.handle === undefined ? 4 : 5) &&
    (draft.handle === undefined || draft.sharing && validHandle(draft.handle)) && typeof draft.alias === "string" &&
    /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .'’_-]{1,39}$/u.test(draft.alias.trim()) && !/\d{6}/.test(draft.alias) &&
    typeof draft.bio === "string" && draft.bio.length <= 1000 &&
    !/[<>@\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]|https?:|www\.|\d{6}/i.test(draft.bio) &&
    typeof draft.sharing === "boolean" && Array.isArray(draft.fields) &&
    draft.fields.length <= fields.length && new Set(draft.fields).size === draft.fields.length &&
    draft.fields.every(field => fields.includes(field));
}

// A sample preview is confined to the current browser. The real shared
// member projection is returned exclusively by the verified profile RPC.
export function sampleProfile(account: JadeAccount, draft?: ProfileDraft, link?: string): ProfileResult {
  if (!account.persona) return { status: "session-required" };
  const alias = draft?.alias.trim() || account.displayName;
  const profile: ProfileView = {
    alias, bio: draft?.bio ?? "", equipped: account.equipped,
    achievements: account.owned.length ? ["First reward redeemed"] : [],
    links: [], gallery: "Lantern Bridge",
  };
  const sharing = Boolean(draft?.sharing && link && profileLink.test(link));
  return { status: "ok", profile, fields: sharing ? draft!.fields : [], sharing, link: sharing ? link : undefined,
    handle: sharing ? draft?.handle : undefined };
}

export function selectedProfile(result: ProfileResult, link: string): ProfileView | null {
  if (result.status !== "ok" || !result.sharing || !result.link || !profileLink.test(result.link) ||
    result.link !== link && !(validHandle(result.handle) && link === "@" + result.handle)) return null;
  const { profile, fields } = result;
  return {
    alias: profile.alias,
    ...(fields.includes("gallery") ? { gallery: profile.gallery } : {}),
    ...(fields.includes("bio") ? { bio: profile.bio } : {}),
    ...(fields.includes("links") ? { links: profile.links } : {}),
    ...(fields.includes("equipped") ? { equipped: profile.equipped } : {}),
    ...(fields.includes("achievements") ? { achievements: profile.achievements } : {}),
  };
}
