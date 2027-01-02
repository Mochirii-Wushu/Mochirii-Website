import assert from "node:assert/strict";
import test from "node:test";
import { contributionQueue } from "./queue.mjs";

const id = "00000000-0000-4000-8000-000000000001";
const fixture = {
  status: "ok", balance: 0, opted: false, profile: {}, history: [], sharing: false,
  cases: [{ id, kind: "guide", actions: ["submit", "approve"], reference: "private", proof: "internal" }],
};

test("only the current session supplies an actor and matching revision", async () => {
  const ctx = { role: "member", revision: 4, run: () => assert.fail("must not execute") };
  for (const body of [
    { action: "status", role: "reviewer" }, { action: "submit", id }, { action: "submit", id, revision: 3 },
    { action: "approve", id, revision: 4 }, { action: "submit", id, revision: 4, amount: 100 },
    { action: "register", kind: "guide", revision: 4 }, { action: "withdraw", revision: 4 },
    { action: "redeem", id: "tea-toast", revision: 4 }, null,
  ]) assert.notEqual((await contributionQueue(ctx, body)).status, "ok");
  for (const role of ["revoked", "peer", "toString", "__proto__"]) {
    assert.equal((await contributionQueue({ ...ctx, role }, { action: "status" })).status, "session-required");
  }
});

test("omit profile, proof, references, other roles' actions and reviewer balances", async () => {
  for (const role of ["reviewer", "member"]) {
    const result = await contributionQueue({ role, revision: 4, run: () => fixture }, { action: "status" });
    assert.equal(result.status, "ok");
    assert.equal("balance" in result, role === "member");
    assert.deepEqual(result.cases[0].actions, [role === "member" ? "submit" : "approve"]);
    assert.doesNotMatch(JSON.stringify(result), /reference|private|internal|profile|history|proof/);
  }
});

test("recheck lifetime after authorization and require a reason", async () => {
  const ctx = { role: "corrector", revision: 7, run: () => { ctx.revision++; return fixture; } };
  const action = { action: "correct", id, revision: 7 };
  assert.equal((await contributionQueue(ctx, action)).status, "invalid");
  assert.equal((await contributionQueue(ctx, { ...action, reason: "error" })).status, "session-required");
  assert.equal(ctx.revision, 8);
});

test("a second sign-in reads the current member balance without retrying the award", async () => {
  const calls = [];
  const ctx = { role: "member", revision: 7, run: ({ action }) => {
    calls.push(action);
    return action === "login" ? { status: "already" } : { ...fixture, balance: 1, opted: true };
  } };
  const result = await contributionQueue(ctx, { action: "login", revision: 7 });
  assert.deepEqual(calls, ["login", "status"]);
  assert.equal(result.status, "ok");
  assert.equal(result.balance, 1);
  assert.equal(result.alreadyChecked, true);
  ctx.run = () => { ctx.revision++; return { status: "already" }; };
  assert.equal((await contributionQueue(ctx, { action: "login", revision: 7 })).status, "session-required");
});

test("private progress and bounded receipts are visible to the acting member only", async () => {
  const progress = { state: "unavailable", gross: 1, held: 0, pending: 0 };
  const history = Array.from({ length: 60 }, () => ({
    label: "Earned Mochi Cakes", cakes: 1, time: "2027-01-01T04:00:00Z", rewardId: null,
    id: 1010, requestId: id, userId: "private",
  }));
  for (const role of ["member", "reviewer", "registrar", "corrector", "appeal", "newcomer"]) {
    const result = await contributionQueue({ role, revision: 1, run: () => ({ ...fixture, progress, history }) },
      { action: "status" });
    assert.equal(result.status, "ok");
    assert.equal("entries" in result, role === "member");
    assert.equal("progress" in result, role === "member");
    if (role === "member") {
      assert.deepEqual(result.progress, progress);
      assert.equal(result.entries.length, 50);
      assert.equal(result.entries[0].id, 0);
      assert.doesNotMatch(JSON.stringify(result.entries), /private|requestId|userId|1010/);
    }
  }
});
