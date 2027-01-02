import type { EquipmentSlot, JadeAccount } from "../jade-pavilion/types";
import { jadeOffers, type JadeEquipmentSlot } from "./jade-offers.ts";
import court from "../../review-assets/river-court/offers.json" with { type: "json" };
import scripts from "../../review-assets/language/manifest.json" with { type: "json" };
import scenes from "../../review-assets/jade-expansion/scenes.json" with { type: "json" };
import fonts from "../../review-assets/jade-expansion/fonts/manifest.json" with { type: "json" };

export type ReviewSlot = JadeEquipmentSlot | "row" | "plate" | "color" | "font" | "effect";
export type Rarity = "Common" | "Rare" | "Epic" | "Mythic";
export type ReviewOffer = {
  id: string;
  name: string;
  slot: ReviewSlot;
  cost: number;
  version: string;
  rarity: Rarity;
  collection?: string;
  set?: string;
  sample?: string;
  color?: { light: string; dark: string };
  effect?: { symbol: string; ink: string; style: string };
};

// Prices and tiers below belong exclusively to the fictional preview wallet.
const tiers = ["Common", "Rare", "Epic", "Mythic"] as const;
const sampleCost = [5, 10, 15, 20];
const originals: ReviewOffer[] = jadeOffers.map((item) => ({
  ...item,
  rarity: item.cost < 10 ? "Common" : item.cost < 25 ? "Rare" : item.cost < 40 ? "Epic" : "Mythic",
}));

const palettes = [
  ["Jade", "Emerald", "Bamboo", "Mint", "Pine", "Lotus Leaf"],
  ["Lotus", "Peony", "Rose", "Petal", "Peach", "Camellia"],
  ["Amber", "Honey", "Lantern", "Gold", "Tea", "Caramel"],
  ["Plum", "Orchid", "Lilac", "Wisteria", "Iris", "Mulberry"],
  ["Sky", "Cobalt", "Cloud", "Rain", "Glacier", "Moonstone"],
  ["Coral", "Ginger", "Apricot", "Persimmon", "Sunrise", "Cinnamon"],
  ["Aqua", "Koi", "Lagoon", "Sea Glass", "Willow", "River"],
  ["Cherry", "Garnet", "Cinnabar", "Pomegranate", "Ruby", "Maple"],
  ["Ink", "Silver", "Slate", "Pearl", "Mist"],
];
const hues = [148, 332, 37, 277, 215, 19, 184, 354, 230];

function nameColors(): ReviewOffer[] {
  return palettes.flatMap((swatches, index) => swatches.map((name, position) => {
    const hue = hues[index] + position * 4;
    const saturation = index === 8 ? 8 + position * 4 : 38 + position * 8;
    const tier = position % 4;
    return {
      id: "color-" + name.toLowerCase().replaceAll(" ", "-"),
      name: name + " Ink",
      slot: "color",
      version: "1.0",
      rarity: tiers[tier],
      cost: sampleCost[tier],
      color: {
        light: "hsl(" + hue + " " + saturation + "% " + (18 + position) + "%)",
        dark: "hsl(" + hue + " " + saturation + "% " + (84 + position) + "%)",
      },
    };
  }));
}

const motifs = [
  ["Lotus", "✿", "pink"], ["Jade", "◆", "jade"], ["Crescent", "☾", "lilac"],
  ["Cloud", "☁", "ivory"], ["Rain", "⋮", "blue"], ["Sword", "†", "ivory"],
  ["Crane", "⌁", "blue"], ["Temple", "⌂", "gold"], ["Lantern", "◈", "gold"],
  ["Plum", "❀", "pink"], ["Ember", "✹", "orange"], ["Phoenix", "✧", "orange"],
  ["Koi", "⋈", "orange"], ["Bamboo", "╱", "jade"], ["Tea", "♨", "gold"],
  ["Frost", "❄", "blue"], ["Rice", "◌", "ivory"], ["Silk", "∿", "pink"],
  ["Seal", "▣", "plum"], ["Comet", "✦", "lilac"], ["Fan", "◒", "plum"],
  ["Pearl", "○", "ivory"], ["Star", "★", "gold"],
] as const;
const treatments = ["Outline", "Glow", "Drift"] as const;

function nameEffects(): ReviewOffer[] {
  return motifs.flatMap(([name, symbol, ink], index) => treatments.map((style, position) => {
    const tier = (index + position) % 4;
    return {
      id: "effect-" + name.toLowerCase() + "-" + style.toLowerCase(),
      name: name + " " + style,
      slot: "effect",
      version: "1.0",
      rarity: tiers[tier],
      cost: sampleCost[tier],
      effect: { symbol, ink, style: style.toLowerCase() },
    };
  }));
}

const illustrated: ReviewOffer[] = scenes.map(({ id, name, kind }, index) => ({
  id, name, slot: kind as ReviewSlot, version: "1.0",
  rarity: tiers[index % 4], cost: sampleCost[index % 4],
}));
const lettering: ReviewOffer[] = fonts.map(({ id, family }, index) => ({
  id, name: family, slot: "font", version: "1.0",
  rarity: tiers[index % 4], cost: sampleCost[index % 4],
}));

const originalOffers = [...originals, ...illustrated, ...nameColors(), ...lettering, ...nameEffects()];
const collections = court as ReviewOffer[];
const scriptOffers = scripts.map(({ id, family, sample }): ReviewOffer => ({
  id, name: family, sample, slot: "font", version: "1.0", rarity: "Rare", cost: 10,
}));
export const reviewOffers = [...originalOffers, ...collections, ...scriptOffers];
export const reviewById = new Map(reviewOffers.map((item) => [item.id, item]));

const themes = [
  ["Lotus", "lotus", "lotus", "lotus", "lotus", 1, "lotus"],
  ["Jade", "jade", "jade", "jade", "jade", 0, "jade"],
  ["Peach", "peach", "petal", "rose", "peach", 1, "plum"],
  ["Bamboo", "bamboo", "bamboo", "pine", "bamboo", 0, "bamboo"],
  ["Lantern", "lantern", "lantern", "lantern", "lantern", 2, "lantern"],
  ["Plum", "plum", "sakura", "plum", "plum", 3, "plum"],
  ["Cloud", "cloud", "cloud", "cloud", "cloud", 4, "cloud"],
  ["Koi", "river", "river", "wave", "koi", 6, "koi"],
  ["Crane", "crane", "heron", "crane", "crane", 8, "crane"],
  ["Tea", "tea", "brew", "tea", "tea", 2, "tea"],
  ["Moon", "moon", "moon", "moon", "moon", 3, "crescent"],
  ["Silk", "silk", "sail", "kite", "ribbon", 5, "silk"],
  ["Crescent", "crescent", "comet", "pearl", "star", 4, "star"],
] as const;
const seasons = ["Spring", "Summer", "Autumn", "Winter"];
const groups = ["banner", "row", "plate", "sticker"].map((slot) => originalOffers.filter((item) => item.slot === slot));
const fontsByStyle = originalOffers.filter((item) => item.slot === "font");
const seasonalBundles = seasons.flatMap((season, index) => themes.map(([theme, banner, row, plate, sticker, palette, effect], position) => {
  const number = index * themes.length + position;
  const motifs = [banner, row, plate, sticker];
  const members = groups.map((items, slot) => {
    const matches = items.filter((item) => item.id.includes(motifs[slot]));
    return matches[index % matches.length] ?? items[number % items.length];
  });
  const shade = palettes[palette][index].toLowerCase().replaceAll(" ", "-");
  members.push(reviewById.get("color-" + shade)!, fontsByStyle[number],
    reviewById.get("effect-" + effect + "-" + treatments[index % 3].toLowerCase())!);
  return {
    id: "set-" + season.toLowerCase() + "-" + theme.toLowerCase(),
    name: season + " " + theme,
    members,
    rarity: tiers[number % 4],
    cost: members.reduce((total, item) => total + item.cost, 0),
  };
}));
export const collectionSets = Array.from(new Set(court.map((item) => item.set)), (id) => {
  const members = collections.filter((item) => item.set === id);
  return { id, name: members[0].collection!, members, rarity: "Epic" as const,
    cost: members.reduce((total, item) => total + item.cost, 0) };
});
export const reviewBundles = [...seasonalBundles, ...collectionSets];
export const bundleById = new Map(reviewBundles.map((item) => [item.id, item]));
export const stickerSlots = ["sticker", "sticker-2", "sticker-3"] as const;
export const reviewSlots: readonly ReviewSlot[] = ["sticker", "badge", "frame", "banner", "nameplate", "row", "plate", "color", "font", "effect"];
export function missingOffers(id: string, owned: readonly string[]) {
  const offer = reviewById.get(id);
  const items = offer ? [offer] : bundleById.get(id)?.members;
  return items?.filter((item) => !owned.includes(item.id));
}
export function fitsSlot(slot: string, offer: ReviewOffer) {
  return offer.slot === slot || (offer.slot === "sticker" && offer.id !== "lotus-hello" && (slot === "sticker-2" || slot === "sticker-3"));
}

// A sticker already in slot 2 or 3 must be removed there, even if slot 1 is empty.
export function rewardSlot(equipped: JadeAccount["equipped"], reward: ReviewOffer): EquipmentSlot {
  if (reward.slot !== "sticker" || reward.id === "lotus-hello") return reward.slot;
  return stickerSlots.find(slot => equipped[slot] === reward.id)
    ?? stickerSlots.find(slot => !equipped[slot]) ?? "sticker";
}

// A preview never writes equipment or changes sharing. Mirror the three-slot
// rule here so a preview also shows which stickers would be displaced.
export function previewEquipment(current: JadeAccount["equipped"], slot: EquipmentSlot, id: string) {
  const item = reviewById.get(id);
  if (id && (!item || !fitsSlot(slot, item))) return current;
  const next = { ...current };
  if (item?.slot === "sticker") {
    for (const key of stickerSlots) {
      if (id === "lotus-hello" || next[key] === "lotus-hello" || next[key] === id) delete next[key];
    }
  }
  if (id) next[slot] = id;
  else delete next[slot];
  return next;
}
