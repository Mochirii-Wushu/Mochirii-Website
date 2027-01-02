import Link from "next/link";
import { Phrase } from "@/components/locale/Locale";
import vicePortrait from "@/public/assets/img/leaders/petal_keeper.webp";
import stewardPortrait from "@/public/assets/img/leaders/dharmapala.webp";
import wardenPortrait from "@/public/assets/img/leaders/lotus_warden.webp";
import leadersData from "@/public/data/leaders.json";
import { BodyPageMarker } from "../BodyPageMarker";
import { LeaderProfileButton } from "../ProfileCardLinks";
import { BadgeRow, cleanRoute, ImagePanel, PageHero, ProseStack, StaticImage, text } from "../common";
import { type DataRecord, OverlayCard, ReturnHomeLink, rankAnchor, record, records, strings } from "../page-helpers";

// Keep the roster's filenames while giving replaced portraits content-versioned image URLs.
const silhouette = { src: "./assets/img/leaders/leader-silhouette.webp", width: 1024, height: 1024 };
const guildPortrait = { src: "./assets/img/leaders/leader.webp", width: 787, height: 909 };
const portraits = new Map([
  [guildPortrait.src, guildPortrait],
  ["./assets/img/leaders/petal_keeper.webp", vicePortrait],
  ["./assets/img/leaders/dharmapala.webp", stewardPortrait],
  ["./assets/img/leaders/lotus_warden.webp", wardenPortrait],
]);

function LeaderCard({ leader }: { leader: DataRecord }) {
  const portrait = portraits.get(text(leader.image)) ?? silhouette;
  const role = text(leader.role, "Role");

  return (
    <article className="glass-card glass-card--soft leader-card">
      <div className="leader-card__frame">
        <StaticImage
          src={portrait.src}
          alt={text(leader.alt, `${role} portrait`)}
          width={portrait.width}
          height={portrait.height}
          loading="lazy"
          sizes="(max-width: 512px) calc(100vw - 54px), (max-width: 980px) 458px, (max-width: 1200px) calc(33.33vw - 54px), 345px"
        />
      </div>
      <div className="leader-card__panel">
        <div className="overlay-card__meta">
          <BadgeRow items={[role]} />
          {leader.availability ? <span className="meta-text">{text(leader.availability)}</span> : null}
        </div>
        <h3 className="section-title section-title--sm u-mt-10">{text(leader.name, "Leader")}</h3>
        <div className="leader-card__links">
          <Link className="footer-link" href={"/ranks#" + rankAnchor(role)} prefetch={false}>
            <Phrase id="Rank duties" /><span className="sr-only"> · {role}</span>
          </Link>
          <LeaderProfileButton
            slug={text(leader.memberProfileSlug)}
            fallbackHref={cleanRoute(leader.profileHref, "")}
            label={text(leader.profileLabel, "Open profile")}
          />
        </div>
      </div>
    </article>
  );
}

export function LeadersPage() {
  const data = record(leadersData);
  const hero = record(data.hero);
  const panel = record(data.panel);
  const council = record(data.council);
  const responsibilities = record(data.responsibilities);

  return (
    <>
      <BodyPageMarker page="leaders" />
      <PageHero
        page="leaders"
        ariaLabel="Leaders hero"
        image={text(hero.image, "./assets/img/leaders/hero.webp")}
        imageAlt="Leaders Hall banner artwork"
        kicker={text(hero.kicker, "Leaders")}
        title={text(hero.title, "Leaders Hall")}
        intro={<ProseStack id="leadersIntro" lines={hero.introBody} />}
        badges={<BadgeRow id="leadersHeroPills" items={strings(hero.pills, 10)} label="Contact notes" />}
      />
      <main className="page-main" id="main">
        <div className="container">
          <section>
            <div className="grid-12 grid-gap">
              <section className="col-8">
                <div className="glass-card glass-card--primary glass-pad">
                  <h2 className="section-title" id="leadersPanelTitle">
                    {text(panel.title, "Guild Leadership")}
                  </h2>
                  <ProseStack id="leadersPanelBody" lines={panel.body} />
                  <p className="muted u-mt-14" id="leadersPanelNote">
                    {text(panel.note)}
                  </p>
                </div>
              </section>
              <aside className="col-4">
                <ImagePanel id="leadersPanelImage" src={text(panel.image)} alt="Leadership hall artwork" title={text(panel.badge, "Contact & Profiles")} />
              </aside>
              <div className="col-divider" aria-hidden="true" />
            </div>
          </section>

          <section className="u-mt-24">
            <div className="leaders-council-intro">
              <h2 className="section-title" id="leadersGridTitle">
                {text(council.title, "The Council")}
              </h2>
              <p className="muted" id="leadersGridDesc">
                {text(council.description)}
              </p>
            </div>
            <div id="leadersGrid" className="grid-12 grid-gap u-mt-14" role="group" aria-label="Leadership roster">
              {records(data.leaders).slice(0, 12).map((leader) => (
                <div className="col-4" key={`${text(leader.role)}-${text(leader.name)}`}>
                  <LeaderCard leader={leader} />
                </div>
              ))}
            </div>
          </section>

          <section className="u-mt-24">
            <div className="glass-card glass-card--primary glass-pad">
              <h2 className="section-title" id="respTitle">
                {text(responsibilities.title, "Responsibilities")}
              </h2>
              <p className="muted" id="respDesc">
                {text(responsibilities.description)}
              </p>
              <div id="respGrid" className="grid-12 grid-gap u-mt-14" role="group" aria-label="Leadership responsibilities">
                {records(responsibilities.items).slice(0, 6).map((item) => (
                  <div className="col-4" key={text(item.title, "Responsibility")}>
                    <OverlayCard image={item.image} alt={item.alt || "Responsibilities visual panel"} aspectRatio="16 / 10">
                      <h3 className="section-title section-title--sm u-m-0">
                        {text(item.title, "Responsibility")}
                      </h3>
                      <p className="muted u-mt-10">
                        {text(item.description)}
                      </p>
                    </OverlayCard>
                  </div>
                ))}
              </div>
              <ReturnHomeLink />
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
