"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { JadeAccount, JadePavilionResult } from "@/lib/jade-pavilion/types";
import type { CatalogueIndex } from "@/lib/member-perks/catalogue-index";
import { cataloguePageSize } from "@/lib/member-perks/catalogue-page";
import { Artwork, equipmentSlots, RewardPreview } from "./RewardArtwork";
import { useMotionOff, setMotion } from "./motion";

type Reward = CatalogueIndex["rewards"][number];
type Bundle = CatalogueIndex["bundles"][number];
type Offer = Reward | Bundle;
type RewardState = "Owned" | "Equipped";

export const pages = [
  ["/perks", "Jade Pavilion", "hub"],
  ["/perks/rewards", "Rewards", "rewards"],
  ["/perks/how-it-works", "Earn", "how-it-works"],
  ["/account/collection", "Your Collection", "collection"],
] as const;
export function artworkUrl(reward: Offer) {
  return `/perks/rewards/${reward.id}`;
}

export function cakeCount(amount: number) {
  return amount + (amount === 1 ? " Cake" : " Cakes");
}

// Never retain the previous fictional member on a restored page or a session switch.
export function useReviewSession(active?: boolean) {
  useEffect(() => {
    if (!active) return;
    function refresh() {
      document.querySelector<HTMLElement>(".jade-pavilion")?.setAttribute("hidden", "");
      window.location.reload();
    }
    function changed(event: StorageEvent) {
      if (event.key === "mochi-review-change") refresh();
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) refresh();
    }
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", restore);
    };
  }, [active]);
}

export function Price({ amount, mark }: { amount: number; mark: CatalogueIndex["mark"] }) {
  return <span className="jade-price"><Artwork art={mark} decorative sizes="1.25rem" />{amount === 0 ? "Free" : cakeCount(amount)}</span>;
}

export function rewardState(account: JadeAccount | null, reward: Offer): RewardState | undefined {
  if (!account) return;
  const pieces = "members" in reward ? reward.members : [reward];
  if (pieces.every((item) => Object.values(account.equipped).includes(item.id))) return "Equipped";
  if (pieces.every((item) => account.owned.includes(item.id))) return "Owned";
  return undefined;
}

export function OfferCard({ reward, account, index }: { reward: Offer; account: JadeAccount | null; index: CatalogueIndex }) {
  const bundle = "members" in reward;
  const state = rewardState(account, reward);
  const cost = rewardCost(reward, account);
  const shortfall = account ? cost - account.balance : 0;
  return (
    <li className="jade-surface jade-reward">
      <div className="jade-thumbnail"><RewardPreview reward={bundle ? index.rewards.find(item => item.id === reward.members[0].id)! : reward} decorative /></div>
      <div>
        <h3><Link href={artworkUrl(reward)} prefetch={false}>{reward.name}</Link></h3>
        <span className="jade-rarity" data-tier={reward.rarity}>{reward.rarity}</span>
        <p>{bundle ? reward.members.length + " pieces · " + reward.members[0].name : reward.description}</p>
        {!state && <Price amount={cost} mark={index.mark} />}
        {account && <span className="jade-owned">{state ?? (shortfall > 0 ? `Need ${shortfall} more` : "Ready to redeem")}</span>}
        {bundle && !state && cost !== reward.cost && <p>Cost for remaining pieces</p>}
      </div>
    </li>
  );
}

const tiers = ["Common", "Rare", "Epic", "Mythic"];
const initialFilters = { series: "all", category: "all", ownership: "all", rarity: "all", query: "", sort: "featured" };

function rewardCost(reward: Offer, account: JadeAccount | null) {
  if (!account || !("members" in reward)) return reward.cost;
  return reward.members.reduce((sum, item) => sum + (account.owned.includes(item.id) ? 0 : item.cost), 0);
}

export function useRewardFilters(account: JadeAccount | null, initial: CatalogueIndex, collection = false) {
  const [index, setIndex] = useState(initial);
  const [loading, setLoading] = useState<"idle" | "pending" | "failed">("idle");
  const complete = index.rewards.length === index.total;

  // Controls stay mounted while the index loads. The latest input wins, including
  // edits or clears made while a previous request is pending.
  function expand() {
    if (complete || loading === "pending") return;
    setLoading("pending");
    void import("@/lib/member-perks/catalogue-index").then(({ fullIndex }) => {
      setIndex(fullIndex);
      setLoading("idle");
    }).catch(() => setLoading("failed"));
  }
  const [filters, setFilters] = useState(initialFilters);
  const [limit, setLimit] = useState(cataloguePageSize);
  const { series, category, ownership, rarity, query, sort } = filters;
  const search = query.trim().normalize("NFC").toLowerCase();
  const offers: Offer[] = !collection && category === "bundle" ? index.bundles : index.rewards;
  const visible = offers.filter((reward) => {
    if (series !== "all" && ("slot" in reward ? reward.set : reward.id) !== series) return false;
    if (category !== "all" && category !== "bundle" && (!("slot" in reward) || reward.slot !== category)) return false;
    if (rarity !== "all" && reward.rarity !== rarity) return false;
    if (search && !reward.name.toLowerCase().includes(search) &&
      !("slot" in reward ? reward.collection?.toLowerCase().includes(search)
        : reward.members.some(item => item.name.toLowerCase().includes(search)))) return false;
    if (!account || (!collection && ownership === "all")) return true;
    const state = rewardState(account, reward);
    if (collection && !state) return false;
    if (ownership === "equipped") return state === "Equipped";
    if (ownership === "available") return !state && rewardCost(reward, account) <= account.balance;
    if (ownership === "unowned") return !state;
    return Boolean(state);
  });
  if (sort === "name") visible.sort((a, b) => a.name.localeCompare(b.name, "en"));
  if (sort === "price") visible.sort((a, b) => rewardCost(a, account) - rewardCost(b, account));
  if (sort === "rarity") visible.sort((a, b) => tiers.indexOf(b.rarity) - tiers.indexOf(a.rarity));

  function update(changes: Partial<typeof filters>) {
    expand();
    setFilters((previous) => ({ ...previous, ...changes }));
    setLimit(cataloguePageSize);
  }

  const controls = (
    <div className="jade-fields jade-catalogue-filters" id="reward-filters">
      <label>{collection ? "Search collection" : "Search rewards"}
        <input type="search" value={query} onChange={(event) => update({ query: event.target.value })} />
      </label>
      <label>Category
        <select value={category} onChange={(event) => update({ category: event.target.value })}>
          <option value="all">{collection ? "All owned items" : `All rewards (${index.total})`}</option>
          {!collection && <option value="bundle">Bundles ({index.bundleCount})</option>}
          {equipmentSlots.map(({ slot, category }) => <option key={slot} value={slot}>{category}</option>)}
        </select>
      </label>
      <label>Collection theme
        <select value={series} onChange={(event) => update({ series: event.target.value })}>
          <option value="all">Every collection</option>
          {index.themes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label>Rarity
        <select value={rarity} onChange={(event) => update({ rarity: event.target.value })}>
          <option value="all">All tiers</option>
          {tiers.map((tier) => <option key={tier}>{tier}</option>)}
        </select>
      </label>
      {account && <label>{collection ? "Display" : "Ownership"}
        <select value={ownership} onChange={(event) => update({ ownership: event.target.value })}>
          <option value="all">{collection ? "All owned items" : "All rewards"}</option>
          {!collection && <option value="owned">Owned</option>}
          <option value="equipped">Equipped</option>
          {!collection && <option value="unowned">Unowned</option>}
          {!collection && <option value="available">Within balance</option>}
        </select>
      </label>}
      <label>Sort by
        <select value={sort} onChange={(event) => update({ sort: event.target.value })}>
          <option value="featured">{collection ? "Catalogue order" : "Featured"}</option>
          <option value="name">Name A–Z</option>
          {!collection && <option value="price">Lowest cost</option>}
          <option value="rarity">Highest rarity</option>
        </select>
      </label>
      <button type="button" className="jade-secondary" onClick={() => update(initialFilters)}>Clear filters</button>
    </div>
  );
  return { index, complete, expand, loading, visible, controls, limit, setLimit, filters, update };
}

export function Catalogue({ account, initial }: { account: JadeAccount | null; initial: CatalogueIndex }) {
  const { index, complete, expand, loading, visible, controls, limit, setLimit, filters, update } = useRewardFilters(account, initial);
  const total = complete ? visible.length : index.total;
  return (
    <section aria-labelledby="jade-filters">
      <div className="jade-catalogue-heading">
        <h2 id="jade-filters">Find a reward</h2>
        <a className="jade-link" href="#reward-filters">Search and filter</a>
        {account && <p>{account.persona ? "Sample balance" : "Balance"} <strong className="jade-balance">{cakeCount(account.balance)}</strong></p>}
      </div>
      <div className="jade-court-shelf" role="group" aria-label="Explore collections">
        {index.themes.map((set) => <button type="button" key={set.id}
          aria-pressed={filters.series === set.id}
          onClick={() => update({ ...initialFilters, series: filters.series === set.id ? "all" : set.id })}>
          <Artwork art={set.art} decorative sizes="(max-width: 40rem) 42vw, 180px" width={180} />
          <span>{set.name}{filters.series === set.id && " · Selected"}</span>
        </button>)}
      </div>
      {controls}
      {filters.series !== "all" && filters.category !== "bundle" && <Link className="jade-link"
        prefetch={false} href={"/perks/rewards/" + filters.series}>Try the complete set</Link>}
      <p role="status">{loading === "pending" ? "Loading rewards…" : loading === "failed"
        ? "We couldn’t load all rewards." : total
        ? `Showing ${Math.min(limit, visible.length)} of ${total} ${total === 1 ? "reward" : "rewards"}`
        : "No rewards match. Try a different name or clear the filters."}</p>
      {loading === "failed" && <button className="jade-secondary" type="button" onClick={expand}>Try again</button>}
      {visible.length > 0 && <ul className="jade-grid">
        {visible.slice(0, limit).map((reward) => <OfferCard key={reward.id} reward={reward} account={account} index={index} />)}
      </ul>}
      {total > cataloguePageSize && <button type="button" className="jade-secondary jade-show-more"
        aria-disabled={limit >= total}
        onClick={() => {
          expand();
          if (limit < total && loading !== "pending") setLimit((current) => current + cataloguePageSize);
        }}>{limit >= total ? "All rewards shown" : "Show more rewards"}</button>}
    </section>
  );
}

export function BrowseRewards({ initial, page }: { initial: JadePavilionResult; page: CatalogueIndex }) {
  const account = initial.status === "ok" ? initial.account : null;
  useReviewSession(account?.reviewMember);
  const motionOff = useMotionOff();
  return (
    <main id="main" className="jade-pavilion" data-view="rewards" data-motion-off={motionOff || undefined}>
      <div className="jade-wrap">
        <nav className="jade-nav" aria-label="Jade Pavilion">
          {pages.map(([href, label, key]) => <Link key={href} href={href} prefetch={false} aria-current={key === "rewards" ? "page" : undefined}>{label}</Link>)}
          {account?.reviewMember && <Link href="/pilot" target="_top" prefetch={false}>Earning and privacy</Link>}
        </nav>
        <header className="jade-heading">
          <p className="jade-kicker">Mochi Cakes{account?.persona ? ` · ${account.displayName} · Sample profile` : ""}</p>
          <h1>Rewards</h1>
          {!account && <p>{initial.status === "disabled"
            ? "You can preview rewards. Earning and redemption are unavailable."
            : <>Try earning and redeeming Cakes with a <Link href="/account/collection" prefetch={false}>sample profile</Link>.</>}</p>}
          <label className="jade-check jade-motion"><input type="checkbox" checked={motionOff} onChange={(event) => setMotion(event.target.checked)} /> Reduce visual effects</label>
        </header>
        <Catalogue account={account} initial={page} />
      </div>
    </main>
  );
}
