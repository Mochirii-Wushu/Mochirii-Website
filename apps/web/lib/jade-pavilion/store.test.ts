import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  closeFixtureSession, createFixtureSession, mutateFixture, openFixtureStore, readFixtureSession, reverseFixtureRedemption,
} from "./store.ts";
import { initialFilters, rewardCost, rewardFilter, rewardState } from "../member-perks/reward-filter.ts";
import { jadeOffers } from "../member-perks/jade-offers.ts";
import { previewEquipment, reviewOffers, reviewBundles, rewardSlot } from "../member-perks/jade-expansion.ts";
import type { FixtureClaim, JadeMutation, JadePavilionResult, RewardId } from "./types.ts";
import { replaySample } from "./sample.ts";
import { recentReceipts, sampleProgress } from "./earnings.ts";
import { cakePolicy, setupAnswers, setupTasks, validSetup } from "./setup.ts";
import { nextSample, sampleKeys } from "./contribution-sample.ts";
import { fileURLToPath } from "node:url";
import { rewardFontNotice } from "../member-perks/reward-font-notice.ts";
import { normalizeHandle, privateChanges, profileAddress, sampleProfile, selectedProfile, validDraft, validHandle } from "./profile.ts";

function temporaryPath(t: { after: (cleanup: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), "jade-fixture-"));
  t.after(() => rmSync(root, { recursive: true }));
  return join(root, "test.sqlite");
}

function wallet(result: JadePavilionResult) {
  assert.equal(result.status, "ok");
  if (result.status !== "ok") throw new Error("Expected a fixture wallet");
  return result.account;
}

function newOwner(db: DatabaseSync) {
  const session = createFixtureSession(db, "river-lantern");
  assert.ok(session.token);
  return session.token;
}

test("setup rules in sample and display agree with the private server contract", () => {
  const migration = new URL("../../../../supabase/migrations/20270102193000_mochi_account_setup.sql", import.meta.url);
  const sql = readFileSync(migration, "utf8");
  const contracts = [...sql.matchAll(/select '(\{[^']+\})'::jsonb/gu)].map(match => JSON.parse(match[1]));
  assert.deepEqual(contracts, [cakePolicy, setupAnswers]);
  assert.deepEqual(Object.keys(setupAnswers), setupTasks);
  assert.equal(setupTasks.length * cakePolicy.setup.rate, cakePolicy.setup.limit);
  for (const unsupported of ["discord", "apple", "google", "twitch", "__proto__", null]) {
    assert.equal(validSetup(unsupported, "unique-password"), false);
  }
});

test("one review per sample slot survives replay, switching actors and spending", () => {
  const db = openFixtureStore(":memory:");
  try {
    const owner = newOwner(db);
    const other = createFixtureSession(db, "willow-cloud").token!;
    let transcript = "river-lantern";
    let count = 0;
    for (const task of setupTasks) {
      const claim = { operation: "setup", task, answer: setupAnswers[task], persona: "river-lantern", requestId: randomUUID() } as const;
      assert.equal(mutateFixture(db, other, claim).status, "conflict");
      assert.equal(replaySample("willow-cloud", claim).status, "conflict");
      assert.equal(mutateFixture(db, owner, { ...claim, answer: "wrong" }).status, "invalid");
      assert.equal(replaySample(transcript, { ...claim, answer: "wrong" }).status, "invalid");
      const response = replaySample(transcript, claim);
      assert.equal(response.status, "ok");
      transcript = response.transcript;
      count++;
      const account = wallet(mutateFixture(db, owner, claim));
      assert.equal(account.balance, 25 + count * 2);
      assert.equal(wallet(mutateFixture(db, owner, claim)).ledger.length, count + 1);
      assert.equal(wallet(replaySample(transcript, claim)).balance, account.balance);
      assert.equal(wallet(replaySample(transcript)).ledger[0].setupTask, task);
      const progress = sampleProgress(account.ledger);
      assert.equal(progress.gross, 2 * count);
      assert.equal(progress.setup?.available, 8 - 2 * count);
      const duplicate = { ...claim, requestId: randomUUID() };
      assert.equal(replaySample(transcript, duplicate).status, "conflict");
      assert.equal(mutateFixture(db, owner, duplicate).status, "conflict");
    }
    const spend = { operation: "redeem", rewardId: "rice-stamp", requestId: randomUUID() } as const;
    const final = wallet(mutateFixture(db, owner, spend));
    assert.equal(final.balance, 23);
    assert.equal(wallet(replaySample(transcript, spend)).balance, 23);
    assert.equal(sampleProgress(final.ledger).setup?.available, 0);
    assert.equal(wallet(readFixtureSession(db, other)).balance, 25);
    closeFixtureSession(db, owner);
    assert.equal(mutateFixture(db, owner, spend).status, "session-required");
  } finally {
    db.close();
  }
});

test("receipts work backwards from the current balance even for truncated history", () => {
  const ledger = [-5, 5, 0, -10].map((cakes, id) => ({
    id, cakes, label: "Sample", time: "2027-01-01T15:53Z", rewardId: null,
  }));
  assert.deepEqual(recentReceipts(3, ledger).map(item => item.after), [3, 8, 3, 3]);
  assert.deepEqual(recentReceipts(3, ledger, 2).map(item => item.after), [3, 8]);
  assert.equal(recentReceipts(-1, ledger)[0].after, undefined);
});

test("sample balances stay separate from real earning rules and the original receipt time survives replay", () => {
  const transcript = "river-lantern~" + Math.floor(Date.parse("2026-01-01T12:00Z") / 1000).toString(36);
  const sample = replaySample(transcript, { operation: "claim-guide", requestId: randomUUID() });
  assert.equal(sample.status, "ok");
  const { ledger } = wallet(replaySample(sample.transcript));
  assert.equal(ledger[1].time, "2026-01-01T12:00:00.000Z");
  assert.equal(ledger[0].time, sample.account.ledger[0].time);
  assert.equal(replaySample(transcript + "~invalid").status, "session-required");
  assert.equal(replaySample("river-lantern~zzzzzzzz").status, "session-required");
  assert.equal(sampleProgress(ledger.slice(1), "submitted").gross, 0);
  assert.equal(sampleProgress(ledger.slice(1), "submitted").pending, 1);
  const held = sampleProgress([{ ...ledger[0], time: "2027-01-31T15:59:00Z" }], "held", new Date("2027-01-31T16:00:00Z"));
  assert.equal(held.state, "sample");
  assert.equal(held.held, 1);
  assert.equal(held.gross, 5);
  assert.equal(held.month.earned, 0);
  assert.equal(held.day.signIns, 0);
  assert.equal(held.month.approvals, 0);
  assert.equal(held.week.resetAt, "2027-02-07T16:00:00.000Z");
});

test("sample contributions require independent review, and corrections preserve purchases", () => {
  const item = nextSample("registrar", { operation: "register", reference: "GUIDE-001", kind: "guide", memberKey: sampleKeys.memberKey });
  assert.ok(item);
  const submit = nextSample("member", { operation: "submit", id: item.id }, item);
  assert.ok(submit);
  const approval = { operation: "approve" as const, id: item.id };
  assert.equal(nextSample("member", approval, submit), null);
  assert.equal(nextSample("registrar", approval, submit), null);
  const awarded = nextSample("reviewer", approval, submit);
  assert.equal(awarded?.state, "awarded");
  assert.equal(nextSample("reviewer", approval, awarded), null);
  const initial = replaySample(undefined, undefined, "river-lantern");
  assert.equal(initial.status, "ok");
  const credit = replaySample(initial.transcript, { operation: "claim-guide", requestId: randomUUID() });
  assert.equal(credit.status, "ok");
  const correction = { operation: "correct-guide" as const, requestId: randomUUID() };
  const restored = replaySample(credit.transcript, correction);
  assert.equal(restored.status, "ok");
  assert.equal(restored.account.balance, initial.account.balance);
  assert.equal(replaySample(restored.transcript, correction).status, "ok");
  const spent = replaySample(credit.transcript, { operation: "redeem", rewardId: "bamboo-guard", requestId: randomUUID() });
  assert.equal(spent.status, "ok");
  assert.equal(replaySample(spent.transcript, correction).status, "insufficient");
  assert.deepEqual(spent.account.owned, ["bamboo-guard"]);
});

test("sample profile sharing requires explicit fields, a current link and an active sample", () => {
  const current = replaySample(undefined, undefined, "river-lantern");
  assert.equal(current.status, "ok");
  const account = current.account;
  const link = randomUUID();
  const draft = { alias: "Jade Traveller", bio: "I write guild guides.", fields: ["bio"], sharing: true };
  assert.equal(validDraft(draft), true);
  assert.equal(validDraft({ ...draft, alias: "A123456" }), false);
  assert.equal(validDraft({ ...draft, bio: "contact@example.invalid" }), false);
  assert.equal(validDraft({ ...draft, fields: ["equipped", "balance"] }), false);
  assert.equal(validDraft({ ...draft, fields: ["bio", "bio"] }), false);
  assert.equal(selectedProfile(sampleProfile(account), link), null);
  const result = sampleProfile(account, draft, link);
  assert.deepEqual(selectedProfile(result, link), { alias: draft.alias, bio: draft.bio });
  assert.equal(selectedProfile(result, randomUUID()), null);
  assert.equal(selectedProfile(sampleProfile(account, { ...draft, sharing: false }, link), link), null);
  assert.equal(selectedProfile(sampleProfile({ ...account, persona: undefined }, draft, link), link), null);
});

test("handle lookup is exact, separately opted in, and returns only selected sample fields", () => {
  const session = replaySample(undefined, undefined, "river-lantern");
  assert.equal(session.status, "ok");
  const link = randomUUID();
  const draft = { alias: "Orchid", bio: "Private", fields: [], sharing: true };
  const handle = normalizeHandle(" @Orchid-7 ");
  assert.equal(handle, "orchid-7");
  assert.equal(validHandle(handle), true);
  assert.equal(validDraft({ ...draft, handle }), true);
  assert.equal(validDraft({ ...draft, handle, sharing: false }), false);
  for (const candidate of ["-", "ab", "xx--yy", "abc-", "guild-leader", "support1", "a123456", "admin",
    "name/../../", "a".repeat(25), "Ａｄｍｉｎ", "%61%62%63", "1name", "  ", "other?name", "name#other"]) {
    assert.equal(validHandle(candidate), false);
    assert.equal(validDraft({ ...draft, handle: candidate }), false);
  }
  assert.equal(profileAddress(link), "/account/profile#" + link);
  assert.equal(profileAddress(link, handle), "/account/profile#@orchid-7");
  assert.equal(profileAddress("bad", handle), undefined);
  assert.equal(selectedProfile(sampleProfile(session.account, draft, link), "@orchid-7"), null);
  const shared = sampleProfile(session.account, { ...draft, handle }, link);
  assert.deepEqual(selectedProfile(shared, "@orchid-7"), { alias: "Orchid" });
  assert.equal(selectedProfile(shared, "@orchid"), null);
  assert.equal(selectedProfile(sampleProfile(session.account, { ...draft, handle: "different" }, randomUUID()), "@orchid-7"), null);
  assert.equal(selectedProfile(sampleProfile(session.account, { ...draft, sharing: false }, link), "@orchid-7"), null);
});

test("protected sample actions survive a fresh runtime and reject invalid or oversized state", () => {
  const initial = replaySample(undefined, undefined, "river-lantern");
  assert.equal(initial.status, "ok");
  const claim = { operation: "claim-guide" as const, requestId: randomUUID() };
  const credit = replaySample(initial.transcript, claim);
  assert.equal(credit.status, "ok");
  assert.equal(wallet(replaySample(credit.transcript, claim)).balance, 30);
  const purchase = replaySample(credit.transcript, { operation: "redeem", rewardId: "bamboo-guard", requestId: randomUUID() });
  assert.equal(purchase.status, "ok");
  const equipped = replaySample(purchase.transcript, { operation: "equip", slot: "frame", rewardId: "bamboo-guard", requestId: randomUUID() });
  assert.equal(equipped.status, "ok");
  assert.equal(wallet(replaySample(equipped.transcript)).equipped.frame, "bamboo-guard");
  assert.equal(wallet(replaySample(equipped.transcript)).balance, 5);
  assert.equal(replaySample(undefined, claim).status, "session-required");
  assert.equal(replaySample("river-lantern.999999").status, "session-required");
  assert.equal(replaySample("river-lantern." + "a".repeat(3500)).status, "session-required");
  assert.equal(replaySample("river-lantern." + "a".repeat(32) + "e2-0").status, "session-required");
});

test("a sample guide earns once per owner, including retries and a new request ID", () => {
  const db = openFixtureStore(":memory:");
  try {
    const a = createFixtureSession(db, "river-lantern").token!;
    const b = createFixtureSession(db, "river-lantern").token!;
    const claim = { operation: "claim-guide" as const, requestId: randomUUID() };
    assert.equal(wallet(mutateFixture(db, a, claim)).balance, 30);
    assert.equal(wallet(mutateFixture(db, a, claim)).balance, 30);
    const next = wallet(mutateFixture(db, a, { ...claim, requestId: randomUUID() }));
    assert.equal(next.balance, 30);
    assert.equal(next.ledger.filter(entry => entry.label === "Guide contribution").length, 1);
    assert.equal(wallet(readFixtureSession(db, b)).balance, 25);
    assert.equal(mutateFixture(db, a, { operation: "redeem", rewardId: "rice-stamp", requestId: claim.requestId }).status, "conflict");
    closeFixtureSession(db, a);
    assert.equal(mutateFixture(db, a, claim).status, "session-required");
  } finally {
    db.close();
  }
});

test("private fixture owners have independent balances even when the display name is identical", (t) => {
  const db = openFixtureStore(temporaryPath(t));
  try {
    const first = newOwner(db);
    const second = newOwner(db);
    const redeem = { operation: "redeem", rewardId: "lotus-hello", requestId: randomUUID() } as const;
    assert.equal(wallet(mutateFixture(db, first, redeem)).balance, 10);
    assert.equal(wallet(mutateFixture(db, first, redeem)).balance, 10);
    assert.equal(mutateFixture(db, first, { ...redeem, rewardId: "tea-toast" }).status, "conflict");
    assert.equal(createFixtureSession(db, "willow-cloud", first).account.balance, 10);
    assert.deepEqual(wallet(readFixtureSession(db, second)).owned, []);
    assert.equal(wallet(readFixtureSession(db, second)).balance, 25);
    assert.equal(mutateFixture(db, second, {
      operation: "equip", rewardId: "lotus-hello", slot: "sticker", requestId: randomUUID(),
    }).status, "not-owned");
    const saved = wallet(mutateFixture(db, first, {
      operation: "consent", enabled: true, requestId: randomUUID(),
    }));
    assert.equal(saved.publicDisplay, true);
    assert.equal(wallet(readFixtureSession(db, second)).publicDisplay, false);
    closeFixtureSession(db, first);
    assert.equal(readFixtureSession(db, first).status, "session-required");
  } finally {
    db.close();
  }
});

test("a free starter is granted once, and reversals preserve the original ledger", (t) => {
  const db = openFixtureStore(temporaryPath(t));
  try {
    const owner = newOwner(db);
    const other = newOwner(db);
    const redeem = (rewardId: RewardId) => wallet(mutateFixture(db, owner, {
      operation: "redeem", rewardId, requestId: randomUUID(),
    }));
    redeem("tea-toast");
    assert.equal(redeem("tea-toast").ledger.length, 2);
    const withBadge = redeem("rice-stamp");
    const ledgerId = withBadge.ledger[0].id;
    assert.equal(withBadge.balance, 15);
    assert.equal(mutateFixture(db, owner, {
      operation: "equip", slot: "frame", rewardId: "rice-stamp", requestId: randomUUID(),
    }).status, "invalid");
    wallet(mutateFixture(db, owner, {
      operation: "equip", slot: "badge", rewardId: "rice-stamp", requestId: randomUUID(),
    }));
    assert.equal(reverseFixtureRedemption(db, other, ledgerId).status, "not-owned");
    const reversal = wallet(reverseFixtureRedemption(db, owner, ledgerId));
    assert.equal(reversal.balance, 25);
    assert.deepEqual(reversal.equipped, {});
    assert.deepEqual(reversal.owned, ["tea-toast"]);
    assert.equal(reversal.ledger[1].id, ledgerId);
    assert.equal(wallet(reverseFixtureRedemption(db, owner, ledgerId)).ledger.length, reversal.ledger.length);
    assert.throws(() => db.prepare("DELETE FROM ledger WHERE id = ?").run(ledgerId), /append-only/);
  } finally {
    db.close();
  }
});

function spendInSeparateProcess(path: string, token: string, reward: RewardId) {
  const storeUrl = new URL("./store.ts", import.meta.url);
  const program = `
    import { createHash, randomUUID } from "node:crypto";
    import { openFixtureStore, mutateFixture } from ${JSON.stringify(storeUrl.href)};
    const db = openFixtureStore(process.env.JADE_TEST_DATABASE);
    try {
      process.stdout.write(mutateFixture(db, process.env.JADE_TEST_SESSION, {
        operation: "redeem", rewardId: process.argv[1], requestId: randomUUID(),
      }).status);
    } finally { db.close(); }
  `;
  return new Promise<string>((resolve, reject) => {
    const child = spawn(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", program, reward], {
      env: { ...process.env, JADE_TEST_DATABASE: path, JADE_TEST_SESSION: token },
      stdio: ["ignore", "pipe", "ignore"],
    });
    let status = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { status += chunk; });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve(status) : reject(new Error("Concurrent fixture worker failed")));
  });
}

test("separate processes cannot jointly spend more Cakes than the trusted ledger holds", async (t) => {
  const path = temporaryPath(t);
  const db = openFixtureStore(path);
  try {
    const owner = newOwner(db);
    const statuses = await Promise.all([
      spendInSeparateProcess(path, owner, "rice-stamp"),
      spendInSeparateProcess(path, owner, "bamboo-guard"),
    ]);
    assert.deepEqual(statuses.sort(), ["insufficient", "ok"]);
    const account = wallet(readFixtureSession(db, owner));
    assert.equal(account.owned.length, 1);
    assert.equal(account.ledger.length, 2);
    assert.ok(account.balance === 0 || account.balance === 15);
  } finally {
    db.close();
  }
});

test("opening the fixture store refuses an unrelated local database", (t) => {
  const path = temporaryPath(t);
  const other = new DatabaseSync(path);
  other.exec("CREATE TABLE unrelated (id INTEGER)");
  other.close();
  assert.throws(() => openFixtureStore(path), /Not a Jade fixture database/);
});

test("collection slots persist independently and a new review fixture preserves existing wallets", (t) => {
  const path = temporaryPath(t);
  const db = openFixtureStore(path);
  const legacy = newOwner(db);
  const reviewer = createFixtureSession(db, "plum-blossom");
  assert.ok(reviewer.token);
  const token = reviewer.token;
  try {
    assert.equal(reviewer.account.balance, 100);
    assert.equal(createFixtureSession(db, "plum-blossom", legacy).account.balance, 25);
    const redeemBanner = { operation: "redeem", rewardId: "crescent-watch", requestId: randomUUID() } as const;
    assert.equal(mutateFixture(db, legacy, redeemBanner).status, "insufficient");
    assert.equal(wallet(mutateFixture(db, token, redeemBanner)).balance, 60);
    assert.equal(wallet(mutateFixture(db, token, redeemBanner)).ledger.length, 2);
    assert.equal(wallet(mutateFixture(db, token, { operation: "redeem", rewardId: "jade-signature", requestId: randomUUID() })).balance, 35);
    const equipBanner = { operation: "equip", slot: "banner", rewardId: "crescent-watch", requestId: randomUUID() } as const;
    assert.equal(mutateFixture(db, legacy, equipBanner).status, "not-owned");
    assert.equal(mutateFixture(db, token, { ...equipBanner, slot: "nameplate", requestId: randomUUID() }).status, "invalid");
    wallet(mutateFixture(db, token, equipBanner));
    wallet(mutateFixture(db, token, { operation: "equip", slot: "nameplate", rewardId: "jade-signature", requestId: randomUUID() }));
  } finally {
    db.close();
  }
  const reopened = openFixtureStore(path);
  try {
    assert.deepEqual(wallet(readFixtureSession(reopened, token)).equipped, { banner: "crescent-watch", nameplate: "jade-signature" });
    assert.deepEqual(wallet(mutateFixture(reopened, token, { operation: "equip", slot: "nameplate", rewardId: null, requestId: randomUUID() })).equipped, { banner: "crescent-watch" });
    const account = wallet(readFixtureSession(reopened, legacy));
    assert.equal(account.balance, 25);
    assert.deepEqual(account.owned, []);
    assert.deepEqual(account.equipped, {});
  } finally {
    reopened.close();
  }
});

test("database catalogue matches the visible price, slot and version for every offer", () => {
  const migration = new URL("../../../../supabase/migrations/20261226071000_mochi_cakes_member_wallet.sql", import.meta.url);
  const expansion = new URL("../../../../supabase/migrations/20261226090000_mochi_cakes_expansion.sql", import.meta.url);
  const court = new URL("../../../../supabase/migrations/20270101020000_mochi_court_collections.sql", import.meta.url);
  const sql = readFileSync(migration, "utf8") + readFileSync(expansion, "utf8") + readFileSync(court, "utf8");
  const rows = [...sql.matchAll(/\('([^']+)', '([^']+)', '([^']+)', (\d+), '([^']+)'\)/gu)]
    .map(([, id, name, slot, cost, version]) => ({ id, name, slot, cost: Number(cost), version }));
  assert.deepEqual(rows, reviewOffers.map(({ id, name, slot, cost, version }) => ({ id, name, slot, cost, version })));
  const bundles = [...sql.matchAll(/\('([^']+)', '([^']+)', array\[([^\]]+)\]\)/gu)]
    .map(([, id, name, entries]) => ({ id, name, members: entries.replaceAll("'", "").split(", ") }));
  assert.deepEqual(bundles, reviewBundles.map(({ id, name, members }) => ({
    id, name, members: members.map((entry) => entry.id),
  })));
});

test("preview catalogue covers each reward and every bundle with stable, disjoint identifiers", () => {
  const ids = new Set([...reviewOffers, ...reviewBundles].map((offer) => offer.id));
  assert.equal(ids.size, 446);
  assert.equal(reviewOffers.length, 388);
  assert.equal(reviewBundles.length, 58);
  const sizes = { sticker: 47, banner: 36, row: 36, plate: 32, color: 53, font: 80, effect: 75, frame: 12, badge: 7, nameplate: 10 };
  for (const [slot, count] of Object.entries(sizes)) {
    assert.equal(reviewOffers.filter((item) => item.slot === slot).length, count);
  }
  for (const original of jadeOffers) {
    const offer = reviewOffers.find((item) => item.id === original.id);
    assert.ok(offer);
    assert.equal(offer.cost, original.cost);
    assert.equal(offer.slot, original.slot);
    assert.equal(offer.name, original.name);
  }
  for (const item of reviewOffers) {
    assert.match(item.id, /^[a-z0-9-]+$/u);
    assert.ok(Number.isSafeInteger(item.cost) && item.cost >= 0);
  }
  for (const bundle of reviewBundles) {
    const courtSet = bundle.id.startsWith("set-court-");
    assert.equal(bundle.members.length, courtSet ? 8 : 7);
    assert.equal(bundle.members.filter((item) => item.slot === "sticker").length, courtSet ? 2 : 1);
    assert.equal(new Set(bundle.members.map((item) => item.id)).size, bundle.members.length);
    assert.equal(new Set(bundle.members.map((item) => item.slot)).size, 7);
    assert.ok(bundle.members.every((item) => reviewOffers.includes(item)));
    assert.equal(bundle.cost, bundle.members.reduce((sum, item) => sum + item.cost, 0));
  }
});

test("the review artwork and font ledger matches every shipped file", () => {
  const base = new URL("../../review-assets/jade-expansion/", import.meta.url);
  const read = (path: string) => readFileSync(new URL(path, base));
  const sha = (path: string) => createHash("sha256").update(read(path)).digest("hex");
  const scenes = JSON.parse(read("scenes.json").toString());
  assert.equal(scenes.length, 108);
  for (const entry of scenes) {
    assert.ok(entry.alt.trim());
    const stem = entry.artVersion === "2.0" ? entry.id + "-v2" : entry.id;
    const master = "masters/" + stem + ".svg";
    if (entry.artVersion) assert.equal(entry.masterFile, master);
    assert.equal(sha(master), entry.masterSha256);
    const sizes = entry.kind === "sticker" ? [256, 512, 1024] : [384, 960, entry.width];
    const exports = sizes.map(width => "webp/" + stem + "-" + width + ".webp");
    if (entry.artVersion) assert.deepEqual(entry.files, exports);
    exports.forEach((file, index) => assert.equal(sha(file), entry["sha256_" + sizes[index]]));
  }
  const court = JSON.parse(read("../river-court/registry.json").toString());
  assert.equal(court.length, 48);
  for (const entry of court) {
    if (entry.slot === "effect") continue;
    const { master, files } = entry;
    assert.match(master.file, /^masters\/[\w-]+\.svg$/u);
    assert.equal(sha("../river-court/" + master.file), master.sha256);
    assert.ok(files.length >= 3);
    for (const file of files) {
      assert.match(file.file, /^webp\/[\w-]+\.webp$/u);
      assert.ok(file.width <= master.width && file.height <= master.height);
      assert.equal(sha("../river-court/" + file.file), file.sha256);
    }
  }
  const revised = JSON.parse(read("../river-court/legacy-revisions.json").toString());
  assert.equal(revised.length, 1);
  const terrace = revised[0];
  assert.equal(terrace.id, "tea-terrace");
  assert.equal(terrace.master.file, "masters/tea-terrace-v2.svg");
  assert.equal(sha("../river-court/" + terrace.master.file), terrace.master.sha256);
  assert.deepEqual(terrace.files.map((image: { width: number }) => image.width), [384, 960, 1920, 2400]);
  for (const image of terrace.files) {
    assert.equal(image.file, `webp/tea-terrace-v2-${image.width}.webp`);
    assert.equal(sha("../river-court/" + image.file), image.sha256);
  }
  const fonts = JSON.parse(read("fonts/provenance.json").toString());
  assert.equal(fonts.length, 75);
  for (const font of fonts) {
    if (font.id === "font-sourceserif4") {
      const source = "https://raw.githubusercontent.com/adobe-fonts/source-serif/2823e993c53fca27c5c8749f529b56a5a7c77b6b/";
      assert.equal(font.release, "4.005R");
      assert.equal(font.license, source + "LICENSE.md");
      assert.equal(font.notice, "SourceSerif4-LICENSE.md");
      assert.equal(font.noticeSha256, "75784a295293a8992f5a8d99210566e0064a012e6dab6731305e3787f15896c7");
      assert.equal(sha("fonts/" + font.notice), font.noticeSha256);
      assert.deepEqual(font.files, [{
        file: "SourceSerif4-Regular.ttf.woff2",
        source: source + "WOFF2/TTF/SourceSerif4-Regular.ttf.woff2",
        sha256: "6b053e98f0838afe81f3e784727be4583a7c13bb42f198dc5202ecffee0aaee0",
      }]);
    } else {
      assert.match(font.license, /\/ofl\//u);
    }
    for (const file of font.files) assert.equal(sha("fonts/" + file.file), file.sha256);
  }
});

test("fixture bundles charge missing items once and never grant a partial set on insufficient balance", (t) => {
  const db = openFixtureStore(temporaryPath(t));
  try {
    const owner = createFixtureSession(db, "plum-blossom").token!;
    const other = newOwner(db);
    const bundle = reviewBundles[0];
    const item = bundle.members[0];
    const redeem = { operation: "redeem", rewardId: bundle.id, requestId: randomUUID() } as const;
    assert.equal(mutateFixture(db, other, redeem).status, "insufficient");
    assert.deepEqual(wallet(readFixtureSession(db, other)).owned, []);
    wallet(mutateFixture(db, owner, { ...redeem, requestId: randomUUID(), rewardId: item.id }));
    const account = wallet(mutateFixture(db, owner, redeem));
    assert.equal(account.balance, 100 - bundle.cost);
    assert.equal(account.owned.length, 7);
    assert.equal(account.ledger.length, 8);
    assert.deepEqual(wallet(mutateFixture(db, owner, redeem)), account);
    assert.deepEqual(wallet(mutateFixture(db, owner, { ...redeem, requestId: randomUUID() })), account);
    assert.equal(mutateFixture(db, owner, { ...redeem, rewardId: "tea-toast" }).status, "conflict");
    assert.equal(mutateFixture(db, other, {
      operation: "equip", slot: item.slot, rewardId: item.id, requestId: randomUUID(),
    }).status, "not-owned");
  } finally {
    db.close();
  }
});

test("three private sticker slots support moving, full sets and safe removal", (t) => {
  const db = openFixtureStore(temporaryPath(t));
  try {
    const owner = createFixtureSession(db, "plum-blossom").token!;
    const stickers = ["tea-toast", "plum-wink", "plum-courier", "lotus-hello"];
    for (const rewardId of stickers) {
      wallet(mutateFixture(db, owner, { operation: "redeem", rewardId, requestId: randomUUID() }));
    }
    const equip = (slot: "sticker" | "sticker-2" | "sticker-3", rewardId: string) =>
      mutateFixture(db, owner, { operation: "equip", slot, rewardId, requestId: randomUUID() });
    wallet(equip("sticker", stickers[0]));
    wallet(equip("sticker-2", stickers[1]));
    assert.equal(Object.keys(wallet(equip("sticker-3", stickers[2])).equipped).length, 3);
    assert.equal(equip("sticker-2", "lotus-hello").status, "invalid");
    assert.deepEqual(wallet(equip("sticker", "lotus-hello")).equipped, { sticker: "lotus-hello" });
    assert.deepEqual(wallet(equip("sticker-3", "tea-toast")).equipped, { "sticker-3": "tea-toast" });
    assert.deepEqual(wallet(equip("sticker-2", "tea-toast")).equipped, { "sticker-2": "tea-toast" });
  } finally {
    db.close();
  }
});

test("try-on preserves saved equipment and previews replacement before an explicit choice", () => {
  const saved = Object.freeze({ sticker: "tea-toast", "sticker-2": "plum-wink", frame: "bamboo-guard" });
  const pack = previewEquipment(saved, "sticker", "lotus-hello");
  assert.deepEqual(pack, { frame: "bamboo-guard", sticker: "lotus-hello" });
  assert.deepEqual(previewEquipment(pack, "sticker-3", "tea-toast"), { frame: "bamboo-guard", "sticker-3": "tea-toast" });
  assert.deepEqual(previewEquipment(saved, "sticker-3", "tea-toast"), { frame: "bamboo-guard", "sticker-2": "plum-wink", "sticker-3": "tea-toast" });
  assert.equal(previewEquipment(saved, "sticker-2", "lotus-hello"), saved);
  assert.equal(previewEquipment(saved, "frame", "tea-toast"), saved);
  assert.equal(previewEquipment(saved, "frame", "unknown"), saved);
  assert.deepEqual(previewEquipment(saved, "frame", ""), { sticker: "tea-toast", "sticker-2": "plum-wink" });
});

test("featured sticker try-on targets the worn slot before looking for an empty one", () => {
  const plum = reviewOffers.find(offer => offer.id === "plum-wink")!;
  const pack = reviewOffers.find(offer => offer.id === "lotus-hello")!;
  for (const slot of ["sticker-2", "sticker-3"] as const) {
    const equipped = Object.freeze({ sticker: "tea-toast", [slot]: plum.id });
    const current = rewardSlot(equipped, plum);
    assert.equal(current, slot);
    assert.equal(rewardSlot({ [slot]: plum.id }, plum), slot);
    assert.deepEqual(previewEquipment(equipped, current, ""), { sticker: "tea-toast" });
    assert.equal(rewardSlot(equipped, pack), "sticker");
  }
  assert.equal(rewardSlot({ sticker: "tea-toast" }, plum), "sticker-2");
  assert.equal(rewardSlot({ sticker: "tea-toast", "sticker-2": "jade-fan" }, plum), "sticker-3");
});

test("hosted sample replay does not load SQLite, including on first redemption", () => {
  const sample = new URL("./sample.ts", import.meta.url).href;
  const result = spawnSync(process.execPath, ["--experimental-default-type=module", "--experimental-strip-types",
    "--input-type=module", "-e", `
      import { registerHooks } from "node:module";
      registerHooks({ resolve(name, context, next) {
        if (name === "node:sqlite") throw new Error("Hosted sample loaded SQLite");
        return next(name, context);
      } });
      const { replaySample } = await import(${JSON.stringify(sample)});
      const sample = replaySample("river-lantern", { operation: "redeem", requestId: crypto.randomUUID(), rewardId: "rice-stamp" });
      if (sample.status !== "ok" || sample.account.balance !== 15) throw new Error("Sample debit failed");
    `], { encoding: "utf8", timeout: 15000 });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /SQLite/);
});

test("stateless samples agree with the transactional fixture across replays and rejected actions", () => {
  const db = openFixtureStore(":memory:");
  try {
    const owner = createFixtureSession(db, "plum-blossom").token!;
    let transcript = "plum-blossom";
    const snapshot = (result: JadePavilionResult) => {
      const account = wallet(result);
      return { ...account, ledger: account.ledger.map(({ time, ...entry }) => {
        assert.ok(Number.isFinite(Date.parse(time)));
        return entry;
      }) };
    };
    function compare(action: FixtureClaim | JadeMutation) {
      const expected = mutateFixture(db, owner, action);
      const actual = replaySample(transcript, action);
      assert.equal(actual.status, expected.status, action.operation);
      if (actual.status === "ok") {
        transcript = actual.transcript;
        assert.deepEqual(snapshot(replaySample(transcript)), snapshot(expected));
      }
    }
    const redeem = (rewardId: string) => compare({ operation: "redeem", requestId: randomUUID(), rewardId });
    const claim = { operation: "claim-guide" as const, requestId: randomUUID() };
    compare({ operation: "correct-guide", requestId: randomUUID() });
    compare(claim);
    compare(claim);
    compare({ operation: "consent", requestId: claim.requestId, enabled: true });
    compare({ operation: "correct-guide", requestId: randomUUID() });
    compare({ ...claim, requestId: randomUUID() });
    compare({ operation: "equip", requestId: randomUUID(), slot: "frame", rewardId: "bamboo-guard" });
    for (const [i, rewardId] of ["tea-toast", "plum-wink", "plum-courier"].entries()) {
      redeem(rewardId);
      compare({ operation: "equip", requestId: randomUUID(), slot: (["sticker", "sticker-2", "sticker-3"] as const)[i], rewardId });
    }
    redeem("lotus-hello");
    compare({ operation: "equip", requestId: randomUUID(), slot: "sticker", rewardId: "lotus-hello" });
    compare({ operation: "equip", requestId: randomUUID(), slot: "sticker", rewardId: null });
    redeem("set-spring-lotus");
    redeem("set-spring-lotus");
    redeem("bamboo-guard");
    for (const enabled of [true, false]) compare({ operation: "consent", requestId: randomUUID(), enabled });
    assert.equal(replaySample("river-lantern." + "a".repeat(32) + "g." + "a".repeat(32) + "y").status, "session-required");
  } finally {
    db.close();
  }
});

test("wardrobe filters combine theme, tier, price, and partial bundle ownership", () => {
  const set = reviewBundles.find(bundle => bundle.id === "set-court-teahouse")!;
  const member = wallet(replaySample("river-lantern"));
  const match = (criteria: Partial<typeof initialFilters>) => rewardFilter({ ...initialFilters, ...criteria }, member, false)(set);
  assert.ok(match({ series: set.id, query: "  móchi tea ", rarity: set.rarity, price: "over" }));
  assert.ok(!match({ series: "set-court-bamboo" }));
  assert.ok(!match({ rarity: "Common" }));
  assert.ok(!match({ ownership: "available" }));
  assert.ok(match({ ownership: "locked" }));
  assert.ok(!match({ price: "25" }));
  const [first, ...rest] = set.members;
  member.owned = rest.map(piece => piece.id);
  assert.equal(rewardCost(set, member), first.cost);
  assert.ok(match({ price: "25", query: first.name, ownership: "available" }));
  assert.ok(!match({ ownership: "locked" }));
  assert.ok(match({ ownership: "unowned" }));
  assert.ok(!match({ price: "10" }));
  assert.equal(rewardState(member, set), undefined);
  member.owned.push(first.id);
  assert.equal(rewardCost(set, member), 0);
  assert.ok(!match({ price: "free" }));
  assert.ok(!match({ ownership: "locked" }));
  assert.ok(match({ ownership: "owned" }));
  assert.ok(!match({ ownership: "equipped" }));
  assert.ok(!match({ ownership: "unowned" }));
});

test("inventory never shows unowned pieces and includes worn items in Owned", () => {
  const member = wallet(replaySample("plum-blossom"));
  const frame = { ...reviewOffers.find(offer => offer.id === "bamboo-guard")!, description: "", art: [] };
  const match = (criteria: Partial<typeof initialFilters>) => rewardFilter({ ...initialFilters, ...criteria }, member, true)(frame);
  assert.equal(match({}), false);
  assert.equal(rewardFilter(initialFilters, null, true)(frame), false);
  assert.equal(rewardFilter({ ...initialFilters, ownership: "owned" }, null, false)(frame), false);
  assert.equal(rewardState({ ...member, equipped: { frame: frame.id } }, frame), undefined);
  member.owned = [frame.id];
  assert.ok(match({ ownership: "unequipped" }));
  assert.ok(match({ category: "frame", query: "Bamboo" }));
  assert.ok(!match({ category: "badge" }));
  assert.ok(!match({ ownership: "equipped" }));
  member.equipped.frame = frame.id;
  assert.ok(!match({ ownership: "unequipped" }));
  assert.ok(match({ ownership: "equipped" }) && match({ ownership: "owned" }));
  assert.equal(rewardState(member, frame), "Equipped");
  assert.equal(rewardCost(frame, null), 25);
});

test("locked and within-balance filters are disjoint across the catalogue at each cost boundary", () => {
  const member = wallet(replaySample("river-lantern"));
  const items = [...reviewOffers.map(offer => ({ ...offer, description: "", art: [] })), ...reviewBundles];
  for (const balance of [0, 1, 5, 10, 15, 20, 25, 40, 100]) {
    member.balance = balance;
    const locked = rewardFilter({ ...initialFilters, ownership: "locked" }, member, false);
    const available = rewardFilter({ ...initialFilters, ownership: "available" }, member, false);
    for (const offer of items) {
      assert.equal(locked(offer), offer.cost > balance, offer.id);
      assert.equal(available(offer), offer.cost <= balance, offer.id);
    }
  }
});

test("the single profile editor submits only changed private fields and never copies identity", () => {
  const details = {
    stamp: "snapshot", gameUid: "old-format", region: "APAC", timezone: "",
    displayName: "Member", privateBio: "", discordHandle: "private",
  };
  assert.equal(privateChanges(details, details), undefined);
  assert.deepEqual(privateChanges(details, { ...details, region: " SEA " }), { stamp: "snapshot", region: "SEA" });
  assert.deepEqual(privateChanges(details, { ...details, gameUid: " ０００１２３４５６ " }),
    { stamp: "snapshot", gameUid: "000123456" });
  assert.deepEqual(privateChanges(details, { ...details, gameUid: "" }), { stamp: "snapshot", gameUid: "" });
  for (const gameUid of ["-1", "1.2", "1e2", "1 2", "1".repeat(41)]) {
    assert.throws(() => privateChanges(details, { ...details, gameUid }), /gameUid/);
  }
  const link = randomUUID();
  const shared = selectedProfile({ status: "ok", sharing: true, link, fields: [], profile: { alias: "Jade" },
    privateDetails: details }, link);
  assert.deepEqual(shared, { alias: "Jade" });
});

test("all 446 detail pages resolve a full license only for fonts and sets containing one", async t => {
  t.mock.method(process, "cwd", () => fileURLToPath(new URL("../../", import.meta.url)));
  const notices = new Map<string, string>();
  for (const reward of reviewOffers) {
    const notice = await rewardFontNotice(reward.id);
    assert.equal(Boolean(notice), reward.slot === "font", reward.id);
    if (!notice) continue;
    assert.match(notice, /Copyright/);
    assert.match(notice, /SIL OPEN FONT LICENSE Version 1\.1/);
    assert.match(notice, /PERMISSION & CONDITIONS/);
    assert.match(notice, /DISCLAIMER/);
    assert.doesNotMatch(notice, /Contact GitHub/);
    notices.set(reward.id, notice);
  }
  assert.equal(notices.size, 80);
  for (const bundle of reviewBundles) {
    const fonts = bundle.members.filter(item => item.slot === "font");
    assert.ok(fonts.length <= 1);
    assert.equal(await rewardFontNotice(bundle.id), notices.get(fonts[0]?.id), bundle.id);
  }
  assert.equal(await rewardFontNotice("../../private"), undefined);
});
