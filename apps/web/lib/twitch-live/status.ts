export type LiveStatus = {
  schemaVersion: 2;
  state: "live" | "offline" | "unknown";
  checkedAt: string | null;
  expiresAt: string | null;
  broadcastKey: string | null;
};

export const LIVE_STATUS_LIFETIME_MS = 60_000;
const MAX_CLOCK_SKEW_MS = 5_000;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const BROADCAST_KEY = /^[0-9a-f]{64}$/;
const PARENT_HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/;

export function unknownLiveStatus(): LiveStatus {
  return { schemaVersion: 2, state: "unknown", checkedAt: null, expiresAt: null, broadcastKey: null };
}

function timestamp(value: unknown): number | null {
  if (typeof value !== "string" || !ISO_TIMESTAMP.test(value)) return null;
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString() !== value) return null;
  return milliseconds;
}

export function parseLiveStatus(value: unknown, nowMs = Date.now()): LiveStatus | null {
  if (!Number.isFinite(nowMs) || !value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 5 || record.schemaVersion !== 2 || !keys.every((key) =>
    ["schemaVersion", "state", "checkedAt", "expiresAt", "broadcastKey"].includes(key))) return null;

  if (record.state === "unknown") {
    return record.checkedAt === null && record.expiresAt === null && record.broadcastKey === null ? unknownLiveStatus() : null;
  }
  if (record.state !== "live" && record.state !== "offline") return null;
  if (record.state === "live"
    ? typeof record.broadcastKey !== "string" || !BROADCAST_KEY.test(record.broadcastKey)
    : record.broadcastKey !== null) return null;
  const checkedAt = timestamp(record.checkedAt);
  const expiresAt = timestamp(record.expiresAt);
  if (
    checkedAt === null || expiresAt === null ||
    checkedAt > nowMs + MAX_CLOCK_SKEW_MS ||
    expiresAt - checkedAt !== LIVE_STATUS_LIFETIME_MS || expiresAt <= nowMs
  ) return null;

  return {
    schemaVersion: 2,
    state: record.state,
    checkedAt: record.checkedAt as string,
    expiresAt: record.expiresAt as string,
    broadcastKey: record.broadcastKey as string | null,
  };
}

export function isOrderedLiveStatus(next: LiveStatus, watermark: LiveStatus | null): boolean {
  if (next.state === "unknown" || !watermark?.checkedAt) return true;
  const difference = Date.parse(next.checkedAt!) - Date.parse(watermark.checkedAt);
  return difference > 0 || (difference === 0 && next.state === watermark.state &&
    next.broadcastKey === watermark.broadcastKey && next.expiresAt === watermark.expiresAt);
}

export function canActivateLiveStatus(
  latest: LiveStatus | null,
  clickedKey: string | null,
  visible: boolean,
  nowMs = Date.now(),
): boolean {
  return visible && clickedKey !== null && latest?.state === "live" &&
    latest.broadcastKey === clickedKey && parseLiveStatus(latest, nowMs) !== null;
}

export function isApprovedTwitchChannel(channelUrl: string): boolean {
  return channelUrl === "https://www.twitch.tv/mochiriiguild";
}

export function meetsTwitchPlayerMinimum(width: number, height: number): boolean {
  return Number.isFinite(width) && Number.isFinite(height) && width >= 400 && height >= 300;
}

export function twitchPlayerUrl(
  channelUrl: string,
  parentHosts: readonly string[],
  currentHostname: string,
): string | null {
  const validHostname = (hostname: string) =>
    typeof hostname === "string" && hostname.length <= 253 && PARENT_HOSTNAME.test(hostname);
  if (
    !isApprovedTwitchChannel(channelUrl) || !validHostname(currentHostname) ||
    !Array.isArray(parentHosts) || parentHosts.length < 1 || parentHosts.length > 16 ||
    !parentHosts.every(validHostname) || !parentHosts.includes(currentHostname)
  ) return null;

  const url = new URL("https://player.twitch.tv/");
  url.searchParams.set("channel", "mochiriiguild");
  url.searchParams.set("parent", currentHostname);
  url.searchParams.set("autoplay", "false");
  url.searchParams.set("muted", "true");
  return url.toString();
}
