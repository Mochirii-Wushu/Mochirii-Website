import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BodyPageMarker } from "@/components/public-pages/BodyPageMarker";
import { ComingSoon } from "@/components/public-pages/ComingSoon";
import { hostedReview } from "@/lib/public-urls";

export const metadata: Metadata = {
  title: "Forums · Coming Soon · Mōchirīī",
  description: "A place for guild conversations, shared knowledge, and lasting connections.",
  alternates: { canonical: "/forums" },
  robots: { index: false, follow: false },
};

export default function ForumsPage() {
  if (!hostedReview) notFound();

  return (
    <>
      <BodyPageMarker page="forums" />
      <main className="page-main guild-arrival-page" id="main">
        <div className="container">
          <ComingSoon title="Mōchirīī Forums" description="A place for guild conversations, shared knowledge, and lasting connections." />
        </div>
      </main>
    </>
  );
}
