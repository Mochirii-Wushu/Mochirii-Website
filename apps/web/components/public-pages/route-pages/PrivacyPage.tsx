import Link from "next/link";
import { twitchLiveConfiguration } from "@/lib/twitch-live/configuration";
import homeData from "@/public/data/home.json";
import { BodyPageMarker } from "../BodyPageMarker";
import { BadgeRow, PageHero } from "../common";

const SUPPORT_EMAIL = "support@mochirii.com";

export function PrivacyPage() {
  const streamEnabled = twitchLiveConfiguration() !== null;
  return (
    <>
      <BodyPageMarker page="privacy" />
      <PageHero
        page="privacy"
        ariaLabel="Privacy information hero"
        image="/assets/img/gallery/hero.webp"
        imageAlt="A martial artist viewing illuminated landscape paintings in a lantern-lit corridor"
        kicker="Privacy"
        title="Privacy"
        center={false}
        intro={
          <p className="lede" id="privacyIntro">
            This page summarizes information handled by the Mōchirīī website and provides a contact for privacy
            questions. It does not describe every Mōchirīī service or replace a third-party provider&apos;s notice.
          </p>
        }
        badges={
          <BadgeRow
            id="privacyBadges"
            items={["Website scope", "Privacy contact", "Provider notices remain separate"]}
            label="Privacy information topics"
          />
        }
      />

      <main className="page-main legal-page" id="main">
        <div className="container">
          <nav className="guide-contents" aria-label="Privacy contents">
            <a href="#privacyScopeTitle">Website scope</a>
            <a href="#privacyContactTitle">Questions and requests</a>
            <a href="#privacySpotlightTitle">Monthly member Spotlight</a>
            <a href="#privacyChoicesTitle">Gallery choices and public copies</a>
            {streamEnabled && <a href="#privacyStreamTitle">Watching a live stream</a>}
            <a href="#privacyLimitsTitle">Current limits</a>
          </nav>
          <div className="grid-12 grid-gap">
            <section className="col-8 glass-card glass-card--primary glass-pad" aria-labelledby="privacyScopeTitle">
              <p className="kicker">
                Last updated {streamEnabled ? <time dateTime="2026-10-19">19 Oct 2026</time> : <time dateTime="2026-08-30">30 Aug 2026</time>}
              </p>
              <h2 className="section-title" id="privacyScopeTitle">Website scope</h2>
              <div className="prose-stack">
                <p>
                  You can browse public pages without signing in. Member features use sign-in and guild
                  verification. We use website analytics and performance measurements. External players
                  load only when you choose to use them.
                </p>
                <p>
                  Depending on the feature used, the website can handle account and provider identifiers, profile and
                  guild-role information, session and verification state, Gallery images and submission metadata,
                  moderation records, and separate choices for each sharing destination.
                </p>
                <p>
                  In the member preview, your profile starts private. Sharing it with verified members is optional.
                  Your game UID is self-reported and stays private. Rewards and account setup use sample activity
                  in this preview. They do not change your real balance.
                </p>
              </div>
            </section>

            <aside className="col-4 glass-card glass-card--soft glass-pad" aria-labelledby="privacyContactTitle">
              <h2 className="section-title section-title--sm" id="privacyContactTitle">Questions and requests</h2>
              <p>
                For privacy, correction, withdrawal, or deletion questions about Mōchirīī-held website data, email{" "}
                <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
              </p>
              <p>
                Do not include a password, access token, recovery code, signed media URL, or identity document in the
                initial email.
              </p>
              <div className="hero-cta-row u-mt-18">
                <Link className="hero-cta" href="/meta-data-deletion">Deletion request instructions</Link>
              </div>
            </aside>

            <section className="col-12 glass-card glass-card--soft glass-pad" aria-labelledby="privacySpotlightTitle">
              <h2 className="section-title" id="privacySpotlightTitle">Monthly member Spotlight</h2>
              <p>
                {homeData.copy.spotlightIntro} Selection begins on the first day of the month.
                Only the selected member&apos;s website display name and Spotlight month are published. The
                candidate list, account identifier, and selection audit details remain private.
                For a name correction or withdrawal request, email{" "}
                <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
              </p>
            </section>

            <section className="col-12 glass-card glass-card--soft glass-pad" aria-labelledby="privacyChoicesTitle">
              <h2 className="section-title" id="privacyChoicesTitle">Gallery choices and public copies</h2>
              <div className="legal-grid">
                <section aria-labelledby="privacySharingTitle">
                  <h3 className="section-title section-title--sm" id="privacySharingTitle">Optional sharing</h3>
                  <p>
                    Sharing outside the Gallery is optional and starts off for every destination. Gallery approval
                    does not publish an image elsewhere. You can withdraw permission before sharing.
                  </p>
                </section>
                <section aria-labelledby="privacyDeliveryTitle">
                  <h3 className="section-title section-title--sm" id="privacyDeliveryTitle">Approved Gallery items</h3>
                  <p>
                    Approved images, captions and any displayed credit are public. A media link may expire even
                    while the image remains in the Gallery.
                  </p>
                </section>
              </div>
            </section>

            {streamEnabled && (
              <section className="col-12 glass-card glass-card--soft glass-pad" aria-labelledby="privacyStreamTitle">
                <h2 className="section-title" id="privacyStreamTitle">Watching a live stream</h2>
                <p>
                  When the homepage stream is available, its live-status check does not load Twitch in your browser.
                  Choosing Watch here loads the Twitch player, which connects your browser to Twitch and is subject to{" "}
                  <a href="https://www.twitch.tv/p/en/legal/privacy-notice/" target="_blank" rel="noopener noreferrer">
                    Twitch&apos;s privacy notice
                  </a>. You can instead choose Watch on Twitch to open the channel directly.
                  The live check identifies the broadcast. It does not identify viewers. Close the player at any time.
                  Watching again requires another click if the broadcast changes, the check expires or fails,
                  or you leave, hide or reload this page.
                </p>
              </section>
            )}

            <section className="col-12 glass-card glass-card--primary glass-pad" aria-labelledby="privacyLimitsTitle">
              <h2 className="section-title" id="privacyLimitsTitle">Current limits</h2>
              <p>
                If content has been published or shared outside Mōchirīī, copies may remain outside Mōchirīī&apos;s
                control. Retention depends on the type of record. We cannot guarantee a response deadline.
              </p>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
