import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createPilot, parse } from "./pilot.mjs";

test("setup allows a checked security answer and no identity or grant input", () => {
  const opts = { task: "privacy", answer: "choose-sharing", requestId: randomUUID() };
  const base = { role: "member", action: "setup" };
  assert.deepEqual(parse({ ...base, ...opts }), { ...base, opts });
  for (const invalid of [
    { answer: "yes" }, { requestId: undefined }, { member: randomUUID() },
    { consent: true }, { amount: 2 }, { provider: "discord" }, { task: "apple" },
    { task: "__proto__" }, { task: "google" }, { task: "twitch" },
  ]) assert.equal(parse({ ...base, ...opts, ...invalid }), undefined);
});

test("stage stays closed without the complete explicit server binding", async () => {
  const unsafe = {
    enabled: "false",
    authorize: async () => ({}),
    rpc: async () => ({ status: "ok" }),
    afterWithdrawal: async () => ({}),
  };
  for (
    const args of [{}, { enabled: true }, {
      enabled: true,
      rpc: async () => ({ status: "ok" }),
    }, unsafe]
  ) {
    assert.deepEqual(
      await createPilot(args).run({ role: "member", action: "status" }),
      { status: "disabled" },
    );
  }
});

test("no browser-provided role grant, balance, origin, proof, or target account", () => {
  const role = "member";
  for (
    const command of [
      { role: "moderator", action: "status" },
      { role, action: "grant", balance: 500 },
      { role, action: "login", time: Date.now() },
      { role, action: "attest", purpose: "login" },
      { role, action: "redeem", id: "tea-toast", cost: 0 },
      { role, action: "register", kind: "guide", origin: randomUUID() },
      { role, action: "status", userId: randomUUID() },
      { role, action: "equip", id: "tea-toast", slot: "sticker-4" },
      { role, action: "unequip" },
      { role, action: "download", id: "unknown" },
    ]
  ) assert.equal(parse(command), undefined);
});

test("private profile default, explicit field consent and stale-version input validation", () => {
  const input = { role: "member", action: "share" };
  assert.deepEqual(parse({ ...input, alias: "Keeper" }).opts, {
    alias: "Keeper",
    fields: [],
    sharing: false,
  });
  const revision = "1".repeat(64);
  const save = {
    alias: "Keeper",
    bio: "Guide editor",
    fields: ["bio"],
    sharing: true,
    revision,
  };
  assert.deepEqual(parse({ ...input, ...save }).opts, save);
  const lookup = { role: "peer", action: "view", handle: "orchid-nine" };
  assert.deepEqual(parse(lookup).opts, { handle: lookup.handle });
  assert.equal(parse({ ...input, ...save, handle: lookup.handle }).opts.handle, lookup.handle);
  for (const handle of ["*", "a", "a--z", "rose123456", "abc?id", "ab/../../root"]) {
    assert.equal(parse({ ...lookup, handle }), undefined);
  }
  assert.equal(parse({ ...input, ...save, sharing: false, fields: [], handle: lookup.handle }), undefined);
  assert.equal(parse({ ...lookup, role: "reviewer", userId: randomUUID() }), undefined);
  for (
    const fields of [["uid"], ["bio", "bio"], ["balance"], ["email"], ["login"]]
  ) {
    assert.equal(parse({ ...input, fields }), undefined);
  }
  for (
    const change of [
      { sharing: true },
      { sharing: false, fields: ["bio"] },
      { revision: "?" },
      { alias: "X" },
      { bio: "a".repeat(1001) },
      { role: "peer" },
    ]
  ) {
    assert.equal(parse({ ...input, ...change }), undefined);
  }
});

test("request identity preserved for all three independent sticker slots", () => {
  for (const slot of ["sticker", "sticker-2", "sticker-3"]) {
    const requestId = randomUUID();
    const command = { id: "tea-toast", slot, requestId };
    assert.deepEqual(
      parse({ role: "member", action: "equip", ...command }).opts,
      command,
    );
    assert.deepEqual(
      parse({ role: "member", action: "unequip", slot, requestId }).opts,
      { slot, requestId },
    );
  }
});

test("missing authorization cannot invoke wallet, withdrawal revokes before return", async () => {
  const steps = [];
  const pilot = createPilot({
    enabled: true,
    authorize: async (role) => role === "member" ? {} : null,
    rpc: async (_session, action) => {
      steps.push(action);
      return { status: "ok" };
    },
    afterWithdrawal: async (_session, _action, response) => {
      steps.push("signed out");
      return response;
    },
    dispose: async () => {
      steps.push("disposed");
    },
  });
  assert.equal(
    (await pilot.run({ role: "revoked", action: "status" })).status,
    "session-required",
  );
  assert.deepEqual(steps, []);
  assert.equal(
    (await pilot.run({ role: "member", action: "withdraw" })).status,
    "ok",
  );
  assert.deepEqual(steps, ["withdraw", "signed out"]);
  await pilot.dispose();
  assert.equal(
    (await pilot.run({ role: "member", action: "status" })).status,
    "unavailable",
  );
  assert.deepEqual(steps, ["withdraw", "signed out", "disposed"]);
});
