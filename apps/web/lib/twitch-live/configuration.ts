import "server-only";

import { OFFICIAL_GUILD_PROFILES, SITE_ORIGIN } from "../public-urls";
import { approvedStreamParent } from "./proxy";
import { SUPABASE_PROJECT_REF, SUPABASE_URL } from "../supabase/config";

export function twitchLiveConfiguration() {
  const secret = process.env.TWITCH_LIVE_PROXY_SECRET || "";
  const channelUrl = OFFICIAL_GUILD_PROFILES.find((profile) => profile.id === "twitch")?.href;
  if (
    process.env.TWITCH_LIVE_ENABLED !== "true"
    || !/^[A-Za-z0-9_-]{32,256}$/.test(secret)
    || channelUrl !== "https://www.twitch.tv/mochiriiguild"
  ) return null;

  try {
    const origin = new URL(SUPABASE_URL);
    if (
      origin.protocol !== "https:"
      || !/^[a-z]{20}\.supabase\.co$/.test(origin.hostname)
      || origin.port || origin.username || origin.password
      || origin.pathname !== "/" || origin.search || origin.hash
    ) return null;
    const parent = approvedStreamParent({
      environment: process.env.VERCEL_ENV,
      productionHost: new URL(SITE_ORIGIN).hostname,
      publicProject: SUPABASE_PROJECT_REF,
      selectedProject: origin.hostname.split(".")[0],
      previewProject: process.env.TWITCH_LIVE_PREVIEW_PROJECT_REF,
      previewHost: process.env.TWITCH_LIVE_PREVIEW_HOST,
      deploymentHost: process.env.VERCEL_URL,
    });
    if (!parent) return null;
    return {
      secret,
      endpoint: `${origin.origin}/functions/v1/twitch-live-status`,
      channelUrl,
      parentHosts: [parent],
    };
  } catch {
    return null;
  }
}
