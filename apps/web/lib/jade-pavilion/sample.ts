import { bundleById, fitsSlot, reviewById, reviewSlots, stickerSlots } from "../member-perks/jade-expansion.ts";
import type { EquipmentSlot, FixtureClaim, FixturePersona, JadeMutation } from "./types.ts";
import { createFixtureSession, mutateFixture, openFixtureStore } from "./store.ts";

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
    case "claim-guide": return key + "g";
    case "correct-guide": return key + "c";
    case "consent": return key + (action.enabled ? "y" : "n");
    case "redeem": return key + "r" + ids.indexOf(action.rewardId);
    case "equip": return key + "e" + slots.indexOf(action.slot) + "-" + (action.rewardId === null ? "" : ids.indexOf(action.rewardId));
  }
}

function decode(value: string): Action | null {
  const match = /^([a-f0-9]{32})(g|c|y|n|r\d{1,3}|e\d{1,2}-\d{0,3})$/i.exec(value);
  if (!match) return null;
  const requestId = match[1].replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
  const code = match[2];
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
  const [profile, ...events] = (value || start || "").split(".");
  if (profile !== "plum-blossom" && profile !== "river-lantern" && profile !== "willow-cloud") {
    return { status: "session-required" as const };
  }
  if (events.length > maxActions) return { status: "session-required" as const };
  const database = openFixtureStore(":memory:");
  try {
    const { token, account } = createFixtureSession(database, profile);
    if (!token) return { status: "unavailable" as const };
    let result = { status: "ok" as const, account };
    for (const entry of events) {
      const previous = decode(entry);
      if (!previous) return { status: "session-required" as const };
      const replay = mutateFixture(database, token, previous);
      if (replay.status !== "ok") return { status: "session-required" as const };
      result = replay;
    }
    if (action) {
      const next = mutateFixture(database, token, action);
      if (next.status !== "ok") return next;
      result = next;
      const encoded = encode(action);
      if (!events.includes(encoded)) events.push(encoded);
    }
    const transcript = [profile, ...events].join(".");
    if (events.length > maxActions || transcript.length > maxLength) return { status: "unavailable" as const };
    return { ...result, transcript };
  } finally {
    database.close();
  }
}
