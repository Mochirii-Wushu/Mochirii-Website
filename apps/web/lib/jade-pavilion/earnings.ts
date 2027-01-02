import type { CakeProgress, LedgerEntry } from "./types";

// An authoritative closing balance and contiguous, newest-first receipts
// suffice even when earlier transactions are outside the returned window.
export function recentReceipts(balance: number, ledger: readonly LedgerEntry[], limit = 50) {
  let remaining = balance;
  return ledger.slice(0, limit).map(entry => {
    const after = Number.isSafeInteger(remaining) && remaining >= 0 ? remaining : undefined;
    remaining = after === undefined ? NaN : remaining - entry.cakes;
    return { ...entry, after };
  });
}

// The only award in the fictional walkthrough is one reviewed contribution.
// No sign-in credits, real grant path, or earnings from the opening balance.
export function sampleProgress(ledger: readonly LedgerEntry[], state?: string, now = new Date()): CakeProgress {
  const credit = ledger.find(entry => entry.label === "Guide contribution" && entry.cakes > 0);
  const offset = 8 * 60 * 60 * 1000;
  const local = new Date(now.getTime() + offset);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const date = local.getUTCDate();
  const monday = date - ((local.getUTCDay() + 6) % 7);
  const period = (start: number, end: number) => ({
    earned: credit && Date.parse(credit.time) >= start - offset ? credit.cakes : 0,
    signIns: 0,
    approvals: credit || state === "declined" ? 0 : 1,
    resetAt: new Date(end - offset).toISOString(),
  });
  return {
    state: "sample", rate: 5, gross: credit?.cakes ?? 0,
    held: Number(state === "held"),
    pending: Number(["submitted", "awaiting-confirmation", "appealed"].includes(state ?? "")),
    day: period(Date.UTC(year, month, date), Date.UTC(year, month, date + 1)),
    week: period(Date.UTC(year, month, monday), Date.UTC(year, month, monday + 7)),
    month: period(Date.UTC(year, month, 1), Date.UTC(year, month + 1, 1)),
  };
}
