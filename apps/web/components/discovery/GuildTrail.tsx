"use client";

import { useLanguage } from "@/components/locale/Locale";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { navGroups, publicUtilityLinks } from "@/lib/site-navigation";
import { searchLocation } from "@/lib/guild-search";

const Search = dynamic(() => import("./GuildSearch"), { ssr: false });
const pages = [...navGroups.flatMap((group) => group.items), ...publicUtilityLinks];
const other: Record<string, string> = {
  "/privacy": "Privacy", "/meta-data-deletion": "Data Deletion", "/twills": "Twills",
  "/social": "Social", "/forums/connect": "Forums", "/gallery-submit": "Submit Image",
  "/account": "Account", "/account/profile": "Profile", "/account/collection": "Collection",
  "/leader-dashboard": "Leader Dashboard", "/perks": "Mochi Cakes", "/perks/rewards": "Rewards",
  "/perks/how-it-works": "Earn Mochi Cakes",
};

export function GuildTrail({ pathname }: { pathname: string }) {
  const { t } = useLanguage();
  const trigger = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState<ReturnType<typeof searchLocation>>(null);
  const original = useRef("");
  useEffect(() => {
    const sync = () => {
      const state = searchLocation(location.hash);
      if (!state) original.current = location.hash;
      setSearch(state);
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  const reward = pathname.startsWith("/perks/rewards/");
  const rules = pathname.startsWith("/raffle/rules/");
  const label = pages.find((page) => page.href === pathname)?.label ?? other[pathname] ??
    (rules ? "Rules" : reward ? "Reward" : "");
  if (!label) return null;

  function close() {
    if (history.state?.guildSearch) history.back();
    else history.replaceState(history.state, "", location.pathname + location.search + original.current);
    setSearch(null);
    // Native dialog dismissal already restores the invoking guide link.
    if (!document.activeElement?.matches('a[href^="#search"]')) {
      trigger.current?.focus({ preventScroll: true });
    }
  }

  return (
    <div className="container guild-trail">
      {pathname === "/" ? (
        <nav aria-label="On this page">
          <a href="#whats-new">{t("What's New")}</a>
          <a href="#bulletin">{t("Guild Bulletin")}</a>
          <a href="#spotlightCard">{t("Spotlight")}</a>
          <a href="#home-gallery">{t("Gallery")}</a>
        </nav>
      ) : (
        <nav aria-label="Breadcrumb">
          <Link href="/" prefetch={false}>{t("Home")}</Link>
          {rules && <Link href="/raffle" prefetch={false}>{t("Raffle")}</Link>}
          {reward && <Link href="/perks/rewards" prefetch={false}>{t("Rewards")}</Link>}
          {pathname.startsWith("/perks/") && !reward && <Link href="/perks" prefetch={false}>Mochi Cakes</Link>}
          {pathname.startsWith("/account/") && <Link href="/account" prefetch={false}>{t("Account")}</Link>}
          <span aria-current="page">{t(label)}</span>
        </nav>
      )}
      <button ref={trigger} type="button" aria-haspopup="dialog" className="guild-find"
        onClick={() => {
          history.pushState({ guildSearch: true }, "", "#search");
          setSearch(searchLocation("#search"));
        }}>{t("Search")}</button>
      {search && <Search key={JSON.stringify(search)} initial={search} close={close} />}
    </div>
  );
}
