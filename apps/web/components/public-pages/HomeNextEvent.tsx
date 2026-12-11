"use client";

import type { ReactNode } from "react";
import { type GuildScheduleData, currentOrUpcomingEvent } from "@/lib/guild-schedule";
import { useGuildSchedule } from "@/lib/events/use-guild-schedule";
import { formatPublicDate } from "@/lib/public-date";

export function HomeNextEvent({
  referenceTime,
  scheduleData,
  children,
}: {
  referenceTime: string;
  scheduleData: GuildScheduleData;
  children: ReactNode;
}) {
  const schedule = useGuildSchedule(scheduleData, referenceTime);
  const event = currentOrUpcomingEvent(schedule.items, new Date(schedule.referenceTime));
  if (!event) {
    return (
      <>
        <p className="home-eyebrow">Events</p>
        <h3 className="home-title">No upcoming event is listed.</h3>
        {children}
      </>
    );
  }

  const active = Date.parse(event.startIso) <= Date.parse(schedule.referenceTime);
  const eventMeta = [formatPublicDate(new Date(`${event.date}T00:00:00Z`)), event.timeText, event.timezone]
    .filter(Boolean)
    .join(" • ");

  return (
    <>
      <div className="home-featured__meta">
        <span id="featuredBulletinType" className="home-eyebrow">{active ? "Happening now" : "Next event"}</span>
        <time id="featuredBulletinDate" className="home-date" dateTime={event.startIso}>
          {eventMeta}
        </time>
      </div>
      <h3 id="featuredBulletinTitle" className="home-title">{event.title}</h3>
      {children}
    </>
  );
}
