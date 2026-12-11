import "./styles/public-content-shared.css";
import "./styles/public-home-seal.css";
import "./styles/public-home-media.css";
import "./styles/public-home-bulletins.css";
import "./styles/public-home-doors.css";
import "./styles/public-home-visual.css";
import "./styles/shell-gallery-media.css";
import "./styles/shell-lightbox.css";
import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import homeData from "@/public/data/home.json";
import galleryData from "@/public/data/gallery.json";
import recruitmentData from "@/public/data/recruitment.json";
import { HomeGallerySpotlight } from "@/components/HomeGallerySpotlight";
import { type GallerySpotlightItem } from "@/components/HomeGalleryLightbox";
import { BodyPageMarker } from "@/components/public-pages/BodyPageMarker";
import { HomeNextEvent } from "@/components/public-pages/HomeNextEvent";
import { SpotlightWinnerTitle } from "@/components/public-pages/SpotlightWinnerTitle";
import { spotlightWinnerName } from "@/components/public-pages/spotlight-content";
import { cleanRoute, publicPath, StaticImage } from "@/components/public-pages/common";
import { formatPublicDate, formatPublicDateTime } from "@/lib/public-date";
import { rafflePublicModel, raffleStatusForView } from "@/lib/raffle/public-view";
import { publicGuildSchedule } from "@/lib/events/public-schedule";
import { DISCORD_INVITE_URL, SITE_ORIGIN, SOCIAL_HOST } from "@/lib/public-urls";
import { SITE_DESCRIPTION, SITE_LANGUAGE } from "@/lib/site-metadata";
import { getCurrentSpotlightWinner } from "@/lib/supabase/spotlight";

export const dynamic = "force-dynamic";

type HomeData = typeof homeData;
type GalleryData = typeof galleryData;
type Bulletin = HomeData["bulletins"][number];
type DoorTile = HomeData["tiles"][number];
type GalleryAlbumItem = GalleryData["albums"][number]["items"][number];

const homeGalleryPresentation = new Map<string, { alt: string; accessibleLabel: string }>([
  ["shot-01", {
    alt: "Character standing among pink flowers",
    accessibleLabel: "Open screenshot of a character standing among pink flowers",
  }],
  ["shot-02", {
    alt: "Armored character during combat",
    accessibleLabel: "Open screenshot of an armored character during combat",
  }],
  ["shot-03", {
    alt: "White-robed character using an emote",
    accessibleLabel: "Open screenshot of a white-robed character using an emote",
  }],
  ["shot-04", {
    alt: "Party facing a horned enemy in a cave",
    accessibleLabel: "Open screenshot of a party facing a horned enemy in a cave",
  }],
]);

const organizationId = `${SITE_ORIGIN}/#organization`;
const websiteId = `${SITE_ORIGIN}/#website`;
const homeStructuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": websiteId,
      url: `${SITE_ORIGIN}/`,
      name: "Mōchirīī",
      alternateName: "Mōchī",
      description: SITE_DESCRIPTION,
      inLanguage: SITE_LANGUAGE,
      publisher: { "@id": organizationId },
    },
    {
      "@type": "Organization",
      "@id": organizationId,
      url: `${SITE_ORIGIN}/`,
      name: "Mōchirīī",
      alternateName: "Mōchī",
      logo: {
        "@type": "ImageObject",
        url: `${SITE_ORIGIN}/assets/img/brand/social-card.png`,
      },
      areaServed: "Asia Pacific",
      sameAs: [SOCIAL_HOST],
    },
  ],
};

function serializeJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

async function OptionalBirthdaySplash({
  config,
}: {
  config: HomeData["celebrationSplash"];
}) {
  if (config.enabled !== true) return null;

  const { HomeBirthdaySplash } = await import("@/components/HomeBirthdaySplash");
  return <HomeBirthdaySplash config={config} />;
}

function cleanLabel(value: unknown) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function optionalText(record: object, key: string) {
  const value = (record as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

function formatDate(value: unknown, timeZone = "UTC") {
  const raw = String(value ?? "").trim();
  if (!raw) return "";

  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z` : raw);
  if (Number.isNaN(date.valueOf())) return raw;

  return formatPublicDate(date, timeZone);
}

function recruitmentPresentation(value: unknown) {
  const state = cleanLabel(value).toLowerCase();
  if (state === "open") return { badge: "", paused: false };
  if (state === "limited") return { badge: "Recruitment is limited.", paused: false };
  return { badge: "Recruitment is paused.", paused: true };
}

function spotlightRecognition(
  spotlight: HomeData["spotlight"],
  winner: Awaited<ReturnType<typeof getCurrentSpotlightWinner>>,
) {
  const winnerName = spotlightWinnerName(winner);
  if (!winnerName || !winner?.monthKey) return null;

  return spotlight.recognitions.find((item) => (
    cleanLabel(item.monthKey) === winner.monthKey
  )) || null;
}

function bulletinPresentation(item: Bulletin) {
  const title = cleanLabel(item.title);

  if (item.type === "raffle") {
    const { programName, publicView } = rafflePublicModel;
    if (publicView.cycleStatus === "inactive") {
      return {
        label: "Raffle archive",
        date: "",
        title: "No raffle is open.",
        cta: "View raffle history",
      };
    }

    const closingTime = publicView.cycleStatus === "open" && publicView.closesAt
      ? formatPublicDateTime(new Date(publicView.closesAt), publicView.timezone)
      : "";
    return {
      label: raffleStatusForView(publicView).drawing,
      date: closingTime ? `Closes ${closingTime} (UTC+8)` : "",
      title: programName,
      cta: "View raffle",
    };
  }

  return {
    label: item.type === "announcement" ? "Announcement archive" : "Guild update",
    date: formatDate(item.date),
    title: title || "No update has been posted.",
    cta: item.type === "announcement" ? "View announcements" : "View updates",
  };
}

function pickFeatured(bulletins: Bulletin[]) {
  return bulletins.find((item) => item.pinned === true && cleanLabel(item.type).toLowerCase() === "event")
    || bulletins.find((item) => cleanLabel(item.type).toLowerCase() === "event")
    || null;
}

function normalizeSlug(value: unknown) {
  return cleanLabel(value)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function galleryCategory(item: GalleryAlbumItem) {
  if ("categories" in item && Array.isArray(item.categories)) {
    return normalizeSlug(item.categories[0]);
  }

  return normalizeSlug(item.category);
}

function galleryHref(category: string) {
  return category ? `/gallery?category=${encodeURIComponent(category)}` : "/gallery";
}

function normalizeGalleryItem(
  item: GalleryAlbumItem,
): GallerySpotlightItem & { href: string; addedAt: string } | null {
  const full = publicPath(item.full || item.src);
  const image = publicPath(item.thumb || item.src || item.full);
  if (!full || !image) return null;

  const category = galleryCategory(item);
  const presentation = homeGalleryPresentation.get(cleanLabel(item.id));
  const alt = presentation?.alt || cleanLabel(item.alt || item.caption || "Gallery image");
  const caption = cleanLabel(item.caption);

  return {
    key: cleanLabel(item.id || full || image),
    image,
    full,
    alt,
    caption,
    accessibleLabel: presentation?.accessibleLabel,
    href: galleryHref(category),
    addedAt: cleanLabel(item.galleryAddedAt),
  };
}

function getGallerySpotlightCandidates(data: GalleryData): GallerySpotlightItem[] {
  const seen = new Set<string>();
  return data.albums
    .flatMap((album) => album.items)
    .map((item) => normalizeGalleryItem(item))
    .filter((item): item is GallerySpotlightItem & { href: string; addedAt: string } => Boolean(item))
    .filter((item) => {
      if (seen.has(item.full)) return false;
      seen.add(item.full);
      return true;
    });
}

function getFallbackGallerySpotlightItems(fallback: HomeData["gallery"]): GallerySpotlightItem[] {
  return fallback
    .map((item, index) => ({
      key: `home-gallery-${index}`,
      image: publicPath(item.image),
      full: publicPath(item.full || item.image),
      alt: cleanLabel(item.alt || "Guild screenshot"),
      caption: cleanLabel(optionalText(item, "caption")),
      accessibleLabel: [...homeGalleryPresentation.values()][index]?.accessibleLabel,
    }))
    .filter((item) => item.image && item.full);
}

function SealVerse({ lines }: { lines: string[] }) {
  if (!lines.length) return <>—</>;

  return (
    <>
      {lines.map((line, index) => (
        <Fragment key={line}>
          {line}
          {index < lines.length - 1 ? <br /> : null}
        </Fragment>
      ))}
    </>
  );
}

function BulletinList({ items }: { items: Bulletin[] }) {
  return (
    <div id="bulletinList" className="home-bulletins">
      {items.slice(0, 5).map((item) => {
        const presentation = bulletinPresentation(item);
        return (
          <Link className="home-bulletin" href={cleanRoute(item.href)} key={item.title}>
            <div className="home-bulletin__body">
              <span className="home-eyebrow">{presentation.label}</span>
              <h3 className="home-bulletin__title">{presentation.title}</h3>
              {presentation.date ? <p className="home-bulletin__date">{presentation.date}</p> : null}
              {optionalText(item, "summary") ? (
                <p className="home-summary">{optionalText(item, "summary")}</p>
              ) : null}
              <span className="home-link">{presentation.cta}</span>
            </div>
            <StaticImage
              className="home-bulletin__img"
              src={publicPath(item.image, "/assets/img/bulletins/featured.webp")}
              alt=""
              width={960}
              height={600}
              sizes="128px"
            />
          </Link>
        );
      })}
    </div>
  );
}

function DoorGrid({ tiles }: { tiles: DoorTile[] }) {
  return (
    <ul id="doorsGrid" className="home-doors">
      {tiles.slice(0, 4).map((tile) => (
        <li key={tile.href}>
          <Link className="home-door" href={cleanRoute(tile.href)}>
            <StaticImage
              className="home-door__img"
              src={publicPath(tile.image)}
              alt=""
              width={960}
              height={600}
              sizes="(max-width: 600px) calc(100vw - 32px), (max-width: 900px) 46vw, 280px"
            />
            <div className="home-door__plate">
              <h3 className="home-door__label">{tile.label}</h3>
              <p className="home-door__title">{tile.title}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function Home() {
  const winner = await getCurrentSpotlightWinner();
  const referenceTime = new Date().toISOString();
  const winnerName = spotlightWinnerName(winner);
  const recruitment = recruitmentPresentation(recruitmentData.meta.status);
  const sealVerse = homeData.seal.verse;
  const featured = pickFeatured(homeData.bulletins);
  const secondaryBulletins = homeData.bulletins.filter((item) => cleanLabel(item.type).toLowerCase() !== "event");
  const galleryItems = getGallerySpotlightCandidates(galleryData);
  const fallbackGalleryItems = getFallbackGallerySpotlightItems(homeData.gallery);
  const spotlight = homeData.spotlight;
  const recognition = spotlightRecognition(spotlight, winner);
  const spotlightSummary = recognition?.summary || spotlight.summary;
  const spotlightCta = winnerName
    ? "Read this month’s Spotlight"
    : "View Member Spotlight";

  return (
    <>
      <script
        id="home-structured-data"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(homeStructuredData) }}
      />
      <BodyPageMarker page="home" />
      <OptionalBirthdaySplash config={homeData.celebrationSplash} />
      <main className="page-main home-main" id="main">
        <div className="home-wallpaper" aria-hidden="true">
          <Image
            src="/assets/bg/wuxia-bg.webp"
            alt=""
            fill
            sizes="100vw"
            loading="eager"
            fetchPriority="low"
          />
        </div>
        <div className="container">
          <header className="home-masthead" aria-labelledby="homeHeading">
            <div className="home-intro">
              <h1 className="display-title" id="homeHeading">Mōchirīī</h1>
              <p id="heroDescriptor">{homeData.hero.descriptor[0]}</p>
              <div className="hero-cta-row">
                {recruitment.paused ? (
                  <Link className="hero-cta hero-cta--primary" href="/recruitment">
                    View recruitment status
                  </Link>
                ) : (
                  <a
                    className="hero-cta hero-cta--primary"
                    href={DISCORD_INVITE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Join on Discord
                  </a>
                )}
                <Link className="hero-cta" href="/join">
                  Joining Guide
                </Link>
              </div>
              {recruitment.badge ? <p className="home-recruitment-status">{recruitment.badge}</p> : null}
            </div>
            <div className="home-landscape">
              <StaticImage
                id="heroImage"
                src={publicPath(homeData.hero.image, "/assets/img/hero/hero.webp")}
                alt=""
                width="1536"
                height="1024"
                priority
                sizes="(max-width: 760px) calc(100vw - 32px), (max-width: 1200px) 58vw, 700px"
              />
            </div>
          </header>

          <section className="home-section" aria-labelledby="homeUpdatesHeading">
            <h2 className="section-title" id="homeUpdatesHeading">Guild Updates</h2>
            <div className="home-updates">
              <Link id="featuredBulletin" className="home-featured" href="/events">
                <StaticImage
                  id="featuredBulletinImage"
                  src={publicPath(featured?.image, "/assets/img/bulletins/featured.webp")}
                  alt=""
                  className="home-featured__img"
                  width={1280}
                  height={720}
                  sizes="(max-width: 760px) calc(100vw - 32px), (max-width: 1200px) 58vw, 700px"
                />
                <div className="home-featured__body" aria-live="polite" aria-atomic="true">
                  <HomeNextEvent referenceTime={referenceTime} scheduleData={publicGuildSchedule}>
                    <span className="home-link">View All Events</span>
                  </HomeNextEvent>
                </div>
              </Link>
              <BulletinList items={secondaryBulletins} />
            </div>
          </section>

          <section className="home-section" aria-labelledby="homeGuideHeading">
            <h2 className="section-title" id="homeGuideHeading">Guild Guide</h2>
            <DoorGrid tiles={homeData.tiles} />
          </section>

          <section className="home-section" aria-labelledby="homeSpotlightHeading">
            <h2 className="section-title" id="homeSpotlightHeading">Member Spotlight</h2>
            <Link id="spotlightCard" className="home-spotlight" href={cleanRoute(spotlight.href)}>
              <StaticImage
                id="spotlightImage"
                src={publicPath(spotlight.image, "/assets/img/featured/spotlight.webp")}
                alt=""
                className="home-spotlight__img"
                width={1536}
                height={1024}
                sizes="(max-width: 760px) calc(100vw - 32px), (max-width: 1200px) 58vw, 700px"
              />
              <div className="home-spotlight__plate">
                <h3 id="spotlightTitle" className="home-title">
                  <SpotlightWinnerTitle fallbackTitle="No member is listed for this month" template="home" winner={winner} />
                </h3>
                <p id="spotlightSummary" className="home-summary">
                  {winnerName ? spotlightSummary : spotlight.fallbackIntro}
                </p>
                <span className="home-link">{spotlightCta}</span>
              </div>
            </Link>
          </section>

          <section className="home-section" aria-labelledby="homeGalleryHeading">
            <div className="home-section-header">
              <div>
                <h2 className="section-title" id="homeGalleryHeading">Guild Gallery</h2>
                <p id="galleryIntro">{homeData.copy.galleryIntro}</p>
              </div>
              <Link className="hero-cta" href="/gallery">
                Browse gallery
              </Link>
            </div>
            <HomeGallerySpotlight candidates={galleryItems} fallbackItems={fallbackGalleryItems} />
          </section>

          <section className="home-section home-guild-seal" aria-labelledby="sealTitle">
            <StaticImage
              id="sealImage"
              src={publicPath(homeData.seal.image, "/assets/img/brand/emblem.webp")}
              alt={cleanLabel(homeData.seal.imageAlt || "Mōchirīī guild seal")}
              width="1024"
              height="1024"
              sizes="(max-width: 640px) 96px, 132px"
            />
            <div>
              <h2 className="section-title" id="sealTitle">{homeData.seal.title}</h2>
              <p id="sealVerse" className="home-seal-verse">
                <SealVerse lines={sealVerse} />
              </p>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
