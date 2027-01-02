import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const publicRoot = new URL("../apps/web/public/", import.meta.url);
const { tiers, progression } = JSON.parse(readFileSync(new URL("data/ranks.json", publicRoot), "utf8"));
const { leaders, panel } = JSON.parse(readFileSync(new URL("data/leaders.json", publicRoot), "utf8"));

const senior = ["Guild Leader", "Vice Leader", "Steward", "Hall Leader"];
const middle = ["Dharmapāla", "Petal Keeper", "Lotus Warden", "Kitoko"];
const members = ["Mōchī Blossom", "Young Bamboo", "Rice Sprout"];

test("public rank tiers and member chips follow the same descending hierarchy", () => {
  for (const [key, names] of Object.entries({ senior, middle, members })) {
    assert.deepEqual(tiers[key].ranks.map((rank) => rank.name), names);
  }
  assert.deepEqual(tiers.members.pills, members);
});

test("council portraits and profile links follow the member and never a vacant role", () => {
  assert.deepEqual(leaders.map((leader) => leader.role), [...senior, ...middle]);
  const expected = [
    ["Twills", "leader", "twills"],
    ["Meenari", "petal_keeper", "meenari"],
    ["Blackheart", "dharmapala", "isawisima"],
    ["Vacant", "leader-silhouette"],
    ["Vacant", "leader-silhouette"],
    ["Vacant", "leader-silhouette"],
    ["Sinbell", "lotus_warden", "sinbell"],
    ["MrsSya", "leader-silhouette"],
  ];
  for (const [index, [name, portrait, slug]] of expected.entries()) {
    const leader = leaders[index];
    assert.equal(leader.name, name, leader.role);
    assert.equal(leader.image, `./assets/img/leaders/${portrait}.webp`, leader.role);
    assert.equal(leader.memberProfileSlug, slug, leader.role);
    assert.equal(leader.profileHref, name === "Twills" ? "./twills.html" : undefined, leader.role);
    assert.equal(leader.profileLabel, slug ? "Open profile" : undefined, leader.role);
  }
});

test("council duties, contact labels and the current escalation path agree", () => {
  const ranks = [...tiers.senior.ranks, ...tiers.middle.ranks];
  assert.deepEqual(ranks.map(rank => rank.body[0]), [
    "Sets guild strategy, oversees leadership & makes final decisions.",
    "Coordinates guild operations, supports the council & deputizes for the Guild Leader.",
    "Oversees guild resources, records, role coordination & administrative continuity.",
    "Coordinates hall activities, guides members & escalates unresolved concerns.",
    "Upholds guild standards, mediates disputes & coordinates resolution.",
    "Organizes community activities, communicates announcements & encourages participation.",
    "Welcomes new members, provides guidance & assists with guild integration.",
    "Assists members with everyday questions, supports events & directs concerns to the appropriate leader.",
  ]);
  for (const [index, leader] of leaders.entries()) {
    assert.ok(leader.availability.trim(), leader.role);
    assert.equal(ranks[index].name, leader.role);
    assert.ok(ranks[index].body[0].trim(), leader.role);
    assert.equal(Object.hasOwn(leader, "summary"), false, leader.role);
  }
  assert.ok(!progression.body.includes(panel.note));
  assert.match(panel.note, /Hall Leader role is vacant.*Vice Leader/);
});
