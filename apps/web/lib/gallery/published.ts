import type { Entry } from "../guild-search";
import type { ApprovedGallerySubmission } from "./approved-feed";

type StaticImage = {
  id?: string;
  category?: string;
  caption?: string;
  alt?: string;
  galleryAddedAt?: string;
};

function mediaKey(value: unknown, origin: string) {
  if (typeof value !== "string" || value.length > 4000) return;
  let url: URL;
  try { url = new URL(value); } catch { return; }
  if (url.username || url.password || url.hash) return;
  if (url.origin === origin && url.pathname.startsWith("/storage/v1/object/sign/member-gallery/")) {
    return url.searchParams.get("token") ? url.pathname : undefined;
  }
  if (typeof location !== "undefined" && url.origin === location.origin && url.pathname.startsWith("/assets/img/gallery/")) {
    return url.pathname + url.search;
  }
}

// The anonymous, approved-only feed omits status. Keep the same selection rules
// in search and the viewer. Neither expiring signatures nor member IDs are keys.
export async function publishedImages(
  originals: StaticImage[], submissions: ApprovedGallerySubmission[], origin: string,
) {
  const ids = new Set(originals.map((item) => item.id));
  // A promoted submission can have a new static ID. Require a full metadata
  // match, so shared captions alone never hide distinct screenshots.
  const originalLabels = new Set(originals.filter((item) => item.alt && item.caption && item.category)
    .map((item) => JSON.stringify([item.alt, item.caption, item.category])));
  const media = new Set<string>();
  const selected = submissions.filter((row) => {
    if (!row || typeof row.id !== "string" || !/^[\w-]{1,100}$/.test(row.id) || ids.has(row.id)
      || ("status" in row && row.status !== "approved") || row.withdrawn_at || row.deleted_at
      || row.preview_error || !Number.isSafeInteger(row.thumbnail_size_bytes)
      || !row.thumbnail_size_bytes || row.thumbnail_size_bytes < 1 || row.thumbnail_size_bytes > 80 * 1024) return false;
    const full = mediaKey(row.full_signed_url, origin);
    const thumb = mediaKey(row.thumbnail_signed_url, origin);
    if (!full || !thumb || full === thumb || media.has(full)) return false;
    if (originalLabels.has(JSON.stringify([row.title, row.caption, row.category]))) return false;
    ids.add(row.id);
    media.add(full);
    return true;
  });

  const encoder = new TextEncoder();
  return Promise.all(selected.map(async (row) => {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode("gallery:" + row.id));
    const id = "approved-" + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    return { ...row, id };
  }));
}

function label(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max || /https?:|token=|@|\buid\b|\d{10}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/i.test(value)) return "";
  return value.trim();
}

const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Singapore" });

// Project only published text. Never serialize a feed row into a search response.
export function galleryEntries(originals: StaticImage[], approved: Awaited<ReturnType<typeof publishedImages>>) {
  const entries: Entry[] = [];
  function add(id: string, title: string, caption?: string, category?: string, added?: string | null) {
    if (!title) return;
    const timestamp = Date.parse(added ?? "");
    const detail = [caption !== title ? caption : "", category, Number.isFinite(timestamp) && date.format(timestamp)]
      .filter(Boolean).join(" · ");
    entries.push({ section: "Gallery", title, detail, href: "/gallery?image=" + encodeURIComponent(id) + "#galleryGrid" });
  }
  for (const item of originals) {
    if (item.id) add(item.id, item.caption || item.alt || "", "", item.category, item.galleryAddedAt);
  }
  for (const item of approved) {
    const caption = label(item.caption, 300);
    add(item.id, label(item.title, 80) || caption, caption, label(item.category, 40), item.created_at || item.reviewed_at);
  }
  return entries;
}
