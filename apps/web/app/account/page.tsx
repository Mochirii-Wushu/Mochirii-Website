import { isMemberPerksPreviewConfigured } from "@/lib/member-perks/preview";
import "../styles/public-content-shared.css";
import "../styles/member-workflow.css";
import "../styles/member-account.css";
import "../styles/member-forms.css";
import "../styles/member-gallery-submit.css";
import type { Metadata } from "next";
import { AccountPanel } from "@/components/member-workflow/AccountPanel";
import { isMemberCollectionConfigured, isMemberPerksPreviewEnabled, isMemberProfileConfigured } from "@/lib/member-perks/preview";
import { BodyPageMarker } from "@/components/public-pages/BodyPageMarker";
import { PageHero } from "@/components/public-pages/common";
import { SITE_ORIGIN } from "@/lib/public-urls";
import { SITE_OG_LOCALE } from "@/lib/site-metadata";

export const metadata: Metadata = {
  title: "Mōchirīī Account • Guild Verification",
  description: "View member verification, linked sign-in methods, member status, and safe profile fields for a Mōchirīī website account.",
  robots: {
    index: false,
    follow: true,
  },
  alternates: {
    canonical: "/account",
  },
  openGraph: {
    type: "website",
    siteName: "Mōchirīī",
    title: "Mōchirīī Account • Guild Verification",
    description: "View member verification, linked sign-in methods, member status, and safe profile fields for a Mōchirīī website account.",
    locale: SITE_OG_LOCALE,
    url: `${SITE_ORIGIN}/account`,
    images: ["/assets/img/leaders/panel.webp"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Mōchirīī Account • Guild Verification",
    description: "View member verification, linked sign-in methods, member status, and safe profile fields for a Mōchirīī website account.",
    images: ["/assets/img/leaders/panel.webp"],
  },
};

export default async function AccountPage() {
  const showCompanion = process.env.MOCHIRII_JIANGHU_REVIEW === "1" && !process.env.VERCEL &&
    !process.env.VERCEL_ENV && await isMemberPerksPreviewEnabled();
  const showProfile = isMemberCollectionConfigured() && await isMemberPerksPreviewEnabled();
  const showSample = !showProfile && isMemberPerksPreviewConfigured() && await isMemberPerksPreviewEnabled();
  const MemberProfile = showProfile || showSample
    ? (await import("@/components/jade-pavilion/MemberJadePavilion")).MemberJadePavilion
    : null;
  return (
    <>
      <BodyPageMarker page="account" />
      <PageHero
        page="account"
        ariaLabel="Account hero"
        image="./assets/img/leaders/panel.webp"
        imageAlt="Guild account banner artwork"
        kicker="Guild Account"
        title="Account"
        center={false}
        intro={<p className="lede">Check member verification, review member status, and keep safe profile details current.</p>}
      />
      <main className="page-main" id="main">
        <div className="container">
          {MemberProfile && <MemberProfile profiles={isMemberProfileConfigured()} sample={showSample} />}
          <AccountPanel companion={showCompanion} cakes={showProfile || showSample} profiles={showProfile && isMemberProfileConfigured()}
            sample={showSample} />
        </div>
      </main>
    </>
  );
}
