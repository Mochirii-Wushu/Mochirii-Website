import Link from "next/link";
import { Phrase } from "@/components/locale/Locale";
import galleryData from "@/public/data/gallery.json";
import { BodyPageMarker } from "../BodyPageMarker";
import { GalleryBrowser } from "../GalleryBrowser";
import { BadgeRow, PageHero, text } from "../common";
import { record, records, strings } from "../page-helpers";

function GalleryItems() {
  const data = record(galleryData);
  const categories = records(data.categories).map((category) => ({
    slug: text(category.slug),
    label: text(category.label),
  }));
  const items = records(data.albums).flatMap((album) =>
    records(album.items).map((item) => ({
      id: text(item.id),
      src: text(item.src),
      full: text(item.full),
      thumb: text(item.thumb),
      alt: text(item.alt),
      caption: text(item.caption),
      category: text(item.category),
      categories: strings(item.categories),
      galleryAddedAt: text(item.galleryAddedAt),
    })),
  );

  return <GalleryBrowser categories={categories} items={items} />;
}

export function GalleryPage() {
  const data = record(galleryData);
  const meta = record(data.meta);

  return (
    <>
      <BodyPageMarker page="gallery" />
      <PageHero
        page="gallery"
        ariaLabel="Gallery hero"
        image="./assets/img/gallery/hero.webp"
        imageAlt="Gallery banner artwork"
        kicker="Gallery"
        title={text(meta.title, "Guild Album")}
        intro={
          <p className="lede" id="galleryDesc">
            {text(meta.description, "Shared runs, roads, and little guild moments worth keeping.")}
          </p>
        }
        badges={<BadgeRow items={["Tip: click any image to view it full size."]} label="Gallery tips" />}
      />
      <main className="page-main" id="main">
        <div className="container">
          <section className="glass-card glass-card--primary glass-pad center-stack">
            <h2 className="section-title">Gallery</h2>
            <p className="muted" id="galleryIntro">
              <Phrase id="Verified members can submit screenshots here or in the Discord gallery channel." />{" "}
              <Link className="gallery-copy-link" href="/gallery-submit" prefetch={false}><Phrase id="Submit Image" /></Link>
            </p>
            <GalleryItems />
            <p id="galleryError" className="sr-only" role="status" aria-live="polite" />
          </section>
        </div>
      </main>
    </>
  );
}
