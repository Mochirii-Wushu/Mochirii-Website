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
  return {
    title: route.title + " | Mōchirīī",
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
