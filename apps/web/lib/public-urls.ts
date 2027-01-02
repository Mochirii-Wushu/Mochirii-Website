import publicUrls from "@/config/public-urls.json";

export type OfficialGuildProfileSurface = "header";

export type OfficialGuildProfile = {
  id: string;
  label: string;
  accountLabel: string;
  href: string;
  surfaces: OfficialGuildProfileSurface[];
  markAsset: string | null;
};

export const SITE_ORIGIN = publicUrls.siteOrigin;
export const SOCIAL_HOST = publicUrls.socialHost;
export const FORUMS_HOST = publicUrls.forumsHost;
// Display links only. OAuth and DiscourseConnect always use fixed service origins.
export const hostedReview = process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW === "1";
export const SOCIAL_LINK = hostedReview ? "/social" : SOCIAL_HOST;
export const FORUMS_LINK = hostedReview ? "/forums" : FORUMS_HOST;

export const DISCORD_INVITE_URL = publicUrls.discordInviteUrl;
export const SUPABASE_PROJECT_REF = publicUrls.supabaseProjectRef;
export const OFFICIAL_GUILD_PROFILES = publicUrls.officialGuildProfiles.map((profile) => ({
  ...profile,
  surfaces: profile.surfaces as OfficialGuildProfileSurface[],
  markAsset: typeof profile.markAsset === "string" ? profile.markAsset : null,
})) satisfies OfficialGuildProfile[];
export const HEADER_GUILD_PROFILES = OFFICIAL_GUILD_PROFILES.filter((profile) =>
  profile.surfaces.includes("header"),
);
