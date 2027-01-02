import assert from "node:assert/strict";
import test from "node:test";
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
