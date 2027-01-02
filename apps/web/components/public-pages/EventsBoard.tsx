"use client";

import { Filters, matches } from "@/components/discovery/Filters";
import { useLanguage } from "@/components/locale/Locale";
import { useMemo, useState } from "react";
import { DISCORD_INVITE_URL } from "@/lib/public-urls";
import { eventStatusAt, parseReferenceTime } from "@/lib/events/reference-time";
import { formatPublicDate } from "@/lib/public-date";
import { StaticImage } from "./common";

type EventItem = {
  id?: string;
  date?: string;
  startIso?: string;
  endIso?: string;
  dayText?: string;
  time?: string;
  timeText?: string;
  timezone?: string;
  title?: string;
  summary?: string;
  image?: string;
  href?: string;
};

const filters = {
  upcoming: {
    label: "Upcoming",
    empty: "No upcoming events are posted yet. Watch Discord; the next gathering will find its hour.",
  },
  past: {
    label: "Past",
    empty: "No past events are archived yet. The hall is ready for new memories.",
  },
  all: {
    label: "All",
    empty: "No events are posted yet. Discord carries the freshest word when the hall begins to gather.",
  },
};

type FilterKey = keyof typeof filters;

function text(value: unknown, fallback = "") {
  const clean = String(value ?? "").trim();
  return clean || fallback;
}

function publicPath(value: unknown, fallback = "") {
  const raw = text(value, fallback);
  if (!raw) return "";
  if (/^(https?:|mailto:|tel:|#|\/)/i.test(raw)) return raw;
  if (raw.startsWith("./")) return `/${raw.slice(2)}`;
  return `/${raw}`;
}

function parseIso(value: unknown) {
  const raw = text(value);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function eventTimestamp(item: EventItem) {
  const eventStart = parseIso(item.startIso);
  if (eventStart) return eventStart.getTime();
  const date = item.date ? new Date(`${item.date}T00:00:00Z`) : null;
  return date && !Number.isNaN(date.getTime()) ? date.getTime() : 0;
}

function formatDateUTC(value: unknown) {
  const raw = text(value);
  if (!raw) return "";
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.valueOf())) return raw;
  return formatPublicDate(date);
}

function isExternal(href: string) {
  return /^https?:\/\//i.test(href);
}

export function EventsBoard({ items, referenceTime }: { items: EventItem[]; referenceTime: string }) {
  const { t, locale } = useLanguage();
  const [filter, setFilter] = useState({ date: "", category: "" });
  const [activeFilter, setActiveFilter] = useState<FilterKey>("upcoming");
  const referenceTimeMs = useMemo(() => parseReferenceTime(referenceTime), [referenceTime]);

  const normalized = useMemo(
    () =>
      items
        .map((item, index) => ({
          ...item,
          index,
          facet: { date: text(item.date), categories: [text(item.title)].filter(Boolean) },
          status: eventStatusAt(item, referenceTimeMs) as FilterKey,
        }))
        .filter((item) => item.title || item.summary || item.date),
    [items, referenceTimeMs],
  );

  const visible = useMemo(() => {
    const list = activeFilter === "all" ? normalized : normalized.filter((item) => item.status === activeFilter);
    const direction = activeFilter === "past" ? -1 : 1;

    return list.filter(item => matches(item.facet, filter)).sort((a, b) => {
      if (activeFilter === "all" && a.status !== b.status) return a.status === "upcoming" ? -1 : 1;

      const delta = eventTimestamp(a) - eventTimestamp(b);
      if (delta !== 0) {
        const allDirection = activeFilter === "all" && a.status === "past" ? -1 : direction;
        return delta * allDirection;
      }

      return a.index - b.index;
    });
  }, [activeFilter, normalized, filter]);

  const filterMeta = filters[activeFilter];
  const countText = visible.length
    ? `${filterMeta.label}: ${visible.length} ${visible.length === 1 ? "event" : "events"}`
    : `${filterMeta.label}: none posted`;

  return (
    <>
      <div className="events-toolbar" role="group" aria-labelledby="eventsBoardTitle">
        <div className="events-filters" role="group" aria-label="Filter events">
          {Object.entries(filters).map(([key, meta]) => (
            <button
              className="events-filter"
              type="button"
              data-events-filter={key}
              aria-pressed={activeFilter === key}
              key={key}
              onClick={() => setActiveFilter(key as FilterKey)}
            >
              {t(meta.label)}
            </button>
          ))}
        </div>
        <p className="events-count muted" id="eventsCount" role="status" aria-live="polite" aria-atomic="true">
          {locale === "en" ? countText : t(filterMeta.label) + " · " + visible.length.toLocaleString(locale)}
        </p>
      </div>

      <Filters rows={normalized.map(item => item.facet)} filter={filter} change={setFilter} />
      <noscript><p className="muted">Upcoming times are shown below. Reload this page for the latest schedule.</p></noscript>
      <div id="eventsUpcoming" className="events-upcoming" role="group" aria-label="Event Board results" tabIndex={0}>
        {visible.length ? (
          visible.map((item) => {
            const metaLine = [formatDateUTC(item.date), item.dayText, item.timeText || item.time, item.timezone]
              .map((value) => text(value))
              .filter(Boolean)
              .join(" • ");
            const href = text(item.href, DISCORD_INVITE_URL);

            return (
              <section className="events-list__item" id={item.id ? "event-" + item.id : undefined} key={`${item.id || item.title}-${item.date}`}>
                <p className="kicker">{metaLine}</p>
                <h3 className="section-title section-title--sm">{text(item.title, "Event")}</h3>
                <p className="muted">{text(item.summary)}</p>
                {item.image ? (
                  <div className="u-mt-12">
                    <StaticImage
                      src={publicPath(item.image)}
                      alt={text(item.title, "Event")}
                      width={1600}
                      height={640}
                      className="events-list__image"
                      sizes="(max-width: 980px) calc(100vw - 74px - clamp(40px, 6vw, 60px)), calc((min(100vw, 1200px) - 32px) / 3 - clamp(22px, 3vw, 34px) * 2 / 3 - 42px - clamp(40px, 6vw, 60px))"
                    />
                  </div>
                ) : null}
                <div className="badge-row u-mt-14">
                  <span>
                    <a href={href} target={isExternal(href) ? "_blank" : undefined} rel={isExternal(href) ? "noopener noreferrer" : undefined}>
                      {href === DISCORD_INVITE_URL ? "RSVP & details in Discord" : "Open details"}
                    </a>
                  </span>
                </div>
              </section>
            );
          })
        ) : (
          <p className="events-empty muted">{filter.category || filter.date ? t("No results") : filterMeta.empty}</p>
        )}
      </div>
    </>
  );
}
