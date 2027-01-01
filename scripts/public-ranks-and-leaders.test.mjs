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
  for (const [index, leader] of leaders.entries()) {
    assert.ok(leader.availability.trim(), leader.role);
    assert.ok(leader.summary.trim(), leader.role);
    assert.deepEqual(ranks[index].body, [leader.summary], leader.role);
  }
  assert.ok(progression.body.includes(panel.note));
  assert.match(panel.note, /Hall Leader role is vacant.*Vice Leader/);
});
