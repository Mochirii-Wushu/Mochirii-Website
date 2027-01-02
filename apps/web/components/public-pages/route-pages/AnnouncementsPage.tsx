import { Notices } from "@/components/discovery/Filters";
import { Phrase } from "@/components/locale/Locale";
import announcementsData from "@/public/data/announcements.json";
import Link from "next/link";
import { BodyPageMarker } from "../BodyPageMarker";
import { BadgeRow, formatDateUTC, MetaRow, PageHero, text } from "../common";
import { record, records, strings } from "../page-helpers";

export function AnnouncementsPage() {
  const data = record(announcementsData);
  const meta = record(data.meta);
  const items = records(data.items).sort((a, b) => {
    const pinned = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    return pinned || text(b.date).localeCompare(text(a.date));
  });

  return (
    <>
      <BodyPageMarker page="announcements" />
      <PageHero
        page="announcements"
        ariaLabel="Announcements hero"
        image={text(record(meta.hero).image, "./assets/img/announcements/hero.webp")}
        imageAlt="Announcements banner artwork"
        atmosphere={text(record(meta.hero).atmosphere)}
        kicker="Announcements"
        title={text(meta.title, "Mōchirīī Announcements")}
        meta={<MetaRow label="Announcements metadata" items={[meta.updated ? `Updated ${formatDateUTC(meta.updated)}` : "", meta.tagline]} />}
        intro={
          <p className="lede" id="announcementsIntro">
            {text(meta.intro)}
          </p>
        }
        badges={<BadgeRow id="announcementsBadges" items={strings(meta.badges)} label="Announcements badges" />}
      />
      <main className="page-main" id="main">
        <div className="container">
          <section className="glass-card glass-card--primary glass-pad">
            <h2 className="section-title"><Phrase id="Latest Notices" /></h2>
            <div id="announcementsList" className="prose-stack" aria-live="polite">
              {items.length ? (
                <Notices rows={items.map(item => ({ date: text(item.date), categories: strings(item.tags) }))}>
                  {items.map((item) => (
                    <section className="glass-card glass-card--soft glass-pad" id={"notice-" + text(item.id)} data-announcement={text(item.id)} key={text(item.id, text(item.title))}>
                      <p className="kicker">
                        {item.pinned ? "Pinned" : "Notice"}
                        {text(item.date) ? ` • ${formatDateUTC(item.date)}` : ""}
                      </p>
                      <h3 className="section-title section-title--sm"><a className="notice-link" href={"#notice-" + text(item.id)}>{text(item.title, "Announcement")}</a></h3>
                      {text(item.summary) ? <p className="lede">{text(item.summary)}</p> : null}
                      {item.id === "weekly-schedule" ? (
                        <Link href="/events#weekly-schedule" className="footer-link"><Phrase id="Weekly schedule" /></Link>
                      ) : strings(item.details).length ? (
                        <details className="notice-details" open={Boolean(item.pinned)}>
                          <summary><Phrase id="Details" /></summary>
                          <ul className="list-stack">
                            {strings(item.details).map((detail) => (
                              <li key={detail}>{detail}</li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                      {item.id === "gallery-submissions" && (
                        <Link href="/gallery-submit" className="footer-link"><Phrase id="Submit Image" /></Link>
                      )}
                      <BadgeRow items={strings(item.tags)} label="Tags" />
                    </section>
                  ))}
                </Notices>
              ) : (
                <p className="muted">No announcements yet.</p>
              )}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
