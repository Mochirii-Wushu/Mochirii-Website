import type { ReviewSlot } from "../member-perks/jade-expansion";

export type RewardId = string;
export type EquipmentSlot = ReviewSlot | "sticker-2" | "sticker-3";
export type FixturePersona = "river-lantern" | "willow-cloud" | "plum-blossom";

export type LedgerEntry = {
  id: number;
  label: string;
  cakes: number;
  time: string;
  rewardId: RewardId | null;
};

export type JadeAccount = {
  persona?: FixturePersona;
  reviewMember?: true;
  displayName: string;
  balance: number;
  owned: RewardId[];
  equipped: Partial<Record<EquipmentSlot, RewardId>>;
  publicDisplay: boolean;
  ledger: LedgerEntry[];
};

export type JadePavilionResult =
  | { status: "ok"; account: JadeAccount }
  | { status: "disabled" | "session-required" | "invalid" | "insufficient" | "not-owned" | "conflict" | "unavailable" };

export type FixtureClaim =
  | { operation: "claim-guide"; requestId: string }
  | { operation: "correct-guide"; requestId: string };

export type JadeMutation =
  | { operation: "redeem"; rewardId: RewardId; requestId: string }
  | { operation: "equip"; slot: EquipmentSlot; rewardId: RewardId | null; requestId: string }
  | { operation: "consent"; enabled: boolean; requestId: string };
