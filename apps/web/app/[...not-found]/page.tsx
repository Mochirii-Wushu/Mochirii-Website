import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findJadePavilionRoute } from "@/lib/member-perks/jade-routes";
import { isMemberPerksPreviewEnabled } from "@/lib/member-perks/preview";

const notFoundMetadata: Metadata = {
  title: "Page not found | Mōchirīī",
  description: "We couldn't find this page.",
  alternates: { canonical: null },
};

type RouteProps = { params: Promise<{ "not-found": string[] }> };

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const route = findJadePavilionRoute((await params)["not-found"]);
  if (!route || !(await isMemberPerksPreviewEnabled())) return notFoundMetadata;
  const descriptions = {
    hub: "Discover Mochi Cakes and featured profile rewards in Jade Pavilion.",
    rewards: "Browse profile rewards and sets by style, ownership and Mochi Cake cost.",
    "how-it-works": "Check how to earn Mochi Cakes, contribution rules and allowance resets.",
    collection: "View your rewards, equipped styles and Mochi Cakes history.",
    profile: "Preview your guild profile and choose what to share with verified members.",
    detail: `Preview ${route.title} and check what it includes before redeeming Mochi Cakes.`,
  };
  return {
    title: route.title + " | Mōchirīī",
    description: descriptions[route.view.page],
    openGraph: null,
    twitter: null,
    robots: { index: false, follow: false },
    alternates: { canonical: null },
  };
}

export default async function CatchAllNotFound({ params }: RouteProps) {
  const route = findJadePavilionRoute((await params)["not-found"]);
  if (!route || !(await isMemberPerksPreviewEnabled())) notFound();
  const { renderJadePavilion } = await import("@/components/member-perks/render");
  return renderJadePavilion(route);
}
