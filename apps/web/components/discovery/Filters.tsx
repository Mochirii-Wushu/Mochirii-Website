"use client";

import { Children, useEffect, useState, type ReactNode } from "react";
import { useLanguage } from "@/components/locale/Locale";

export type Facet = { date: string; categories: string[] };
const empty = { date: "", category: "" };
type Filter = typeof empty;

export function matches(row: Facet, filter: Filter) {
  return (!filter.date || row.date === filter.date) &&
    (!filter.category || row.categories.includes(filter.category));
}

export function Filters({ rows, filter, change }: {
  rows: Facet[]; filter: Filter; change: (value: Filter) => void;
}) {
  const { locale, t } = useLanguage();
  const dates = [...new Set(rows.map(row => row.date).filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))))].sort();
  const categories = [...new Set(rows.flatMap(row => row.categories))].sort();
  const formatter = new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: "medium" });
  return (
    <div className="guild-filters">
      <label>{t("Date")}
        <select value={filter.date} onChange={e => change({ ...filter, date: e.target.value })}>
          <option value="">{t("All")}</option>
          {dates.map(day => <option key={day} value={day}>{formatter.format(new Date(day + "T00:00:00Z"))}</option>)}
        </select>
      </label>
      <label>{t("Category")}
        <select value={filter.category} onChange={e => change({ ...filter, category: e.target.value })}>
          <option value="">{t("All")}</option>
          {categories.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => change(empty)}>{t("Reset")}</button>
    </div>
  );
}

export function Notices({ rows, children }: { rows: Facet[]; children: ReactNode }) {
  const [filter, change] = useState(empty);
  const { locale, t } = useLanguage();
  const visible = Children.toArray(children).filter((_, i) => matches(rows[i], filter));
  useEffect(() => {
    const reset = () => { if (location.hash.startsWith("#notice-")) change(empty); };
    window.addEventListener("hashchange", reset);
    return () => window.removeEventListener("hashchange", reset);
  }, []);
  return (
    <>
      <Filters rows={rows} filter={filter} change={change} />
      <p className="muted" role="status">{visible.length ? t("Results") + " · " + visible.length.toLocaleString(locale) : t("No results")}</p>
      {visible}
    </>
  );
}
