import test from "node:test";
import "./public-ranks-and-leaders.test.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importNotes, matchNote, pageNames, validNote } from "../apps/web/components/member-workflow/jianghu-notes.ts";

const source = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const wrap = (notes) => JSON.stringify({ format: "mochirii-notes-1", notes });
const note = { page: "Route", patch: "1", done: false, pinned: true, fields: ["Mōchī", "SEA", "Lookout", "Way up"] };

test("personal notebook round trips without profile or character fields", () => {
  assert.deepEqual(importNotes(wrap([note])), [note]);
  for (const query of ["mochi", "MŌCHĪ", "look", "SEA"]) assert.ok(matchNote(note, query));
  for (const bad of [null, { ...note, uid: "0001" }, { ...note, page: "__proto__" },
    { ...note, fields: ["x"] }, { ...note, fields: ["x", "y", "z", "a".repeat(181)] },
    { ...note, page: "Arena", fields: ["Season", "2v2", "", ""] },
    { ...note, page: "Practice", fields: ["Drill", "4", "5", "120", ""] },
    { ...note, page: "Attempts", fields: ["Melody", "-1", "8"] }]) {
    assert.throws(() => importNotes(wrap([bad])));
  }
  assert.throws(() => importNotes(wrap(Array(51).fill(note))));
  assert.throws(() => importNotes(" ".repeat(262145)));
  assert.deepEqual(pageNames, ["Route", "Build", "Progression", "Attempts", "Practice", "Arena", "Event"]);
  assert.ok(validNote({ ...note, page: "Event", fields: ["Party", "2027-01-02T00:00", "", ""] }));
});

test("guild hierarchy and preview-only role order agree with public ranks", () => {
  const ranks = Object.values(JSON.parse(source("apps/web/public/data/ranks.json")).tiers);
  const sync = source("supabase/functions/_shared/reaper-rank-sync-workflow.ts");
  const roles = [...sync.matchAll(/\{ name: "([^"]+)", tier: "([^"]+)", order: (\d+) \}/gu)];
  const expected = ["Guild Leader", "Vice Leader", "Steward", "Hall Leader", "Dharmapāla", "Petal Keeper",
    "Lotus Warden", "Kitoko", "Mōchī Blossom", "Young Bamboo", "Rice Sprout"];
  assert.deepEqual(ranks.map(({ ranks }) => ranks.length), [4, 4, 3]);
  assert.deepEqual(ranks.flatMap(({ ranks }) => ranks.map(({ name }) => name)), expected);
  assert.deepEqual(roles.map((m) => m.slice(1)), expected.map((name, index) =>
    [name, ["senior", "middle", "members"][Math.floor(index / 4)], String(index + 1)]));
  assert.match(sync, /apply && deps.approvedHierarchy !== "eleven-ranks-v1"/u);
});

test("queue responses omit private identifiers, object paths and filenames", () => {
  const queue = source("supabase/functions/list-gallery-review-queue/index.ts");
  assert.doesNotMatch(queue.slice(queue.indexOf("queue.push({")),
    /\b(?:storagePath|storageBucket|thumbnailStoragePath|originalFilename|messageId|attachmentId|discordUserId)\b/u);
  assert.match(queue, /signedPreviewUrl,/u);
  assert.match(queue, /thumbnailRevisionId:/u);
  assert.doesNotMatch(queue, /discord_username|discord_user_id/u);
});

test("mobile dialog handles intermediate Tab stops even when WebKit skips anchors", () => {
  const hook = source("apps/web/components/site-header/use-mobile-menu-focus-trap.ts");
  const tab = hook.slice(hook.indexOf('if (event.key !== "Tab")'));
  assert.match(tab, /event\.preventDefault\(\)/u);
  assert.match(tab, /event\.shiftKey \? -1 : 1/u);
  assert.match(tab, /focusable\[next\]\.focus\(\)/u);
  assert.match(hook, /useLayoutEffect\([\s\S]*closeButtonRef\.current\?\.focus/u);
  assert.match(hook, /if \(returnFocus\) menuButtonRef\.current\?\.focus/u);
  assert.doesNotMatch(hook, /setTimeout/u);
});

test("responsive reward sources use ordered local WebP files with matching intrinsic widths", async () => {
  const { images } = await import("../apps/web/review-assets/jade-expansion/images.ts");
  const { collectionImages } = await import("../apps/web/review-assets/river-court/images.ts");
  const files = new Set();
  for (const group of [images, collectionImages]) {
    for (const sources of Object.values(group)) {
      let previous = 0;
      for (const { src, width, height } of sources) {
        assert.ok(width > previous && height > 0, src);
        assert.ok(src.endsWith("-" + width + ".webp"), src);
        assert.equal(files.has(src), false, src);
        files.add(src);
        previous = width;
      }
    }
  }
  assert.equal(files.size, 508);
});

test("home document transitions skip route prefetch and the wallpaper yields to the hero", () => {
  const header = source("apps/web/components/SiteHeader.tsx");
  assert.equal(header.match(/href="\/"\s+prefetch=\{false\}/gu)?.length, 2);
  const home = source("apps/web/app/page.tsx");
  assert.match(home, /href="\/join" prefetch=\{false\}/u);
  assert.match(home, /id="heroImage"[^>]+priority/u);
  assert.match(source("apps/web/components/SiteRouteShell.tsx"), /className="bg-photo__image"[^>]+fetchPriority="low"/u);
});

test("shared heroes defer the hidden atmosphere layer and prioritize the visible picture", () => {
  const hero = source("apps/web/components/public-pages/common.tsx");
  assert.match(hero, /className="page-hero__img"[^>]+priority/u);
  assert.match(hero, /className="page-hero__atmos"[^>]+loading="lazy"/u);
});
