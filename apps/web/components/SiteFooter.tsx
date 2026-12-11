import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { OfficialGuildProfiles } from "@/components/OfficialGuildProfiles";
import type { HeaderAuthState } from "@/components/site-header/header-navigation";
import { SpinnerViewerNavLink } from "@/components/site-header/spinner-viewer-nav-link";
import { DISCORD_INVITE_URL, FORUMS_HOST, SOCIAL_HOST } from "@/lib/public-urls";
import { accountWorkflowLinks, shopLink } from "@/lib/site-navigation";

type FooterLink = {
  href: string;
  label: string;
  external?: boolean;
};

const guildLinks = [
  { href: "/", label: "Home" },
  { href: "/spotlight", label: "Spotlight" },
  { href: "/gallery", label: "Gallery" },
  { href: SOCIAL_HOST, label: "Social", external: true },
  { href: FORUMS_HOST, label: "Forums", external: true },
  { href: "/games/mochi-pets", label: "Mochi Pets" },
] satisfies FooterLink[];

const cultureLinks = [
  { href: "/join", label: "Join" },
  { href: "/ranks", label: "Ranks" },
  { href: "/leaders", label: "Leaders" },
  { href: "/tome", label: "Tome" },
  { href: "/spotify", label: "Playlists" },
] satisfies FooterLink[];

const updateLinks = [
  { href: "/announcements", label: "Announcements" },
  { href: "/events", label: "Events" },
  { href: "/raffle", label: "Raffle" },
] satisfies FooterLink[];

function FooterColumn({
  title,
  links,
  children,
}: {
  title: string;
  links: FooterLink[];
  children?: ReactNode;
}) {
  return (
    <div className="footer-col">
      <div className="footer-col-title">{title}</div>
      {links.map((link) => (
        link.external ? (
          <a className="footer-nav" href={link.href} key={`${title}-${link.href}`}>
            {link.label}
          </a>
        ) : (
          <Link className="footer-nav" href={link.href} key={`${title}-${link.href}`}>
            {link.label}
          </Link>
        )
      ))}
      {children}
    </div>
  );
}

const spinnerViewerLink = accountWorkflowLinks.find((item) => item.auth === "spinner-viewer");

export function SiteFooter({
  authState,
  launchSpinnerViewer,
}: {
  authState: HeaderAuthState;
  launchSpinnerViewer: () => Promise<boolean>;
}) {
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer" role="contentinfo">
      <div className="footer-wrap">
        <div className="footer-top">
          <div className="footer-brand">
            <Link className="footer-brand-link" href="/">
              <Image
                className="footer-emblem"
                src="/assets/img/brand/emblem.webp"
                alt=""
                width={56}
                height={56}
                sizes="56px"
              />
              <span className="brand-text">
                <span className="brand-name">Mōchirīī</span>
                <span className="brand-sub">Asia Pacific Guild</span>
              </span>
            </Link>

            <div className="footer-brand-text">
              <p className="footer-desc">
                Mōchirīī is an Asia Pacific Where Winds Meet guild for casual players, guild events, and member projects.
              </p>

              <div className="footer-actions">
                <a
                  className="footer-cta"
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Join Mōchirīī on Discord"
                >
                  Join Mōchirīī<span className="footer-cta-glint" aria-hidden="true" />
                </a>

                <Link className="footer-link" href="/recruitment">
                  View Recruitment
                </Link>
              </div>
            </div>
          </div>

          <div className="footer-cols" aria-label="Footer navigation">
            <FooterColumn title="Guild" links={guildLinks} />
            <FooterColumn title="Culture" links={cultureLinks} />
            <FooterColumn title="Updates" links={updateLinks}>
              {spinnerViewerLink ? (
                <SpinnerViewerNavLink
                  item={spinnerViewerLink}
                  className="footer-nav"
                  hidden={!authState.spinnerViewer}
                  launchSpinnerViewer={launchSpinnerViewer}
                />
              ) : null}
            </FooterColumn>
            <OfficialGuildProfiles placement="footer" />
          </div>
        </div>

        <section className="footer-business" aria-labelledby="footer-business-heading">
          <div>
            <h2 id="footer-business-heading">Mochirii Cosmetics</h2>
            <div className="footer-actions">
              <a className="footer-link" href={shopLink.href}>{shopLink.label}</a>
              <a
                className="footer-link"
                href="https://mochirii.glossgenius.com/book"
                aria-describedby="footer-appointments-note"
                referrerPolicy="no-referrer"
              >
                Mochirii Appointments
              </a>
            </div>
            <p className="footer-desc" id="footer-appointments-note">
              Opens the hosted appointment page. No appointments are currently available.
            </p>
          </div>
          <address className="footer-business-details">
            <div className="footer-business-links">
              <a href="mailto:support@mochirii.com">support@mochirii.com</a>
              <a href="tel:+15032727295">(503) 272-7295</a>
            </div>
            <div>
              <strong>Business mailing address</strong>
              <br />
              Mochirii LLC
              <br />
              5441 S Macadam Ave, Ste N,
              <br />
              Portland, OR 97239, US
            </div>
          </address>
        </section>

        <div className="footer-bottom">
          <div className="footer-meta">
            <span id="copyright-text">© {year} Mōchirīī</span>
            <span className="dot" aria-hidden="true">•</span>
            <span className="footer-dim">Where Winds Meet</span>
          </div>
          <nav className="footer-legal" aria-label="Privacy and data deletion">
            <Link href="/privacy">Privacy</Link>
            <Link href="/meta-data-deletion">Data Deletion</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
