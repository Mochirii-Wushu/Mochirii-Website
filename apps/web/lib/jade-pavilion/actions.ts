"use server";

import { sessionLifetime } from "./fixture-config";
import { validSetup } from "./setup";
import { reviewProfile, reviewSession, reviewWallet } from "./review-session";
import type { ProfileRequest } from "../../components/jade-pavilion/ProfileAccess";
import { isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { profileLink, sampleProfile, selectedProfile, validDraft, validHandle, type ProfileResult } from "./profile";
import { cookies, headers } from "next/headers";
import { isHostedPreview } from "../member-perks/preview";
import { bundleById, fitsSlot, reviewById, reviewSlots, stickerSlots } from "../member-perks/jade-expansion";
import type { EquipmentSlot, FixtureClaim, JadeMutation, JadePavilionResult } from "./types";
import type { ContributionAction, ContributionResult } from "../../components/jade-pavilion/Contributions";

const cookieName = "mochi-cakes-preview-fixture";
const profileCookie = "mochi-cakes-sample-profile";
const contributionCookie = "mochi-cakes-sample-contribution";
const loopback = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/;
const requestIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

// A protected review is stateless across function instances. The local
// fixture runner still uses its own isolated transactional database.

async function withFixture(
  write: boolean,
  work: (context: {
    database: ReturnType<typeof import("./store").openFixtureStore>;
    store: typeof import("./store");
    jar: Awaited<ReturnType<typeof cookies>>;
    token?: string;
  }) => JadePavilionResult,
  sample?: { start?: import("./types").FixturePersona; action?: JadeMutation | FixtureClaim; close?: boolean },
): Promise<JadePavilionResult> {
  const path = process.env.MOCHIRII_JADE_PAVILION_DB_PATH ?? "";
  const hosted = isHostedPreview();
  if (!hosted && (process.env.VERCEL || process.env.VERCEL_ENV ||
      process.env.MOCHIRII_LOCAL_REVIEW_FIXTURES !== "1" || !isAbsolute(path) || !/\.sqlite3?$/i.test(path))) {
    return { status: "disabled" };
  }

  const request = await headers();
  const host = request.get("host") ?? "";
  const forwarded = request.get("x-forwarded-host") ?? host;
  if (host !== forwarded || (hosted ? host !== process.env.VERCEL_URL : !loopback.test(host))) {
    return { status: "disabled" };
  }
  const origin = request.get("origin");
  if (write && origin !== `https://${host}` && (hosted || origin !== `http://${host}`)) {
    return { status: "disabled" };
  }

  try {
    const member = await reviewSession(write);
    if (member) {
      if (sample?.start || sample?.close) return { status: "invalid" };
      return await reviewWallet(member, sample?.action);
    }
    const jar = await cookies();
    if (sample?.close) {
      jar.delete(profileCookie);
      jar.delete(contributionCookie);
    }
    if (hosted) {
      const { replaySample } = await import("./sample");
      const options = { path: "/", secure: true, httpOnly: true, sameSite: "strict" as const };
      if (sample?.close) {
        jar.set(cookieName, "", { ...options, maxAge: 0 });
        return { status: "session-required" };
      }
      const result = replaySample(jar.get(cookieName)?.value, sample?.action, sample?.start);
      if (result.status !== "ok") return result;
      if (write) jar.set(cookieName, result.transcript, { ...options, maxAge: sessionLifetime });
      return { status: "ok", account: result.account };
    }
    const store = await import("./store");
    const database = store.openFixtureStore(path);
    try {
      return work({ database, store, jar, token: jar.get(cookieName)?.value });
    } finally {
      database.close();
    }
  } catch {
    return { status: "unavailable" };
  }
}

async function sampleState() {
  const current = await readJadePavilion();
  if (current.status !== "ok" || !current.account.persona) return null;
  const jar = await cookies();
  const raw = jar.get(profileCookie)?.value;
  if (raw && raw.length <= 3800) {
    try {
      const data = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
      if (data.persona === current.account.persona && validDraft(data.draft)) {
        return { jar, account: current.account, result: sampleProfile(current.account, data.draft, data.link) };
      }
    } catch {
      // A malformed sample cookie never enables sharing.
    }
  }
  return { jar, account: current.account, result: sampleProfile(current.account) };
}

export async function editReviewProfile(input: Parameters<ProfileRequest>[0]): Promise<ProfileResult> {
  if (!input || typeof input !== "object") return { status: "invalid" };
  const member = await reviewSession(input.operation !== "profile-read");
  if (!member) return { status: "session-required" };
  if (input.operation === "profile-read") return reviewProfile(member);
  if (input.operation === "profile-view" || input.operation === "profile-find") {
    const command = input.operation === "profile-find"
      ? validHandle(input.handle) && { handle: input.handle }
      : typeof input.link === "string" && profileLink.test(input.link) && { link: input.link };
    if (!command) return { status: "invalid" };
    const result = await member({ action: "view", ...command });
    if (result.status !== "ok" || "balance" in result) return { status: "unavailable" };
    return { status: "ok", profile: result.profile, fields: [], sharing: true };
  }
  if (input.operation !== "profile-save" || typeof input.revision !== "string") return { status: "invalid" };
  const { alias, bio, sharing, fields, handle } = input;
  const draft = { alias, bio, sharing, fields, ...(handle === undefined ? {} : { handle }) };
  if (!validDraft(draft)) return { status: "invalid" };
  return reviewProfile(member, draft, input.revision);
}

export async function readSampleProfile(): Promise<ProfileResult> {
  return (await sampleState())?.result ?? { status: "session-required" };
}

export async function saveSampleProfile(input: unknown): Promise<ProfileResult> {
  if (!validDraft(input)) return { status: "invalid" };
  const request = await headers();
  const host = request.get("host");
  const origin = request.get("origin");
  if (origin !== `https://${host}` && (isHostedPreview() || origin !== `http://${host}`)) {
    return { status: "invalid" };
  }
  const state = await sampleState();
  if (!state) return { status: "session-required" };
  const link = input.sharing ? randomUUID() : undefined;
  const value = Buffer.from(JSON.stringify({ persona: state.account.persona, draft: input, link })).toString("base64url");
  if (value.length > 3800) return { status: "invalid" };
  state.jar.set(profileCookie, value, {
    path: "/", httpOnly: true, secure: isHostedPreview(), sameSite: "strict", maxAge: sessionLifetime,
  });
  return sampleProfile(state.account, input, link);
}

export async function viewSampleProfile(link: string) {
  if (typeof link !== "string" || !(profileLink.test(link) || link.startsWith("@") && validHandle(link.slice(1)))) return null;
  return selectedProfile(await readSampleProfile(), link);
}

export async function readJadePavilion(): Promise<JadePavilionResult> {
  return withProgress(await withFixture(false, ({ database, store, token }) => store.readFixtureSession(database, token)));
}

async function withProgress(result: JadePavilionResult): Promise<JadePavilionResult> {
  if (result.status !== "ok" || !result.account.persona) return result;
  const { readSampleCase } = await import("./contribution-sample");
  const { sampleProgress } = await import("./earnings");
  const current = readSampleCase((await cookies()).get(contributionCookie)?.value, result.account);
  return { status: "ok", account: { ...result.account, progress: sampleProgress(result.account.ledger, current?.state) } };
}

export async function startJadePavilionFixture(persona: unknown): Promise<JadePavilionResult> {
  if (persona !== "river-lantern" && persona !== "willow-cloud" && persona !== "plum-blossom") return { status: "invalid" };
  return withProgress(await withFixture(true, ({ database, store, jar, token }) => {
    const next = store.createFixtureSession(database, persona, token);
    if (next.token) jar.set(cookieName, next.token, {
      path: "/", httpOnly: true, secure: isHostedPreview(), sameSite: "strict", maxAge: sessionLifetime,
    });
    return { status: "ok", account: next.account };
  }, { start: persona }));
}

export async function resetJadePavilionFixtureSession(): Promise<JadePavilionResult> {
  return withFixture(true, ({ database, store, jar, token }) => {
    if (token) store.closeFixtureSession(database, token);
    jar.set(cookieName, "", { path: "/", httpOnly: true, sameSite: "strict", maxAge: 0 });
    return { status: "session-required" };
  }, { close: true });
}

function recordWithRequestId(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const entry = input as Record<string, unknown>;
  return typeof entry.requestId === "string" && requestIdPattern.test(entry.requestId)
    ? { entry, requestId: entry.requestId }
    : null;
}

async function mutate(mutation: JadeMutation | FixtureClaim): Promise<JadePavilionResult> {
  return withProgress(await withFixture(true, ({ database, store, token }) => token
    ? store.mutateFixture(database, token, mutation)
    : { status: "session-required" }, { action: mutation }));
}

export async function claimAccountSetup(input: unknown): Promise<JadePavilionResult> {
  const value = recordWithRequestId(input);
  if (!value || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value.requestId)) {
    return { status: "invalid" };
  }
  const { task, answer, persona } = value.entry;
  if (Object.keys(value.entry).some(key => !["task", "answer", "persona", "requestId"].includes(key)) ||
      typeof answer !== "string" || !validSetup(task, answer) ||
      (persona !== undefined && persona !== "river-lantern" && persona !== "willow-cloud" && persona !== "plum-blossom")) {
    return { status: "invalid" };
  }
  return mutate({ operation: "setup", task, answer, requestId: value.requestId, persona });
}

export async function exerciseContribution(
  actor: keyof typeof import("./contribution-sample").sampleActors, action: ContributionAction,
): Promise<ContributionResult> {
  const state = await sampleState();
  if (!state) return { status: "session-required" };
  const { sampleActors, readSampleCase, sampleOverview, nextSample } = await import("./contribution-sample");
  if (!Object.hasOwn(sampleActors, actor) || !action || typeof action !== "object") return { status: "invalid" };
  const current = readSampleCase(state.jar.get(contributionCookie)?.value, state.account);
  if (action.operation === "status") return sampleOverview(state.account, actor, current);
  const request = await headers();
  const host = request.get("host");
  const origin = request.get("origin");
  if (origin !== `https://${host}` && (isHostedPreview() || origin !== `http://${host}`)) {
    return { status: "invalid" };
  }
  const item = nextSample(actor, action, current);
  if (!item) return { status: "conflict" };
  let account = state.account;
  if (item.state === "awarded" || item.state === "corrected") {
    const operation = item.state === "awarded" ? "claim-guide" : "correct-guide";
    const result = await mutate({ operation, requestId: randomUUID() });
    if (result.status === "ok") account = result.account;
    else if (result.status === "insufficient" && item.state === "corrected") {
      item.state = "held";
      delete item.correction;
    } else return { status: "unavailable" };
  }
  const value = Buffer.from(JSON.stringify({ persona: account.persona, item })).toString("base64url");
  state.jar.set(contributionCookie, value, {
    path: "/", httpOnly: true, secure: isHostedPreview(), sameSite: "strict", maxAge: sessionLifetime,
  });
  return sampleOverview(account, actor, item);
}

export async function redeemJadePavilionReward(input: unknown): Promise<JadePavilionResult> {
  const value = recordWithRequestId(input);
  if (!value || typeof value.entry.rewardId !== "string") return { status: "invalid" };
  const { rewardId } = value.entry;
  if (!reviewById.has(rewardId) && !bundleById.has(rewardId)) return { status: "invalid" };
  return mutate({ operation: "redeem", requestId: value.requestId, rewardId });
}

export async function setJadePavilionEquipment(input: unknown): Promise<JadePavilionResult> {
  const value = recordWithRequestId(input);
  if (!value) return { status: "invalid" };
  const { slot, rewardId } = value.entry;
  if (typeof slot !== "string" || ![...reviewSlots, ...stickerSlots].some((key) => key === slot)) return { status: "invalid" };
  const offer = typeof rewardId === "string" ? reviewById.get(rewardId) : undefined;
  if (rewardId !== null && (!offer || !fitsSlot(slot, offer))) return { status: "invalid" };
  return mutate({ operation: "equip", requestId: value.requestId, slot: slot as EquipmentSlot, rewardId: offer?.id ?? null });
}

export async function setJadePavilionDisplayConsent(input: unknown): Promise<JadePavilionResult> {
  const value = recordWithRequestId(input);
  if (!value || typeof value.entry.enabled !== "boolean") return { status: "invalid" };
  return mutate({ operation: "consent", requestId: value.requestId, enabled: value.entry.enabled });
}
