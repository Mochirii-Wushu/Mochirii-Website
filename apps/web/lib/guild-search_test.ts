import assert from "node:assert/strict";
import test from "node:test";
import { dictionary } from "../components/locale/dictionary.ts";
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
