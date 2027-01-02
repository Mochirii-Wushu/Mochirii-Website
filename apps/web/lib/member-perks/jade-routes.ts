import type { JadePavilionView } from "@/components/jade-pavilion/JadePavilionExperience";
import { reviewById, bundleById } from "./jade-expansion";

export type JadeRoute = { view: JadePavilionView | { page: "profile" }; title: string };

export function findJadePavilionRoute(segments: readonly string[]): JadeRoute | null {
  if (segments.some((segment) => segment.includes("/"))) return null;
  const path = segments.join("/");

  switch (path) {
    case "perks": return { view: { page: "hub" }, title: "Jade Pavilion" };
    case "perks/rewards": return { view: { page: "rewards" }, title: "Rewards" };
    case "perks/how-it-works": return { view: { page: "how-it-works" }, title: "Earn Mochi Cakes" };
    case "account/collection": return { view: { page: "collection" }, title: "Your Collection" };
    case "account/profile": return { view: { page: "profile" }, title: "Member profile" };
  }

  const [prefix, page, id] = segments;
  if (segments.length !== 3 || page !== "rewards") return null;
  if (prefix !== "perks") return null;
  const offer = reviewById.get(id) ?? bundleById.get(id);
  if (!offer) return null;
  return { view: { page: "detail", rewardId: offer.id }, title: offer.name };
}
