import type { Metadata } from "next";
import { SITE_ORIGIN } from "@/lib/public-urls";
import { SITE_OG_LOCALE } from "@/lib/site-metadata";

type PageKey =
  | "join"
  | "ranks"
  | "leaders"
  | "tome"
  | "events"
  | "announcements"
  | "raffle"
  | "gallery"
  | "spotlight"
  | "spotify"
  | "recruitment"
  | "twills"
  | "privacy"
  | "metaDataDeletion"
  | "mochiPets";

const pageMeta: Record<
  PageKey,
  {
    title: string;
    description: string;
    path: string;
    image: string;
  }
> = {
  join: {
    title: "Join Mōchirīī • Where Winds Meet Guild",
    description:
      "Join the Mōchirīī Where Winds Meet guild through Discord. Find the guild rules, onboarding steps, and event schedule.",
    path: "/join",
    image: "/assets/img/join/hero.webp",
  },
  ranks: {
    title: "Mōchirīī Ranks • Where Winds Meet Guild",
    description:
      "See each Mōchirīī rank, how members advance, and which leaders handle questions.",
    path: "/ranks",
    image: "/assets/img/ranks/hero.webp",
  },
  leaders: {
    title: "Mōchirīī Leaders • Where Winds Meet Guild",
    description:
      "Find Mōchirīī leaders and their responsibilities for joining, guild activities, and disputes.",
    path: "/leaders",
    image: "/assets/img/leaders/hero.webp",
  },
  tome: {
    title: "Mōchirīī Tome • Where Winds Meet Guild",
    description:
      "Read the Mōchirīī guild rules for chat, events, disputes, and rank recognition.",
    path: "/tome",
    image: "/assets/img/tome/hero.webp",
  },
  events: {
    title: "Mōchirīī Events • Where Winds Meet Guild",
    description:
      "Check times and RSVP details for Mōchirīī guild runs, training, and gatherings in Where Winds Meet.",
    path: "/events",
    image: "/assets/img/events/hero.webp",
  },
  announcements: {
    title: "Mōchirīī Announcements • Where Winds Meet Guild",
    description:
      "Read Mōchirīī schedule updates, training notices, and other guild announcements.",
    path: "/announcements",
    image: "/assets/img/announcements/hero.webp",
  },
  raffle: {
    title: "Mōchirīī Monthly Raffle",
    description:
      "Monthly Mōchirīī guild drawings, standing entry limits, possible reward types, current and archived rules, and results. No purchase necessary.",
    path: "/raffle",
    image: "/assets/img/raffles/hero.webp",
  },
  gallery: {
    title: "Mōchirīī Gallery • Where Winds Meet Guild",
    description:
      "Browse Mōchirīī screenshots from Where Winds Meet guild runs, gatherings, and landscapes.",
    path: "/gallery",
    image: "/assets/img/gallery/hero.webp",
  },
  spotlight: {
    title: "Mōchirīī Member Spotlight • Where Winds Meet Guild",
    description:
      "See which active Mōchirīī website member was randomly selected for this month’s Spotlight.",
    path: "/spotlight",
    image: "/assets/img/spotlight/hero.webp",
  },
  spotify: {
    title: "Mōchirīī Playlists • Where Winds Meet Guild",
    description:
      "Browse Mōchirīī’s collection of ambient albums, artists, and tracks.",
    path: "/spotify",
    image: "/assets/img/spotify/hero.webp",
  },
  recruitment: {
    title: "Mōchirīī Recruitment • Where Winds Meet Guild",
    description:
      "Read or listen to Twills’s note on how members can recruit players and support newcomers.",
    path: "/recruitment",
    image: "/assets/img/recruitment/hero.webp",
  },
  twills: {
    title: "Twills • Mōchirīī Leader Profile",
    description:
      "Read Twills’s profile and contact details for Mōchirīī guild members.",
    path: "/twills",
    image: "/assets/img/profiles/twills/hero.webp",
  },
  privacy: {
    title: "Privacy • Mōchirīī",
    description: "Website privacy information and contact options for Mōchirīī account and Gallery questions.",
    path: "/privacy",
    image: "/assets/img/gallery/hero.webp",
  },
  metaDataDeletion: {
    title: "Data Deletion Requests • Mōchirīī",
    description: "How to ask Mōchirīī to review deletion of eligible website data it controls.",
    path: "/meta-data-deletion",
    image: "/assets/img/gallery/hero.webp",
  },
  mochiPets: {
    title: "Mochi Pets • Mōchirīī Guild World",
    description:
      "A shared 3D Mōchirīī guild home beyond the Jianghu, bringing members together with a Mochi companion of their own across iPhone and desktop.",
    path: "/games/mochi-pets",
    image: "/assets/img/mochi-pets/gate-arrival.webp",
  },
};

export function metadataFor(page: PageKey): Metadata {
  const meta = pageMeta[page];
  const url = `${SITE_ORIGIN}${meta.path}`;

  return {
    title: meta.title,
    description: meta.description,
    alternates: {
      canonical: meta.path,
    },
    openGraph: {
      type: "website",
      siteName: "Mōchirīī",
      title: meta.title,
      description: meta.description,
      url,
      locale: SITE_OG_LOCALE,
      images: [meta.image],
    },
    twitter: {
      card: "summary_large_image",
      title: meta.title,
      description: meta.description,
      images: [meta.image],
    },
  };
}
