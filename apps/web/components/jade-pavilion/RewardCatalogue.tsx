"use client";

import { Phrase, useLanguage } from "@/components/locale/Locale";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { JadeAccount, JadePavilionResult } from "@/lib/jade-pavilion/types";
import type { CatalogueIndex } from "@/lib/member-perks/catalogue-index";
import { cataloguePageSize } from "@/lib/member-perks/catalogue-page";
import { Artwork, equipmentSlots, NameSample, RewardPreview } from "./RewardArtwork";
import { useMotionOff, setMotion } from "./motion";

import { initialFilters, rewardCost, rewardFilter, rewardState, tiers, type Offer } from "@/lib/member-perks/reward-filter";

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

export function notifyReview() {
  try { localStorage.setItem("mochi-review-change", crypto.randomUUID()); }
  catch { /* Storage may be unavailable. Never replay a successful change. */ }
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

export function RewardMeta({ reward, account, id }: { reward: Offer; account: JadeAccount | null; id?: string }) {
  const parts = "members" in reward ? reward.members : null;
  const owned = account && parts?.filter(item => account.owned.includes(item.id)).length;
  const label = "slot" in reward ? equipmentSlots.find(item => item.slot === reward.slot)?.label
    : owned ? `${owned}/${reward.members.length} owned` : reward.members.length + " pieces";
  return (
    <div className="jade-offer-meta" id={id}>
      <span>{label}</span>
      <span className="jade-rarity" data-tier={reward.rarity}>{reward.rarity}</span>
    </div>
  );
}

export function OfferCard({ reward, account, index }: { reward: Offer; account: JadeAccount | null; index: CatalogueIndex }) {
  const id = useId();
  const bundle = "members" in reward;
  const state = rewardState(account, reward);
  const cost = rewardCost(reward, account);
  const shortfall = account ? cost - account.balance : 0;
  const item = bundle ? index.rewards.find(piece => piece.id === reward.members[0].id)! : reward;
  const font = bundle ? reward.members.find(piece => piece.slot === "font") : undefined;
  const ink = bundle ? reward.members.find(piece => piece.slot === "color") : undefined;
  return (
    <li className="jade-surface jade-reward" data-slot={item.slot}>
      <div className="jade-thumbnail">
        <RewardPreview reward={item} decorative showcase />
        {bundle && (font || ink) && <span className="jade-set-name" aria-hidden="true">
          <NameSample name={font?.sample ?? "Mōchirīī"} font={font && index.rewards.find(piece => piece.id === font.id)}
            color={ink && index.rewards.find(piece => piece.id === ink.id)} />
        </span>}
      </div>
      <div className="jade-offer-info">
        <RewardMeta reward={reward} account={account} id={id} />
        <h3><Link href={artworkUrl(reward)} prefetch={false} aria-describedby={id + " " + id + "-cost"}>{reward.name}</Link></h3>
        <div className="jade-offer-cost" id={id + "-cost"}>
          {!state && <Price amount={cost} mark={index.mark} />}
          {state && <span className="jade-owned">{state}</span>}
          {shortfall > 0 && !state && <span className="jade-locked">Locked · Need {shortfall} more</span>}
          {bundle && !state && cost !== reward.cost && <span>For remaining pieces</span>}
        </div>
      </div>
    </li>
  );
}

export function useRewardFilters(account: JadeAccount | null, initial: CatalogueIndex, collection = false) {
  const { t } = useLanguage();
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
  const { series, category, ownership, rarity, query, price, sort } = filters;
  const offers: Offer[] = !collection && category === "bundle" ? index.bundles : index.rewards;
  const visible = offers.filter(rewardFilter(filters, account, collection));
  if (sort === "name") visible.sort((a, b) => a.name.localeCompare(b.name, "en"));
  if (sort === "price" || sort === "highest") {
    const order = sort === "price" ? 1 : -1;
    visible.sort((a, b) => order * (rewardCost(a, account) - rewardCost(b, account)));
  }
  if (sort === "rarity") visible.sort((a, b) => tiers.indexOf(b.rarity) - tiers.indexOf(a.rarity));

  function update(changes: Partial<typeof filters>) {
    expand();
    setFilters((previous) => ({ ...previous, ...changes }));
    setLimit(cataloguePageSize);
  }

  const disclosure = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const selected = [series, rarity, ownership, price].filter(value => value !== "all").length;
  const controls = (
    <div id="reward-filters" onKeyDown={event => {
      if (expanded && event.key === "Escape" && !event.defaultPrevented && !(event.target instanceof HTMLInputElement)) {
        setExpanded(false);
        disclosure.current?.focus();
      }
    }}>
      <div className="jade-fields jade-catalogue-filters">
        <label>{t(collection ? "Search collection" : "Search rewards")}
          <input type="search" autoComplete="off" maxLength={80} value={query} onChange={(event) => update({ query: event.target.value })} />
        </label>
        <label>{t("Category")}
          <select value={category} onChange={(event) => update({ category: event.target.value })}>
            <option value="all">{collection ? "All owned" : t("All rewards")}</option>
            {!collection && <option value="bundle">Bundles ({index.bundleCount})</option>}
            {equipmentSlots.map(({ slot, category }) => <option key={slot} value={slot}>{category}</option>)}
          </select>
        </label>
        <label>{t("Sort by")}
          <select value={sort} onChange={(event) => update({ sort: event.target.value })}>
            <option value="featured">{collection ? "Catalogue" : "Featured"}</option>
            <option value="name">Name A–Z</option>
            {!collection && <option value="price">Lowest cost</option>}
            {!collection && <option value="highest">Highest cost</option>}
            <option value="rarity">Highest rarity</option>
          </select>
        </label>
        <button type="button" ref={disclosure} className="jade-secondary" aria-expanded={expanded} aria-controls="jade-facets"
          onClick={() => setExpanded(!expanded)}>{t("Filters")}{selected > 0 && " (" + selected + ")"}</button>
        <button type="button" className="jade-secondary" onClick={() => update(initialFilters)}>{t("Clear filters")}</button>
      </div>
      <div id="jade-facets" hidden={!expanded}>
        <div className="jade-fields jade-catalogue-filters">
          <label>Collection theme
            <select value={series} onChange={(event) => update({ series: event.target.value })}>
              <option value="all">Every collection</option>
              {index.themes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label>{t("Rarity")}
            <select value={rarity} onChange={(event) => update({ rarity: event.target.value })}>
              <option value="all">All tiers</option>
              {tiers.map((tier) => <option key={tier}>{tier}</option>)}
            </select>
          </label>
          {account && <label>{collection ? "Display" : "Ownership"}
            <select value={ownership} onChange={(event) => update({ ownership: event.target.value })}>
              <option value="all">{collection ? "All owned" : t("All rewards")}</option>
              {!collection && <option value="owned">{t("Owned")}</option>}
              <option value="equipped">{t("Equipped")}</option>
              {collection && <option value="unequipped">Unequipped</option>}
              {!collection && <option value="unowned">Unowned</option>}
              {!collection && <option value="available">Within balance</option>}
              {!collection && <option value="locked">{t("Locked")}</option>}
            </select>
          </label>}
          {!collection && <label>{t("Price")}
            <select value={price} onChange={(event) => update({ price: event.target.value })}>
              <option value="all">All prices</option>
              <option value="free">Free</option>
              <option value="10">Up to 10 Cakes</option>
              <option value="25">Up to 25 Cakes</option>
              <option value="over">Over 25 Cakes</option>
            </select>
          </label>}
        </div>
        {!collection && <div className="jade-court-shelf" role="group" aria-label="Explore collections">
          {index.themes.map((set) => <button type="button" key={set.id}
            aria-pressed={filters.series === set.id}
            onClick={() => update({ series: filters.series === set.id ? "all" : set.id })}>
            <Artwork art={set.art} decorative sizes="(max-width: 40rem) 42vw, 180px" width={180} />
            <span>{set.name}{filters.series === set.id && " · Selected"}</span>
          </button>)}
        </div>}
      </div>
    </div>
  );
  const total = complete ? visible.length : index.total;
  const list = useRef<HTMLUListElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  // On keyboard activation, continue at the first new item after a lazy load.
  useEffect(() => {
    if (loading === "idle" && limit > cataloguePageSize && document.activeElement === more.current) {
      list.current?.children[limit - cataloguePageSize]?.querySelector("a")?.focus();
    }
  }, [limit, loading]);
  const showMore = total > cataloguePageSize && (
    <button type="button" className="jade-secondary jade-show-more" ref={more}
      aria-disabled={limit >= total || loading !== "idle"}
      onClick={() => {
        if (limit >= total || loading !== "idle") return;
        expand();
        setLimit(current => current + cataloguePageSize);
      }}>{limit >= total ? "All rewards shown" : t("Show more rewards")}</button>
  );
  return { index, expand, loading, visible: visible.slice(0, limit), controls, total, filters, list, showMore };
}

export function Catalogue({ account, initial }: { account: JadeAccount | null; initial: CatalogueIndex }) {
  const { index, expand, loading, visible, controls, total, filters, list, showMore } = useRewardFilters(account, initial);
  const [compact, setCompact] = useState(false);
  return (
    <section aria-labelledby="jade-filters">
      <div className="jade-catalogue-heading">
        <h2 id="jade-filters">Find a reward</h2>
        <div className="jade-switch" role="group" aria-label="Reward layout">
          <button type="button" aria-pressed={!compact} onClick={() => setCompact(false)}><Phrase id="Grid" /></button>
          <button type="button" aria-pressed={compact} onClick={() => setCompact(true)}><Phrase id="List" /></button>
        </div>
        {account && <p>{account.persona ? "Sample balance" : "Balance"} <strong className="jade-balance">{cakeCount(account.balance)}</strong></p>}
      </div>
      {controls}
      {filters.series !== "all" && filters.category !== "bundle" && <Link className="jade-link"
        prefetch={false} href={"/perks/rewards/" + filters.series}>Try the complete set</Link>}
      <p role="status">{loading === "pending" ? "Loading rewards…" : loading === "failed"
        ? "We couldn’t load all rewards." : total
        ? `Showing ${visible.length} of ${total} ${filters.category === "bundle" ? "bundle" : "reward"}${total === 1 ? "" : "s"}`
        : "No rewards match. Try a different name or clear the filters."}</p>
      {loading === "failed" && <button className="jade-secondary" type="button" onClick={expand}>Try again</button>}
      {visible.length > 0 && <ul ref={list} className={compact ? "jade-grid jade-list" : "jade-grid"}>
        {visible.map((reward) => <OfferCard key={reward.id} reward={reward} account={account} index={index} />)}
      </ul>}
      {showMore}
    </section>
  );
}

export function BrowseRewards({ initial, page }: { initial: JadePavilionResult; page: CatalogueIndex }) {
  const account = initial.status === "ok" ? initial.account : null;
  useReviewSession(true);
  const motionOff = useMotionOff();
  return (
    <main id="main" className="jade-pavilion" data-view="rewards" data-motion-off={motionOff || undefined}>
      <div className="jade-wrap">
        <nav className="jade-nav" aria-label="Jade Pavilion">
          {pages.map(([href, label, key]) => <Link key={href} href={href} prefetch={false} aria-current={key === "rewards" ? "page" : undefined}><Phrase id={label} /></Link>)}
          {account?.reviewMember && <Link href="/pilot" target="_top" prefetch={false}>Earning and privacy</Link>}
        </nav>
        <header className="jade-heading jade-market">
          <p className="jade-kicker">Mochi Cakes{account?.persona ? ` · ${account.displayName} · Sample profile` : ""}</p>
          <h1>Rewards</h1>
          {!account && <p>{initial.status === "disabled"
            ? "You can preview rewards. Earning and redemption are unavailable."
            : <>Try on any reward. Open a <Link href="/account/collection" prefetch={false}>sample profile</Link> to redeem with sample Cakes.</>}</p>}
          <label className="jade-check jade-motion"><input type="checkbox" checked={motionOff} onChange={(event) => setMotion(event.target.checked)} /> Reduce visual effects</label>
        </header>
        <Catalogue account={account} initial={page} />
      </div>
    </main>
  );
}
