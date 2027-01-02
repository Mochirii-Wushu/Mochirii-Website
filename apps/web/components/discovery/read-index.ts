"use server";

import { dictionary, locales } from "@/components/locale/dictionary";
import { rankAnchor } from "@/components/public-pages/page-helpers";
import { publicGuildSchedule } from "@/lib/events/public-schedule";
import { listApprovedGallerySubmissions } from "@/lib/gallery/approved-feed";
import { galleryEntries, publishedImages } from "@/lib/gallery/published";
import { websiteEventCardsFromSchedule } from "@/lib/guild-schedule";
import type { Entry } from "@/lib/guild-search";
import { equipmentSlots } from "@/lib/member-perks/equipment-slots";
import { isMemberPerksPreviewEnabled } from "@/lib/member-perks/preview";
import { formatPublicDate } from "@/lib/public-date";
import { hostedReview } from "@/lib/public-urls";
import { navGroups, publicUtilityLinks } from "@/lib/site-navigation";
import notices from "@/public/data/announcements.json";
import gallery from "@/public/data/gallery.json";
import join from "@/public/data/join.json";
import ranks from "@/public/data/ranks.json";
import tome from "@/public/data/tome.json";

// No query or account data crosses this boundary. Project only published fields,
// never the moderation queue, live identities, profile data or equipment.
export async function readGuildIndex() {
  const feed = listApprovedGallerySubmissions();
  const rows: Entry[] = [];
  const add = (section: Entry["section"], title: string, href: string, detail?: string) => {
    rows.push({ section, title, href, detail });
  };
  for (const item of [...navGroups.flatMap((group) => group.items), ...publicUtilityLinks]) {
    if (item.external || item.auth || !item.href.startsWith("/")) continue;
    const soon = item.href === "/shop" || (hostedReview && ["/social", "/forums", "/games/mochi-pets"].includes(item.href));
    add("Pages", item.href === "/shop" ? "Mochirii Cosmetics" : item.label, item.href, soon ? "Coming Soon" : undefined);
  }
  add("Pages", "Privacy", "/privacy");
  add("Pages", "Data Deletion", "/meta-data-deletion");
  for (const tier of Object.values(ranks.tiers)) {
    for (const rank of tier.ranks) add("Guides", rank.name, "/ranks#" + rankAnchor(rank.name), tier.title);
  }
  add("Guides", join.steps.title, "/join#joinStepsTitle", join.steps.items.map((item) => item.title).join(" · "));
  add("Guides", join.quickStart.title, "/join#joinQuickTitle");
  add("Guides", join.checklist.title, "/join#joinChecklistTitle");
  add("Guides", join.culture.title, "/join#joinCultureTitle");
  add("Guides", join.notes.title, "/join#joinFaqTitle");
  add("Guides", tome.intro.title, "/tome#introTitle", tome.hero.title);
  for (const [section, id] of [[tome.tenets, "tenets"], [tome.rhythm, "rhythm"], [tome.recognition, "rec"]] as const) {
    add("Guides", section.title, "/tome#" + id + "Title", section.items.map((item) => item.title).join(" · "));
  }
  add("Guides", tome.etiquette.title, "/tome#etiquetteTitle", tome.etiquette.blocks.map((block) => block.title).join(" · "));
  for (const item of notices.items) add("Announcements", item.title, "/announcements#notice-" + item.id, item.date);
  for (const item of websiteEventCardsFromSchedule(publicGuildSchedule)) {
    add("Events", item.title, "/events#event-" + item.id,
      [formatPublicDate(new Date(item.date)), item.timeText, item.timezone].join(" · "));
  }
  if (await isMemberPerksPreviewEnabled()) {
    const { reviewOffers, reviewBundles } = await import("@/lib/member-perks/jade-expansion");
    add("Pages", "Mochi Cakes", "/perks");
    add("Pages", "Rewards", "/perks/rewards");
    add("Guides", "Earn Mochi Cakes", "/perks/how-it-works");
    for (const item of [...reviewOffers, ...reviewBundles]) {
      const kind = "members" in item ? "Bundle" : equipmentSlots.find(({ slot }) => slot === item.slot)?.category;
      add("Rewards", item.name, "/perks/rewards/" + item.id, [kind, item.rarity, item.cost === 0 ? "Free" : item.cost + " Cakes"].join(" · "));
    }
  }
  const originals = gallery.albums.flatMap((album) => album.items);
  const result = await feed;
  const approved = result.ok && result.origin && result.data?.submissions.length
    ? await publishedImages(originals, result.data.submissions, result.origin)
    : [];
  rows.push(...galleryEntries(originals, approved));
  const labels = new Set(rows.flatMap(({ section, title }) => [section, title]));
  const aliases = new Map<string, string[]>();
  for (const locale of locales) {
    for (const [key, translation] of dictionary(locale)) {
      if (labels.has(key) && translation !== key) aliases.set(key, [...(aliases.get(key) ?? []), translation]);
    }
  }
  return { rows, aliases, galleryUnavailable: !result.ok };
}
