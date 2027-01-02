import "../styles/public-content-shared.css";
import "../styles/member-workflow.css";
import { ComingSoon } from "@/components/public-pages/ComingSoon";
import { hostedReview } from "@/lib/public-urls";
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { BodyPageMarker } from "@/components/public-pages/BodyPageMarker";
import { PageHero } from "@/components/public-pages/common";

const SocialHubPanel = dynamic(() => import("@/components/member-workflow/SocialHubPanel").then(module => module.SocialHubPanel));

export const metadata: Metadata = {
  title: hostedReview ? "Social · Coming Soon · Mōchirīī" : "Mōchirīī Social Access",
  description: hostedReview ? "A place to share moments and stay connected with the guild." : "Verified guild members can continue to Mōchirīī Social.",
  robots: {
    index: false,
    follow: false,
  },
  alternates: {
    canonical: "/social",
  },
};

export default function SocialPage() {
  if (hostedReview) {
    return (
      <>
        <BodyPageMarker page="social" />
        <main className="page-main guild-arrival-page" id="main">
          <div className="container">
            <ComingSoon title="Mōchirīī Social" description="A place to share moments and stay connected with the guild." />
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <BodyPageMarker page="social" />
      <PageHero
        page="social"
        ariaLabel="Guild social hero"
        image="./assets/img/gallery/hero.webp"
        imageAlt="Guild social gallery banner artwork"
        kicker="Guild Social"
        title="Mōchirīī Social"
        center={false}
        intro={<p className="lede">Verified guild members can continue to the private guild social platform.</p>}
      />
      <main className="page-main" id="main">
        <div className="container">
          <SocialHubPanel />
        </div>
      </main>
    </>
  );
}
