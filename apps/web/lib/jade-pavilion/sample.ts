import { bundleById, fitsSlot, missingOffers, previewEquipment, reviewById, reviewSlots, stickerSlots } from "../member-perks/jade-expansion.ts";
import type { EquipmentSlot, FixtureClaim, FixturePersona, JadeAccount, JadeMutation, JadePavilionResult } from "./types.ts";
import { personas } from "./fixture-config.ts";
import { cakePolicy, setupAnswers, setupTasks, validSetup, type SetupTask } from "./setup.ts";

type Action = JadeMutation | FixtureClaim;
const slots = [...reviewSlots, ...stickerSlots];
const ids = [...reviewById.keys(), ...bundleById.keys()];
const maxActions = 64;
const maxLength = 3500;

// Only the fictional profile and a bounded list of catalogue actions travel in
// the browser. Never accept balances, user IDs, grants or ownership as input.
function encode(action: Action) {
  const key = action.requestId.replaceAll("-", "");
  switch (action.operation) {
    case "setup": return key + "a" + setupTasks.indexOf(action.task);
    case "claim-guide": return key + "g";
    case "correct-guide": return key + "c";
    case "consent": return key + (action.enabled ? "y" : "n");
    case "redeem": return key + "r" + ids.indexOf(action.rewardId);
    case "equip": return key + "e" + slots.indexOf(action.slot) + "-" + (action.rewardId === null ? "" : ids.indexOf(action.rewardId));
  }
}

function decode(value: string): Action | null {
  const match = /^([a-f0-9]{32})(g|c|y|n|a[0-3]|r\d{1,3}|e\d{1,2}-\d{0,3})$/i.exec(value);
  if (!match) return null;
  const requestId = match[1].replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
  const code = match[2];
  if (code.startsWith("a")) {
    const task = setupTasks[Number(code[1])];
    return { operation: "setup", task, answer: setupAnswers[task], requestId };
  }
  if (code === "g") return { operation: "claim-guide", requestId };
  if (code === "c") return { operation: "correct-guide", requestId };
  if (code === "y" || code === "n") return { operation: "consent", requestId, enabled: code === "y" };
  if (code.startsWith("r")) {
    const rewardId = ids[Number(code.slice(1))];
    return rewardId ? { operation: "redeem", requestId, rewardId } : null;
  }
  const [index, reward] = code.slice(1).split("-");
  const slot = slots[Number(index)] as EquipmentSlot | undefined;
  if (!slot) return null;
  if (!reward) return { operation: "equip", requestId, slot, rewardId: null };
  const offer = reviewById.get(ids[Number(reward)]);
  return offer && fitsSlot(slot, offer) ? { operation: "equip", requestId, slot, rewardId: offer.id } : null;
}

export function replaySample(value: string | undefined, action?: Action, start?: FixturePersona) {
  if (value && value.length > maxLength) return { status: "session-required" as const };
  // Preserve sample receipt dates across serverless replays. Timestamps are
  // display-only and cannot change a price, entitlement, or issue a credit.
  const now = Math.floor(Date.now() / 1000);
  let previousTime = 0;
  const events = (value || start || "").split(".").map(part => {
    const [code, encoded, ...extra] = part.split("~");
    const seconds = encoded === undefined ? now : Number.parseInt(encoded, 36);
    if (extra.length || seconds < previousTime || seconds > now || seconds < 1 ||
      (encoded !== undefined && encoded !== seconds.toString(36))) return null;
    previousTime = seconds;
    return { code, seconds };
  });
  const first = events.shift();
  const profile = first?.code;
  if (profile !== "plum-blossom" && profile !== "river-lantern" && profile !== "willow-cloud") {
    return { status: "session-required" as const };
  }
  if (!first || events.length > maxActions) return { status: "session-required" as const };
  // Rebuild only a fictional view. No database handles, identities or grants
  // are shared between requests. The server catalogue supplies every price.
  const account: JadeAccount = {
    persona: profile, displayName: personas[profile].name, balance: 0,
    owned: [], equipped: {}, publicDisplay: false, ledger: [],
  };
  const seen = new Map<string, { code: string; stamp: number }>();
  let stamp = first.seconds;
  function record(label: string, cakes: number, rewardId: string | null = null, setupTask?: SetupTask) {
    const time = new Date(stamp * 1000).toISOString();
    account.balance += cakes;
    account.ledger.unshift({ id: account.ledger.length + 1, label, cakes, time, rewardId, ...(setupTask && { setupTask }) });
  }
  record("Starting balance", personas[profile].openingCakes);
  let guideEntry = 0;
  let corrected = false;
  function apply(change: Action): JadePavilionResult["status"] {
    if (change.operation === "setup" && !validSetup(change.task, change.answer)) return "invalid";
    const encoded = encode(change);
    const prior = seen.get(change.requestId);
    if (prior) return prior.code === encoded ? "ok" : "conflict";
    seen.set(change.requestId, { code: encoded, stamp });
    switch (change.operation) {
      case "setup":
        if (account.ledger.some(row => row.setupTask === change.task)) return "conflict";
        record("Account setup", cakePolicy.setup.rate, null, change.task);
        break;
      case "claim-guide":
        if (!guideEntry) {
          record("Guide contribution", cakePolicy.contribution.rate);
          guideEntry = account.ledger.length;
        }
        break;
      case "correct-guide":
        if (!guideEntry) return "invalid";
        if (corrected) break;
        if (account.balance < 5 || account.ledger.some(row => row.id > guideEntry && row.cakes < 0)) return "insufficient";
        record("Mochi Cakes correction", -5);
        corrected = true;
        break;
      case "consent":
        account.publicDisplay = change.enabled;
        break;
      case "equip": {
        const { slot, rewardId } = change;
        if (rewardId !== null) {
          const offer = reviewById.get(rewardId);
          if (!offer || !fitsSlot(slot, offer)) return "invalid";
          if (!account.owned.includes(rewardId)) return "not-owned";
        }
        account.equipped = previewEquipment(account.equipped, slot, rewardId ?? "");
        break;
      }
      case "redeem": {
        const missing = missingOffers(change.rewardId, account.owned);
        if (!missing) return "invalid";
        if (account.balance < missing.reduce((sum, item) => sum + item.cost, 0)) return "insufficient";
        for (const item of missing) {
          record("Redeemed " + item.name, item.cost ? -item.cost : 0, item.id);
          account.owned.push(item.id);
        }
        break;
      }
    }
    return "ok";
  }

  for (const entry of events) {
    if (!entry) return { status: "session-required" as const };
    stamp = entry.seconds;
    const previous = decode(entry.code);
    if (!previous || apply(previous) !== "ok") return { status: "session-required" as const };
  }
  if (action) {
    if (action.operation === "setup" && action.persona !== profile) return { status: "conflict" as const };
    stamp = now;
    const status = apply(action);
    if (status !== "ok") return { status };
  }
  const transcript = [profile + "~" + first.seconds.toString(36),
    ...Array.from(seen.values(), ({ code, stamp }) => code + "~" + stamp.toString(36))].join(".");
  if (seen.size > maxActions || transcript.length > maxLength) return { status: "unavailable" as const };
  return { status: "ok" as const, account, transcript };
}
