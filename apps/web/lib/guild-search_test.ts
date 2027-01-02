import assert from "node:assert/strict";
import test from "node:test";
import { dictionary, locales } from "../components/locale/dictionary.ts";
import { galleryEntries, publishedImages } from "./gallery/published.ts";
import gallery from "../public/data/gallery.json" with { type: "json" };
import { guildYear } from "./guild-year.ts";
import { findEntries, indexEntries, queryLimit, searchHash, searchLocation, type Entry } from "./guild-search.ts";

const index = indexEntries([
  { section: "Pages", title: "Mōchirīī", href: "/" },
  { section: "Events", title: "Guild Hero's Realm", href: "/events#event-guild-heros-realm", detail: "UTC+8" },
  { section: "Guides", title: "Guild Etiquette", href: "/tome#etiquetteTitle", detail: "Chat · Events" },
  ...Array.from({ length: 19 }, (_, i): Entry => ({
    section: "Gallery", title: "Guild " + i, href: "/gallery?image=shot-" + i,
  })),
]);

test("matches macrons, apostrophes and multiple literal words without regular expressions", () => {
  assert.equal(findEntries(index, "mochirii", "All", 1).rows[0].href, "/");
  assert.equal(findEntries(index, "UTC+8 hero’s", "All", 1).rows[0].title, "Guild Hero's Realm");
  assert.equal(findEntries(index, "(.*)", "All", 1).total, 0);
  const results = findEntries(index, "Guild", "Gallery", 1);
  assert.equal(results.counts.get("Guides"), 1);
  assert.equal(results.counts.get("All"), 21);
  assert.equal(results.total, 19);
  assert.equal(results.rows.length, 8);
  assert.equal(findEntries(index, "Guild 1", "All", 1).rows[0].title, "Guild 1");
});

test("paging clamps to existing rows, including empty and unavailable categories", () => {
  const last = findEntries(index, "", "Gallery", 999);
  assert.equal(last.pages, 3);
  assert.equal(last.page, 3);
  assert.equal(last.rows.length, 3);
  assert.equal(findEntries(index, "", "Rewards", 1).total, 0);
  assert.equal(findEntries(index, "", "All", 1).total, index.length);
});

test("search state stays in a bounded fragment and leaves other anchors intact", () => {
  const query = "木 / & + < >#";
  const hash = searchHash(query, "Guides", 3);
  assert.match(hash, /^#search\?/);
  assert.deepEqual(searchLocation(hash), { query, section: "Guides", page: 3 });
  assert.equal(searchLocation("#galleryGrid"), null);
  assert.equal(searchLocation("#search-other"), null);
  assert.equal(searchHash("", "All", 1), "#search");
  assert.deepEqual(searchLocation("#search?page=-5&section=admin&q=" + "a".repeat(200)), {
    section: "All", page: 1, query: "a".repeat(queryLimit),
  });
});

test("every language carries the same complete first-party key set with English fallback", () => {
  const english = dictionary("en");
  assert(english.size >= 90);
  for (const locale of ["zh-Hans", "zh-Hant", "ja", "ko", "vi", "th", "ms", "de", "es", "fr", "pt-BR", "ru"]) {
    const messages = dictionary(locale);
    assert.equal(messages.size, english.size);
    for (const label of english.keys()) {
      assert(messages.get(label)?.trim(), locale + " / " + label);
      assert.equal(english.get(label), label);
    }
    for (const key of ["Language", "English fallback", "Search", "Events", "The Mōchirīī Tome", "Save profile"]) {
      assert(messages.has(key));
    }
  }
  assert.deepEqual(dictionary("unsupported"), english);
});

test("the guild footer switches year at midnight UTC+8 across the same UTC day", () => {
  assert.equal(guildYear(Date.parse("2026-12-31T15:59:59.999Z")), 2026);
  assert.equal(guildYear(Date.parse("2026-12-31T16:00:00.000Z")), 2027);
});

test("canonical destinations, alternate terms, language names and literal short searches", () => {
  const rows: Entry[] = [
    { section: "Pages", title: "Tome", href: "/tome" },
    { section: "Pages", title: "Tome", href: "/tome" },
    { section: "Pages", title: "Other", href: "/other", detail: "Gallery" },
    { section: "Gallery", title: "Đồi bên hồ", href: "/gallery?image=shot-01" },
    { section: "Pages", title: "Gallery", href: "/gallery" },
  ];
  const labels = locales.map((locale) => dictionary(locale).get("Gallery")!);
  const lookup = indexEntries(rows, new Map([["Gallery", labels]]));
  assert.equal(lookup.length, 4);
  for (const word of ["gallery", "gambar", "screenshots", ...labels]) {
    assert.equal(findEntries(lookup, word, "Gallery", 1).total, 1, word);
  }
  assert.equal(findEntries(lookup, "galeri doi", "All", 1).rows[0].title, "Đồi bên hồ");
  assert.equal(findEntries(lookup, "peraturan", "All", 1).rows[0].href, "/tome");
  assert.deepEqual(findEntries(lookup, "gallery", "All", 1).rows.map((item) => item.title), ["Gallery", "Đồi bên hồ", "Other"]);
  assert.equal(findEntries(lookup, "đ", "Gallery", 1).total, 1);
  for (const title of ["木", "꽃", "ไม้", "花火", "лотос"]) {
    const entries = indexEntries([{ section: "Gallery", title, href: "/one" }]);
    assert.equal(findEntries(entries, title, "Gallery", 1).total, 1);
    if (title === "ไม้") assert.equal(findEntries(entries, "ไม๊", "Gallery", 1).total, 0);
  }
});

const originals = gallery.albums.flatMap((album) => album.items);
const origin = "https://gallery.invalid";
const base = origin + "/storage/v1/object/sign/member-gallery/";
const sample = {
  id: "34567890-1234-5678-abcd-123456789abc",
  title: "Mountain pass", caption: "Festival at the river", category: "scenery",
  uploader_display_name: "Private alias", uploader_discord_name: "Private Discord",
  created_at: "2026-12-31T16:00:00.000Z",
  full_signed_url: base + "full.webp?token=first",
  thumbnail_signed_url: base + "thumb.webp?token=second", thumbnail_size_bytes: 81920,
};

test("search projects only approved text and stable gallery anchors across rotating signatures", async () => {
  const published = await publishedImages(originals, [
    { ...sample, id: originals[0].id },
    { ...sample, id: "promoted", title: originals[0].alt, caption: originals[0].caption, category: originals[0].category },
    sample,
    { ...sample, id: "different-key", full_signed_url: base + "full.webp?token=new" },
    { ...sample, full_signed_url: base + "different.webp?token=new" },
  ], origin);
  const rows = galleryEntries(originals, published);
  assert.equal(originals.length, 73);
  assert.equal(published.length, 1);
  assert.notEqual(published[0].title, originals[0].alt);
  assert.equal(new Set(rows.map(({ href }) => href)).size, 74);
  assert.equal(findEntries(indexEntries(rows), "river scenery 2027-01-01", "Gallery", 1).rows[0].title, sample.title);
  const [rotated] = await publishedImages(originals, [{ ...sample, full_signed_url: base + "full.webp?token=changed" }], origin);
  assert.match(rotated.id, /^approved-[a-f0-9]{64}$/);
  assert.equal(rows.at(-1)?.href, "/gallery?image=" + rotated.id + "#galleryGrid");
  assert.doesNotMatch(JSON.stringify(rows), /token=|https:|Private|34567890|member-gallery|signed_url/);
  assert.equal(galleryEntries(originals, []).length, 73);
});

test("withdrawn or unsafe media never enter public results, including malformed thumbnail pairs", async () => {
  for (const override of [
    { status: "pending" }, { status: "rejected" }, { status: "private" }, { withdrawn_at: "2026-01-01" },
    { deleted_at: "2026-01-01" }, { id: null }, { id: "invalid/id" }, { preview_error: "unsigned" },
    { full_signed_url: null }, { thumbnail_signed_url: "" }, { thumbnail_size_bytes: 81921 },
    { thumbnail_size_bytes: NaN }, { thumbnail_size_bytes: 0 }, { thumbnail_size_bytes: 1.5 },
    { thumbnail_signed_url: base + "full.webp?token=other" }, { thumbnail_signed_url: base + "thumb.webp" },
    { full_signed_url: "https://foreign.invalid/sample" }, { full_signed_url: "javascript:void(0)" },
  ]) {
    assert.deepEqual(await publishedImages(originals, [{ ...sample, ...override }], origin), []);
  }
  const [row] = await publishedImages(originals, [sample], origin);
  for (const value of [sample.full_signed_url, sample.id, "UID 12345678", "@Private"]) {
    assert.deepEqual(galleryEntries([], [{ ...row, title: value, caption: value, category: value }]), []);
  }
});
