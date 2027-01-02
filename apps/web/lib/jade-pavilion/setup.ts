// The database contract is authoritative. store.test.ts checks this UI/fixture
// projection against that contract before a release. No provider is eligible.
export const cakePolicy = {
  signIn: { rate: 1, day: 1, week: 3, month: 10 },
  contribution: { rate: 5, week: 2, month: 6 },
  setup: { rate: 2, limit: 8 },
  month: 40,
} as const;

export const setupTasks = ["sign-in", "recovery", "privacy", "sessions"] as const;
export type SetupTask = typeof setupTasks[number];
export const setupAnswers = {
  "sign-in": "unique-password",
  recovery: "private-codes",
  privacy: "choose-sharing",
  sessions: "sign-out",
} as const satisfies Record<SetupTask, string>;

export function validSetup(task: unknown, answer: unknown): task is SetupTask {
  return typeof task === "string" && Object.hasOwn(setupAnswers, task) && setupAnswers[task as SetupTask] === answer;
}
