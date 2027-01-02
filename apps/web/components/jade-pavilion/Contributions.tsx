"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import "@/app/styles/jade-contributions.css";
import { useMemberWords } from "./member-words";

const kinds = {
  guide: "Guide update",
  translation: "Translation",
  accessibility: "Accessibility improvement",
  mentoring: "Newcomer mentoring",
  "event-support": "Event support",
};
const reasons = {
  duplicate: "Already recorded",
  ineligible: "Outside the earning rules",
  unverified: "Evidence could not be verified",
  error: "Incorrect decision",
};
const states = {
  registered: "Ready to submit",
  "awaiting-confirmation": "Waiting for newcomer confirmation",
  submitted: "Waiting for review",
  denied: "Declined",
  declined: "Appeal declined",
  appealed: "Appeal under review",
  awarded: "Cakes awarded",
  corrected: "Credit corrected",
  held: "Correction awaiting review",
};
const actions = {
  submit: "Submit contribution",
  confirm: "Confirm mentoring",
  approve: "Approve",
  deny: "Deny",
  appeal: "Appeal",
  correct: "Correct credit",
};
const confirmations = {
  submit: "Send for review",
  confirm: "Confirm help",
  approve: "Award Cakes",
  deny: "Confirm denial",
  appeal: "Send appeal",
  correct: "Confirm correction",
};
const errors = {
  disabled: "Earning is unavailable at the moment.",
  denied: "You cannot perform this action. Check your current guild access.",
  invalid: "Check the contribution details and try again.",
  conflict: "This contribution has changed. Refresh and review its current status.",
  limit: "The earning limit has been reached. Check the weekly and monthly limits.",
  "session-required": "Sign in with a verified guild account to view contributions.",
  unavailable: "Contributions could not be loaded. Try again.",
};
type Kind = keyof typeof kinds;
type Reason = keyof typeof reasons;
type Decision = keyof typeof actions;
type Contribution = {
  id: string;
  kind: Kind;
  reference: string;
  state: keyof typeof states;
  actions: string[];
  reason?: Reason;
  cakes?: number;
  correction?: number;
  createdAt: string;
  updatedAt?: string;
};
export type ContributionAction =
  | { operation: "status" }
  | { operation: "register"; reference: string; kind: Kind; memberKey: string; witnessKey?: string }
  | { operation: "submit" | "confirm" | "approve" | "appeal"; id: string }
  | { operation: "deny" | "correct"; id: string; reason: Reason };
type Overview = {
  status: "ok";
  memberKey: string;
  roles: string[];
  progress?: { week: number; month: number };
  policy: { rate: number; weekly: number; monthly: number };
  cases: Contribution[];
  audit?: { issued: number; redeemed: number; corrected: number; balance: number; holds: number; unlinked: number };
};
export type ContributionResult = Overview | { status: keyof typeof errors };
type Registration = Extract<ContributionAction, { operation: "register" }>;
type Props = {
  request: (action: ContributionAction) => Promise<ContributionResult>;
  sample?: boolean;
  sampleKeys?: { memberKey: string; witnessKey: string };
  onChange?: () => void;
};
type Run = (action: ContributionAction) => Promise<boolean>;

const singaporeTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Singapore", hour12: true,
});
const codePattern = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-4[a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";

function RegistrationForm({ run, busy, sampleKeys }: {
  run: Run; busy: boolean; sampleKeys?: Props["sampleKeys"];
}) {
  const [kind, setKind] = useState<Kind>("guide");
  const help = useId();

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const action: Registration = {
      operation: "register", kind,
      reference: String(data.get("reference")).trim(),
      memberKey: String(data.get("memberKey")).trim().toLowerCase(),
    };
    if (kind === "mentoring") action.witnessKey = String(data.get("witnessKey")).trim().toLowerCase();
    if (await run(action)) {
      form.reset();
      setKind("guide");
    }
  }

  return <form className="jade-contribution-form" onSubmit={register}>
    <h3>Register a contribution</h3>
    <p id={help}>Use the original guild reference for completed work. Each contribution can be recorded once.
      Use member codes and leave out names, contact details and messages.</p>
    <div className="jade-fields">
      <label>Contribution type
        <select name="kind" value={kind} disabled={busy} onChange={event => setKind(event.target.value as Kind)}>
          {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Contribution reference
        <input name="reference" type="text" required minLength={8} maxLength={48} pattern="[A-Z0-9\-]{8,48}"
          disabled={busy} autoComplete="off" spellCheck={false} aria-describedby={help} />
        <span>8–48 uppercase letters, digits or hyphens.</span>
      </label>
      <label>Member code
        <input name="memberKey" type="text" required pattern={codePattern} maxLength={36} disabled={busy}
          autoComplete="off" spellCheck={false} defaultValue={sampleKeys?.memberKey} />
      </label>
      {kind === "mentoring" && <label>Newcomer code
        <input name="witnessKey" type="text" required pattern={codePattern} maxLength={36} disabled={busy}
          autoComplete="off" spellCheck={false} defaultValue={sampleKeys?.witnessKey} />
      </label>}
    </div>
    <button type="submit" disabled={busy}>Register contribution</button>
  </form>;
}

function DecisionForm({ item, run, busy, rate }: {
  item: Contribution; run: Run; busy: boolean; rate: number;
}) {
  const [decision, setDecision] = useState<Decision>();
  const [reason, setReason] = useState<Reason | "">("");
  const context = useId();
  const prompt = useRef<HTMLHeadingElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const choices = item.actions.filter((action): action is Decision => Object.prototype.hasOwnProperty.call(actions, action));

  useEffect(() => {
    if (decision) prompt.current?.focus();
  }, [decision]);

  function cancel() {
    setReason("");
    setDecision(undefined);
    requestAnimationFrame(() => start.current?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision || busy) return;
    if (decision === "deny" || decision === "correct") {
      if (!reason) return;
      if (await run({ operation: decision, id: item.id, reason })) cancel();
    } else if (await run({ operation: decision, id: item.id })) cancel();
  }

  if (!choices.length) return null;
  if (!decision || !choices.includes(decision)) {
    return <div className="jade-actions">
      <span id={context} hidden>{kinds[item.kind]} · {item.reference}</span>
      {choices.map(action => <button key={action} type="button" disabled={busy} aria-describedby={context}
        ref={action === choices[0] ? start : undefined} className={action === "deny" ? "jade-secondary" : undefined}
        onClick={() => setDecision(action)}>{actions[action]}</button>)}
    </div>;
  }

  return <form className="jade-contribution-form jade-confirmation" onSubmit={submit}>
    <h4 ref={prompt} tabIndex={-1}>{actions[decision]} · {item.reference}</h4>
    {decision === "approve" && <p>Approve this contribution to award {rate} Cakes. Check the evidence first.</p>}
    {decision === "correct" && <p>Correct the original credit. If the Cakes were spent, the correction goes to
      review. Owned rewards stay in the collection.</p>}
    {decision === "confirm" && <p>Confirm that this member helped you with the recorded mentoring activity.</p>}
    {decision === "submit" && <p>{item.kind === "mentoring"
      ? "The newcomer must confirm your help before a leader can review this contribution."
      : "Send your completed work to a guild leader for review."}</p>}
    {decision === "appeal" && <p>Ask for another review of this decision.</p>}
    {(decision === "deny" || decision === "correct") && <label>Reason
      <select required value={reason} disabled={busy} onChange={event => setReason(event.target.value as Reason)}>
        <option value="">Choose a reason</option>
        {Object.entries(reasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}
    <div className="jade-actions">
      <button type="submit" disabled={busy}>{confirmations[decision]}</button>
      <button type="button" className="jade-secondary" disabled={busy} onClick={cancel}>Cancel</button>
    </div>
  </form>;
}

function Reconciliation({ audit }: { audit: NonNullable<Overview["audit"]> }) {
  const entries = [
    ["Cakes issued", audit.issued], ["Cakes redeemed", audit.redeemed],
    ["Cakes corrected", audit.corrected], ["Remaining Cakes", audit.balance],
    ["Corrections on hold", audit.holds], ["Cakes without evidence", audit.unlinked],
  ] as const;
  return <section className="jade-contribution-audit">
    <h3>Credit review</h3>
    <dl>
      {entries.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value.toLocaleString("en-GB")}</dd></div>)}
    </dl>
    {audit.unlinked > 0 && <p>Check the original records for credits without evidence before issuing more Cakes.</p>}
    {audit.holds > 0 && <p>Review held corrections separately. They have not changed the balance.</p>}
  </section>;
}

function Walkthrough({ roles }: { roles: string[] }) {
  return <p className="jade-contribution-guide">
    {roles.includes("registrar") ? "Try recording a guide update. Use the sample member code below and a new reference such as GUIDE-001."
      : roles.includes("reviewer") ? "Open a submitted contribution to approve or deny it. A member can appeal a denial."
      : roles.includes("corrector") ? "Choose an awarded contribution and review its original credit before confirming a correction."
      : roles.includes("newcomer") ? "Confirm a mentoring contribution after the member submits it."
      : "Submit a registered contribution. For mentoring, switch to the newcomer to confirm the help. Then switch to the reviewer."}
  </p>;
}

export function Contributions({ request, sample = false, sampleKeys, onChange }: Props) {
  const [state, setState] = useState<{
    source: Props["request"];
    overview?: Overview;
    busy?: boolean;
    notice?: string;
    error?: string;
  }>();
  const heading = useId();
  const words = useMemberWords();
  const message = useRef<HTMLParagraphElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const lifetime = useRef<AbortController>(null);
  // Never retain a previous member's history while switching profiles.
  const current = state?.source === request ? state : undefined;
  const overview = current?.overview;
  const busy = !current || current.busy === true;

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    request({ operation: "status" }).then(result => {
      if (controller.signal.aborted) return;
      setState(result.status === "ok" ? { source: request, overview: result }
        : { source: request, error: errors[result.status] });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ source: request, error: errors.unavailable });
    });
    return () => controller.abort();
  }, [request]);

  const run: Run = async action => {
    const signal = lifetime.current?.signal;
    if (busy || !signal || signal.aborted) return false;
    setState({ source: request, overview, busy: true });
    try {
      const result = await request(action);
      if (signal.aborted) return false;
      if (result.status !== "ok") {
        const retain = result.status === "invalid" || result.status === "limit" || result.status === "conflict";
        setState({ source: request, overview: retain ? overview : undefined, error: errors[result.status] });
        return false;
      }
      const notice = action.operation === "status" ? "Contributions refreshed."
        : action.operation === "register" ? "Contribution registered. The member can now submit it."
        : "Contribution updated.";
      setState({ source: request, overview: result, notice });
      onChange?.();
      return true;
    } catch {
      if (!signal.aborted) setState({ source: request, error: errors.unavailable });
      return false;
    } finally {
      if (!signal.aborted) requestAnimationFrame(() => {
        if (document.activeElement === document.body) (alert.current ?? message.current)?.focus();
      });
    }
  };

  const leader = overview?.roles.some(role => ["registrar", "reviewer", "corrector"].includes(role));
  const newcomer = overview?.roles.includes("newcomer");
  return <section className="jade-section jade-surface jade-contributions" aria-labelledby={heading}>
    <div className="jade-actions">
      <h2 id={heading}>{leader ? "Contribution review" : words("Contributions")}</h2>
      <button type="button" className="jade-secondary" disabled={busy}
        onClick={() => void run({ operation: "status" })}>{overview ? "Refresh" : "Try again"}</button>
    </div>
    <p ref={message} role="status" tabIndex={-1}>
      {busy ? overview ? "Updating contributions…" : "Opening contributions…" : current?.notice}
    </p>
    {current?.error && <p ref={alert} tabIndex={-1} role="alert">{current.error}</p>}
    {overview && <>
      <p>{sample ? "Sample rules" : "Earning rules"} · {overview.policy.rate} Cakes per approved contribution.
        Up to {overview.policy.weekly} per week and {overview.policy.monthly} per month, Singapore time.</p>
      {overview.progress && <div className="jade-progress">
        <label>Approvals this week · {overview.progress.week} of {overview.policy.weekly}
          <progress value={overview.progress.week} max={overview.policy.weekly} />
        </label>
        <label>This month · {overview.progress.month} of {overview.policy.monthly}
          <progress value={overview.progress.month} max={overview.policy.monthly} />
        </label>
      </div>}
      {sample && <Walkthrough roles={overview.roles} />}
      <details className="jade-composer">
        <summary>My member code</summary>
        <p>Give this code to a guild leader to record your contribution or confirm mentoring. Keep it private.</p>
        <code>{overview.memberKey}</code>
      </details>
      {overview.roles.includes("registrar") && <RegistrationForm run={run} busy={busy}
        sampleKeys={sample ? sampleKeys : undefined} />}
      <ContributionList overview={overview} busy={busy} run={run} leader={leader} newcomer={newcomer} />
      {overview.audit && <Reconciliation audit={overview.audit} />}
    </>}
  </section>;
}

export function ContributionList({ overview, busy, run, leader, newcomer }: {
  overview: Pick<Overview, "cases" | "policy">; busy: boolean; run: Run; leader?: boolean; newcomer?: boolean;
}) {
  return (
    <section aria-label="Contribution history">
      <h3>{leader ? "Review requests" : newcomer ? "Mentoring requests" : "My contributions"}</h3>
      {!overview.cases.length && <p>{leader ? "There are no contributions to review."
        : newcomer ? "No mentoring requests need your confirmation."
        : "No contributions yet. Ask a guild leader to record completed work, then submit it here."}</p>}
      <ul className="jade-contribution-list">
        {overview.cases.map(item => <li key={item.id} className="jade-surface">
          <div className="jade-contribution-title">
            <h4>{kinds[item.kind]} · {item.reference}</h4>
            <span className="jade-contribution-state">{states[item.state]}</span>
          </div>
          <p><time dateTime={item.createdAt}>{singaporeTime.format(new Date(item.createdAt))} SGT</time>
            {item.cakes !== undefined && <> · {item.cakes} Cakes</>}</p>
          {item.updatedAt && item.updatedAt !== item.createdAt &&
            <p>Updated <time dateTime={item.updatedAt}>{singaporeTime.format(new Date(item.updatedAt))} SGT</time></p>}
          {item.correction !== undefined && item.correction !== 0 &&
            <p>Credit correction · −{Math.abs(item.correction)} Cakes</p>}
          {item.reason && <p>Reason · {reasons[item.reason]}</p>}
          {item.state === "held" && <p>The original credit is under review. Owned rewards remain yours.</p>}
          <DecisionForm key={item.state} item={item} busy={busy} run={run} rate={overview.policy.rate} />
        </li>)}
      </ul>
    </section>
  );
}
