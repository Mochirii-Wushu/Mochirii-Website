import "server-only";
import "./host-policy.mjs";

import { headers } from "next/headers";

// The layout imports this module during prerendering, before private artwork can be published.
if (process.env.VERCEL_ENV === "production" && (process.env.MOCHIRII_CAKES_ART_APPROVED !== "1" ||
    process.env.MOCHIRII_CAKES_EXPANSION_APPROVED !== "1")) {
  throw new Error("Production builds require explicit public artwork approval for Mochi Cakes.");
}

const previewHost = /^mochirii-[a-z0-9-]+-mochirii\.vercel\.app$/;
const loopbackHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/;

export function isHostedPreview() {
  return process.env.VERCEL === "1" &&
    process.env.VERCEL_ENV === "preview" &&
    previewHost.test(process.env.VERCEL_URL ?? "");
}

function isLocalFixtureConfigured() {
  return !process.env.VERCEL &&
    !process.env.VERCEL_ENV &&
    process.env.MOCHIRII_LOCAL_REVIEW_FIXTURES === "1";
}

export function isMemberCollectionConfigured() {
  return process.env.VERCEL === "1" && process.env.VERCEL_ENV === "production" &&
    process.env.MOCHIRII_CAKES_ART_APPROVED === "1" && process.env.MOCHIRII_CAKES_EXPANSION_APPROVED === "1" &&
    process.env.MOCHIRII_CAKES_ENABLED === "1";
}
export function isMemberProfileConfigured() {
  return isMemberCollectionConfigured() && process.env.MOCHIRII_PROFILES_ENABLED === "1";
}

export function isMemberEarningConfigured() {
  return isMemberCollectionConfigured() && process.env.MOCHIRII_CAKES_CONTRIBUTIONS_ENABLED === "1";
}

export function isMemberPerksPreviewConfigured() {
  return isHostedPreview() || isLocalFixtureConfigured() || isMemberCollectionConfigured();
}

export async function isMemberPerksPreviewEnabled() {
  if (isMemberCollectionConfigured()) {
    return (await headers()).get("host") === "mochirii.com";
  }
  if (isHostedPreview()) {
    return (await headers()).get("host") === process.env.VERCEL_URL;
  }

  if (!isLocalFixtureConfigured()) return false;

  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "";
  const forwardedHost = requestHeaders.get("x-forwarded-host") ?? host;
  return loopbackHost.test(host) && forwardedHost === host;
}
