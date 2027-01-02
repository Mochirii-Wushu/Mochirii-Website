"use client";

import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/components/locale/Locale";
import { searchHash } from "@/lib/guild-search";

export function GuideIndex({ sections }: { sections: { href: string; title: string; topics: string[] }[] }) {
  const [query, setQuery] = useState("");
  const { t, locale } = useLanguage();
  const needle = query.trim().toLocaleLowerCase(locale);
  const visible = sections.filter(section =>
    [section.title, t(section.title), ...section.topics].some(label => label.toLocaleLowerCase(locale).includes(needle)));
  return (
    <nav aria-label="Tome contents" className="guide-contents">
      <div className="guild-filters">
        <label>{t("Guides")}
          <input type="search" value={query} maxLength={80} placeholder={t("Search")}
            onChange={event => setQuery(event.target.value)} />
        </label>
        <a href={searchHash("", "Guides", 1)}>{t("All")} · {t("Guides")}</a>
        <span role="status">{query && (visible.length ? t("Results") + " · " + visible.length : t("No results"))}</span>
      </div>
      {visible.map(section => <a href={section.href} key={section.href}>{t(section.title)}</a>)}
      <div className="guide-related">
        <Link href="/join">{t("Joining Guide")}</Link>
        <Link href="/ranks">{t("Ranks")}</Link>
        <Link href="/leaders">{t("Leaders")}</Link>
        <Link href="/events">{t("Events")}</Link>
      </div>
    </nav>
  );
}
