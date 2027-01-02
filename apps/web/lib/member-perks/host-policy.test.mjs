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
  assert.match(spotify, /const review = process\.env\.NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW === "1";/);
  assert.match(spotify, /if \(review \|\| !fits \|\| shouldLoad\) return;/);
  assert.match(spotify, /const \[activated, setActivated\] = useState\(false\)/);
  assert.match(spotify, /<a className="spotify-open"[^]*?<\/a>\s*\{!review && fits && \(\s*<button/);
  assert.match(spotify, /\{!review && fits && activated && shouldLoad && \(\s*<iframe/);
  assert.equal(spotify.match(/<iframe\b/g)?.length, 1);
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
    .replace('import { LanguageNotice } from "@/components/locale/Locale";', "const LanguageNotice = () => null;")
    .replace('import { GuildTrail } from "@/components/discovery/GuildTrail";', "const GuildTrail = () => null;")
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
test("documented Vercel and Lambda runtime metadata is tolerated by exact name without value access", () => {
  const metadata = [
    "AWS_EXECUTION_ENV", "AWS_LAMBDA_LOG_GROUP_NAME", "AWS_LAMBDA_LOG_STREAM_NAME",
    "AWS_LAMBDA_FUNCTION_NAME", "AWS_LAMBDA_FUNCTION_MEMORY_SIZE", "AWS_LAMBDA_FUNCTION_VERSION",
    "AWS_LAMBDA_INITIALIZATION_TYPE", "AWS_LAMBDA_RUNTIME_API", "AWS_LAMBDA_MAX_CONCURRENCY",
    "AWS_LAMBDA_METADATA_API", "AWS_REGION", "AWS_DEFAULT_REGION",
    "AWS_XRAY_CONTEXT_MISSING", "AWS_XRAY_DAEMON_ADDRESS", "AWS_LAMBDA_DOTNET_PREJIT",
    "NOW_REGION", "TZ", "LAMBDA_TASK_ROOT", "LAMBDA_RUNTIME_DIR", "_HANDLER", "_X_AMZN_TRACE_ID",
    "PATH", "HOME", "TEMP", "LANG", "LD_LIBRARY_PATH", "NODE_PATH", "NODE_OPTIONS", "PYTHONPATH", "GEM_PATH",
    "CI", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_REGION",
    "VERCEL_DEPLOYMENT_ID", "VERCEL_PROJECT_ID", "VERCEL_PROJECT_NAME", "VERCEL_SKEW_PROTECTION_ENABLED",
    "VERCEL_HASH_SALT", "VERCEL_GIT_PROVIDER", "VERCEL_GIT_REPO_SLUG", "VERCEL_GIT_REPO_OWNER",
    "VERCEL_GIT_REPO_ID", "VERCEL_GIT_COMMIT_SHA", "VERCEL_GIT_COMMIT_MESSAGE",
    "VERCEL_GIT_COMMIT_AUTHOR_LOGIN", "VERCEL_GIT_COMMIT_AUTHOR_NAME", "VERCEL_GIT_PREVIOUS_SHA",
    "VERCEL_GIT_PULL_REQUEST_ID", "VERCEL_ANALYTICS_ID",
    "NEXT_PUBLIC_VERCEL_ENV", "NEXT_PUBLIC_VERCEL_TARGET_ENV", "NEXT_PUBLIC_VERCEL_URL",
    "NEXT_PUBLIC_VERCEL_BRANCH_URL", "NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL", "NEXT_PUBLIC_VERCEL_HASH_SALT",
    "NEXT_PUBLIC_VERCEL_GIT_PROVIDER", "NEXT_PUBLIC_VERCEL_GIT_REPO_SLUG", "NEXT_PUBLIC_VERCEL_GIT_REPO_OWNER",
    "NEXT_PUBLIC_VERCEL_GIT_REPO_ID", "NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF", "NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA",
    "NEXT_PUBLIC_VERCEL_GIT_COMMIT_MESSAGE", "NEXT_PUBLIC_VERCEL_GIT_COMMIT_AUTHOR_LOGIN",
    "NEXT_PUBLIC_VERCEL_GIT_COMMIT_AUTHOR_NAME", "NEXT_PUBLIC_VERCEL_GIT_PULL_REQUEST_ID",
    "VERCEL_AUTOMATION_BYPASS_SECRET", "VERCEL_OIDC_TOKEN", "AWS_ACCESS_KEY", "AWS_SECRET_KEY",
    "VERCEL_ARTIFACTS_TOKEN", "VERCEL_ARTIFACTS_OWNER",
  ];
  const env = { ...valid };
  for (const key of metadata) {
    Object.defineProperty(env, key, { enumerable: true, get() { throw new Error("Unexpected runtime metadata value read."); } });
  }
  assert.equal(assertHostPolicy(env), "review");
});

test("the cache handles never authorize user tokens, aliases, live services or other branches", () => {
  const review = { ...valid, MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS: "1" };
  const unreadable = { enumerable: true, get() { throw new Error("Unexpected handle read."); } };
  for (const key of ["VERCEL_ARTIFACTS_TOKEN", "VERCEL_ARTIFACTS_OWNER", "AWS_SESSION_TOKEN"]) {
    Object.defineProperty(review, key, unreadable);
  }
  assert.equal(assertHostPolicy(review), "review");
  for (const key of [
    "TURBO_TOKEN", "VERCEL_TOKEN", "VERCEL_ARTIFACTS_TOKEN_EXTRA", "VERCEL_ARTIFACTS_OWNER_OVERRIDE",
    "NEXT_PUBLIC_VERCEL_ARTIFACTS_TOKEN", "vercel_artifacts_token", "next_public_vercel_artifacts_owner",
    "GITHUB_TOKEN", "SUPABASE_SERVICE_ROLE_KEY", "DISCORD_BOT_TOKEN", "other_api_key",
  ]) {
    const env = Object.defineProperties({}, Object.getOwnPropertyDescriptors(review));
    Object.defineProperty(env, key, unreadable);
    assert.throws(() => assertHostPolicy(env), /unrecognized runtime or credential variable/);
  }
  review.MOCHIRII_CAKES_ENABLED = "1";
  assert.throws(() => assertHostPolicy(review), /live feature/);
  review.VERCEL_GIT_COMMIT_REF = "main";
  assert.throws(() => assertHostPolicy(review), /canonical preview branch/);
});

test("configurable AWS credential-shaped names require the independently verified preview-only attestation without value access", () => {
  const env = { ...valid };
  const configurable = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"];
  for (const key of configurable) {
    Object.defineProperty(env, key, { enumerable: true, get() { throw new Error("Unexpected AWS credential value read."); } });
  }
  assert.throws(() => assertHostPolicy(env), /without independent metadata attestation/);
  env.MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS = "0";
  assert.throws(() => assertHostPolicy(env), /without independent metadata attestation/);
  env.MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS = "1";
  assert.equal(assertHostPolicy(env), "review");
  env.MOCHIRII_HOSTED_REVIEW_APPROVED = "0";
  assert.throws(() => assertHostPolicy(env), /canonical preview branch/);
  assert.throws(() => assertHostPolicy({ ...valid, MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS: "unverified" }));
  assert.throws(() => assertHostPolicy({ ...valid, MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS: "1",
    VERCEL_GIT_COMMIT_REF: "other-branch", AWS_ACCESS_KEY_ID: "synthetic-unusable" }));
  assert.throws(() => assertHostPolicy({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main", MOCHIRII_CAKES_ART_APPROVED: "1", MOCHIRII_CAKES_EXPANSION_APPROVED: "1",
    MOCHIRII_PRODUCTION_RELEASE_APPROVED: "1", MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS: "1" }));
});
for (const key of [
  "NEXT_PUBLIC_AWS_REGION", "NEXT_PUBLIC_AWS_ACCESS_KEY", "NEXT_PUBLIC_AWS_SECRET_KEY",
  "NEXT_PUBLIC_AWS_ACCESS_KEY_ID", "NEXT_PUBLIC_AWS_SECRET_ACCESS_KEY", "NEXT_PUBLIC_AWS_SESSION_TOKEN",
  "AWS_LAMBDA_FUNCTION_NAME_EXTRA", "AWS_EXECUTION_ENV_OVERRIDE", "AWS_REGION_OVERRIDE", "AWS_UNKNOWN_METADATA",
  "AWS_ACCESS_KEY_EXTRA", "AWS_SECRET_KEY_EXTRA", "AWS_SESSION_TOKEN_EXTRA", "AWS_LAMBDA_METADATA_TOKEN",
  "AWS_WEB_IDENTITY_TOKEN_FILE", "AWS_CONTAINER_CREDENTIALS_FULL_URI", "AWS_CONTAINER_AUTHORIZATION_TOKEN",
  "AWS_ROLE_ARN", "AWS_PROFILE", "AWS_ENDPOINT_URL", "AWS_SDK_LOAD_CONFIG",
  "NEXT_PUBLIC_VERCEL_OIDC_TOKEN", "NEXT_PUBLIC_MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS",
  "SUPABASE_SERVICE_ROLE_KEY", "DISCORD_BOT_TOKEN", "META_ACCESS_TOKEN", "TWITCH_LIVE_PROXY_SECRET",
]) {
  test("attestation does not authorize unexpected or credential lookalike " + key, () => {
    assert.throws(() => assertHostPolicy({ ...valid, MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS: "1",
      AWS_ACCESS_KEY_ID: "synthetic-unusable", [key]: "synthetic-unsafe" }));
  });
}

test("manual review remains Git-auto-deployment disabled, with no AWS SDK dependency", async () => {
  const { readFile } = await import("node:fs/promises");
  const json = async (relative) => JSON.parse(await readFile(new URL(relative, import.meta.url), "utf8"));
  const config = await json("../../vercel.json");
  const app = await json("../../package.json");
  const lock = await json("../../package-lock.json");
  assert.equal(config.git.deploymentEnabled[valid.VERCEL_GIT_COMMIT_REF], false);
  assert.doesNotMatch(Object.keys(app.dependencies).join("\n"), /aws-sdk|@smithy|aws-credentials/i);
  assert.doesNotMatch(Object.keys(lock.packages).join("\n"), /aws-sdk|@smithy|aws-credentials/i);
});
test("unknown AWS variables and case/public-prefixed opaque aliases are denied before value access", () => {
  for (const key of [
    "AWS_UNKNOWN_METADATA", "aws_access_key_id", "Aws_Region", "next_public_aws_region",
    "NEXT_PUBLIC_AWS_SECRET_KEY", "AWS_LAMBDA_METADATA_TOKEN",
    "vercel_automation_bypass_secret", "next_public_vercel_oidc_token", "VERCEL_OIDC_TOKEN_EXTRA",
  ]) {
    const env = { ...valid, MOCHIRII_HOSTED_REVIEW_NO_AWS_CREDENTIALS: "1" };
    Object.defineProperty(env, key, { enumerable: true, get() { throw new Error("Unexpected unrecognized credential value read."); } });
    assert.throws(() => assertHostPolicy(env), /unrecognized runtime or credential variable/);
  }
});
