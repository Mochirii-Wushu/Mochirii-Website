import type { StaticImageData } from "next/image";
import teaToast from "@/review-assets/jade-pavilion/mochirii-tea-toast-v1.webp";
import riceStamp from "@/review-assets/jade-pavilion/mochirii-rice-stamp-v1.webp";
import lotusWave from "@/review-assets/jade-pavilion/mochirii-lotus-hello-wave-v1.webp";
import lotusThanks from "@/review-assets/jade-pavilion/mochirii-lotus-hello-thanks-v1.webp";
import lotusCheer from "@/review-assets/jade-pavilion/mochirii-lotus-hello-cheer-v1.webp";
import bambooGuard from "@/review-assets/jade-pavilion/mochirii-bamboo-guard-v1.webp";
import cakesMark from "@/review-assets/jade-pavilion/mochirii-mochi-cakes-mark-v1.webp";
import lanternGuide from "@/review-assets/jade-pavilion/mochirii-lantern-guide-v1.webp";
import plumWink from "@/review-assets/jade-pavilion/mochirii-plum-wink-v1.webp";
import scrollScribe from "@/review-assets/jade-pavilion/mochirii-scroll-scribe-v1.webp";
import moonNap from "@/review-assets/jade-pavilion/mochirii-moon-nap-v1.webp";
import bambooBow from "@/review-assets/jade-pavilion/mochirii-bamboo-bow-v1.webp";
import lotusSplash from "@/review-assets/jade-pavilion/mochirii-lotus-splash-v1.webp";
import cloudHop from "@/review-assets/jade-pavilion/mochirii-cloud-hop-v1.webp";
import peachBlush from "@/review-assets/jade-pavilion/mochirii-peach-blush-v1.webp";
import riceRain from "@/review-assets/jade-pavilion/mochirii-rice-rain-v1.webp";
import pavilionHello from "@/review-assets/jade-pavilion/mochirii-pavilion-hello-v1.webp";
import jadeFan from "@/review-assets/jade-pavilion/mochirii-jade-fan-v1.webp";
import jadeGateway from "@/review-assets/jade-pavilion/mochirii-jade-gateway-v1.webp";
import lanternLoop from "@/review-assets/jade-pavilion/mochirii-lantern-loop-v1.webp";
import plumCrescent from "@/review-assets/jade-pavilion/mochirii-plum-crescent-v1.webp";
import cloudTerrace from "@/review-assets/jade-pavilion/mochirii-cloud-terrace-v1.webp";
import amberSeal from "@/review-assets/jade-pavilion/mochirii-amber-seal-v1.webp";
import crescentWatchWide from "@/review-assets/jade-pavilion/mochirii-crescent-watch-wide-v1.webp";
import crescentWatchSquare from "@/review-assets/jade-pavilion/mochirii-crescent-watch-square-v1.webp";
import jadeCrossing from "@/review-assets/jade-pavilion/mochirii-jade-crossing-v1.webp";
import plumRidge from "@/review-assets/jade-pavilion/mochirii-plum-ridge-v1.webp";
import lanternQuay from "@/review-assets/jade-pavilion/mochirii-lantern-quay-v1.webp";
import lilacMoonfall from "@/review-assets/jade-pavilion/mochirii-lilac-moonfall-v1.webp";
import jadeSignature from "@/review-assets/jade-pavilion/mochirii-jade-signature-v1.webp";
import plumSignature from "@/review-assets/jade-pavilion/mochirii-plum-signature-v1.webp";
import amberSignature from "@/review-assets/jade-pavilion/mochirii-amber-signature-v1.webp";
import lilacSignature from "@/review-assets/jade-pavilion/mochirii-lilac-signature-v1.webp";
import type { JadeRewardId } from "./jade-offers";
import { reviewOffers, type ReviewOffer } from "./jade-expansion";
import scenes from "@/review-assets/jade-expansion/scenes.json";
import fonts from "@/review-assets/jade-expansion/fonts/manifest.json";
import { collectionImages } from "@/review-assets/river-court/images";
import collectionArt from "@/review-assets/river-court/offers.json";
import { images } from "@/review-assets/jade-expansion/images";

export type JadeArt = {
  name: string;
  image: StaticImageData;
  alt: string;
  crop?: "wide" | "square";
  sources?: StaticImageData[];
};

export type JadeNameStyle = "jade" | "plum" | "amber" | "lilac";
type JadeArtwork = { description: string; art: JadeArt[]; nameStyle?: JadeNameStyle };

const artwork: Record<JadeRewardId, JadeArtwork> = {
  "tea-toast": {
    description: "A starter sticker of a mochi holding a jade teacup.",
    art: [{ name: "Tea Toast", image: teaToast, alt: "Mochi holding a jade teacup." }],
  },
  "rice-stamp": {
    description: "A round jade badge for your profile card.",
    art: [{ name: "Rice Stamp", image: riceStamp, alt: "Round jade rice seal." }],
  },
  "lotus-hello": {
    description: "Wave, Thanks and Cheer fill all three sticker slots.",
    art: [
      { name: "Wave", image: lotusWave, alt: "Mochi mascot waving from a lotus." },
      { name: "Thanks", image: lotusThanks, alt: "Mochi mascot thanking a member." },
      { name: "Cheer", image: lotusCheer, alt: "Mochi mascot cheering." },
    ],
  },
  "bamboo-guard": {
    description: "Jade bamboo leaves frame your avatar.",
    art: [{ name: "Bamboo Guard", image: bambooGuard, alt: "Jade bamboo frame with a transparent centre." }],
  },
  "lantern-guide": {
    description: "A mochi raises an amber lantern.",
    art: [{ name: "Lantern Guide", image: lanternGuide, alt: "Mochi raising an amber lantern." }],
  },
  "plum-wink": {
    description: "A winking mochi holds a plum blossom.",
    art: [{ name: "Plum Wink", image: plumWink, alt: "Winking mochi with a plum blossom." }],
  },
  "scroll-scribe": {
    description: "A mochi presents a tied scroll.",
    art: [{ name: "Scroll Scribe", image: scrollScribe, alt: "Mochi presenting a tied scroll." }],
  },
  "moon-nap": {
    description: "A mochi naps beneath a crescent moon.",
    art: [{ name: "Moon Nap", image: moonNap, alt: "Sleeping mochi under a crescent." }],
  },
  "bamboo-bow": {
    description: "A mochi bows beside a bamboo sprig.",
    art: [{ name: "Bamboo Bow", image: bambooBow, alt: "Bowing mochi beside a bamboo sprig." }],
  },
  "lotus-splash": {
    description: "A smiling mochi sits among lotus petals.",
    art: [{ name: "Lotus Splash", image: lotusSplash, alt: "Smiling mochi amid lotus petals." }],
  },
  "cloud-hop": {
    description: "A grinning mochi leaps above a cloud.",
    art: [{ name: "Cloud Hop", image: cloudHop, alt: "Grinning mochi leaping above a cloud." }],
  },
  "peach-blush": {
    description: "A blushing mochi holds a peach.",
    art: [{ name: "Peach Blush", image: peachBlush, alt: "Blushing mochi holding a peach." }],
  },
  "rice-rain": {
    description: "A mochi watches rice grains fall.",
    art: [{ name: "Rice Rain", image: riceRain, alt: "Mochi with falling rice grains." }],
  },
  "pavilion-hello": {
    description: "A mochi peeks over a pavilion rail.",
    art: [{ name: "Pavilion Hello", image: pavilionHello, alt: "Mochi peeking over a pavilion rail." }],
  },
  "jade-fan": {
    description: "A mochi peeks from behind a jade fan.",
    art: [{ name: "Jade Fan", image: jadeFan, alt: "Mochi behind an open jade fan." }],
  },
  "jade-gateway": {
    description: "A round jade gate frames your avatar.",
    art: [{ name: "Jade Gateway", image: jadeGateway, alt: "Jade Gateway circular profile border with clear center." }],
  },
  "lantern-loop": {
    description: "Red lanterns hang from a gold ring around your avatar.",
    art: [{ name: "Lantern Loop", image: lanternLoop, alt: "Lantern Loop circular profile border with clear center." }],
  },
  "plum-crescent": {
    description: "A plum blossom and crescent frame your avatar.",
    art: [{ name: "Plum Crescent", image: plumCrescent, alt: "Plum Crescent circular profile border with clear center." }],
  },
  "cloud-terrace": {
    description: "Lilac clouds circle your avatar.",
    art: [{ name: "Cloud Terrace", image: cloudTerrace, alt: "Cloud Terrace circular profile border with clear center." }],
  },
  "amber-seal": {
    description: "An amber seal frames your avatar.",
    art: [{ name: "Amber Seal", image: amberSeal, alt: "Amber Seal circular profile border with clear center." }],
  },
  "crescent-watch": {
    description: "A crescent over jade mountains. The wide banner and square crop come together.",
    art: [
        { name: "Crescent Watch", image: crescentWatchWide, alt: "Crescent over jade mountains.", crop: "wide" },
        { name: "Square crop", image: crescentWatchSquare, alt: "Square composition of Crescent Watch.", crop: "square" },
    ],
  },
  "jade-crossing": {
    description: "A jade mountain landscape for your profile banner.",
    art: [{ name: "Jade Crossing", image: jadeCrossing, alt: "Jade Crossing, a layered Jianghu-inspired Mōchirīī landscape." }],
  },
  "plum-ridge": {
    description: "A plum-hued ridge for your profile banner.",
    art: [{ name: "Plum Ridge", image: plumRidge, alt: "Plum Ridge, a layered Jianghu-inspired Mōchirīī landscape." }],
  },
  "lantern-quay": {
    description: "A lantern-lit quay for your profile banner.",
    art: [{ name: "Lantern Quay", image: lanternQuay, alt: "Lantern Quay, a layered Jianghu-inspired Mōchirīī landscape." }],
  },
  "lilac-moonfall": {
    description: "A lilac moonlit landscape for your profile banner.",
    art: [{ name: "Lilac Moonfall", image: lilacMoonfall, alt: "Lilac Moonfall, a layered Jianghu-inspired Mōchirīī landscape." }],
  },
  "tea-terrace": {
    description: "Tea terraces curve below a red-roofed pavilion and a steaming bowl of matcha.",
    art: [{ name: "Tea Terrace", image: collectionImages["tea-terrace"].at(-1)!, sources: collectionImages["tea-terrace"],
      alt: "A bowl of matcha in front of stepped tea fields and a red-roofed pavilion." }],
  },
  "jade-signature": {
    description: "A jade nameplate and matching highlight for your profile name.",
    nameStyle: "jade",
    art: [{ name: "Jade Signature", image: jadeSignature, alt: "Jade Signature decorative plate, with profile name rendered separately." }],
  },
  "plum-signature": {
    description: "A plum nameplate and matching highlight for your profile name.",
    nameStyle: "plum",
    art: [{ name: "Plum Signature", image: plumSignature, alt: "Plum Signature decorative plate, with profile name rendered separately." }],
  },
  "amber-signature": {
    description: "An amber nameplate and matching highlight for your profile name.",
    nameStyle: "amber",
    art: [{ name: "Amber Signature", image: amberSignature, alt: "Amber Signature decorative plate, with profile name rendered separately." }],
  },
  "lilac-signature": {
    description: "A lilac nameplate and matching highlight for your profile name.",
    nameStyle: "lilac",
    art: [{ name: "Lilac Signature", image: lilacSignature, alt: "Lilac Signature decorative plate, with profile name rendered separately." }],
  },
};

export type CatalogueItem = ReviewOffer & JadeArtwork;
const courtById = new Map(collectionArt.map((item) => [item.id, item.description]));
const scenesById = new Map(scenes.map((scene) => [scene.id, scene]));
const fontsById = new Map(fonts.map((font) => [font.id, font.group]));
const fontLabels: Record<string, string> = { display: "display", sans: "sans serif", serif: "serif" };

function letteringDescription(offer: ReviewOffer) {
  if (offer.color) return `${offer.name} colours your name on light and dark profiles.`;
  if (offer.effect) {
    const motif = offer.name.split(" ")[0];
    const effect = offer.effect.style;
    if (effect === "outline") return `A ${motif.toLowerCase()} symbol and a double underline frame your name.`;
    if (effect === "drift") return `A ${motif.toLowerCase()} symbol rises beside your name.`;
    return `A ${motif.toLowerCase()} symbol and a glow highlight your name.`;
  }
  const group = fontsById.get(offer.id);
  return group ? `${offer.name} sets your name in ${fontLabels[group]} lettering.` : `${offer.name} changes your name’s lettering.`;
}

export const jadeCatalogue: CatalogueItem[] = reviewOffers.map((offer) => {
  const original = artwork[offer.id as JadeRewardId];
  if (original) return { ...offer, ...original };
  const description = courtById.get(offer.id);
  if (description) {
    const sources = collectionImages[offer.id];
    return { ...offer, description, art: sources ? [
      { name: offer.name, image: sources[sources.length - 1], alt: description, sources },
    ] : [] };
  }
  const scene = scenesById.get(offer.id);
  if (scene) {
    const sources = images[scene.id];
    const alt = scene.alt.replace("calm water", "water").replace("warm gold", "a gold sky");
    return {
      ...offer, description: alt,
      art: [{ name: offer.name, image: sources[2], alt, sources }],
    };
  }
  return { ...offer, description: letteringDescription(offer), art: [] };
});
export const catalogueById = new Map(jadeCatalogue.map((item) => [item.id, item]));

export const jadeCakesMark: JadeArt = {
  name: "Mochi Cakes Mark",
  image: cakesMark,
  alt: "Jade Mochi Cakes emblem.",
};
