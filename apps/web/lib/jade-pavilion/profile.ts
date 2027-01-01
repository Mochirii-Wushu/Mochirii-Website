import type { JadeAccount } from "./types.ts";

export type ProfileDraft = { alias: string; bio: string; fields: string[]; sharing: boolean };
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
  | { status: "ok"; profile: ProfileView; fields: string[]; sharing: boolean; link?: string; revision?: string }
  | { status: "invalid" | "unavailable" | "session-required" | "conflict" };

const fields = ["bio", "links", "equipped", "achievements", "gallery"];
export const profileLink = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function validDraft(value: unknown): value is ProfileDraft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const draft = value as ProfileDraft;
  return Object.keys(value).length === 4 && typeof draft.alias === "string" &&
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
  return { status: "ok", profile, fields: sharing ? draft!.fields : [], sharing, link: sharing ? link : undefined };
}

export function selectedProfile(result: ProfileResult, link: string): ProfileView | null {
  if (result.status !== "ok" || !result.sharing || result.link !== link) return null;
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
