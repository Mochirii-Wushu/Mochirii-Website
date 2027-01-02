"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ContributionList, type ContributionAction, type ContributionResult } from "./Contributions";
import { cakePolicy } from "@/lib/jade-pavilion/setup";
import { AccountSetup } from "./AccountSetup";
import { PilotRules } from "./PilotRules";
import { CakesHistory, CakesSummary } from "./CakesSummary";
import type { CakeProgress, LedgerEntry } from "@/lib/jade-pavilion/types";
import { notifyReview, useReviewSession } from "./RewardCatalogue";

const sources = { guide: "Guide update", mentoring: "Newcomer mentoring", site: "Accessibility improvement", discord: "Event support" };
const kinds = { guide: "guide", mentoring: "mentoring", site: "accessibility", discord: "event-support" } as const;
const roles = {
  member: "Member", registrar: "Registrar", reviewer: "Reviewer",
  appeal: "Appeal reviewer", corrector: "Correction reviewer", newcomer: "Newcomer",
};
const errors = {
  "session-required": "Your session changed. Sign in again to continue.",
  "opt-in-required": "Join the earning pilot before claiming a sign-in.",
  limit: "You’ve reached the weekly or monthly limit.",
  conflict: "This contribution has already changed. Refresh to see its status.",
  denied: "Your current role cannot take that action.",
  invalid: "Check your selection and try again.",
  unavailable: "Unable to check contributions. Try again.",
};
type Cases = Extract<ContributionResult, { status: "ok" }>["cases"];
type Queue = {
  status: "ok"; role: keyof typeof roles; revision: number; opted?: boolean; balance?: number; alreadyChecked?: boolean;
  progress?: CakeProgress; entries?: LedgerEntry[];
  cases: Array<Omit<Cases[number], "reference" | "kind"> & { kind: keyof typeof sources }>;
};
type Input = Exclude<ContributionAction, { operation: "register" }> | { operation: "register"; kind: keyof typeof sources }
  | { operation: "login" | "opt-in" };

async function request({ operation, ...input }: Input, signal: AbortSignal, revision?: number):
  Promise<Queue | { status: keyof typeof errors }> {
  try {
    const response = await fetch("/pilot/contributions", {
      method: "POST", cache: "no-store", signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: operation, revision, ...input }),
    });
    if (response.ok) return await response.json();
  } catch { /* Do not retain an account across a failed check. */ }
  return { status: "unavailable" };
}

// Available only to the bound local review session. Roles and evidence come from the server.
export function ReviewContributions() {
  useReviewSession(true);
  const [queue, setQueue] = useState<Queue>();
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const active = useRef<AbortController | null>(null);
  const message = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    active.current = controller;
    request({ operation: "status" }, signal).then(next => {
      if (signal.aborted) return;
      active.current = null;
      setBusy(false);
      if (next.status === "ok") setQueue(next);
      else setNotice(errors[next.status] || errors.unavailable);
    });
    return () => { controller.abort(); active.current?.abort(); active.current = null; };
  }, []);

  async function act(input: Input) {
    if (active.current) return false;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    const next = await request(input, controller.signal, queue?.revision);
    if (controller.signal.aborted) return false;
    active.current = null;
    setBusy(false);
    requestAnimationFrame(() => message.current?.focus());
    if (next.status !== "ok") {
      if (!["conflict", "limit", "invalid"].includes(next.status)) setQueue(undefined);
      setNotice(errors[next.status] || errors.unavailable);
      return false;
    }
    setQueue(next);
    setNotice(next.alreadyChecked ? "You’ve already received today’s sign-in Cake."
      : input.operation === "status" ? "Contributions checked." : "Account updated.");
    if (input.operation !== "status") notifyReview();
    return true;
  }

  const member = queue?.role === "member";
  const wallet = member && queue.balance !== undefined && queue.entries
    ? { balance: queue.balance, ledger: queue.entries, progress: queue.progress } : null;
  const cases = queue?.cases.map(item => ({ ...item, kind: kinds[item.kind], reference: new Date(item.createdAt).toLocaleDateString("en-GB", { timeZone: "Asia/Singapore" }) })) ?? [];
  return <main className="jade-pavilion" id="main">
    <div className="jade-wrap">
      <h1>{member ? "Earn Mochi Cakes" : "Guild contributions"}</h1>
      <div className="jade-actions">
        <Link className="jade-link" href="/pilot" target="_top" prefetch={false}>Change role or manage privacy</Link>
        {member && <Link className="jade-link" href="/account/collection" prefetch={false}>Your collection</Link>}
        <button type="button" disabled={busy} onClick={() => void act({ operation: "status" })}>Refresh</button>
      </div>
      <p ref={message} role="status" tabIndex={-1}>{busy ? "Checking your account…" : notice}</p>
      {wallet && <CakesSummary account={wallet} hub />}
      {wallet && <AccountSetup account={{ ...wallet, reviewMember: true }} pending={busy}
        onResult={next => {
          if (next.status === "ok") {
            notifyReview();
            void act({ operation: "status" });
          } else setQueue(undefined);
        }} />}
      {queue && <section id="contributions" className="jade-section jade-surface jade-contributions" aria-label="Contributions">
        <h2>{roles[queue.role]}</h2>
        <p>Fictional accounts only. Participation is optional. Guild activities stay free.</p>
        <PilotRules />
        {member && queue.balance !== undefined && <>
          <button type="button" disabled={busy} onClick={() => void act({ operation: queue.opted ? "login" : "opt-in" })}>
            {queue.opted ? "Check today’s sign-in" : "Join the 30-day pilot"}
          </button>
        </>}
        {queue.role === "registrar" && <>
          <h3>Record completed work</h3>
          <p>Choose a verified guild record. Each can be used once.</p>
          <div className="jade-actions">{(Object.keys(sources) as Array<keyof typeof sources>).map(kind =>
            <button key={kind} type="button" disabled={busy} onClick={() => void act({ operation: "register", kind })}>
              {sources[kind]}
            </button>)}</div>
        </>}
        <ContributionList overview={{ cases, policy: {
          rate: cakePolicy.contribution.rate, weekly: cakePolicy.contribution.week, monthly: cakePolicy.contribution.month,
        } }} busy={busy}
          run={action => action.operation === "register" ? Promise.resolve(false) : act(action)}
          leader={!member && queue.role !== "newcomer"} newcomer={queue.role === "newcomer"} />
      </section>}
      {wallet && <CakesHistory account={wallet} compact />}
    </div>
  </main>;
}
