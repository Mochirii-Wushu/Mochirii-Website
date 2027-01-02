import type { JadeAccount } from "../jade-pavilion/types";
import type { CatalogueIndex } from "./catalogue-index";

type Reward = CatalogueIndex["rewards"][number];
type Bundle = CatalogueIndex["bundles"][number];
export type Offer = Reward | Bundle;
type RewardState = "Owned" | "Equipped";

export function rewardState(account: JadeAccount | null, reward: Offer): RewardState | undefined {
  if (!account) return;
  const equipped = Object.values(account.equipped);
  const pieces = "members" in reward ? reward.members : [reward];
  if (!pieces.every(item => account.owned.includes(item.id))) return;
  return pieces.every(item => equipped.includes(item.id)) ? "Equipped" : "Owned";
}

function searchKey(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export const tiers = ["Common", "Rare", "Epic", "Mythic"];
export const initialFilters = { series: "all", category: "all", ownership: "all", rarity: "all", query: "", price: "all", sort: "featured" };

export function rewardCost(reward: Offer, account: JadeAccount | null) {
  if (!account || !("members" in reward)) return reward.cost;
  return reward.members.reduce((sum, item) => sum + (account.owned.includes(item.id) ? 0 : item.cost), 0);
}

export function rewardFilter(filters: typeof initialFilters, account: JadeAccount | null, collection: boolean) {
  const { series, category, rarity, ownership, price } = filters;
  const search = searchKey(filters.query);
  return (reward: Offer) => {
    if (series !== "all" && ("slot" in reward ? reward.set : reward.id) !== series) return false;
    if (category !== "all" && category !== "bundle" && (!("slot" in reward) || reward.slot !== category)) return false;
    if (rarity !== "all" && reward.rarity !== rarity) return false;
    if (price !== "all") {
      const cost = rewardCost(reward, account);
      // A complete bundle has no outstanding balance, but it isn't a free offer.
      if (price === "free" && reward.cost !== 0) return false;
      if (price === "over" && cost <= 25) return false;
      if ((price === "10" || price === "25") && cost > Number(price)) return false;
    }
    if (search && !searchKey(reward.name).includes(search) &&
      !("slot" in reward ? searchKey(reward.collection ?? "").includes(search)
        : reward.members.some(item => searchKey(item.name).includes(search)))) return false;
    if (!collection && ownership === "all") return true;
    if (!account) return false;
    const state = rewardState(account, reward);
    if (collection && !state) return false;
    if (ownership === "equipped") return state === "Equipped";
    if (ownership === "unequipped") return state === "Owned";
    if (ownership === "available") return !state && rewardCost(reward, account) <= account.balance;
    if (ownership === "locked") return !state && rewardCost(reward, account) > account.balance;
    if (ownership === "unowned") return !state;
    return Boolean(state);
  };
}
