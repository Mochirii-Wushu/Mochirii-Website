import assert from "node:assert/strict";
import test from "node:test";
import { assertHostPolicy } from "./host-policy.mjs";

const valid = {
  VERCEL: "1",
  VERCEL_ENV: "preview",
  VERCEL_TARGET_ENV: "preview",
  VERCEL_GIT_COMMIT_REF: "mochi/guild-release-20270101",
  VERCEL_URL: "mochirii-example-mochirii.vercel.app",
  MOCHIRII_HOSTED_REVIEW_APPROVED: "1",
  MOCHIRII_CAKES_REVIEW_ART_APPROVED: "1",
  NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW: "1",
  NEXT_PUBLIC_SUPABASE_URL: "https://mochirii-review.invalid",
};

test("preserves local isolated fixtures", () => {
  assert.equal(assertHostPolicy({ MOCHIRII_LOCAL_REVIEW_FIXTURES: "1" }), "local");
});
test("allows only the exact approved isolated preview", () => {
  assert.equal(assertHostPolicy(valid), "review");
  assert.equal(assertHostPolicy({ ...valid, VERCEL_ANALYTICS_ID: "synthetic-platform-id" }), "review");
  assert.equal(assertHostPolicy({ ...valid, MOCHIRII_CAKES_ENABLED: "0",
    TWITCH_LIVE_ENABLED: "false", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
    NEXT_PUBLIC_SITE_URL: "https://" + valid.VERCEL_URL }), "review");
});
for (const [key, value] of [
  ["VERCEL", ""], ["VERCEL_ENV", "development"], ["VERCEL_ENV", "staging"], ["VERCEL_TARGET_ENV", "staging"], ["VERCEL_TARGET_ENV", ""],
  ["VERCEL_GIT_COMMIT_REF", "main"], ["VERCEL_GIT_COMMIT_REF", ""],
  ["VERCEL_URL", "mochirii.com"], ["VERCEL_URL", "mochirii-example-mochirii.vercel.app.invalid"],
  ["MOCHIRII_HOSTED_REVIEW_APPROVED", ""], ["MOCHIRII_CAKES_REVIEW_ART_APPROVED", "0"],
  ["NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW", ""], ["NEXT_PUBLIC_SUPABASE_URL", ""],
  ["NEXT_PUBLIC_SUPABASE_URL", "https://aaaaaaaaaaaaaaaaaaaa.supabase.co"],
  ["NEXT_PUBLIC_SITE_URL", "https://mochirii.com"],
  ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "synthetic-example"],
  ["SUPABASE_SERVICE_ROLE_KEY", "synthetic-example"],
  ["DISCORD_BOT_TOKEN", "synthetic-example"], ["TWITCH_LIVE_PROXY_SECRET", "synthetic-example"],
  ["NEXT_PUBLIC_VERCEL_AUTOMATION_BYPASS_SECRET", "synthetic-example"],
  ["VERCEL_AUTOMATION_BYPASS_SECRET_EXTRA", "synthetic-example"],
  ["VERCEL_AUTOMATION_BYPASS_TOKEN", "synthetic-example"],
  ["VERCEL_UNRELATED_SECRET", "synthetic-example"],
  ["META_ACCESS_TOKEN", "synthetic-example"], ["MOCHIRII_SOCIAL_OAUTH_CLIENT_ID", "synthetic-example"],
  ["MOCHIRII_FORUMS_DISCOURSE_CONNECT_SECRET", "synthetic-example"],
  ["MOCHI_PETS_TESTER_PASSWORD", "synthetic-example"],
  ["MOCHIRII_CAKES_ENABLED", "1"], ["MOCHIRII_CAKES_CONTRIBUTIONS_ENABLED", "1"],
  ["MOCHIRII_PROFILES_ENABLED", "1"], ["MOCHIRII_CAKES_ART_APPROVED", "1"],
  ["MOCHIRII_CAKES_EXPANSION_APPROVED", "1"], ["MOCHIRII_PRODUCTION_RELEASE_APPROVED", "1"],
  ["MOCHIRII_FORUMS_DISCOURSE_CONNECT_ENABLED", "true"], ["TWITCH_LIVE_ENABLED", "true"],
  ["MOCHIRII_LOCAL_REVIEW_FIXTURES", "1"], ["MOCHIRII_JIANGHU_REVIEW", "1"],
  ["MOCHIRII_JADE_PAVILION_DB_PATH", "/synthetic.sqlite"],
  ["NEXT_PUBLIC_GALLERY_STAGE", "true"], ["NEXT_PUBLIC_PHONE_AUTH_READY", "true"],
  ["NEXT_PUBLIC_VERCEL_ANALYTICS_ID", "synthetic-example"], ["VERCEL_SPEED_INSIGHTS_ID", "synthetic-example"],
]) {
  test("rejects unsafe review " + key + " configuration", () => {
    assert.throws(() => assertHostPolicy({ ...valid, [key]: value }));
  });
}

test("production requires main and all distinct explicit approvals", () => {
  const approved = {
    VERCEL: "1", VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production", VERCEL_GIT_COMMIT_REF: "main",
    MOCHIRII_CAKES_ART_APPROVED: "1", MOCHIRII_CAKES_EXPANSION_APPROVED: "1",
    MOCHIRII_PRODUCTION_RELEASE_APPROVED: "1",
  };
  assert.equal(assertHostPolicy(approved), "production");
  for (const key of ["MOCHIRII_CAKES_ART_APPROVED", "MOCHIRII_CAKES_EXPANSION_APPROVED",
    "MOCHIRII_PRODUCTION_RELEASE_APPROVED", "VERCEL_GIT_COMMIT_REF"]) {
    assert.throws(() => assertHostPolicy({ ...approved, [key]: "" }));
  }
  assert.throws(() => assertHostPolicy({ ...approved, VERCEL_GIT_COMMIT_REF: valid.VERCEL_GIT_COMMIT_REF }));
  assert.throws(() => assertHostPolicy({ ...approved, NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW: "1" }));
  assert.throws(() => assertHostPolicy({ ...approved, NEXT_PUBLIC_SUPABASE_URL: valid.NEXT_PUBLIC_SUPABASE_URL }));
});
test("review rejects credentials without exposing their values", () => {
  assert.throws(
    () => assertHostPolicy({ ...valid, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "do-not-log-this-placeholder" }),
    (error) => error.message.includes("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") &&
      !error.message.includes("do-not-log-this-placeholder"),
  );
});
test("review short-circuits both public Supabase feeds; ordinary mode still uses the original fetch paths", async () => {
  const { readFile } = await import("node:fs/promises");
  const ts = (await import("typescript")).default;
  const project = "aaaaaaaaaaaaaaaaaaaa";
  async function loadWithSyntheticProject(relative) {
    const source = (await readFile(new URL(relative, import.meta.url), "utf8")).replace(
      'import { SUPABASE_PROJECT_REF } from "@/lib/public-urls";',
      'const SUPABASE_PROJECT_REF = "' + project + '";',
    );
    const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
    return import("data:text/javascript;base64," + Buffer.from(output).toString("base64"));
  }
  const gallery = await loadWithSyntheticProject("../gallery/approved-feed.ts");
  const profiles = await loadWithSyntheticProject("../member-profiles/visible-profile-cards.ts");
  const previous = process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW;
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalFetch = globalThis.fetch;
  const requests = [];
  try {
    process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW = "1";
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    globalThis.fetch = async (url) => {
      requests.push(String(url));
      return new Response(JSON.stringify({ submissions: [], profiles: [] }), { status: 200 });
    };
    assert.deepEqual((await gallery.listApprovedGallerySubmissions()).data, { submissions: [], count: 0 });
    assert.deepEqual((await profiles.listVisibleProfileCards(["sample"])).data, { profiles: [], count: 0 });
    assert.deepEqual(requests, []);
    delete process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW;
    assert.equal((await gallery.listApprovedGallerySubmissions()).ok, true);
    assert.equal((await profiles.listVisibleProfileCards(["sample"])).ok, true);
    assert.deepEqual(requests, [
      "https://" + project + ".supabase.co/functions/v1/list-approved-gallery-submissions",
      "https://" + project + ".supabase.co/functions/v1/list-visible-profile-cards",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (previous === undefined) delete process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW;
    else process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW = previous;
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
  }
});

test("telemetry and public embedded services retain their ordinary behavior but are explicitly suppressed in review", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");
  const shell = await source("../../components/SiteRouteShell.tsx");
  const discord = await source("../../components/public-pages/DiscordServerPreview.tsx");
  const spotify = await source("../../components/public-pages/SpotifyBrowser.tsx");
  assert.match(shell, /NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW !== "1" && pathname[\s\S]*?<Analytics \/>[\s\S]*?<SpeedInsights \/>/);
  assert.match(discord, /const hostedReview = process\.env\.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW === "1"/);
  assert.match(discord, /disabled=\{hostedReview\}/);
  assert.match(discord, /!hostedReview && previewVisible \? \([\s\S]*?<iframe/);
  assert.match(discord, /href=\{DISCORD_INVITE_URL\}/);
  assert.match(spotify, /NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW === "1" \|\| shouldLoad\) return/);
  assert.match(spotify, /NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW !== "1" && shouldLoad \? \([\s\S]*?<iframe/);
});
test("the explicit inert key sentinel never enables browser authentication", async () => {
  const { readFile } = await import("node:fs/promises");
  const ts = (await import("typescript")).default;
  const source = (await readFile(new URL("../supabase/config.ts", import.meta.url), "utf8")).replace(
    'import { SUPABASE_PROJECT_REF } from "@/lib/public-urls";',
    'const SUPABASE_PROJECT_REF = "aaaaaaaaaaaaaaaaaaaa";',
  );
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
  const keys = ["NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SITE_URL"];
  const previous = keys.map((key) => process.env[key]);
  try {
    assert.equal(assertHostPolicy({ ...valid, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "mochirii-review-disabled",
      NEXT_PUBLIC_SITE_URL: valid.NEXT_PUBLIC_SUPABASE_URL, MOCHIRII_SOCIAL_OAUTH_CLIENT_ID: "mochirii-review-disabled" }), "review");
    process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW = "1";
    process.env.NEXT_PUBLIC_SUPABASE_URL = valid.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "mochirii-review-disabled";
    process.env.NEXT_PUBLIC_SITE_URL = valid.NEXT_PUBLIC_SUPABASE_URL;
    const review = await import("data:text/javascript;base64," + Buffer.from(output + "\n// review").toString("base64"));
    assert.equal(review.isSupabaseConfigured(), false);
    assert.equal(review.getSupabasePublicConfig().publishableKey, "");
    assert.equal(review.getSupabasePublicConfig().siteUrl, "");
    delete process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://aaaaaaaaaaaaaaaaaaaa.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "synthetic-ordinary";
    process.env.NEXT_PUBLIC_SITE_URL = "https://mochirii.com";
    const ordinary = await import("data:text/javascript;base64," + Buffer.from(output + "\n// ordinary").toString("base64"));
    assert.equal(ordinary.isSupabaseConfigured(), true);
    assert.equal(ordinary.getSupabasePublicConfig().publishableKey, "synthetic-ordinary");
    assert.equal(ordinary.getSupabasePublicConfig().siteUrl, "https://mochirii.com");
  } finally {
    keys.forEach((key, i) => { if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i]; });
  }
});

test("production artwork and release approvals do not grant credit earning approval", () => {
  const approved = {
    VERCEL: "1", VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production", VERCEL_GIT_COMMIT_REF: "main",
    MOCHIRII_CAKES_ART_APPROVED: "1", MOCHIRII_CAKES_EXPANSION_APPROVED: "1",
    MOCHIRII_PRODUCTION_RELEASE_APPROVED: "1",
    MOCHIRII_CAKES_ENABLED: "1",
  };
  assert.equal(assertHostPolicy(approved), "production");
  assert.throws(() => assertHostPolicy({ ...approved, MOCHIRII_CAKES_CONTRIBUTIONS_ENABLED: "1" }));
  assert.throws(() => assertHostPolicy({ ...approved, MOCHIRII_CAKES_ENABLED: "0",
    MOCHIRII_CAKES_CONTRIBUTIONS_ENABLED: "1", MOCHIRII_CAKES_EARNING_APPROVED: "1" }));
  assert.equal(assertHostPolicy({ ...approved, MOCHIRII_CAKES_CONTRIBUTIONS_ENABLED: "1",
    MOCHIRII_CAKES_EARNING_APPROVED: "1" }), "production");
  assert.throws(() => assertHostPolicy({ ...valid, MOCHIRII_CAKES_EARNING_APPROVED: "1" }));
  assert.throws(() => assertHostPolicy({ ...approved, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "mochirii-review-disabled" }));
  assert.throws(() => assertHostPolicy({ ...approved, NEXT_PUBLIC_SITE_URL: valid.NEXT_PUBLIC_SUPABASE_URL }));
  assert.throws(() => assertHostPolicy({ ...approved, MOCHIRII_SOCIAL_OAUTH_CLIENT_ID: "mochirii-review-disabled" }));
});
test("review shell renders neither telemetry component even with the system analytics identifier", async () => {
  const { readFile } = await import("node:fs/promises");
  const { createRequire } = await import("node:module");
  const { pathToFileURL } = await import("node:url");
  const ts = (await import("typescript")).default;
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const require = createRequire(import.meta.url);
  const source = (await readFile(new URL("../../components/SiteRouteShell.tsx", import.meta.url), "utf8"))
    .replace('import Image from "next/image";', "const Image = () => null;")
    .replace('import { usePathname } from "next/navigation";', 'const usePathname = () => "/";')
    .replace('import { Analytics } from "@vercel/analytics/next";', 'const Analytics = () => <span data-probe="analytics" />;')
    .replace('import { SpeedInsights } from "@vercel/speed-insights/next";', 'const SpeedInsights = () => <span data-probe="speed" />;')
    .replace('import { SiteFooter } from "@/components/SiteFooter";', "const SiteFooter = () => null;")
    .replace('import { HomeDocumentBoundary } from "@/components/HomeDocumentBoundary";', "const HomeDocumentBoundary = ({ children }) => children;")
    .replace('import { SiteHeader } from "@/components/SiteHeader";', "const SiteHeader = () => null;")
    .replace('import { useHeaderAuthState } from "@/components/site-header/use-header-auth-state";', "const useHeaderAuthState = () => ({});");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
  }).outputText.replace('"react/jsx-runtime"', JSON.stringify(pathToFileURL(require.resolve("react/jsx-runtime")).href));
  const { SiteRouteShell } = await import("data:text/javascript;base64," + Buffer.from(output).toString("base64"));
  const keys = ["NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW", "VERCEL_ANALYTICS_ID"];
  const previous = keys.map((key) => process.env[key]);
  try {
    process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW = "1";
    process.env.VERCEL_ANALYTICS_ID = "synthetic-platform-id";
    const render = () => renderToStaticMarkup(createElement(SiteRouteShell, { reviewCakes: false, year: 2027 }, "guild"));
    assert.doesNotMatch(render(), /data-probe=/);
    assert.match(render(), /guild/);
    delete process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW;
    assert.match(render(), /data-probe="analytics"/);
    assert.match(render(), /data-probe="speed"/);
  } finally {
    keys.forEach((key, i) => { if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i]; });
  }
});
test("hosted social authorization returns unavailable with no provider calls even if the inert ID is configured", async () => {
  const { readFile } = await import("node:fs/promises");
  const ts = (await import("typescript")).default;
  const source = (await readFile(new URL("../../app/api/oauth/decision/route.ts", import.meta.url), "utf8"))
    .replace('import { createClient } from "@supabase/supabase-js";', "function createClient() { throw new Error('Unexpected provider client'); }")
    .replace('import { NextResponse } from "next/server";', "const NextResponse = Response;")
    .replace('import { runSocialAuthorizationDecision } from "@/lib/oauth/authorization-decision-core";', "function runSocialAuthorizationDecision() { throw new Error('Unexpected authorization'); }")
    .replace('import { approvedSocialOAuthRedirect } from "@/lib/oauth/approved-social-redirect";', "function approvedSocialOAuthRedirect() { throw new Error('Unexpected authorization redirect'); }")
    .replace('import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/config";', 'const SUPABASE_PUBLISHABLE_KEY = "synthetic-test-only"; const SUPABASE_URL = "https://mochirii-review.invalid";')
    .replace('import { socialServiceEntitlementEnvelopeDecision } from "@/lib/supabase/social-service-entitlement";', "function socialServiceEntitlementEnvelopeDecision() { throw new Error('Unexpected entitlement'); }");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
  const keys = ["NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW", "MOCHIRII_SOCIAL_OAUTH_CLIENT_ID"];
  const previous = keys.map((key) => process.env[key]);
  const oldFetch = globalThis.fetch;
  try {
    process.env.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW = "1";
    process.env.MOCHIRII_SOCIAL_OAUTH_CLIENT_ID = "mochirii-review-disabled";
    globalThis.fetch = async () => { throw new Error("Unexpected network call"); };
    const { POST } = await import("data:text/javascript;base64," + Buffer.from(output).toString("base64"));
    const response = await POST(new Request("https://mochirii-review.invalid/api/oauth/decision", { method: "POST" }));
    assert.equal(response.status, 503);
  } finally {
    globalThis.fetch = oldFetch;
    keys.forEach((key, i) => { if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i]; });
  }
});
test("the exact reserved platform automation entry is ignored by name without ever reading its value", () => {
  assert.equal(assertHostPolicy({ ...valid, VERCEL_AUTOMATION_BYPASS_SECRET: "synthetic-unusable-value" }), "review");
  const env = { ...valid };
  Object.defineProperty(env, "VERCEL_AUTOMATION_BYPASS_SECRET", {
    enumerable: true,
    get() { throw new Error("The platform automation value must never be read."); },
  });
  assert.equal(assertHostPolicy(env), "review");
  assert.throws(() => assertHostPolicy({ ...valid, VERCEL_AUTOMATION_BYPASS_SECRET: "synthetic-unusable-value",
    SUPABASE_SERVICE_ROLE_KEY: "synthetic-unscoped-key" }));
  assert.throws(() => assertHostPolicy({ ...valid, VERCEL_AUTOMATION_BYPASS_SECRET: "synthetic-unusable-value",
    DISCORD_BOT_TOKEN: "synthetic-unscoped-key" }));
  assert.throws(() => assertHostPolicy({ ...valid, VERCEL_AUTOMATION_BYPASS_SECRET: "synthetic-unusable-value",
    MOCHIRII_HOSTED_REVIEW_APPROVED: "" }));
});
