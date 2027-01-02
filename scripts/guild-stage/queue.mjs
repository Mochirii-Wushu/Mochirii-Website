// Local review only. The HTTP host binds the current actor and lifetime.
// Never accept a role, member code, balance, policy, or origin from the browser.
import { parse } from "./pilot.mjs";

const operations = {
  member: ["opt-in", "login", "submit", "appeal"],
  reviewer: ["approve", "deny"],
  appeal: ["approve", "deny"],
  registrar: ["register"],
  corrector: ["correct"],
  newcomer: ["confirm"],
};
const denied = { status: "session-required" };

export async function contributionQueue(context, body) {
  if (!context || !Object.hasOwn(operations, context.role) ||
      !Number.isSafeInteger(context.revision) || typeof context.run !== "function") return denied;
  if (!body || Object.getPrototypeOf(body) !== Object.prototype) return { status: "invalid" };
  const { action, revision, ...input } = body;
  if (Object.hasOwn(input, "role")) return { status: "invalid" };
  const { role, revision: started } = context;
  if (action !== "status") {
    if (revision !== context.revision) return denied;
    if (!operations[role].includes(action)) return { status: "denied" };
    if (["deny", "correct"].includes(action) && !input.reason) return { status: "invalid" };
  }
  const request = { ...input, action, role };
  if (!parse(request)) return { status: "invalid" };

  let result = await context.run(request);
  const alreadyChecked = action === "login" && result.status === "already";
  if (alreadyChecked && context.revision === started && context.role === role) {
    result = await context.run({ role, action: "status" });
  }
  if (context.revision !== started || context.role !== role) return denied;
  if (result.status !== "ok") {
    return { status: ["invalid", "denied", "conflict", "limit", "session-required", "opt-in-required"].includes(result.status)
      ? result.status : "unavailable" };
  }
  const cases = result.cases.map(({ id, kind, createdAt, updatedAt, actions, state, reason, cakes, correction }) => ({
    id, kind, createdAt, updatedAt, state, reason, cakes, correction,
    actions: actions.filter(action => operations[role].includes(action)),
  }));
  return {
    status: "ok", role, revision: context.revision, cases,
    ...(alreadyChecked ? { alreadyChecked: true } : {}),
    ...(role === "member" ? {
      balance: result.balance, opted: result.opted, progress: result.progress,
      // No account, evidence, request or database identifiers in the local queue.
      entries: result.history.slice(0, 50).map(({ label, cakes, time, rewardId }, id) =>
        ({ id, label, cakes, time, rewardId })),
    } : {}),
  };
}
