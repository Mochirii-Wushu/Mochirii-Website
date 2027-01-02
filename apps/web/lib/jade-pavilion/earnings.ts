import type { CakeProgress, LedgerEntry } from "./types";
import { cakePolicy } from "./setup.ts";

// An authoritative closing balance and contiguous, newest-first receipts
// suffice even when earlier transactions are outside the returned window.
export function recentReceipts(balance: number, ledger: readonly LedgerEntry[], limit = ledger.length) {
  let remaining = balance;
  return ledger.slice(0, limit).map(entry => {
    const after = Number.isSafeInteger(remaining) && remaining >= 0 ? remaining : undefined;
    remaining = after === undefined ? NaN : remaining - entry.cakes;
    return { ...entry, after };
  });
}

// The walkthrough has four one-time checks and one reviewed contribution.
// The opening balance and correction debits never change gross earnings.
export function sampleProgress(ledger: readonly LedgerEntry[], state?: string, now = new Date()): CakeProgress {
  const credits = ledger.filter(entry => entry.cakes > 0 && (entry.setupTask || entry.label === "Guide contribution"));
  const completed = credits.flatMap(entry => entry.setupTask ? [entry.setupTask] : []);
  const earned = completed.length * cakePolicy.setup.rate;
  const available = cakePolicy.setup.limit - earned;
  const approvals = credits.some(entry => !entry.setupTask) || state === "declined" ? 0 : 1;
  const offset = 8 * 60 * 60 * 1000;
  const local = new Date(now.getTime() + offset);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const date = local.getUTCDate();
  const monday = date - ((local.getUTCDay() + 6) % 7);
  const period = (start: number, end: number) => ({
    earned: credits.reduce((amount, item) => amount + (Date.parse(item.time) >= start - offset ? item.cakes : 0), 0),
    signIns: 0,
    approvals,
    remaining: approvals * cakePolicy.contribution.rate + available,
    resetAt: new Date(end - offset).toISOString(),
  });
  return {
    state: "sample", rate: cakePolicy.contribution.rate, gross: credits.reduce((sum, item) => sum + item.cakes, 0),
    setup: { ...cakePolicy.setup, completed, earned, available },
    held: Number(state === "held"),
    pending: Number(["submitted", "awaiting-confirmation", "appealed"].includes(state ?? "")),
    day: period(Date.UTC(year, month, date), Date.UTC(year, month, date + 1)),
    week: period(Date.UTC(year, month, monday), Date.UTC(year, month, monday + 7)),
    month: period(Date.UTC(year, month, 1), Date.UTC(year, month + 1, 1)),
  };
}
