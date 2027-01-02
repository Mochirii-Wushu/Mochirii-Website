import { twitchLiveConfiguration } from "@/lib/twitch-live/configuration";
import { handleTwitchLive } from "@/lib/twitch-live/proxy";

export async function GET(request: Request) {
  return handleTwitchLive(request, twitchLiveConfiguration());
}
