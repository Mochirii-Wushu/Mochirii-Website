import galleryData from "@/public/data/gallery.json";
import { BodyPageMarker } from "../BodyPageMarker";
import { GalleryBrowser } from "../GalleryBrowser";
import { PageHero, text } from "../common";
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
            {text(meta.description, "Screenshots from guild events, group runs, and places members have explored.")}
          </p>
        }
      />
      <main className="page-main" id="main">
        <div className="container">
          <section className="glass-card glass-card--primary glass-pad center-stack">
            <h2 className="section-title">Browse images</h2>
            <p className="muted" id="galleryIntro">
              Share screenshots in the Discord gallery channel. Select an image below to view it full size.
            </p>
            <GalleryItems />
            <p id="galleryError" className="sr-only" role="status" aria-live="polite" />
          </section>
        </div>
      </main>
    </>
  );
}
