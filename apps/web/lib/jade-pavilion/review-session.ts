import "server-only";
import nodeProcess from "node:process";
import { cookies, headers } from "next/headers";
import type { CakeProgress, EquipmentSlot, FixtureClaim, JadeMutation, JadePavilionResult, LedgerEntry } from "./types";
import type { ProfileDraft, ProfileResult, ProfileView } from "./profile";

type Change = JadeMutation | FixtureClaim;
type Request =
  | { action: "status" }
  | { action: "setup"; task: string; answer: string; requestId: string }
  | { action: "view"; link: string }
  | { action: "view"; handle: string }
  | { action: "share"; revision: string } & ProfileDraft
  | { action: "redeem" | "equip" | "unequip"; id?: string; slot?: EquipmentSlot; requestId: string };

type Projection = {
  status: "ok";
  balance: number;
  owned: string[];
  equipped: Partial<Record<EquipmentSlot, string>>;
  history: LedgerEntry[];
  progress?: CakeProgress;
  profile: ProfileView;
  fields: string[];
  sharing: boolean;
  revision: string;
  link?: string;
  handle?: string;
};
type Result = Projection | { status: "ok"; profile: ProfileView } | { status: "session-required" | "invalid" | "conflict" | "insufficient" | "not-owned" | "unavailable" | "handle-unavailable" };
type ReviewProcess = NodeJS.Process & {
  mochiReviewMember?: (session: string, request: Request) => Promise<Result>;
};

// Only the isolated reviewer can supply this in-process capability. There is
// no HTTP service URL, role selector, account identifier or credential here.
export async function reviewSession(write: boolean) {
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.MOCHIRII_LOCAL_REVIEW_FIXTURES !== "1") return null;
  const session = (await cookies()).get("mochi-review-member")?.value;
  if (!session) return null;
  const request = await headers();
  const host = request.get("host") ?? "";
  const run = (nodeProcess as ReviewProcess).mochiReviewMember;
  if (!run || !/^[a-f0-9]{64}$/.test(session) || !/^127\.0\.0\.1:\d{1,5}$/.test(host) ||
      (request.get("x-forwarded-host") ?? host) !== host ||
      (write && request.get("origin") !== "http://" + host)) {
    return async (): Promise<Result> => ({ status: "session-required" });
  }
  return (input: Request) => run(session, input);
}

type Session = NonNullable<Awaited<ReturnType<typeof reviewSession>>>;

export async function reviewWallet(run: Session, change?: Change): Promise<JadePavilionResult> {
  let result: Result;
  if (!change) result = await run({ action: "status" });
  else if (change.operation === "setup") {
    if (change.persona) return { status: "conflict" };
    result = await run({ action: "setup", task: change.task, answer: change.answer, requestId: change.requestId });
    if (!["ok", "session-required", "invalid", "conflict"].includes(result.status)) return { status: "unavailable" };
  } else if (change.operation === "redeem") {
    result = await run({ action: "redeem", id: change.rewardId, requestId: change.requestId });
  } else if (change.operation === "equip") {
    result = await run(change.rewardId
      ? { action: "equip", id: change.rewardId, slot: change.slot, requestId: change.requestId }
      : { action: "unequip", slot: change.slot, requestId: change.requestId });
  } else return { status: "invalid" };

  if (result.status !== "ok") return { status: result.status === "handle-unavailable" ? "invalid" : result.status };
  if (!("balance" in result)) return { status: "unavailable" };
  return { status: "ok", account: {
    reviewMember: true,
    displayName: result.profile?.alias || "Lotus Gardener",
    balance: result.balance,
    owned: result.owned,
    equipped: result.equipped,
    publicDisplay: false,
    ledger: result.history,
    progress: result.progress,
  } };
}

export async function reviewProfile(run: Session, draft?: ProfileDraft, revision?: string): Promise<ProfileResult> {
  const result = await run(draft
    ? { action: "share", ...draft, revision: revision ?? "" }
    : { action: "status" });
  if (result.status !== "ok") {
    return { status: result.status === "insufficient" || result.status === "not-owned" ? "invalid" : result.status };
  }
  if (!("balance" in result)) return { status: "unavailable" };
  return {
    status: "ok", link: result.link, profile: result.profile, sharing: result.sharing, fields: result.fields,
    revision: result.revision, handle: result.handle,
  };
}
