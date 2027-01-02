import type { ReviewSlot } from "../member-perks/jade-expansion";
import type { SetupTask } from "./setup";

export type RewardId = string;
export type EquipmentSlot = ReviewSlot | "sticker-2" | "sticker-3";
export type FixturePersona = "river-lantern" | "willow-cloud" | "plum-blossom";

export type LedgerEntry = {
  id: number;
  label: string;
  cakes: number;
  time: string;
  rewardId: RewardId | null;
  setupTask?: SetupTask;
};

export type CakePeriod = {
  earned: number;
  signIns: number;
  approvals: number;
  remaining?: number;
  resetAt: string;
};

export type CakeProgress = {
  gross: number;
  pending: number;
  held: number;
  setup?: {
    rate: number;
    limit: number;
    earned: number;
    available: number;
    completed: SetupTask[];
  };
} & ({ state: "unavailable" } | {
  state: "active" | "opt-in" | "sample";
  rate: number;
  until?: string;
  day: CakePeriod;
  week: CakePeriod;
  month: CakePeriod;
});

export type JadeAccount = {
  persona?: FixturePersona;
  reviewMember?: true;
  displayName: string;
  balance: number;
  owned: RewardId[];
  equipped: Partial<Record<EquipmentSlot, RewardId>>;
  publicDisplay: boolean;
  ledger: LedgerEntry[];
  progress?: CakeProgress;
};

export type JadePavilionResult =
  | { status: "ok"; account: JadeAccount }
  | { status: "disabled" | "session-required" | "invalid" | "insufficient" | "not-owned" | "conflict" | "unavailable" };

export type FixtureClaim =
  | { operation: "setup"; task: SetupTask; answer: string; requestId: string; persona?: FixturePersona }
  | { operation: "claim-guide"; requestId: string }
  | { operation: "correct-guide"; requestId: string };

export type JadeMutation =
  | { operation: "redeem"; rewardId: RewardId; requestId: string }
  | { operation: "equip"; slot: EquipmentSlot; rewardId: RewardId | null; requestId: string }
  | { operation: "consent"; enabled: boolean; requestId: string };
