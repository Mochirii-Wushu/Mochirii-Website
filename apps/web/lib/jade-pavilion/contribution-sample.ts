import type { ContributionAction, ContributionResult } from "../../components/jade-pavilion/Contributions";
import type { JadeAccount } from "./types";

type Overview = Extract<ContributionResult, { status: "ok" }>;
type Case = Overview["cases"][number];
type Actor = "member" | "registrar" | "newcomer" | "reviewer" | "appeal" | "corrector";
export const sampleActors = {
  member: "Member", registrar: "Guild registrar", newcomer: "Newcomer",
  reviewer: "Reviewer", appeal: "Appeal reviewer", corrector: "Correction reviewer",
} as const;
export const sampleKeys = {
  memberKey: "10000000-0000-4000-8000-000000000001",
  witnessKey: "10000000-0000-4000-8000-000000000002",
};
const roles: Record<Actor, string[]> = {
  member: [], registrar: ["registrar"], newcomer: ["newcomer"], reviewer: ["reviewer"],
  appeal: ["reviewer"], corrector: ["corrector"],
};
const decisions: Record<Case["state"], Partial<Record<Actor, string[]>>> = {
  registered: { member: ["submit"] },
  "awaiting-confirmation": { newcomer: ["confirm"] },
  submitted: { reviewer: ["approve", "deny"] },
  denied: { member: ["appeal"] },
  appealed: { appeal: ["approve", "deny"] },
  awarded: { corrector: ["correct"] },
  declined: {}, corrected: {}, held: {},
};

export function sampleOverview(account: JadeAccount, actor: Actor, current?: Case): Overview {
  const visible = current && (actor !== "newcomer" || current.kind === "mentoring");
  const cases = visible ? [{ ...current, actions: decisions[current.state][actor] ?? [] }] : [];
  const memberKey = actor === "member" ? sampleKeys.memberKey : actor === "newcomer" ? sampleKeys.witnessKey
    : "10000000-0000-4000-8000-00000000000" + (Object.keys(sampleActors).indexOf(actor) + 2);
  const audit = actor === "reviewer" || actor === "appeal" || actor === "corrector" ? {
    issued: account.ledger.filter(row => row.cakes > 0).reduce((sum, row) => sum + row.cakes, 0),
    redeemed: account.ledger.filter(row => row.rewardId).reduce((sum, row) => sum - row.cakes, 0),
    corrected: account.ledger.filter(row => row.label === "Mochi Cakes correction").length * 5,
    balance: account.balance, holds: current?.state === "held" ? 1 : 0,
    unlinked: account.ledger.filter(row => row.label === "Starting balance").reduce((sum, row) => sum + row.cakes, 0),
  } : undefined;
  const earned = actor === "member" && current?.cakes ? 1 : 0;
  return { status: "ok", roles: roles[actor], memberKey, cases, progress: { week: earned, month: earned }, policy: { rate: 5, weekly: 2, monthly: 6 }, audit };
}

// This is a single fictional exercise, isolated from the member API and its
// evidence registry. Only sample controls may invoke the local wallet.
export function nextSample(actor: Actor, action: ContributionAction, current?: Case): Case | null {
  const time = new Date().toISOString();
  if (action.operation === "register") {
    if (actor !== "registrar" || current || action.memberKey !== sampleKeys.memberKey ||
      !/^[A-Z0-9-]{8,48}$/.test(action.reference) ||
      !["guide", "translation", "accessibility", "mentoring", "event-support"].includes(action.kind) ||
      (action.kind === "mentoring" ? action.witnessKey !== sampleKeys.witnessKey : action.witnessKey !== undefined)) return null;
    return { id: crypto.randomUUID(), kind: action.kind, reference: action.reference, state: "registered", createdAt: time, actions: [] };
  }
  if (!current || action.operation === "status" || action.id !== current.id ||
    !decisions[current.state][actor]?.includes(action.operation)) return null;
  const updated = { ...current, updatedAt: time };
  switch (action.operation) {
    case "submit": return { ...updated, state: current.kind === "mentoring" ? "awaiting-confirmation" : "submitted" };
    case "confirm": return { ...updated, state: "submitted" };
    case "deny": return { ...updated, state: current.state === "appealed" ? "declined" : "denied", reason: action.reason };
    case "appeal": return { ...updated, state: "appealed" };
    case "approve": return { ...updated, state: "awarded", cakes: 5, reason: undefined };
    case "correct": return { ...updated, state: "corrected", correction: -5, reason: action.reason };
  }
}

export function readSampleCase(raw: string | undefined, account: JadeAccount): Case | undefined {
  if (!raw || raw.length > 1024) return;
  try {
    const { persona, item } = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (persona !== account.persona || !item || !Object.hasOwn(decisions, item.state) ||
      !/^[A-Z0-9-]{8,48}$/.test(item.reference) || !/^[0-9a-f-]{36}$/.test(item.id) ||
      !["guide", "translation", "accessibility", "mentoring", "event-support"].includes(item.kind) ||
      !Number.isFinite(Date.parse(item.createdAt))) return;
    return item;
  } catch {
    return;
  }
}
